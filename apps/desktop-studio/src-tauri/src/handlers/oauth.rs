use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use ::oauth::{Pending, Provider, Rejection, Start, authorize_url, parse_deeplink};
use bridge_host::BridgeHost;
use serde_json::{Value, json};
use tauri::AppHandle;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

use super::Context;
use crate::bridge::{push_event, push_failure};
use crate::profile_host::ProfileHost;

const DEFAULT_RELAY: &str = "https://oauth2.eureka.codes";
const PROD_HANDOFF: &str = "https://desktop.dou.chatic.io";
const DEV_HANDOFF: &str = "https://desktop.dou-dev.chatic.io";
const OFFER_WAIT: Duration = Duration::from_secs(2);

pub struct Endpoints {
    pub relay: String,
    pub handoff: String,
}

pub fn endpoints(stage: &str) -> Endpoints {
    Endpoints {
        relay: option_env!("DOU_SOCIAL_OAUTH_ENDPOINT")
            .unwrap_or(DEFAULT_RELAY)
            .to_string(),
        handoff: option_env!("DOU_HANDOFF_URL")
            .unwrap_or(if stage == "prod" {
                PROD_HANDOFF
            } else {
                DEV_HANDOFF
            })
            .to_string(),
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as u64)
}

fn platform(os: &str) -> &'static str {
    match os {
        "macos" => "macos",
        "windows" => "windows",
        _ => "web",
    }
}

pub fn failure(code: &str, message: &str) -> Value {
    json!({
        "type": "OnOAuthLogin",
        "success": false,
        "error": { "code": code, "message": message },
    })
}

pub fn login_event(accepted: &::oauth::Accepted, os: &str) -> Value {
    json!({
        "result": {
            "platform": platform(os),
            "provider": accepted.provider.as_str(),
            "code": accepted.code,
        }
    })
}

pub fn other_stage(profile_stage: &str, build_stage: &str) -> Option<Value> {
    (profile_stage != build_stage).then(|| {
        failure(
            "OTHER_STAGE",
            &format!(
                "This is a {profile_stage} profile in a {build_stage} Studio: a social sign-in returns only to {build_stage} profiles. Sign in with a phone number instead."
            ),
        )
    })
}

pub fn begin(
    pending: &Pending,
    endpoints: &Endpoints,
    message: &Value,
    nonce: String,
    now_ms: u64,
) -> Result<url::Url, Value> {
    let Some(provider) = message["data"]["provider"]
        .as_str()
        .and_then(Provider::parse)
    else {
        return Err(failure("INVALID", "A supported provider is required."));
    };
    let start = Start {
        provider,
        started_at_ms: now_ms,
        nonce,
    };
    let Some(url) = authorize_url(&endpoints.relay, &endpoints.handoff, &start) else {
        return Err(failure("INVALID", "The sign-in address is not usable."));
    };
    pending.begin(start);
    Ok(url)
}

#[derive(Debug, PartialEq)]
pub enum Received {
    SignedIn(Value),
    Refused {
        code: &'static str,
        message: &'static str,
    },
}

pub fn refusal(reason: Rejection) -> Option<Received> {
    if !reason.reaches_the_page() {
        return None;
    }
    let (code, message) = if reason == Rejection::Expired {
        (
            "EXPIRED",
            "The sign-in took longer than ten minutes. Start it again.",
        )
    } else {
        (
            "NOT_STARTED",
            "This app has no sign-in waiting for that link, for example after a restart. Start it again.",
        )
    };
    Some(Received::Refused { code, message })
}

#[derive(Debug, PartialEq)]
pub enum Taken {
    Here(Received),
    Quiet,
    Elsewhere(Option<Received>),
}

pub fn offered_elsewhere(reason: Rejection) -> bool {
    matches!(
        reason,
        Rejection::NoStart | Rejection::ProviderMismatch | Rejection::NonceMismatch
    )
}

pub fn take(pending: &Pending, raw: &str, os: &str, now_ms: u64) -> Taken {
    let Some(link) = parse_deeplink(raw) else {
        return Taken::Quiet;
    };
    match pending.accept(&link, now_ms) {
        Ok(accepted) => Taken::Here(Received::SignedIn(login_event(&accepted, os))),
        Err(reason) => {
            crate::logs::shell(&format!("sign-in link refused: {reason:?}"));
            if offered_elsewhere(reason) {
                Taken::Elsewhere(refusal(reason))
            } else {
                refusal(reason).map_or(Taken::Quiet, Taken::Here)
            }
        }
    }
}

pub fn claims(taken: &Taken) -> bool {
    !matches!(taken, Taken::Elsewhere(_))
}

pub fn first_taker(roots: &[PathBuf], mut ask: impl FnMut(&Path) -> bool) -> Option<&Path> {
    roots.iter().map(PathBuf::as_path).find(|root| ask(root))
}

fn deliver(host: &std::sync::Arc<ProfileHost>, received: Received) {
    match received {
        Received::SignedIn(data) => push_event(host, "OnOAuthLogin", data),
        Received::Refused { code, message } => push_failure(host, "OnOAuthLogin", code, message),
    }
    crate::shell_ui::show_profile(host);
}

fn ask_profile(root: &Path, raw: &str) -> bool {
    let paths = crate::profile::Paths::new(root);
    match crate::shell_client::call_within(
        &paths,
        "sign_in_link",
        json!({ "url": raw }),
        OFFER_WAIT,
    ) {
        Ok(reply) => reply["accepted"].as_bool().unwrap_or(false),
        Err(_) => false,
    }
}

fn offer_to_other_profiles(
    app: &AppHandle,
    raw: String,
    fallback: Option<(std::sync::Arc<ProfileHost>, Received)>,
) {
    let app = app.clone();
    std::thread::spawn(move || {
        let roots = crate::studio::profiles::other_roots(&app);
        match first_taker(&roots, |root| ask_profile(root, &raw)) {
            Some(root) => crate::logs::shell(&format!(
                "sign-in link handed to the profile at {}",
                root.display()
            )),
            None => {
                if let Some((host, received)) = fallback {
                    deliver(&host, received);
                }
            }
        }
    });
}

pub enum Owner<H> {
    Hosted(H, Received),
    Quiet,
    Nobody(Option<(H, Received)>),
}

pub fn owner_among<H>(hosts: Vec<(H, &Pending)>, raw: &str, os: &str, now_ms: u64) -> Owner<H> {
    let mut fallback = None;
    for (host, pending) in hosts {
        match take(pending, raw, os, now_ms) {
            Taken::Here(received) => return Owner::Hosted(host, received),
            Taken::Quiet => return Owner::Quiet,
            Taken::Elsewhere(refused) => {
                if fallback.is_none() {
                    fallback = refused.map(|received| (host, received));
                }
            }
        }
    }
    Owner::Nobody(fallback)
}

fn hosted_first(app: &AppHandle) -> Vec<std::sync::Arc<ProfileHost>> {
    let mut hosts = crate::profile_host::all(app);
    if let Some(selected) = crate::profile_host::focused(app) {
        hosts.sort_by_key(|host| !std::sync::Arc::ptr_eq(host, &selected));
    }
    hosts
}

pub fn take_links(app: &AppHandle, urls: impl IntoIterator<Item = url::Url>) {
    let hosts = hosted_first(app);
    let pendings: Vec<_> = hosts
        .iter()
        .filter_map(|host| host.get::<Pending>().map(|pending| (host, pending)))
        .collect();
    for url in urls {
        let candidates = pendings
            .iter()
            .map(|(host, pending)| (std::sync::Arc::clone(host), pending.as_ref()))
            .collect();
        match owner_among(candidates, url.as_str(), std::env::consts::OS, now_ms()) {
            Owner::Hosted(host, received) => deliver(&host, received),
            Owner::Quiet => {}
            Owner::Nobody(fallback) => offer_to_other_profiles(app, url.to_string(), fallback),
        }
    }
}

pub fn take_offered(host: &std::sync::Arc<ProfileHost>, raw: &str) -> bool {
    let Some(pending) = host.get::<Pending>() else {
        return false;
    };
    let taken = take(&pending, raw, std::env::consts::OS, now_ms());
    let claimed = claims(&taken);
    if let Taken::Here(received) = taken {
        deliver(host, received);
    }
    claimed
}

fn schemes_in(deep_link: &Value) -> Vec<String> {
    let desktop = &deep_link["desktop"];
    let protocols: Vec<&Value> = match desktop.as_array() {
        Some(list) => list.iter().collect(),
        None => vec![desktop],
    };
    protocols
        .into_iter()
        .filter_map(|protocol| protocol["schemes"].as_array())
        .flatten()
        .filter_map(|scheme| scheme.as_str().map(str::to_string))
        .collect()
}

pub fn listen(app: &AppHandle) {
    let stage = crate::bridge::build_stage();
    let wanted = ::oauth::scheme_for(stage);
    let registered = app
        .config()
        .plugins
        .0
        .get("deep-link")
        .map(schemes_in)
        .unwrap_or_default();
    if !registered.iter().any(|scheme| scheme == wanted) {
        crate::logs::shell(&format!(
            "this build registers {registered:?}, but a sign-in on the {stage} stage returns to {wanted}://, so it cannot complete"
        ));
    }
    #[cfg(any(windows, target_os = "linux"))]
    let _ = app.deep_link().register_all();
    let handle = app.clone();
    app.deep_link()
        .on_open_url(move |event| take_links(&handle, event.urls()));
    if let Ok(Some(urls)) = app.deep_link().get_current() {
        take_links(app, urls);
    }
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    let pending = std::sync::Arc::new(Pending::default());
    if let Some(profile) = context.host.upgrade() {
        profile.put(std::sync::Arc::clone(&pending));
    }
    let app = context.app.clone();
    let endpoints = endpoints(&context.stage);
    let refusal = other_stage(&context.stage, crate::bridge::build_stage());
    host.register(
        "OAuthLogin",
        std::sync::Arc::new(move |message| {
            let app = app.clone();
            if let Some(reply) = refusal.clone() {
                return Box::pin(async move { Ok(Some(reply)) });
            }
            let outcome = begin(
                &pending,
                &endpoints,
                &message,
                uuid::Uuid::new_v4().simple().to_string(),
                now_ms(),
            );
            let reply = match outcome {
                Ok(url) => match app.opener().open_url(url.as_str(), None::<&str>) {
                    Ok(()) => None,
                    Err(error) => Some(failure("OPEN_FAILED", &error.to_string())),
                },
                Err(reply) => Some(reply),
            };
            Box::pin(async move { Ok(reply) })
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_profile_of_the_other_stage_is_sent_to_the_phone_sign_in() {
        assert_eq!(other_stage("prod", "prod"), None);
        let refused = other_stage("dev", "prod").expect("refused");
        assert_eq!(refused["error"]["code"], "OTHER_STAGE");
        assert!(
            refused["error"]["message"]
                .as_str()
                .is_some_and(|text| text.contains("phone number"))
        );
    }

    fn receive(pending: &Pending, raw: &str, os: &str, now_ms: u64) -> Option<Received> {
        match take(pending, raw, os, now_ms) {
            Taken::Here(received) => Some(received),
            Taken::Quiet => None,
            Taken::Elsewhere(fallback) => fallback,
        }
    }

    #[test]
    fn each_config_registers_the_scheme_of_its_stage() {
        let config = |text: &str| serde_json::from_str::<Value>(text).expect("config");
        let base = config(include_str!("../../tauri.conf.json"));
        let prod = config(include_str!("../../tauri.prod.conf.json"));
        assert_eq!(
            schemes_in(&base["plugins"]["deep-link"]),
            [::oauth::scheme_for("dev")]
        );
        assert_eq!(
            schemes_in(&prod["plugins"]["deep-link"]),
            [::oauth::scheme_for("prod")]
        );
    }

    #[test]
    fn a_list_of_desktop_protocols_is_read_too() {
        let plugin = json!({ "desktop": [{ "schemes": ["a"] }, { "schemes": ["b"] }] });
        assert_eq!(schemes_in(&plugin), ["a", "b"]);
        assert!(schemes_in(&json!({})).is_empty());
    }

    fn endpoints() -> Endpoints {
        Endpoints {
            relay: "https://oauth2.eureka.codes".into(),
            handoff: "https://desktop.dou.chatic.io".into(),
        }
    }

    fn started(provider: &str) -> (Pending, url::Url) {
        let pending = Pending::default();
        let url = begin(
            &pending,
            &endpoints(),
            &json!({ "data": { "provider": provider } }),
            "n0nce".into(),
            1_000,
        )
        .unwrap();
        (pending, url)
    }

    fn started_with(provider: &str, nonce: &str) -> Pending {
        let pending = Pending::default();
        begin(
            &pending,
            &endpoints(),
            &json!({ "data": { "provider": provider } }),
            nonce.into(),
            1_000,
        )
        .unwrap();
        pending
    }

    fn owner_of(hosts: &[(&'static str, &Pending)], raw: &str) -> Option<&'static str> {
        match owner_among(hosts.to_vec(), raw, "macos", 2_000) {
            Owner::Hosted(name, _) => Some(name),
            Owner::Quiet => None,
            Owner::Nobody(_) => None,
        }
    }

    #[test]
    fn a_link_goes_to_the_hosted_profile_whose_sign_in_it_is() {
        let first = started_with("google", "aaa");
        let second = started_with("apple", "bbb");
        let hosts = [("first", &first), ("second", &second)];
        assert_eq!(
            owner_of(
                &hosts,
                "dou-studio-dev://oauth?provider=apple&code=c&nonce=bbb"
            ),
            Some("second")
        );
        assert_eq!(
            owner_of(
                &hosts,
                "dou-studio-dev://oauth?provider=google&code=c&nonce=aaa"
            ),
            Some("first")
        );
    }

    #[test]
    fn a_link_no_hosted_profile_started_is_offered_on_with_the_refusal_to_show() {
        let first = started_with("google", "aaa");
        let idle = Pending::default();
        let hosts = vec![("first", &first), ("idle", &idle)];
        match owner_among(
            hosts,
            "dou-studio-dev://oauth?provider=google&code=c&nonce=zzz",
            "macos",
            2_000,
        ) {
            Owner::Nobody(Some((name, Received::Refused { code, .. }))) => {
                assert_eq!(name, "idle");
                assert_eq!(code, "NOT_STARTED");
            }
            _ => panic!("no hosted profile owns the link"),
        }
        assert!(matches!(
            owner_among(vec![("first", &first)], "not a link", "macos", 2_000),
            Owner::Quiet
        ));
    }

    #[test]
    fn the_prod_start_opens_the_prod_relay_and_hand_off() {
        let (_, url) = started("google");
        assert_eq!(
            url.origin().ascii_serialization(),
            "https://oauth2.eureka.codes"
        );
        assert_eq!(url.path(), "/oauth/google/authorize");
        let redirect = url.query_pairs().find(|(k, _)| k == "redirect").unwrap().1;
        assert_eq!(
            redirect,
            "https://desktop.dou.chatic.io/auth/oauth-response?nonce=n0nce&provider=google&app=studio"
        );
    }

    #[test]
    fn the_stage_picks_the_hand_off_host() {
        assert_eq!(endpoints_for("prod"), PROD_HANDOFF);
        assert_eq!(endpoints_for("dev"), DEV_HANDOFF);
    }

    fn endpoints_for(stage: &str) -> String {
        super::endpoints(stage).handoff
    }

    fn refused_code(received: Option<Received>) -> Option<&'static str> {
        match received {
            Some(Received::Refused { code, .. }) => Some(code),
            _ => None,
        }
    }

    #[test]
    fn an_unknown_provider_is_refused_and_starts_nothing() {
        let pending = Pending::default();
        for message in [
            json!({ "data": { "provider": "kakao" } }),
            json!({ "data": {} }),
        ] {
            let reply = begin(&pending, &endpoints(), &message, "n".into(), 1).unwrap_err();
            assert_eq!(reply["success"], false);
            assert_eq!(reply["error"]["code"], "INVALID");
        }
        assert_eq!(
            refused_code(receive(
                &pending,
                "dou-studio://oauth?provider=google&code=c&nonce=n",
                "macos",
                2
            )),
            Some("NOT_STARTED")
        );
    }

    #[test]
    fn a_matching_deeplink_answers_the_code_once_and_a_repeat_stays_quiet() {
        let (pending, _) = started("google");
        let link = "dou-studio://oauth?provider=google&code=the-code&nonce=n0nce";
        let event = receive(&pending, link, "macos", 2_000).unwrap();
        assert_eq!(
            event,
            Received::SignedIn(json!({
                "result": { "platform": "macos", "provider": "google", "code": "the-code" }
            }))
        );
        assert_eq!(receive(&pending, link, "macos", 2_000), None);
    }

    #[test]
    fn a_stray_deeplink_says_nothing_and_leaves_the_sign_in_running() {
        for link in [
            "dou-studio://oauth?provider=apple&code=c&nonce=n0nce",
            "dou-studio://oauth?provider=google&code=c",
            "dou-studio://oauth?provider=google&code=c&nonce=other",
        ] {
            let (pending, _) = started("google");
            assert_eq!(receive(&pending, link, "macos", 2_000), None, "{link}");
            let real = "dou-studio://oauth?provider=google&code=c&nonce=n0nce";
            assert!(
                matches!(
                    receive(&pending, real, "macos", 2_000),
                    Some(Received::SignedIn(_))
                ),
                "{link}"
            );
        }
    }

    #[test]
    fn an_address_that_is_not_a_sign_in_link_is_ignored() {
        for link in [
            "dou-studio://oauth?provider=google&nonce=n0nce",
            "dou-studio://open?provider=google&code=c&nonce=n0nce",
            "https://evil.test/?provider=google&code=c&nonce=n0nce",
        ] {
            assert_eq!(receive(&Pending::default(), link, "macos", 2_000), None);
            let (pending, _) = started("google");
            assert_eq!(receive(&pending, link, "macos", 2_000), None, "{link}");
        }
    }

    #[test]
    fn a_deeplink_after_ten_minutes_tells_the_page_once() {
        let link = "dou-studio-dev://oauth?provider=google&code=c&nonce=n0nce";
        let (pending, _) = started("google");
        assert_eq!(
            refused_code(receive(&pending, link, "macos", 1_000 + 10 * 60 * 1000)),
            Some("EXPIRED")
        );
        assert_eq!(
            receive(&pending, link, "macos", 1_000 + 10 * 60 * 1000),
            None
        );
    }

    #[test]
    fn a_deeplink_after_a_restart_tells_the_page() {
        let link = "dou-studio-dev://oauth?provider=google&code=c&nonce=n0nce";
        assert_eq!(
            refused_code(receive(&Pending::default(), link, "macos", 2_000)),
            Some("NOT_STARTED")
        );
        assert_eq!(
            receive(
                &Pending::default(),
                "dou-studio-dev://oauth?provider=google&code=c",
                "macos",
                2_000
            ),
            None
        );
    }

    #[test]
    fn only_a_start_that_is_gone_has_a_page_error() {
        assert!(matches!(
            refusal(Rejection::Expired),
            Some(Received::Refused {
                code: "EXPIRED",
                ..
            })
        ));
        assert!(matches!(
            refusal(Rejection::NoStart),
            Some(Received::Refused {
                code: "NOT_STARTED",
                ..
            })
        ));
        for silent in [
            Rejection::Used,
            Rejection::ProviderMismatch,
            Rejection::NonceMissing,
            Rejection::NonceMismatch,
        ] {
            assert_eq!(refusal(silent), None, "{silent:?}");
        }
    }

    #[test]
    fn a_link_with_no_start_here_goes_to_the_other_profiles_first() {
        let link = "dou-studio://oauth?provider=google&code=c&nonce=n0nce";
        match take(&Pending::default(), link, "macos", 2_000) {
            Taken::Elsewhere(Some(Received::Refused { code, .. })) => {
                assert_eq!(code, "NOT_STARTED")
            }
            other => panic!("{other:?}"),
        }
        for stray in [
            "dou-studio://oauth?provider=apple&code=c&nonce=n0nce",
            "dou-studio://oauth?provider=google&code=c&nonce=other",
        ] {
            let (pending, _) = started("google");
            assert_eq!(
                take(&pending, stray, "macos", 2_000),
                Taken::Elsewhere(None),
                "{stray}"
            );
        }
    }

    #[test]
    fn only_a_link_of_no_start_or_another_start_is_offered_elsewhere() {
        for reason in [
            Rejection::NoStart,
            Rejection::ProviderMismatch,
            Rejection::NonceMismatch,
        ] {
            assert!(offered_elsewhere(reason), "{reason:?}");
        }
        for reason in [Rejection::Used, Rejection::Expired, Rejection::NonceMissing] {
            assert!(!offered_elsewhere(reason), "{reason:?}");
        }
    }

    #[test]
    fn an_offered_link_is_claimed_by_the_profile_that_started_it_and_never_passed_on() {
        let link = "dou-studio://oauth?provider=google&code=c&nonce=n0nce";
        let elsewhere = take(&Pending::default(), link, "macos", 2_000);
        assert!(!claims(&elsewhere));
        let (pending, _) = started("google");
        let here = take(&pending, link, "macos", 2_000);
        assert!(matches!(here, Taken::Here(Received::SignedIn(_))));
        assert!(claims(&here));
        let again = take(&pending, link, "macos", 2_000);
        assert_eq!(again, Taken::Quiet);
        assert!(claims(&again));
        let (late, _) = started("google");
        let expired = take(&late, link, "macos", 1_000 + 10 * 60 * 1000);
        assert!(matches!(
            expired,
            Taken::Here(Received::Refused {
                code: "EXPIRED",
                ..
            })
        ));
        assert!(claims(&expired));
    }

    #[test]
    fn an_expired_start_here_passes_on_a_link_of_another_start() {
        let (stale, _) = started("google");
        let theirs = "dou-studio://oauth?provider=google&code=c&nonce=other";
        let taken = take(&stale, theirs, "macos", 1_000 + 10 * 60 * 1000);
        assert_eq!(taken, Taken::Elsewhere(None));
        assert!(!claims(&taken));
        let ours = "dou-studio://oauth?provider=google&code=c&nonce=n0nce";
        let expired = take(&stale, ours, "macos", 1_000 + 10 * 60 * 1000);
        assert!(matches!(
            expired,
            Taken::Here(Received::Refused {
                code: "EXPIRED",
                ..
            })
        ));
        assert!(claims(&expired));
    }

    #[test]
    fn the_first_profile_that_takes_the_link_stops_the_search() {
        let roots: Vec<PathBuf> = ["/p/prod", "/p/prod-2", "/p/prod-3"]
            .iter()
            .map(PathBuf::from)
            .collect();
        let mut asked = Vec::new();
        let taker = first_taker(&roots, |root| {
            asked.push(root.to_path_buf());
            root.ends_with("prod-2")
        });
        assert_eq!(taker, Some(Path::new("/p/prod-2")));
        assert_eq!(asked, roots[..2]);
        assert_eq!(first_taker(&roots, |_| false), None);
        assert_eq!(first_taker(&[], |_| true), None);
    }

    #[test]
    fn the_platform_is_one_the_web_knows() {
        assert_eq!(platform("macos"), "macos");
        assert_eq!(platform("windows"), "windows");
        assert_eq!(platform("linux"), "web");
    }
}
