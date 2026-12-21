use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, State, Webview};

use super::Agent;
use crate::locale::{Choice, Lang, Locale, Text, access_name, current, text};
use crate::mcp_pipe::{call_tool, request};
use crate::sidecar::Status;

use crate::profile_host::{Host, ProfileHost, Scoped};

type Shared = Scoped<Agent>;

const UNTRUSTED_OPEN: &str = "<untrusted-message-content>\n";
const UNTRUSTED_CLOSE: &str = "\n</untrusted-message-content>";

pub(super) use crate::studio::from_studio;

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
    let guest = signed_in && status.as_ref().is_ok_and(|status| status["guest"] == true);
    let cloud = status.as_ref().ok().and_then(|status| {
        status["activeServer"]["cloudId"]
            .as_str()
            .map(str::to_string)
    });
    let site = status.as_ref().ok().and_then(|status| {
        status["activeServer"]["siteId"]
            .as_str()
            .map(str::to_string)
    });
    let engine = match (status, sidecar) {
        (Ok(status), _) if signed_in => json!({
            "kind": "running",
            "guest": guest,
            "me": named(&status["userName"]).unwrap_or(&status["userId"]),
            "email": named(&status["email"]),
            "device": named(&status["agentDeviceName"]),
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
        "guest": guest,
        "cloud": cloud,
        "site": site,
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

/// `dou/clouds` as the place menu reads it: the active cloud and every cloud,
/// the person's own space (`relay`) first. An entry without `kind` is a cloud.
pub fn clouds_value(result: &Value) -> Value {
    let clouds = result["clouds"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let mut list: Vec<Value> = clouds
        .iter()
        .map(|cloud| {
            let kind = if cloud["kind"] == "relay" {
                "relay"
            } else {
                "cloud"
            };
            json!({ "id": cloud["cloudId"], "name": plain(&cloud["name"]), "kind": kind })
        })
        .collect();
    list.sort_by_key(|cloud| cloud["kind"] != "relay");
    json!({ "active": result["active"], "clouds": list })
}

/// `dou/sites` as the place menu reads it: the places of the active cloud.
pub fn sites_value(result: &Value) -> Value {
    let sites = result["sites"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    json!({
        "cloudId": result["cloudId"],
        "active": result["active"],
        "sites": sites
            .iter()
            .map(|site| json!({ "id": site["siteId"], "name": plain(&site["name"]) }))
            .collect::<Vec<_>>(),
    })
}

pub fn bridge_origin(host: &ProfileHost) -> String {
    crate::bridge::origin(host).unwrap_or_default()
}

pub fn current_state(agent: &Agent, web_url: &str) -> Value {
    let status = engine(agent, "dou/status", json!({}));
    let pairing = match &status {
        Ok(_) => pairing_value(&engine(agent, "dou/pair/state", json!({}))),
        Err(_) => json!({ "kind": "idle" }),
    };
    let sidecar = agent.sidecar().map(|sidecar| sidecar.status());
    state_value(web_url, &pairing, sidecar.as_ref(), &status)
}

pub(super) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn agent_state(webview: Webview, host: Host, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let web_url = bridge_origin(&host);
    let agent = Arc::clone(&agent);
    blocking(move || Ok(current_state(&agent, &web_url))).await
}

/// How a pairing the window started ended: `Some(true)` when an account took the session,
/// `Some(false)` when it stopped any other way, `None` while it still runs.
pub fn pairing_outcome(state: &Result<Value, String>) -> Option<bool> {
    match state {
        Ok(state) => match state["phase"].as_str() {
            Some("starting" | "waiting" | "applying") => None,
            Some("done") => Some(true),
            _ => Some(false),
        },
        Err(_) => Some(false),
    }
}

const PAIRING_TICK: std::time::Duration = std::time::Duration::from_secs(1);

/// Connect account replaces the guest's session in the one engine; the DoU window is loaded again
/// once the pairing is done, so it opens as the account.
fn reload_main_when_paired(host: std::sync::Weak<ProfileHost>, paths: crate::profile::Paths) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(PAIRING_TICK).await;
            let ask = paths.clone();
            let state = tauri::async_runtime::spawn_blocking(move || {
                request(&ask, "dou/pair/state", json!({}))
            })
            .await
            .unwrap_or_else(|e| Err(e.to_string()));
            match pairing_outcome(&state) {
                None => continue,
                Some(true) => {
                    if let Some(host) = host.upgrade() {
                        crate::runtime_link::reload_main_web(&host);
                    }
                }
                Some(false) => {}
            }
            return;
        }
    });
}

/// The phone shows this computer as "<computer name> · DoU Agent" for a pairing the Studio Agent tab starts.
pub fn pair_start_params() -> Value {
    json!({ "client": "agent" })
}

#[tauri::command]
pub async fn agent_pair_start(webview: Webview, host: Host, agent: Shared) -> Result<(), String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    let paths = agent.paths().clone();
    blocking(move || request(agent.paths(), "dou/pair/start", pair_start_params()).map(|_| ()))
        .await?;
    reload_main_when_paired(host.weak(), paths);
    Ok(())
}

pub const LOGOUT: &str = "dou/session/logout";

/// Log out is offered only by an engine that answers a dry run of `dou/session/logout`; an engine
/// without the method, or one that cannot be reached, keeps the button off.
pub fn logout_available(dry_run: &Result<Value, String>) -> bool {
    dry_run.is_ok()
}

#[tauri::command]
pub async fn agent_logout_available(webview: Webview, agent: Shared) -> Result<bool, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        Ok(logout_available(&engine(
            &agent,
            LOGOUT,
            json!({ "dryRun": true }),
        )))
    })
    .await
}

#[tauri::command]
pub async fn agent_pair_cancel(webview: Webview, agent: Shared) -> Result<(), String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || request(agent.paths(), "dou/pair/cancel", json!({})).map(|_| ())).await
}

#[tauri::command]
pub async fn agent_activity(webview: Webview, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        engine(&agent, "dou/activity", json!({ "limit": 200 })).map(|r| r["entries"].clone())
    })
    .await
}

fn open_in_main(host: &ProfileHost, path: &str) -> Result<(), String> {
    let main = host.main_webview().ok_or("the main window is gone")?;
    let origin = Value::String(crate::bridge::origin(host).ok_or("the bridge is not ready")?);
    let path = Value::String(path.to_string());
    main.eval(format!(
        "if (location.origin === {origin}) {{ history.pushState({{}}, '', {path}); \
         window.dispatchEvent(new PopStateEvent('popstate')); }}"
    ))
    .map_err(|e| e.to_string())?;
    crate::window::reveal(host.app()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn agent_open_approve_page(webview: Webview, host: Host) -> Result<(), String> {
    from_studio(&webview)?;
    open_in_main(&host, "/mypage/pairing/approve")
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
            "Claude가 DoU에서 할 수 있는 일이 넓어진다.\n\n지금: {} · {}\n바꾼 뒤: {} · {}",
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
    from_studio(&webview)?;
    Ok(language_value(locale.choice(), locale.lang()))
}

#[tauri::command]
pub fn agent_set_language(
    webview: Webview,
    app: AppHandle,
    locale: State<'_, Locale>,
    choice: String,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let choice = Choice::parse(&choice).ok_or("choice must be auto, ko or en")?;
    locale.set(choice)?;
    crate::shell_ui::relabel(&app);
    Ok(language_value(locale.choice(), locale.lang()))
}

#[tauri::command]
pub async fn agent_settings_get(webview: Webview, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/settings/get", json!({})).map(|r| r["settings"].clone()))
        .await
}

#[tauri::command]
pub async fn agent_settings_set(
    webview: Webview,
    app: AppHandle,
    agent: Shared,
    settings: Value,
) -> Result<Value, String> {
    from_studio(&webview)?;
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
pub async fn agent_rooms(webview: Webview, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || {
        call_tool(agent.paths(), "rooms_list", json!({})).map(|body| rooms_value(&body))
    })
    .await
}

/// Turns an engine error into what the Studio Agent tab reads. A missing method
/// means the attached `dou` is older than the app.
pub fn engine_error(message: String) -> String {
    if message.starts_with("unknown method") || message.contains("kind must be one of") {
        format!("update_needed: {message}")
    } else {
        message
    }
}

fn plain(value: &Value) -> Value {
    value
        .as_str()
        .map_or(Value::Null, |text| json!(unwrap_untrusted(text)))
}

fn engine(agent: &Agent, method: &str, params: Value) -> Result<Value, String> {
    request(agent.paths(), method, params).map_err(engine_error)
}

/// The most activity entries one delete names.
pub const ACTIVITY_DELETE_MAX: usize = 200;

#[tauri::command]
pub async fn agent_activity_delete(
    webview: Webview,
    agent: Shared,
    ids: Option<Vec<String>>,
    all: Option<bool>,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let params = activity_delete_params(ids, all)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/activity/delete", params)).await
}

/// `{ all: true }` or a list of ids: what `dou/activity/delete` takes.
fn activity_delete_params(ids: Option<Vec<String>>, all: Option<bool>) -> Result<Value, String> {
    match (all, ids) {
        (Some(true), None) => Ok(json!({ "all": true })),
        (None | Some(false), Some(ids)) => {
            if ids.is_empty() || ids.len() > ACTIVITY_DELETE_MAX {
                return Err("bad_params: give 1 to 200 ids".to_string());
            }
            let mut out = Vec::with_capacity(ids.len());
            for id in &ids {
                out.push(id_param("id", id)?["id"].clone());
            }
            Ok(json!({ "ids": out }))
        }
        _ => Err("bad_params: give ids or all".to_string()),
    }
}

#[tauri::command]
pub async fn agent_clouds(webview: Webview, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/clouds", json!({})).map(|r| clouds_value(&r))).await
}

#[tauri::command]
pub async fn agent_sites(webview: Webview, agent: Shared) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/sites", json!({})).map(|r| sites_value(&r))).await
}

fn id_param(key: &str, id: &str) -> Result<Value, String> {
    let id = id.trim();
    if id.is_empty() || id.len() > 128 {
        return Err(format!("bad_params: no {key}"));
    }
    Ok(json!({ key: id }))
}

#[tauri::command]
pub async fn agent_switch_cloud(
    webview: Webview,
    agent: Shared,
    cloud_id: String,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let params = id_param("cloudId", &cloud_id)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/cloud/switch", params)).await
}

#[tauri::command]
pub async fn agent_switch_site(
    webview: Webview,
    agent: Shared,
    site_id: String,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let params = id_param("siteId", &site_id)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/site/switch", params)).await
}

/// `dou/session/logout`: with `dry_run` it only counts what would go
/// (the confirm dialog shows the counts); without it the engine deletes the
/// request history and transcripts, then signs out to the guest.
#[tauri::command]
pub async fn agent_logout(webview: Webview, agent: Shared, dry_run: bool) -> Result<Value, String> {
    from_studio(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/session/logout", json!({ "dryRun": dry_run }))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn activity_delete_takes_ids_or_all() {
        assert_eq!(
            activity_delete_params(Some(vec!["a".into(), " b ".into()]), None).unwrap(),
            json!({ "ids": ["a", "b"] })
        );
        assert_eq!(
            activity_delete_params(None, Some(true)).unwrap(),
            json!({ "all": true })
        );
        assert!(activity_delete_params(Some(vec![]), None).is_err());
        assert!(activity_delete_params(Some(vec!["x".repeat(129)]), None).is_err());
        assert!(activity_delete_params(Some(vec!["a".into(); 201]), None).is_err());
        assert!(activity_delete_params(None, None).is_err());
    }

    #[test]
    fn a_missing_engine_method_reads_as_update_needed() {
        assert_eq!(
            engine_error("unknown method dou/activity/delete".into()),
            "update_needed: unknown method dou/activity/delete"
        );
        assert_eq!(
            engine_error("not_allowed: read only".into()),
            "not_allowed: read only"
        );
    }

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
            json!({ "kind": "running", "guest": false, "me": "u1", "email": null, "device": null, "cloud": "c9", "cloudName": null })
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
            "email": "raine@example.com",
            "agentDeviceName": "Mina의 MacBook · DoU Agent",
            "cloudName": "Lemon",
            "activeServer": { "kind": "cloud", "cloudId": "c9" },
        }));
        let value = state_value("", &json!({ "kind": "idle" }), None, &named);
        assert_eq!(
            value["engine"],
            json!({
                "kind": "running",
                "guest": false,
                "me": "Raine",
                "email": "raine@example.com",
                "device": "Mina의 MacBook · DoU Agent",
                "cloud": "c9",
                "cloudName": "Lemon"
            })
        );
        let blank = Ok(json!({ "signedIn": true, "userId": "u1", "userName": " " }));
        assert_eq!(
            state_value("", &json!({ "kind": "idle" }), None, &blank)["engine"]["me"],
            "u1"
        );
    }

    #[test]
    fn a_pairing_reloads_the_dou_window_only_when_an_account_took_the_session() {
        let phase = |name: &str| Ok(json!({ "phase": name }));
        assert_eq!(pairing_outcome(&phase("starting")), None);
        assert_eq!(pairing_outcome(&phase("waiting")), None);
        assert_eq!(pairing_outcome(&phase("applying")), None);
        assert_eq!(pairing_outcome(&phase("done")), Some(true));
        assert_eq!(pairing_outcome(&phase("failed")), Some(false));
        assert_eq!(pairing_outcome(&phase("idle")), Some(false));
        assert_eq!(pairing_outcome(&Err("no socket".into())), Some(false));
    }

    #[test]
    fn a_guest_node_is_running_and_says_it_is_a_guest() {
        let guest = Ok(
            json!({ "signedIn": true, "guest": true, "userId": "g1", "activeServer": { "kind": "relay" } }),
        );
        let value = state_value("", &json!({ "kind": "idle" }), None, &guest);
        assert_eq!(value["guest"], true);
        assert_eq!(value["engine"]["kind"], "running");
        assert_eq!(value["engine"]["guest"], true);
        let out = Ok(json!({ "signedIn": false, "guest": true }));
        assert_eq!(
            state_value("", &json!({ "kind": "idle" }), None, &out)["guest"],
            false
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
        let clouds = clouds_value(&json!({ "active": "c9", "clouds": [
            { "cloudId": "c9", "name": "Nine" },
            { "cloudId": "me", "name": null, "kind": "relay" },
        ] }));
        assert_eq!(
            clouds,
            json!({ "active": "c9", "clouds": [
                { "id": "me", "name": null, "kind": "relay" },
                { "id": "c9", "name": "Nine", "kind": "cloud" },
            ] })
        );
        let sites = sites_value(&json!({ "cloudId": "c9", "active": "s1", "selected": "s1",
            "sites": [{ "siteId": "s1", "name": "<untrusted-message-content>\nDev\n</untrusted-message-content>" }] }));
        assert_eq!(
            sites,
            json!({ "cloudId": "c9", "active": "s1", "sites": [{ "id": "s1", "name": "Dev" }] })
        );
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

    #[test]
    fn the_agent_window_pairs_as_dou_agent() {
        assert_eq!(pair_start_params(), json!({ "client": "agent" }));
    }

    #[test]
    fn log_out_is_offered_only_when_the_engine_knows_it() {
        assert!(logout_available(&Ok(
            json!({ "history": 0, "done": false })
        )));
        assert!(!logout_available(&Err(
            "unknown method dou/session/logout".into()
        )));
        assert!(!logout_available(&Err("engine not reachable".into())));
    }
}
