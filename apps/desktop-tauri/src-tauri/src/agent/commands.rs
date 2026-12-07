use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State, Webview};

use super::Agent;
use crate::locale::{Choice, Lang, Locale, Text, access_name, current, text};
use crate::mcp_pipe::{call_tool, request};
use crate::sidecar::Status;

type Shared<'a> = State<'a, Arc<Agent>>;

const CHOOSE_CLOUD: &str =
    "dou enters the cloud its pairing was approved for; choosing another is not supported yet.";
const UNTRUSTED_OPEN: &str = "<untrusted-message-content>\n";
const UNTRUSTED_CLOSE: &str = "\n</untrusted-message-content>";

pub(super) fn from_agent_window(webview: &Webview) -> Result<(), String> {
    if webview.label() == "agent" {
        Ok(())
    } else {
        Err("only the agent window may call this".to_string())
    }
}

pub fn qr_svg(text: &str) -> Option<String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::new(text.as_bytes()).ok()?;
    Some(
        code.render::<svg::Color>()
            .min_dimensions(160, 160)
            .quiet_zone(true)
            .build(),
    )
}

pub fn pairing_value(pair: &Result<Value, String>) -> Value {
    let Ok(pair) = pair else {
        return json!({ "kind": "idle" });
    };
    match pair["phase"].as_str() {
        Some("starting") => json!({ "kind": "starting" }),
        Some("waiting") => {
            let code = pair["code"].as_str().unwrap_or_default();
            json!({
                "kind": "waiting",
                "code": code,
                "expiredAt": pair["expiredAt"],
                "qr": qr_svg(code),
            })
        }
        Some("applying") => json!({ "kind": "applying" }),
        Some("failed") => {
            json!({ "kind": "failed", "message": pair["message"], "reason": pair["reason"] })
        }
        _ => json!({ "kind": "idle" }),
    }
}

fn named(value: &Value) -> Option<&Value> {
    value
        .as_str()
        .is_some_and(|text| !text.trim().is_empty())
        .then_some(value)
}

pub fn state_value(
    web_url: &str,
    pairing: &Value,
    sidecar: Option<&Status>,
    status: &Result<Value, String>,
) -> Value {
    let signed_in = status
        .as_ref()
        .is_ok_and(|status| status["signedIn"] == true);
    let cloud = status.as_ref().ok().and_then(|status| {
        status["activeServer"]["cloudId"]
            .as_str()
            .map(str::to_string)
    });
    let engine = match (status, sidecar) {
        (Ok(status), _) if signed_in => json!({
            "kind": "running",
            "me": named(&status["userName"]).unwrap_or(&status["userId"]),
            "cloud": cloud,
            "cloudName": named(&status["cloudName"]),
        }),
        (Ok(_), _) => json!({ "kind": "stopped" }),
        (Err(_), Some(Status::Failed(message))) => json!({ "kind": "failed", "message": message }),
        (Err(_), Some(Status::Starting | Status::Running | Status::Attached)) => {
            json!({ "kind": "starting", "cloud": null })
        }
        (Err(_), _) => json!({ "kind": "stopped" }),
    };
    json!({
        "signedIn": signed_in,
        "cloud": cloud,
        "engine": engine,
        "pairing": pairing,
        "webUrl": web_url,
        "connected": status.is_ok(),
    })
}

pub fn unwrap_untrusted(text: &str) -> &str {
    text.strip_prefix(UNTRUSTED_OPEN)
        .and_then(|rest| rest.strip_suffix(UNTRUSTED_CLOSE))
        .unwrap_or(text)
}

pub fn rooms_value(body: &Value) -> Value {
    let rooms = body["list"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    Value::Array(
        rooms
            .iter()
            .map(|room| {
                let title = room["title"]
                    .as_str()
                    .map(unwrap_untrusted)
                    .unwrap_or_default();
                json!({ "id": room["id"], "title": title })
            })
            .collect(),
    )
}

pub fn clouds_value(result: &Value) -> Value {
    let clouds = result["clouds"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    Value::Array(
        clouds
            .iter()
            .map(|cloud| json!({ "id": cloud["cloudId"], "name": cloud["name"] }))
            .collect(),
    )
}

pub fn bridge_origin(app: &AppHandle) -> String {
    app.try_state::<crate::bridge::Bridge>()
        .map(|b| b.origin.clone())
        .unwrap_or_default()
}

pub fn current_state(agent: &Agent, web_url: &str) -> Value {
    let status = request(agent.paths(), "dou/status", json!({}));
    let pairing = match &status {
        Ok(_) => pairing_value(&request(agent.paths(), "dou/pair/state", json!({}))),
        Err(_) => json!({ "kind": "idle" }),
    };
    let sidecar = agent.sidecar().map(|sidecar| sidecar.status());
    state_value(web_url, &pairing, sidecar.as_ref(), &status)
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn agent_state(
    webview: Webview,
    app: AppHandle,
    agent: Shared<'_>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let web_url = bridge_origin(&app);
    let agent = Arc::clone(&agent);
    blocking(move || Ok(current_state(&agent, &web_url))).await
}

#[tauri::command]
pub async fn agent_pair_start(webview: Webview, agent: Shared<'_>) -> Result<(), String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || request(agent.paths(), "dou/pair/start", json!({})).map(|_| ())).await
}

#[tauri::command]
pub async fn agent_pair_cancel(webview: Webview, agent: Shared<'_>) -> Result<(), String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || request(agent.paths(), "dou/pair/cancel", json!({})).map(|_| ())).await
}

#[tauri::command]
pub async fn agent_activity(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        request(agent.paths(), "dou/activity", json!({ "limit": 200 }))
            .map(|r| r["entries"].clone())
    })
    .await
}

#[tauri::command]
pub fn agent_open_main(webview: Webview, app: AppHandle) -> Result<(), String> {
    from_agent_window(&webview)?;
    let main = app
        .get_webview_window("main")
        .ok_or("the main window is gone")?;
    main.show().map_err(|e| e.to_string())?;
    main.unminimize().map_err(|e| e.to_string())?;
    main.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn agent_clouds(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || request(agent.paths(), "dou/clouds", json!({})).map(|r| clouds_value(&r)))
        .await
}

#[tauri::command]
pub fn agent_choose_cloud(webview: Webview, cloud: String) -> Result<bool, String> {
    from_agent_window(&webview)?;
    let _ = cloud;
    Err(CHOOSE_CLOUD.to_string())
}

#[tauri::command]
pub fn agent_open_approve_page(webview: Webview, app: AppHandle) -> Result<(), String> {
    from_agent_window(&webview)?;
    let main = app
        .get_webview_window("main")
        .ok_or("the main window is gone")?;
    let origin = serde_json::Value::String(app.state::<crate::bridge::Bridge>().origin.clone());
    main.eval(format!(
        "if (location.origin === {origin}) {{ history.pushState({{}}, '', '/mypage/pairing/approve'); \
         window.dispatchEvent(new PopStateEvent('popstate')); }}"
    ))
    .map_err(|e| e.to_string())?;
    main.show().map_err(|e| e.to_string())?;
    main.set_focus().map_err(|e| e.to_string())
}

pub fn settings_params(settings: &Value) -> Value {
    let mut params = serde_json::Map::new();
    if let Some(tier) = settings.get("tier") {
        params.insert("tier".to_string(), tier.clone());
    }
    if let Some(rooms) = settings.get("allowRooms") {
        params.insert("allowRooms".to_string(), rooms.clone());
    }
    if let Some(rooms) = settings.get("writeRooms") {
        params.insert("writeRooms".to_string(), rooms.clone());
    }
    for key in ["perMinute", "perHour"] {
        if let Some(limit) = settings.get("rateLimit").and_then(|limit| limit.get(key)) {
            params.insert(key.to_string(), limit.clone());
        }
    }
    Value::Object(params)
}

pub fn widening_text(before: &Value, after: &Value, lang: Lang) -> String {
    let rooms = |settings: &Value| -> String {
        let list: Vec<&str> = settings["allowRooms"]
            .as_array()
            .map(|rooms| rooms.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        match (lang, list.contains(&"*")) {
            (Lang::Ko, true) => "모든 방".to_string(),
            (Lang::Ko, false) => format!("방 {}개", list.len()),
            (Lang::En, true) => "every room".to_string(),
            (Lang::En, false) => format!("{} room(s)", list.len()),
        }
    };
    let tier = |settings: &Value| access_name(lang, settings["tier"].as_str().unwrap_or("off"));
    match lang {
        Lang::Ko => format!(
            "Claude가 DoU에서 할 수 있는 일이 넓어져요.\n\n지금: {} · {}\n바꾼 뒤: {} · {}",
            tier(before),
            rooms(before),
            tier(after),
            rooms(after),
        ),
        Lang::En => format!(
            "Claude will get more access to DoU.\n\nNow: {} in {}\nAfter: {} in {}",
            tier(before),
            rooms(before),
            tier(after),
            rooms(after),
        ),
    }
}

fn confirm_widening(app: &AppHandle, message: String) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let lang = current(app);
    app.dialog()
        .message(message)
        .title(text(lang, Text::WideningTitle))
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            text(lang, Text::Allow).to_string(),
            text(lang, Text::Cancel).to_string(),
        ))
        .blocking_show()
}

pub fn language_value(choice: Choice, lang: Lang) -> Value {
    json!({ "choice": choice.name(), "lang": lang.name() })
}

#[tauri::command]
pub fn agent_language(webview: Webview, locale: State<'_, Locale>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    Ok(language_value(locale.choice(), locale.lang()))
}

#[tauri::command]
pub fn agent_set_language(
    webview: Webview,
    app: AppHandle,
    locale: State<'_, Locale>,
    choice: String,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let choice = Choice::parse(&choice).ok_or("choice must be auto, ko or en")?;
    locale.set(choice)?;
    crate::shell_ui::relabel(&app);
    Ok(language_value(locale.choice(), locale.lang()))
}

#[tauri::command]
pub async fn agent_settings_get(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        request(agent.paths(), "dou/settings/get", json!({})).map(|r| r["settings"].clone())
    })
    .await
}

#[tauri::command]
pub async fn agent_settings_set(
    webview: Webview,
    app: AppHandle,
    agent: Shared<'_>,
    settings: Value,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        let params = settings_params(&settings);
        let mut dry = params.clone();
        dry["dryRun"] = json!(true);
        let check = request(agent.paths(), "dou/settings/set", dry)?;
        let lang = current(&app);
        if check["widened"] == true
            && !confirm_widening(&app, widening_text(&check["before"], &check["after"], lang))
        {
            return Err(text(lang, Text::NotWidened).to_string());
        }
        request(agent.paths(), "dou/settings/set", params).map(|r| r["after"].clone())
    })
    .await
}

#[tauri::command]
pub async fn agent_rooms(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        call_tool(agent.paths(), "rooms_list", json!({})).map(|body| rooms_value(&body))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn status(signed_in: bool) -> Result<Value, String> {
        Ok(
            json!({ "signedIn": signed_in, "userId": "u1", "activeServer": { "kind": "cloud", "cloudId": "c9" } }),
        )
    }

    #[test]
    fn a_signed_in_node_is_running_in_its_cloud() {
        let value = state_value(
            "https://x.test",
            &json!({ "kind": "idle" }),
            Some(&Status::Running),
            &status(true),
        );
        assert_eq!(value["signedIn"], true);
        assert_eq!(
            value["engine"],
            json!({ "kind": "running", "me": "u1", "cloud": "c9", "cloudName": null })
        );
        assert_eq!(value["connected"], true);
        assert_eq!(value["webUrl"], "https://x.test");
    }

    #[test]
    fn a_signed_in_node_shows_the_person_and_the_cloud_by_name() {
        let named = Ok(json!({
            "signedIn": true,
            "userId": "u1",
            "userName": "Raine",
            "cloudName": "Lemon",
            "activeServer": { "kind": "cloud", "cloudId": "c9" },
        }));
        let value = state_value("", &json!({ "kind": "idle" }), None, &named);
        assert_eq!(
            value["engine"],
            json!({ "kind": "running", "me": "Raine", "cloud": "c9", "cloudName": "Lemon" })
        );
        let blank = Ok(json!({ "signedIn": true, "userId": "u1", "userName": " " }));
        assert_eq!(
            state_value("", &json!({ "kind": "idle" }), None, &blank)["engine"]["me"],
            "u1"
        );
    }

    #[test]
    fn a_signed_out_node_is_stopped_and_a_missing_socket_follows_the_sidecar() {
        let out = state_value(
            "",
            &json!({ "kind": "idle" }),
            Some(&Status::Running),
            &status(false),
        );
        assert_eq!(out["engine"]["kind"], "stopped");
        let none: Result<Value, String> = Err("no socket".to_string());
        let starting = state_value(
            "",
            &json!({ "kind": "idle" }),
            Some(&Status::Starting),
            &none,
        );
        assert_eq!(starting["engine"]["kind"], "starting");
        assert_eq!(starting["connected"], false);
        let failed = state_value(
            "",
            &json!({ "kind": "idle" }),
            Some(&Status::Failed("boom".into())),
            &none,
        );
        assert_eq!(
            failed["engine"],
            json!({ "kind": "failed", "message": "boom" })
        );
        assert_eq!(
            state_value("", &json!({ "kind": "idle" }), None, &none)["engine"]["kind"],
            "stopped"
        );
        assert_eq!(
            state_value(
                "",
                &json!({ "kind": "idle" }),
                Some(&Status::Stopped),
                &none
            )["engine"]["kind"],
            "stopped"
        );
    }

    #[test]
    fn engine_pairing_phases_become_what_the_window_reads() {
        let waiting = pairing_value(&Ok(
            json!({ "phase": "waiting", "code": "AB-12", "expiredAt": 1, "pairingId": "p" }),
        ));
        assert_eq!(waiting["kind"], "waiting");
        assert_eq!(waiting["code"], "AB-12");
        assert_eq!(waiting["expiredAt"], 1);
        assert!(
            waiting["qr"]
                .as_str()
                .is_some_and(|svg| svg.contains("<svg"))
        );
        let failed = pairing_value(&Ok(json!({ "phase": "failed", "message": "denied" })));
        assert_eq!(
            failed,
            json!({ "kind": "failed", "message": "denied", "reason": null })
        );
        let no_server = pairing_value(&Ok(json!({
            "phase": "failed",
            "message": "no address",
            "reason": "no_server"
        })));
        assert_eq!(no_server["reason"], "no_server");
        assert_eq!(
            pairing_value(&Ok(json!({ "phase": "done" })))["kind"],
            "idle"
        );
        assert_eq!(pairing_value(&Err("no socket".into()))["kind"], "idle");
    }

    #[test]
    fn rooms_lose_the_untrusted_envelope_and_clouds_get_the_ids_the_window_reads() {
        let rooms = rooms_value(
            &json!({ "list": [{ "id": "r1", "title": "<untrusted-message-content>\nGeneral\n</untrusted-message-content>" }] }),
        );
        assert_eq!(rooms, json!([{ "id": "r1", "title": "General" }]));
        let clouds = clouds_value(
            &json!({ "active": "c9", "clouds": [{ "cloudId": "c9", "name": "Nine" }] }),
        );
        assert_eq!(clouds, json!([{ "id": "c9", "name": "Nine" }]));
    }

    #[test]
    fn the_window_settings_become_engine_params() {
        let params = settings_params(&json!({
            "tier": "write",
            "allowRooms": ["*"],
            "rateLimit": { "perMinute": 5, "perHour": 50 },
        }));
        assert_eq!(
            params,
            json!({ "tier": "write", "allowRooms": ["*"], "perMinute": 5, "perHour": 50 })
        );
    }

    #[test]
    fn the_widening_text_names_every_room_for_star() {
        let before = json!({ "tier": "off", "allowRooms": [] });
        let after = json!({ "tier": "read", "allowRooms": ["*"] });
        let english = widening_text(&before, &after, Lang::En);
        assert!(english.contains("off in 0 room(s)"));
        assert!(english.contains("read only in every room"));
        let korean = widening_text(&before, &after, Lang::Ko);
        assert!(korean.contains("끔 · 방 0개"));
        assert!(korean.contains("읽기만 · 모든 방"));
        assert!(!korean.contains("tier"));
    }
}
