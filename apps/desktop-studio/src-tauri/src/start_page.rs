//! The DoU window's local start page, `ui/start.html`.
//!
//! The window shows it while the engine holds no session: first "Connecting…" while the shell signs
//! this computer's device guest in (`guest_start.rs`), then "try again" only while that keeps failing.
//! It never asks for an account; an account is connected from the Studio Agent tab.

use serde_json::{Value, json};
use tauri::Webview;

use crate::guest_start::{GuestStart, Phase};
use crate::profile::Paths;
use crate::profile_host::{Host, Scoped, ViewAddress};
use crate::runtime_link::is_start_page;

pub struct StartPage {
    pub paths: Paths,
}

pub fn from_start_page(label: &str, url: Option<&url::Url>) -> Result<(), String> {
    if ViewAddress::parse(label).is_some_and(|address| address.is_main())
        && url.is_some_and(is_start_page)
    {
        Ok(())
    } else {
        Err("only the DoU window's start page may call this".to_string())
    }
}

/// What the page shows: connecting, or the failure with "try again".
pub fn start_view(
    engine: Option<&crate::sidecar::Status>,
    engine_up: bool,
    phase: &Phase,
) -> Value {
    if let Some(crate::sidecar::Status::Failed(message)) = engine
        && crate::sidecar::failure_reason(message).is_some()
        && !engine_up
    {
        return json!({ "kind": "no-server" });
    }
    match phase {
        _ if !engine_up => json!({ "kind": "engine-off" }),
        Phase::Failed(message) => json!({ "kind": "failed", "message": message }),
        Phase::GaveUp(message) => json!({ "kind": "gave-up", "message": message }),
        Phase::Idle | Phase::Trying => json!({ "kind": "connecting" }),
    }
}

fn lang_tag(lang: crate::locale::Lang) -> &'static str {
    match lang {
        crate::locale::Lang::Ko => "ko",
        crate::locale::Lang::En => "en",
    }
}

fn guard(webview: &Webview) -> Result<(), String> {
    let url = webview.url().ok();
    from_start_page(webview.label(), url.as_ref())
}

#[tauri::command]
pub fn start_state(
    host: Host,
    webview: Webview,
    page: Scoped<StartPage>,
    guest: Scoped<GuestStart>,
) -> Result<Value, String> {
    guard(&webview)?;
    // The session can arrive before this page finished loading; the page then leaves by itself.
    crate::runtime_link::leave_start_page_if_held(&host);
    let engine = crate::studio::engine_status(&host);
    let mut view = start_view(
        engine.as_ref(),
        crate::mcp_pipe::is_served(&page.paths),
        &guest.phase(),
    );
    view["stage"] = json!(page.paths.stage());
    view["lang"] = json!(lang_tag(crate::locale::current(host.app())));
    Ok(view)
}

#[tauri::command]
pub fn start_retry(
    webview: Webview,
    page: Scoped<StartPage>,
    guest: Scoped<GuestStart>,
) -> Result<(), String> {
    guard(&webview)?;
    guest.ensure(&page.paths);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_connects_and_offers_try_again_only_after_a_failure() {
        assert_eq!(start_view(None, true, &Phase::Idle)["kind"], "connecting");
        assert_eq!(start_view(None, true, &Phase::Trying)["kind"], "connecting");
        assert_eq!(
            start_view(None, true, &Phase::Failed("guest_failed: offline".into())),
            json!({ "kind": "failed", "message": "guest_failed: offline" })
        );
        assert_eq!(
            start_view(None, true, &Phase::GaveUp("unknown method".into()))["kind"],
            "gave-up"
        );
        assert_eq!(
            start_view(None, false, &Phase::Failed("x".into()))["kind"],
            "engine-off"
        );
    }

    #[test]
    fn an_engine_without_a_server_address_says_so_instead_of_starting() {
        use crate::sidecar::Status;
        let no_server = Status::Failed(format!("no_server: {}", crate::sidecar::NO_DEV_PRESET));
        assert_eq!(
            start_view(Some(&no_server), false, &Phase::Idle)["kind"],
            "no-server"
        );
        let other = Status::Failed("dou keeps stopping; see logs/node.log".into());
        assert_eq!(
            start_view(Some(&other), false, &Phase::Idle)["kind"],
            "engine-off"
        );
        assert_eq!(
            start_view(Some(&no_server), true, &Phase::Idle)["kind"],
            "connecting"
        );
    }

    #[test]
    fn only_the_main_window_on_its_local_start_page_may_call() {
        let page = crate::runtime_link::start_url().expect("url");
        assert!(from_start_page("main:prod", Some(&page)).is_ok());
        assert!(from_start_page("studio", Some(&page)).is_err());
        let web = url::Url::parse("https://dou.chatic.io/start.html").expect("url");
        assert!(from_start_page("main:prod", Some(&web)).is_err());
        assert!(from_start_page("main:prod", None).is_err());
    }
}
