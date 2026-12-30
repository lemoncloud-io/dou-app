use bridge_host::BridgeHost;
use os_notify::{Info, Note, Refusal};
use serde_json::{Map, Value, json};
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use super::{Context, sync};
use crate::fcm::{BODY_MAX, TITLE_MAX, clip};
use crate::profile_host::{ProfileHost, ProfileId};

pub const PROFILE_EXTRA: &str = "profile";
const PATH_EXTRA: &str = "path";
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
    let title = titled(title, profile.as_deref());
    if os_notify::available() {
        let note = Note {
            title,
            body: body.to_string(),
            info: info_for(host.id.as_str(), path),
        };
        let (app, id) = (host.app().clone(), host.id.clone());
        os_notify::show(note, move |shown| {
            let Some(line) = refusal_log(&shown) else {
                return;
            };
            match crate::profile_host::find(&app, &id) {
                Some(host) => host.log(&line),
                None => crate::logs::shell(&line),
            }
        });
        return true;
    }
    let mut builder = host
        .app()
        .notification()
        .builder()
        .title(title)
        .body(body)
        .extra(PROFILE_EXTRA, host.id.as_str());
    if let Some(path) = path {
        builder = builder.extra(PATH_EXTRA, path);
    }
    builder.show().is_ok()
}

fn info_for(profile: &str, path: Option<&str>) -> Info {
    let path = path.map(|path| (PATH_EXTRA.to_string(), path.to_string()));
    std::iter::once((PROFILE_EXTRA.to_string(), profile.to_string()))
        .chain(path)
        .collect()
}

fn refusal_log(shown: &Result<(), Refusal>) -> Option<String> {
    match shown {
        Ok(()) => None,
        Err(Refusal::NotAllowed) => Some(
            "macOS did not take a notification: notifications are off for this app".to_string(),
        ),
        Err(Refusal::Failed(why)) => Some(format!("macOS did not take a notification: {why}")),
    }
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

fn tapped(app: &AppHandle, extra: impl Fn(&str) -> Option<String>) {
    let path = extra(PATH_EXTRA)
        .as_deref()
        .and_then(crate::fcm::checked_path);
    let profile = extra(PROFILE_EXTRA);
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || open_tapped(&handle, profile, path));
}

pub fn listen_for_taps(app: &AppHandle) {
    let handle = app.clone();
    if os_notify::available() {
        os_notify::on_tap(move |info| tapped(&handle, |key| info.get(key).cloned()));
        return;
    }
    let _ = app.notification().on_action(move |performed| {
        if performed.action_id() != "tap" {
            return;
        }
        tapped(&handle, |key| {
            performed
                .notification()
                .and_then(|shown| shown.extra().get(key)?.as_str().map(str::to_string))
        });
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
    fn a_notification_carries_its_profile_and_the_room_it_opens() {
        let info = info_for("prod-2", Some("/channel/1?cid=a"));
        assert_eq!(info.get(PROFILE_EXTRA).map(String::as_str), Some("prod-2"));
        assert_eq!(
            info.get(PATH_EXTRA).map(String::as_str),
            Some("/channel/1?cid=a")
        );
        assert_eq!(info_for("prod", None).get(PATH_EXTRA), None);
    }

    #[test]
    fn only_a_notification_macos_refused_is_logged() {
        assert_eq!(refusal_log(&Ok(())), None);
        assert!(refusal_log(&Err(Refusal::NotAllowed)).is_some_and(|l| l.contains("are off")));
        assert!(
            refusal_log(&Err(Refusal::Failed("UNErrorDomain 100".into())))
                .is_some_and(|l| l.ends_with("UNErrorDomain 100"))
        );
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
