use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State, Webview};

use super::Agent;
use crate::locale::{Choice, Lang, Locale, Text, access_name, current, text};
use crate::mcp_pipe::{call_tool, request};
use crate::sidecar::Status;

type Shared<'a> = State<'a, Arc<Agent>>;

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

pub fn bridge_origin(app: &AppHandle) -> String {
    app.try_state::<crate::bridge::Bridge>()
        .map(|b| b.origin.clone())
        .unwrap_or_default()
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
fn reload_main_when_paired(app: AppHandle, paths: crate::profile::Paths) {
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
                Some(true) => crate::runtime_link::reload_main_web(&app),
                Some(false) => {}
            }
            return;
        }
    });
}

/// The phone shows this computer as "<computer name> · DoU Agent" for a pairing the Agent window starts.
pub fn pair_start_params() -> Value {
    json!({ "client": "agent" })
}

#[tauri::command]
pub async fn agent_pair_start(
    webview: Webview,
    app: AppHandle,
    agent: Shared<'_>,
) -> Result<(), String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    let paths = agent.paths().clone();
    blocking(move || request(agent.paths(), "dou/pair/start", pair_start_params()).map(|_| ()))
        .await?;
    reload_main_when_paired(app, paths);
    Ok(())
}

pub const LOGOUT: &str = "dou/session/logout";

/// Log out is offered only by an engine that answers a dry run of `dou/session/logout`; an engine
/// without the method, or one that cannot be reached, keeps the button off.
pub fn logout_available(dry_run: &Result<Value, String>) -> bool {
    dry_run.is_ok()
}

#[tauri::command]
pub async fn agent_logout_available(webview: Webview, agent: Shared<'_>) -> Result<bool, String> {
    from_agent_window(&webview)?;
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
        engine(&agent, "dou/activity", json!({ "limit": 200 })).map(|r| r["entries"].clone())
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

/// The DoU window path for a message the Agent cited: its room, scrolled to
/// the message when the engine gave its `chatNo` (`?chatNo=` is what the
/// web's room page reads). Ids are checked so nothing but a path reaches
/// the page.
pub fn message_path(room_id: &str, chat_no: Option<u64>) -> Result<String, String> {
    let safe = !room_id.is_empty()
        && room_id.len() <= 128
        && room_id.starts_with(|c: char| c.is_ascii_alphanumeric())
        && room_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ':' | '.'));
    if !safe {
        return Err("bad_params: not a room id".to_string());
    }
    Ok(match chat_no.filter(|n| *n > 0) {
        Some(n) => format!("/channels/{room_id}/room?chatNo={n}"),
        None => format!("/channels/{room_id}/room"),
    })
}

fn open_in_main(app: &AppHandle, path: &str) -> Result<(), String> {
    let main = app
        .get_webview_window("main")
        .ok_or("the main window is gone")?;
    let origin = Value::String(app.state::<crate::bridge::Bridge>().origin.clone());
    let path = Value::String(path.to_string());
    main.eval(format!(
        "if (location.origin === {origin}) {{ history.pushState({{}}, '', {path}); \
         window.dispatchEvent(new PopStateEvent('popstate')); }}"
    ))
    .map_err(|e| e.to_string())?;
    main.show().map_err(|e| e.to_string())?;
    main.unminimize().map_err(|e| e.to_string())?;
    main.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn agent_open_message(
    webview: Webview,
    app: AppHandle,
    room_id: String,
    chat_no: Option<u64>,
) -> Result<(), String> {
    from_agent_window(&webview)?;
    open_in_main(&app, &message_path(&room_id, chat_no)?)
}

#[tauri::command]
pub fn agent_open_approve_page(webview: Webview, app: AppHandle) -> Result<(), String> {
    from_agent_window(&webview)?;
    open_in_main(&app, "/mypage/pairing/approve")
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
    blocking(move || engine(&agent, "dou/settings/get", json!({})).map(|r| r["settings"].clone()))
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
        match fake("tools/rooms_list", &json!({})) {
            Some(answer) => answer,
            None => call_tool(agent.paths(), "rooms_list", json!({})),
        }
        .map(|body| rooms_value(&body))
    })
    .await
}

/// The longest request or reply the Agent window sends to the engine.
pub const ASK_TEXT_MAX: usize = 8_000;
/// What `dou/ask/start` takes. The two "widen" types never reach
/// the engine: the window opens Permissions for them.
pub const ASK_KINDS: [&str; 9] = [
    "summary",
    "catch_up",
    "todo",
    "search",
    "reply_draft",
    "new_draft",
    "mention_ask",
    "react",
    "free",
];
/// The most `#` rooms one request names.
pub const ASK_ROOMS_MAX: usize = 20;

/// Turns an engine error into what the Agent window reads. A missing method
/// means the attached `dou` is older than the app.
pub fn engine_error(message: String) -> String {
    // An older engine knows fewer kinds and says so.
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

/// `dou/unread` items with the untrusted envelope taken off the names and
/// text. The window shows them as text, never as markup.
pub fn unread_value(result: &Value) -> Value {
    let items = result["items"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    Value::Array(
        items
            .iter()
            .map(|item| {
                json!({
                    "id": item["id"],
                    "roomId": item["roomId"],
                    "roomName": plain(&item["roomName"]),
                    "threadId": item["threadId"],
                    "kind": item["kind"],
                    "from": { "id": item["from"]["id"], "name": plain(&item["from"]["name"]) },
                    "text": plain(&item["text"]),
                    "at": item["at"],
                })
            })
            .collect(),
    )
}

fn checked_text(text: &str, what: &str) -> Result<String, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err(format!("empty: the {what} is empty"));
    }
    if text.chars().count() > ASK_TEXT_MAX {
        return Err(format!(
            "too_long: the {what} is longer than {ASK_TEXT_MAX} characters"
        ));
    }
    Ok(text.to_string())
}

pub fn send_params(room_id: &str, text: &str, thread_id: Option<&str>) -> Result<Value, String> {
    if room_id.trim().is_empty() {
        return Err("no_room: choose a room first".to_string());
    }
    let mut params = json!({
        "roomId": room_id,
        "text": checked_text(text, "reply")?,
        "origin": "ask",
    });
    if let Some(thread) = thread_id.filter(|t| !t.is_empty()) {
        params["threadId"] = json!(thread);
    }
    Ok(params)
}

pub fn ask_params(
    prompt: &str,
    kind: &str,
    target: Option<&Value>,
    scope: Option<&Value>,
    conversation_id: Option<&str>,
) -> Result<Value, String> {
    if !ASK_KINDS.contains(&kind) {
        return Err(format!("bad_kind: {kind} is not a request type"));
    }
    let mut params = json!({ "prompt": checked_text(prompt, "request")?, "kind": kind });
    if let Some(target) = target.filter(|t| t["roomId"].as_str().is_some_and(|r| !r.is_empty())) {
        let mut picked = json!({ "roomId": target["roomId"] });
        for key in ["threadId", "messageId"] {
            if target[key].as_str().is_some_and(|v| !v.is_empty()) {
                picked[key] = target[key].clone();
            }
        }
        params["target"] = picked;
    }
    let rooms: Vec<&str> = scope
        .and_then(|scope| scope["rooms"].as_array())
        .map(|rooms| {
            rooms
                .iter()
                .filter_map(Value::as_str)
                .filter(|room| !room.is_empty())
                .collect()
        })
        .unwrap_or_default();
    if rooms.len() > ASK_ROOMS_MAX {
        return Err(format!("bad_params: name at most {ASK_ROOMS_MAX} rooms"));
    }
    if !rooms.is_empty() {
        params["scope"] = json!({ "rooms": rooms });
    }
    if let Some(id) = conversation_id.filter(|id| !id.is_empty()) {
        params["conversationId"] = json!(id);
    }
    Ok(params)
}

fn conversation(id: &str) -> Result<Value, String> {
    let id = id.trim();
    if id.is_empty() || id.len() > 128 {
        return Err("bad_params: no conversation".to_string());
    }
    Ok(json!({ "conversationId": id }))
}

pub fn title_params(id: &str, title: &str) -> Result<Value, String> {
    let mut params = conversation(id)?;
    let title = title.trim();
    if title.is_empty() {
        return Err("empty: the title is empty".to_string());
    }
    params["title"] = json!(title.chars().take(200).collect::<String>());
    Ok(params)
}

fn admit(agent: &Agent, kind: &str) -> Result<(), String> {
    agent
        .limits()
        .admit(kind, 0)
        .map_err(|_| "rate_limited: too many in a minute; wait a moment".to_string())
}

/// Development builds can answer the Agent window without the engine methods,
/// so the screen can be checked before `dou` has them: `DOU_AGENT_FAKE_ASK=1`.
/// The fake also answers the status, rooms, settings and activity, so a fresh
/// profile shows a signed-in window without a running engine.
#[cfg(debug_assertions)]
fn fake(method: &str, params: &Value) -> Option<Result<Value, String>> {
    std::env::var_os("DOU_AGENT_FAKE_ASK")
        .is_some()
        .then(|| super::fake_ask::answer(method, params))
}

#[cfg(not(debug_assertions))]
fn fake(_method: &str, _params: &Value) -> Option<Result<Value, String>> {
    None
}

fn engine(agent: &Agent, method: &str, params: Value) -> Result<Value, String> {
    if let Some(answer) = fake(method, &params) {
        return answer;
    }
    request(agent.paths(), method, params).map_err(engine_error)
}

#[tauri::command]
pub async fn agent_unread(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/unread", json!({ "limit": 50 })).map(|r| unread_value(&r)))
        .await
}

#[tauri::command]
pub async fn agent_send(
    webview: Webview,
    agent: Shared<'_>,
    room_id: String,
    text: String,
    thread_id: Option<String>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = send_params(&room_id, &text, thread_id.as_deref())?;
    admit(&agent, "AgentSend")?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/send", params)).await
}

#[tauri::command]
pub async fn agent_ask_start(
    webview: Webview,
    agent: Shared<'_>,
    prompt: String,
    kind: String,
    target: Option<Value>,
    scope: Option<Value>,
    conversation_id: Option<String>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = ask_params(
        &prompt,
        &kind,
        target.as_ref(),
        scope.as_ref(),
        conversation_id.as_deref(),
    )?;
    admit(&agent, "AgentAskStart")?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/start", params)).await
}

#[tauri::command]
pub async fn agent_ask_state(
    webview: Webview,
    agent: Shared<'_>,
    run_id: String,
    after: Option<u64>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let mut params = json!({ "runId": run_id });
    if let Some(after) = after {
        params["after"] = json!(after);
    }
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/state", params)).await
}

#[tauri::command]
pub async fn agent_ask_cancel(
    webview: Webview,
    agent: Shared<'_>,
    run_id: String,
) -> Result<(), String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/cancel", json!({ "runId": run_id })).map(|_| ())).await
}

#[tauri::command]
pub async fn agent_ask_list(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = json!({ "limit": 100 });
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/list", params)).await
}

#[tauri::command]
pub async fn agent_ask_get(
    webview: Webview,
    agent: Shared<'_>,
    conversation_id: String,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = conversation(&conversation_id)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/get", params).map(|r| r["conversation"].clone())).await
}

#[tauri::command]
pub async fn agent_ask_update(
    webview: Webview,
    agent: Shared<'_>,
    conversation_id: String,
    title: String,
) -> Result<(), String> {
    from_agent_window(&webview)?;
    let params = title_params(&conversation_id, &title)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/update", params).map(|_| ())).await
}

#[tauri::command]
pub async fn agent_ask_delete(
    webview: Webview,
    agent: Shared<'_>,
    conversation_id: Option<String>,
    all: Option<bool>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = delete_params("conversationId", conversation_id.as_deref(), all)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/ask/delete", params)).await
}

/// The most activity entries one delete names.
pub const ACTIVITY_DELETE_MAX: usize = 200;

#[tauri::command]
pub async fn agent_activity_delete(
    webview: Webview,
    agent: Shared<'_>,
    ids: Option<Vec<String>>,
    all: Option<bool>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = activity_delete_params(ids, all)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/activity/delete", params)).await
}

/// `{ all: true }` or one id: what `dou/ask/delete` takes.
fn delete_params(key: &str, id: Option<&str>, all: Option<bool>) -> Result<Value, String> {
    match (all, id) {
        (Some(true), None) => Ok(json!({ "all": true })),
        (None | Some(false), Some(id)) => id_param(key, id),
        _ => Err(format!("bad_params: give {key} or all")),
    }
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
pub async fn agent_clouds(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/clouds", json!({})).map(|r| clouds_value(&r))).await
}

#[tauri::command]
pub async fn agent_sites(webview: Webview, agent: Shared<'_>) -> Result<Value, String> {
    from_agent_window(&webview)?;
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
    agent: Shared<'_>,
    cloud_id: String,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = id_param("cloudId", &cloud_id)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/cloud/switch", params)).await
}

#[tauri::command]
pub async fn agent_switch_site(
    webview: Webview,
    agent: Shared<'_>,
    site_id: String,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let params = id_param("siteId", &site_id)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/site/switch", params)).await
}

/// `dou/session/logout`: with `dry_run` it only counts what would go
/// (the confirm dialog shows the counts); without it the engine deletes the
/// request history and transcripts, then signs out to the guest.
#[tauri::command]
pub async fn agent_logout(
    webview: Webview,
    agent: Shared<'_>,
    dry_run: bool,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    let agent = Arc::clone(&agent);
    blocking(move || engine(&agent, "dou/session/logout", json!({ "dryRun": dry_run }))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delete_takes_one_id_or_all() {
        assert_eq!(
            delete_params("conversationId", Some(" c1 "), None).unwrap(),
            json!({ "conversationId": "c1" })
        );
        assert_eq!(
            delete_params("conversationId", None, Some(true)).unwrap(),
            json!({ "all": true })
        );
        assert!(delete_params("conversationId", None, None).is_err());
        assert!(delete_params("conversationId", Some("c1"), Some(true)).is_err());
        assert!(delete_params("conversationId", Some("  "), None).is_err());
    }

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
            engine_error("unknown method dou/unread".into()),
            "update_needed: unknown method dou/unread"
        );
        assert_eq!(
            engine_error("not_allowed: read only".into()),
            "not_allowed: read only"
        );
    }

    #[test]
    fn unread_items_lose_the_untrusted_envelope() {
        let items = unread_value(&json!({ "items": [{
            "id": "m1", "roomId": "r1", "kind": "mention", "at": 5,
            "roomName": "<untrusted-message-content>\nDev\n</untrusted-message-content>",
            "from": { "id": "u2", "name": "<untrusted-message-content>\nMina\n</untrusted-message-content>" },
            "text": "<untrusted-message-content>\nship it?\n</untrusted-message-content>",
        }] }));
        assert_eq!(items[0]["roomName"], "Dev");
        assert_eq!(items[0]["from"], json!({ "id": "u2", "name": "Mina" }));
        assert_eq!(items[0]["text"], "ship it?");
        assert_eq!(items[0]["threadId"], Value::Null);
        assert_eq!(unread_value(&json!({})), json!([]));
    }

    #[test]
    fn a_send_carries_origin_ask_and_refuses_empty_text() {
        assert_eq!(
            send_params("r1", "  hi  ", Some("t1")).expect("params"),
            json!({ "roomId": "r1", "text": "hi", "threadId": "t1", "origin": "ask" })
        );
        assert_eq!(
            send_params("r1", "hi", Some("")).expect("params"),
            json!({ "roomId": "r1", "text": "hi", "origin": "ask" })
        );
        assert!(
            send_params("r1", "   ", None)
                .unwrap_err()
                .starts_with("empty")
        );
        assert!(
            send_params("", "hi", None)
                .unwrap_err()
                .starts_with("no_room")
        );
        let long = "a".repeat(ASK_TEXT_MAX + 1);
        assert!(
            send_params("r1", &long, None)
                .unwrap_err()
                .starts_with("too_long")
        );
    }

    #[test]
    fn an_ask_keeps_only_the_known_kinds_and_target_fields() {
        let target = json!({ "roomId": "r1", "messageId": "m1", "threadId": "", "extra": 1 });
        assert_eq!(
            ask_params("sum up", "summary", Some(&target), None, Some("c1")).expect("params"),
            json!({ "prompt": "sum up", "kind": "summary", "target": { "roomId": "r1", "messageId": "m1" }, "conversationId": "c1" })
        );
        assert_eq!(
            ask_params("hi", "free", Some(&json!({ "roomId": "" })), None, None).expect("params"),
            json!({ "prompt": "hi", "kind": "free" })
        );
        assert!(
            ask_params("hi", "post", None, None, None)
                .unwrap_err()
                .starts_with("bad_kind")
        );
    }

    #[test]
    fn an_ask_takes_the_ten_types_minus_widen_and_names_its_rooms() {
        for kind in ASK_KINDS {
            assert!(ask_params("x", kind, None, None, None).is_ok(), "{kind}");
        }
        assert!(ask_params("x", "widen_read", None, None, None).is_err());
        let scope = json!({ "rooms": ["r1", "", 3, "r2"] });
        assert_eq!(
            ask_params("x", "catch_up", None, Some(&scope), None).expect("params"),
            json!({ "prompt": "x", "kind": "catch_up", "scope": { "rooms": ["r1", "r2"] } })
        );
        let many: Vec<String> = (0..=ASK_ROOMS_MAX).map(|n| format!("r{n}")).collect();
        assert!(
            ask_params("x", "todo", None, Some(&json!({ "rooms": many })), None)
                .unwrap_err()
                .starts_with("bad_params")
        );
        assert_eq!(
            ask_params("x", "todo", None, Some(&json!({ "rooms": [] })), None).expect("params"),
            json!({ "prompt": "x", "kind": "todo" })
        );
    }

    #[test]
    fn an_older_engine_that_refuses_a_new_kind_reads_as_update_needed() {
        assert!(
            engine_error("kind must be one of summary, reply_draft, free".into())
                .starts_with("update_needed: ")
        );
    }

    #[test]
    fn a_title_is_trimmed_and_never_empty() {
        assert_eq!(
            title_params("c1", "  Weekly  ").expect("params"),
            json!({ "conversationId": "c1", "title": "Weekly" })
        );
        assert!(title_params("c1", " ").unwrap_err().starts_with("empty"));
        assert!(title_params("", "x").unwrap_err().starts_with("bad_params"));
    }

    #[test]
    fn a_cited_message_opens_its_room_and_only_a_room_id_reaches_the_path() {
        assert_eq!(
            message_path("r-1", Some(42)).expect("path"),
            "/channels/r-1/room?chatNo=42"
        );
        assert_eq!(
            message_path("r-1", None).expect("path"),
            "/channels/r-1/room"
        );
        assert_eq!(
            message_path("r-1", Some(0)).expect("path"),
            "/channels/r-1/room"
        );
        assert!(message_path("r/../x", None).is_err());
        assert!(message_path("r1'); alert(1); ('", None).is_err());
        assert!(message_path("", None).is_err());
        assert!(message_path("..", None).is_err());
        assert!(message_path(".hidden", None).is_err());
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
