use std::time::{SystemTime, UNIX_EPOCH};

use ::oauth::{Pending, Provider, Rejection, Start, authorize_url, parse_deeplink};
use bridge_host::BridgeHost;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

use super::Context;
use crate::bridge::{push_event, push_failure};

const DEFAULT_RELAY: &str = "https://oauth2.eureka.codes";
const PROD_HANDOFF: &str = "https://desktop.dou.chatic.io";
const DEV_HANDOFF: &str = "https://desktop.dou-dev.chatic.io";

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

pub fn receive(pending: &Pending, raw: &str, os: &str, now_ms: u64) -> Option<Received> {
    let link = parse_deeplink(raw)?;
    match pending.accept(&link, now_ms) {
        Ok(accepted) => Some(Received::SignedIn(login_event(&accepted, os))),
        Err(reason) => {
            crate::logs::shell(&format!("sign-in link refused: {reason:?}"));
            refusal(reason)
        }
    }
}

pub fn take_links(app: &AppHandle, urls: impl IntoIterator<Item = url::Url>) {
    let Some(pending) = app.try_state::<Pending>() else {
        return;
    };
    for url in urls {
        match receive(&pending, url.as_str(), std::env::consts::OS, now_ms()) {
            Some(Received::SignedIn(data)) => push_event(app, "OnOAuthLogin", data),
            Some(Received::Refused { code, message }) => {
                push_failure(app, "OnOAuthLogin", code, message)
            }
            None => continue,
        }
        crate::shell_ui::show_main(app);
    }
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
    context.app.manage(Pending::default());
    let app = context.app.clone();
    let endpoints = endpoints(&context.stage);
    host.register(
        "OAuthLogin",
        std::sync::Arc::new(move |message| {
            let app = app.clone();
            let outcome = begin(
                &app.state::<Pending>(),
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
            "https://desktop.dou.chatic.io/auth/oauth-response?nonce=n0nce&provider=google&app=tauri"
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
                "dou-tauri://oauth?provider=google&code=c&nonce=n",
                "macos",
                2
            )),
            Some("NOT_STARTED")
        );
    }

    #[test]
    fn a_matching_deeplink_answers_the_code_once_and_a_repeat_stays_quiet() {
        let (pending, _) = started("google");
        let link = "dou-tauri://oauth?provider=google&code=the-code&nonce=n0nce";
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
            "dou-tauri://oauth?provider=apple&code=c&nonce=n0nce",
            "dou-tauri://oauth?provider=google&code=c",
            "dou-tauri://oauth?provider=google&code=c&nonce=other",
        ] {
            let (pending, _) = started("google");
            assert_eq!(receive(&pending, link, "macos", 2_000), None, "{link}");
            let real = "dou-tauri://oauth?provider=google&code=c&nonce=n0nce";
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
            "dou-tauri://oauth?provider=google&nonce=n0nce",
            "dou-tauri://open?provider=google&code=c&nonce=n0nce",
            "https://evil.test/?provider=google&code=c&nonce=n0nce",
        ] {
            assert_eq!(receive(&Pending::default(), link, "macos", 2_000), None);
            let (pending, _) = started("google");
            assert_eq!(receive(&pending, link, "macos", 2_000), None, "{link}");
        }
    }

    #[test]
    fn a_deeplink_after_ten_minutes_tells_the_page_once() {
        let link = "dou-tauri-dev://oauth?provider=google&code=c&nonce=n0nce";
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
        let link = "dou-tauri-dev://oauth?provider=google&code=c&nonce=n0nce";
        assert_eq!(
            refused_code(receive(&Pending::default(), link, "macos", 2_000)),
            Some("NOT_STARTED")
        );
        assert_eq!(
            receive(
                &Pending::default(),
                "dou-tauri-dev://oauth?provider=google&code=c",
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
    fn the_platform_is_one_the_web_knows() {
        assert_eq!(platform("macos"), "macos");
        assert_eq!(platform("windows"), "windows");
        assert_eq!(platform("linux"), "web");
    }
}
