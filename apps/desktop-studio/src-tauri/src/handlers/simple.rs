#[cfg(any(windows, test))]
use base64::Engine as _;
use std::sync::Arc;

use bridge_host::BridgeHost;
use serde_json::{Value, json};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use url::Url;

use super::{Context, sync};

pub fn fcm_token(token: &str) -> Value {
    json!({ "type": "OnFetchFcmToken", "success": true, "data": { "token": token } })
}

const URL_MAX: usize = 2048;

pub fn web_url_of(message: &Value) -> Option<Url> {
    let text = message["data"]["url"]
        .as_str()
        .filter(|text| text.len() <= URL_MAX)?;
    let url = Url::parse(text).ok()?;
    matches!(url.scheme(), "http" | "https").then_some(url)
}

#[cfg(any(windows, test))]
pub fn png_from_data_url(data_url: &str) -> Option<Vec<u8>> {
    let body = data_url.strip_prefix("data:image/png;base64,")?;
    base64::engine::general_purpose::STANDARD.decode(body).ok()
}

#[cfg(windows)]
fn set_badge(app: &AppHandle, count: i64, overlay: Option<&str>) -> bool {
    let Some(window) = crate::window::main_window(app) else {
        return false;
    };
    let image = overlay
        .and_then(png_from_data_url)
        .and_then(|png| tauri::image::Image::from_bytes(&png).ok());
    window
        .set_overlay_icon(if count > 0 { image } else { None })
        .is_ok()
}

#[cfg(not(windows))]
fn set_badge(app: &AppHandle, count: i64, _overlay: Option<&str>) -> bool {
    let Some(window) = crate::window::main_window(app) else {
        return false;
    };
    window
        .set_badge_count(if count > 0 { Some(count) } else { None })
        .is_ok()
}

pub fn badge_total(counts: impl IntoIterator<Item = i64>) -> i64 {
    counts
        .into_iter()
        .fold(0_i64, |total, count| total.saturating_add(count.max(0)))
}

fn hosted_badge_total(app: &AppHandle) -> i64 {
    badge_total(
        crate::profile_host::all(app)
            .iter()
            .filter_map(|host| host.get::<super::data::ShellData>())
            .map(|shell| shell.badge_count()),
    )
}

pub fn refresh_icon_badge(app: &AppHandle) {
    if !cfg!(windows) {
        set_badge(app, hosted_badge_total(app), None);
    }
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    let profile = context.host.clone();
    host.register(
        "FetchFcmToken",
        Arc::new(move |_| {
            let slot = profile
                .upgrade()
                .and_then(|host| host.get::<crate::fcm::TokenSlot>());
            Box::pin(async move {
                let token = match slot {
                    Some(slot) => slot.wait(crate::fcm::TOKEN_WAIT).await,
                    None => String::new(),
                };
                Ok(Some(fcm_token(&token)))
            })
        }),
    );

    let app = context.app.clone();
    let profile = context.host.clone();
    host.register(
        "SetBadgeCount",
        sync(move |message| {
            let count = message["data"]["count"].as_i64().unwrap_or(0);
            let shell = profile
                .upgrade()
                .and_then(|host| host.get::<super::data::ShellData>());
            let before = shell.as_ref().map(|shell| shell.badge_count());
            if let Some(shell) = &shell {
                shell.set_badge_count(count);
            }
            let overlay = message["data"]["overlayIconDataUrl"].as_str();
            let shown = if cfg!(windows) {
                count
            } else {
                hosted_badge_total(&app)
            };
            let ok = set_badge(&app, shown, overlay);
            if before != shell.map(|shell| shell.badge_count()) {
                crate::studio::switcher::emit(&app);
            }
            json!({ "type": "OnSetBadgeCount", "success": true, "data": { "success": ok } })
        }),
    );

    let app = context.app.clone();
    host.register(
        "OpenURL",
        sync(move |message| {
            let Some(url) = web_url_of(&message) else {
                return json!({
                    "type": "OnOpenURL",
                    "success": false,
                    "error": { "code": "INVALID", "message": "An http or https url is required." },
                });
            };
            match app.opener().open_url(url.as_str(), None::<&str>) {
                Ok(()) => json!({ "type": "OnOpenURL", "success": true, "data": {} }),
                Err(error) => json!({
                    "type": "OnOpenURL",
                    "success": false,
                    "error": { "code": "OPEN_FAILED", "message": error.to_string() },
                }),
            }
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shared_icon_badge_adds_up_every_profile_and_ignores_negative_counts() {
        assert_eq!(badge_total([]), 0);
        assert_eq!(badge_total([5, 1, 3]), 9);
        assert_eq!(badge_total([5, -2, 0]), 5);
        assert_eq!(badge_total([i64::MAX, 1]), i64::MAX);
    }

    #[test]
    fn the_fcm_token_reply_carries_the_token() {
        assert_eq!(fcm_token("t1")["data"]["token"], "t1");
        assert_eq!(fcm_token("")["type"], "OnFetchFcmToken");
    }

    #[test]
    fn only_http_and_https_urls_open() {
        let ok = |url: &str| web_url_of(&json!({ "data": { "url": url } })).is_some();
        assert!(ok("https://example.test/a"));
        assert!(ok("http://example.test/"));
        assert!(!ok("file:///etc/passwd"));
        assert!(!ok("javascript:alert(1)"));
        assert!(!ok("chatic://oauth?code=1"));
        assert!(!ok("not a url"));
        assert!(!ok(&format!(
            "https://example.test/{}",
            "a".repeat(URL_MAX)
        )));
        assert!(web_url_of(&json!({ "data": {} })).is_none());
    }

    #[test]
    fn a_png_data_url_decodes_and_anything_else_does_not() {
        assert_eq!(
            png_from_data_url("data:image/png;base64,aGk="),
            Some(b"hi".to_vec())
        );
        assert_eq!(png_from_data_url("data:image/svg+xml;base64,aGk="), None);
        assert_eq!(png_from_data_url("data:image/png;base64,***"), None);
    }
}
