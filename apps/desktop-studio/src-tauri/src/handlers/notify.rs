use bridge_host::BridgeHost;
use serde_json::{Map, Value, json};
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use super::{Context, sync};
use crate::fcm::{BODY_MAX, TITLE_MAX, clip};
use crate::profile_host::{ProfileHost, ProfileId};

pub const PROFILE_EXTRA: &str = "profile";
const PROFILE_SEPARATOR: &str = " · ";

pub fn titled(title: &str, profile: Option<&str>) -> String {
    let Some(name) = profile else {
        return title.to_string();
    };
    let tail = format!("{PROFILE_SEPARATOR}{name}");
    let room = TITLE_MAX.saturating_sub(tail.chars().count());
    format!("{}{tail}", clip(title, room).trim_end())
}

pub fn present(host: &ProfileHost, title: &str, body: &str, path: Option<&str>) -> bool {
    if title.trim().is_empty() {
        return false;
    }
    if crate::studio::switcher::count_hidden(host) {
        return false;
    }
    let profile = crate::studio::profiles::notification_name(host.app(), host.paths.root());
    let mut builder = host
        .app()
        .notification()
        .builder()
        .title(titled(title, profile.as_deref()))
        .body(body)
        .extra(PROFILE_EXTRA, host.id.as_str());
    if let Some(path) = path {
        builder = builder.extra("path", path);
    }
    builder.show().is_ok()
}

pub fn tapped_profile(app: &AppHandle, id: Option<&str>) -> Option<std::sync::Arc<ProfileHost>> {
    match id.and_then(ProfileId::parse) {
        Some(id) => crate::profile_host::find(app, &id),
        None => crate::profile_host::focused(app),
    }
}

pub fn open_tapped(app: &AppHandle, profile: Option<String>, path: Option<String>) {
    let Some(host) = tapped_profile(app, profile.as_deref()) else {
        crate::shell_ui::show_main(app);
        crate::logs::shell(&format!(
            "a notification of profile {} was clicked; it is not open here",
            profile.unwrap_or_default()
        ));
        return;
    };
    crate::shell_ui::show_profile(&host);
    match path {
        Some(path) => crate::bridge::push_event(&host, "OnNavigate", json!({ "path": path })),
        None => host.log("a notification was clicked with no room to open"),
    }
}

pub fn listen_for_taps(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.notification().on_action(move |performed| {
        if performed.action_id() != "tap" {
            return;
        }
        let extra = |key: &str| {
            performed
                .notification()
                .and_then(|shown| shown.extra().get(key).cloned())
        };
        let path = extra("path")
            .as_ref()
            .and_then(Value::as_str)
            .and_then(crate::fcm::checked_path);
        let profile = extra(PROFILE_EXTRA).and_then(|v| v.as_str().map(str::to_string));
        let app = handle.clone();
        let _ = handle.run_on_main_thread(move || open_tapped(&app, profile, path));
    });
}

pub fn fields_of(message: &Value) -> Option<(String, String)> {
    let data = &message["data"];
    let title = data["title"].as_str()?.trim();
    let body = data["body"].as_str().unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    Some((clip(title, TITLE_MAX), clip(body, BODY_MAX)))
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    let profile = context.host.clone();
    host.register(
        "AckAppEvent",
        sync(|_| json!({ "type": "OnAckAppEvent", "success": true, "data": {} })),
    );
    host.register(
        "ShowNotification",
        sync(move |message| {
            let Some((title, body)) = fields_of(&message) else {
                return json!({
                    "type": "OnShowNotification",
                    "success": false,
                    "error": { "code": "INVALID", "message": "A title is required." },
                });
            };
            let path = crate::fcm::tap_path(&Map::new(), message["data"]["deeplink"].as_str());
            let shown = profile
                .upgrade()
                .is_some_and(|host| present(&host, &title, &body, path.as_deref()));
            json!({ "type": "OnShowNotification", "success": true, "data": { "success": shown } })
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_title_and_a_body_become_the_notification() {
        let message =
            json!({ "data": { "title": "Alex", "body": "hello", "deeplink": "chatic://room/1" } });
        assert_eq!(fields_of(&message), Some(("Alex".into(), "hello".into())));
    }

    #[test]
    fn a_missing_or_blank_title_is_refused() {
        assert_eq!(fields_of(&json!({ "data": { "body": "x" } })), None);
        assert_eq!(
            fields_of(&json!({ "data": { "title": "  ", "body": "x" } })),
            None
        );
        assert_eq!(fields_of(&json!({ "data": { "title": 5 } })), None);
    }

    #[test]
    fn a_title_ends_with_the_profile_name_and_gives_up_its_own_end_for_it() {
        assert_eq!(titled("Alex", None), "Alex");
        assert_eq!(titled("Alex", Some("Profile 7")), "Alex · Profile 7");
        assert_eq!(
            titled("[테스트] 홍길동", Some("업무")),
            "[테스트] 홍길동 · 업무"
        );
        let long = titled(&"a".repeat(TITLE_MAX), Some("Profile 7"));
        assert_eq!(long.chars().count(), TITLE_MAX);
        assert!(long.ends_with("a · Profile 7"));
        let spaced = titled(
            &format!("{} b", "a".repeat(TITLE_MAX - 13)),
            Some("Profile 7"),
        );
        assert!(spaced.ends_with("a · Profile 7"));
    }

    #[test]
    fn a_missing_body_is_empty_and_long_text_is_cut() {
        let long = "a".repeat(5000);
        let (title, body) =
            fields_of(&json!({ "data": { "title": long, "body": long } })).expect("fields");
        assert_eq!(title.chars().count(), TITLE_MAX);
        assert_eq!(body.chars().count(), BODY_MAX);
        assert_eq!(
            fields_of(&json!({ "data": { "title": "t" } })),
            Some(("t".into(), String::new()))
        );
    }
}
