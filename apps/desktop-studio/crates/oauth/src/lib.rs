use std::collections::VecDeque;
use std::sync::{Mutex, MutexGuard};

use url::Url;

pub const START_TTL_MS: u64 = 10 * 60 * 1000;
pub const SCHEMES: [&str; 2] = ["dou-studio", "dou-studio-dev"];

pub fn scheme_for(stage: &str) -> &'static str {
    if stage == "prod" {
        "dou-studio"
    } else {
        "dou-studio-dev"
    }
}
const HANDOFF_PATH: &str = "/auth/oauth-response";
pub const HANDOFF_APP: &str = "studio";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Provider {
    Google,
    Apple,
}

impl Provider {
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "google" => Some(Self::Google),
            "apple" => Some(Self::Apple),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Apple => "apple",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Start {
    pub provider: Provider,
    pub started_at_ms: u64,
    pub nonce: String,
}

pub fn authorize_url(relay: &str, handoff_origin: &str, start: &Start) -> Option<Url> {
    let relay = Url::parse(relay).ok()?;
    let mut handoff = Url::parse(handoff_origin).ok()?;
    if !matches!(relay.scheme(), "https" | "http") || !matches!(handoff.scheme(), "https" | "http")
    {
        return None;
    }
    handoff.set_path(HANDOFF_PATH);
    handoff.set_query(None);
    handoff
        .query_pairs_mut()
        .append_pair("nonce", &start.nonce)
        .append_pair("provider", start.provider.as_str())
        .append_pair("app", HANDOFF_APP);
    let mut url = relay
        .join(&format!("/oauth/{}/authorize", start.provider.as_str()))
        .ok()?;
    url.query_pairs_mut()
        .append_pair("redirect", handoff.as_str());
    Some(url)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Deeplink {
    pub provider: Provider,
    pub code: String,
    pub nonce: Option<String>,
}

pub fn parse_deeplink(raw: &str) -> Option<Deeplink> {
    let url = Url::parse(raw).ok()?;
    if !SCHEMES.contains(&url.scheme()) {
        return None;
    }
    if !url.host_str()?.eq_ignore_ascii_case("oauth")
        || !url.username().is_empty()
        || url.password().is_some()
        || !matches!(url.path(), "" | "/")
    {
        return None;
    }
    let mut code = None;
    let mut provider = None;
    let mut nonce = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "code" if code.is_none() => code = Some(value.into_owned()),
            "provider" if provider.is_none() => provider = Provider::parse(&value),
            "nonce" if nonce.is_none() => nonce = Some(value.into_owned()),
            _ => {}
        }
    }
    let code = code.filter(|code| !code.is_empty())?;
    Some(Deeplink {
        provider: provider?,
        code,
        nonce: nonce.filter(|nonce| !nonce.is_empty()),
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rejection {
    NoStart,
    Used,
    Expired,
    ProviderMismatch,
    NonceMissing,
    NonceMismatch,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Accepted {
    pub provider: Provider,
    pub code: String,
}

pub fn judge(start: Option<&Start>, link: &Deeplink, now_ms: u64) -> Result<(), Rejection> {
    let start = start.ok_or(Rejection::NoStart)?;
    if start.provider != link.provider {
        return Err(Rejection::ProviderMismatch);
    }
    match &link.nonce {
        None => return Err(Rejection::NonceMissing),
        Some(nonce) if *nonce != start.nonce => return Err(Rejection::NonceMismatch),
        Some(_) => {}
    }
    if now_ms < start.started_at_ms || now_ms - start.started_at_ms >= START_TTL_MS {
        return Err(Rejection::Expired);
    }
    Ok(())
}

impl Rejection {
    pub fn reaches_the_page(self) -> bool {
        matches!(self, Self::NoStart | Self::Expired)
    }
}

const RETIRED_NONCES: usize = 8;

#[derive(Default)]
struct Slot {
    start: Option<Start>,
    retired: VecDeque<String>,
}

impl Slot {
    fn retire(&mut self, start: Option<Start>) {
        let Some(start) = start else { return };
        if self.retired.len() == RETIRED_NONCES {
            self.retired.pop_front();
        }
        self.retired.push_back(start.nonce);
    }

    fn issued(&self, nonce: Option<&String>) -> bool {
        nonce.is_some_and(|nonce| self.retired.contains(nonce))
    }
}

#[derive(Default)]
pub struct Pending(Mutex<Slot>);

impl Pending {
    fn slot(&self) -> MutexGuard<'_, Slot> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn begin(&self, start: Start) {
        let mut slot = self.slot();
        let replaced = slot.start.replace(start);
        slot.retire(replaced);
    }

    pub fn accept(&self, link: &Deeplink, now_ms: u64) -> Result<Accepted, Rejection> {
        let mut slot = self.slot();
        let verdict = match judge(slot.start.as_ref(), link, now_ms) {
            Err(Rejection::NoStart) if link.nonce.is_none() => Err(Rejection::NonceMissing),
            Err(Rejection::NoStart) if slot.issued(link.nonce.as_ref()) => Err(Rejection::Used),
            verdict => verdict,
        };
        if matches!(verdict, Ok(()) | Err(Rejection::Expired)) {
            let spent = slot.start.take();
            slot.retire(spent);
        }
        verdict?;
        Ok(Accepted {
            provider: link.provider,
            code: link.code.clone(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_electron_schemes_are_not_taken() {
        assert!(parse_deeplink("chatic://oauth?provider=google&code=c&nonce=n").is_none());
        assert!(parse_deeplink("chatic-dev://oauth?provider=google&code=c&nonce=n").is_none());
    }

    #[test]
    fn only_prod_owns_the_dou_studio_scheme() {
        assert_eq!(scheme_for("prod"), "dou-studio");
        assert_eq!(scheme_for("dev"), "dou-studio-dev");
        assert_eq!(scheme_for("local"), "dou-studio-dev");
    }

    fn start() -> Start {
        Start {
            provider: Provider::Google,
            started_at_ms: 1_000,
            nonce: "abc123".into(),
        }
    }

    fn link(provider: Provider, nonce: Option<&str>) -> Deeplink {
        Deeplink {
            provider,
            code: "the-code".into(),
            nonce: nonce.map(str::to_string),
        }
    }

    #[test]
    fn the_authorize_address_goes_to_the_relay_and_returns_to_the_handoff_page() {
        let url = authorize_url(
            "https://oauth2.eureka.codes",
            "https://desktop.dou.chatic.io",
            &start(),
        )
        .unwrap();
        assert_eq!(
            url.origin().ascii_serialization(),
            "https://oauth2.eureka.codes"
        );
        assert_eq!(url.path(), "/oauth/google/authorize");
        let redirect = url
            .query_pairs()
            .find(|(key, _)| key == "redirect")
            .unwrap()
            .1
            .into_owned();
        let back = Url::parse(&redirect).unwrap();
        assert_eq!(
            back.origin().ascii_serialization(),
            "https://desktop.dou.chatic.io"
        );
        assert_eq!(back.path(), "/auth/oauth-response");
        let pairs: Vec<_> = back
            .query_pairs()
            .map(|(k, v)| (k.into_owned(), v.into_owned()))
            .collect();
        assert_eq!(
            pairs,
            [
                ("nonce".into(), "abc123".into()),
                ("provider".into(), "google".into()),
                ("app".into(), "studio".into())
            ]
        );
    }

    #[test]
    fn an_address_that_is_not_http_is_refused() {
        assert!(authorize_url("javascript:1", "https://h.test", &start()).is_none());
        assert!(authorize_url("https://r.test", "file:///x", &start()).is_none());
        assert!(authorize_url("nope", "https://h.test", &start()).is_none());
    }

    #[test]
    fn a_deeplink_of_either_scheme_parses() {
        let expected = link(Provider::Apple, Some("n1"));
        for scheme in ["dou-studio", "dou-studio-dev"] {
            let raw = format!("{scheme}://oauth?provider=apple&code=the-code&nonce=n1");
            assert_eq!(parse_deeplink(&raw), Some(expected.clone()), "{raw}");
        }
        assert_eq!(
            parse_deeplink("dou-studio://oauth/?provider=google&code=c"),
            Some(Deeplink {
                provider: Provider::Google,
                code: "c".into(),
                nonce: None
            })
        );
    }

    #[test]
    fn anything_else_does_not_parse() {
        for raw in [
            "https://oauth?provider=google&code=c",
            "dou-studio://open?provider=google&code=c",
            "dou-studio://oauth/x?provider=google&code=c",
            "dou-studio://user@oauth?provider=google&code=c",
            "dou-studio://oauth?provider=google",
            "dou-studio://oauth?provider=google&code=",
            "dou-studio://oauth?provider=kakao&code=c",
            "dou-studio://oauth?code=c",
            "not a url",
        ] {
            assert_eq!(parse_deeplink(raw), None, "{raw}");
        }
    }

    #[test]
    fn a_repeated_query_key_does_not_override_the_first() {
        let parsed =
            parse_deeplink("dou-studio://oauth?provider=google&code=a&code=b&nonce=x&nonce=y")
                .unwrap();
        assert_eq!(
            (parsed.code.as_str(), parsed.nonce.as_deref()),
            ("a", Some("x"))
        );
    }

    #[test]
    fn the_verdict_table() {
        let s = start();
        let ok = link(Provider::Google, Some("abc123"));
        assert_eq!(judge(Some(&s), &ok, 1_000 + START_TTL_MS - 1), Ok(()));
        assert_eq!(judge(None, &ok, 1_000), Err(Rejection::NoStart));
        assert_eq!(
            judge(Some(&s), &ok, 1_000 + START_TTL_MS),
            Err(Rejection::Expired)
        );
        assert_eq!(judge(Some(&s), &ok, 999), Err(Rejection::Expired));
        assert_eq!(
            judge(Some(&s), &link(Provider::Apple, Some("abc123")), 2_000),
            Err(Rejection::ProviderMismatch)
        );
        assert_eq!(
            judge(Some(&s), &link(Provider::Google, None), 2_000),
            Err(Rejection::NonceMissing)
        );
        assert_eq!(
            judge(Some(&s), &link(Provider::Google, Some("other")), 2_000),
            Err(Rejection::NonceMismatch)
        );
    }

    #[test]
    fn a_matching_link_is_accepted_once() {
        let pending = Pending::default();
        pending.begin(start());
        let ok = link(Provider::Google, Some("abc123"));
        assert_eq!(
            pending.accept(&ok, 2_000),
            Ok(Accepted {
                provider: Provider::Google,
                code: "the-code".into()
            })
        );
        assert_eq!(pending.accept(&ok, 2_000), Err(Rejection::Used));
    }

    #[test]
    fn a_link_that_does_not_match_leaves_the_start_for_the_real_one() {
        let pending = Pending::default();
        pending.begin(start());
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("wrong")), 2_000),
            Err(Rejection::NonceMismatch)
        );
        assert_eq!(
            pending.accept(&link(Provider::Apple, Some("abc123")), 2_000),
            Err(Rejection::ProviderMismatch)
        );
        assert!(
            pending
                .accept(&link(Provider::Google, Some("abc123")), 2_000)
                .is_ok()
        );
    }

    #[test]
    fn an_expired_start_is_dropped() {
        let pending = Pending::default();
        pending.begin(start());
        let ok = link(Provider::Google, Some("abc123"));
        assert_eq!(
            pending.accept(&ok, 1_000 + START_TTL_MS),
            Err(Rejection::Expired)
        );
        assert_eq!(pending.accept(&ok, 2_000), Err(Rejection::Used));
    }

    #[test]
    fn an_expired_start_does_not_answer_for_another_nonce() {
        let pending = Pending::default();
        pending.begin(start());
        let later = 1_000 + START_TTL_MS;
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("other")), later),
            Err(Rejection::NonceMismatch)
        );
        assert_eq!(
            pending.accept(&link(Provider::Apple, Some("other")), later),
            Err(Rejection::ProviderMismatch)
        );
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("abc123")), later),
            Err(Rejection::Expired)
        );
    }

    #[test]
    fn a_link_with_no_start_behind_it_is_no_start() {
        let pending = Pending::default();
        let ok = link(Provider::Google, Some("abc123"));
        assert_eq!(pending.accept(&ok, 2_000), Err(Rejection::NoStart));
        pending.begin(start());
        assert!(pending.accept(&ok, 2_000).is_ok());
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("never-issued")), 2_000),
            Err(Rejection::NoStart)
        );
    }

    #[test]
    fn a_link_with_no_nonce_stays_quiet_even_with_no_start() {
        let pending = Pending::default();
        assert_eq!(
            pending.accept(&link(Provider::Google, None), 2_000),
            Err(Rejection::NonceMissing)
        );
    }

    #[test]
    fn a_link_from_a_replaced_start_is_used_after_the_newer_one_finished() {
        let pending = Pending::default();
        pending.begin(start());
        pending.begin(Start {
            nonce: "second".into(),
            ..start()
        });
        assert!(
            pending
                .accept(&link(Provider::Google, Some("second")), 2_000)
                .is_ok()
        );
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("abc123")), 3_000),
            Err(Rejection::Used)
        );
    }

    #[test]
    fn only_the_last_few_nonces_are_remembered() {
        let pending = Pending::default();
        for n in 0..=RETIRED_NONCES {
            pending.begin(Start {
                nonce: format!("n{n}"),
                ..start()
            });
        }
        let last = format!("n{RETIRED_NONCES}");
        assert!(
            pending
                .accept(&link(Provider::Google, Some(&last)), 2_000)
                .is_ok()
        );
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("n0")), 2_000),
            Err(Rejection::NoStart)
        );
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("n2")), 2_000),
            Err(Rejection::Used)
        );
    }

    #[test]
    fn a_spent_nonce_against_a_newer_start_is_a_mismatch() {
        let pending = Pending::default();
        pending.begin(start());
        let first = link(Provider::Google, Some("abc123"));
        assert!(pending.accept(&first, 2_000).is_ok());
        pending.begin(Start {
            nonce: "second".into(),
            ..start()
        });
        assert_eq!(pending.accept(&first, 3_000), Err(Rejection::NonceMismatch));
        assert!(
            pending
                .accept(&link(Provider::Google, Some("second")), 3_000)
                .is_ok()
        );
    }

    #[test]
    fn only_a_start_that_is_gone_reaches_the_page() {
        assert!(Rejection::NoStart.reaches_the_page());
        assert!(Rejection::Expired.reaches_the_page());
        for silent in [
            Rejection::Used,
            Rejection::ProviderMismatch,
            Rejection::NonceMissing,
            Rejection::NonceMismatch,
        ] {
            assert!(!silent.reaches_the_page(), "{silent:?}");
        }
    }

    #[test]
    fn a_new_start_replaces_the_old_one() {
        let pending = Pending::default();
        pending.begin(start());
        pending.begin(Start {
            nonce: "second".into(),
            ..start()
        });
        assert_eq!(
            pending.accept(&link(Provider::Google, Some("abc123")), 2_000),
            Err(Rejection::NonceMismatch)
        );
    }
}
