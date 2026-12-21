use std::collections::HashMap;
use std::ops::Deref;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use bridge_host::{BRIDGE_VERSION, BridgeHost, Config, ContextFn};
use serde_json::{Value, json};
use shell_data::mini::{self, DeviceAnswers, DeviceKind, MiniStorage, OsPermission};
use subview::page::{self, ErrorReports};
use subview::policy::{
    self, CloseDecision, CloseGuard, Display, HandOffs, Manifest, Navigation, Titles, bar_title_of,
    decide_navigation,
};
use subview::{Entry, MESSAGE_LIMIT, OpenRequest, Refusal, Trust, parse_dev, parse_open};
use tauri::ipc::CapabilityBuilder;
use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Webview, WebviewBuilder, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;
use url::Url;

use super::{Context, sync};
use crate::app_source::{AppSource, serve};
use crate::bridge::push_event;
use crate::globals::language_subtag;
use crate::profile_host::{ProfileHost, ProfileId, Scoped};
use crate::shell_host::Running;
use crate::studio::mini_app::{self, Journal};

const MANIFEST_TIMEOUT: Duration = Duration::from_secs(3);
const MANIFEST_LIMIT: usize = 64 * 1024;
const DOCUMENT_LIMIT: usize = 256 * 1024;
const HIDDEN_ELEMENTS: [&str; 6] = ["script", "style", "template", "noscript", "textarea", "xmp"];

pub struct SubHost {
    views: subview::Views,
    live: Mutex<Option<Live>>,
    served: Mutex<HashMap<PathBuf, u16>>,
    records: Arc<Records>,
    journal: Arc<Journal>,
}

/// What the shell keeps for mini-app origins, under `mini-apps/` in the shell
/// data folder: each origin's storage and the person's device answers.
pub struct Records {
    dir: PathBuf,
    storages: Mutex<HashMap<String, Arc<MiniStorage>>>,
    answers: DeviceAnswers,
    asking: Mutex<()>,
}

impl Records {
    fn open(dir: PathBuf) -> Self {
        Self {
            answers: DeviceAnswers::open(dir.join("device-answers.json")),
            storages: Mutex::new(HashMap::new()),
            asking: Mutex::new(()),
            dir,
        }
    }

    fn storage(&self, origin: &str) -> Arc<MiniStorage> {
        let mut storages = lock(&self.storages);
        Arc::clone(
            storages
                .entry(origin.to_string())
                .or_insert_with(|| Arc::new(MiniStorage::open(&self.dir.join("storage"), origin))),
        )
    }
}

struct Live {
    entry: Entry,
    titles: Titles,
    display: Display,
    hand_offs: HandOffs,
    host: Arc<BridgeHost>,
    guard: CloseGuard,
    user_key: bool,
}

impl Live {
    fn bar_title(&self) -> String {
        bar_title_of(
            &self.entry.origin,
            self.entry.trust,
            self.entry.title.as_deref(),
            &self.titles,
        )
    }
}

#[derive(Clone)]
pub struct SubScope {
    app: AppHandle,
    profile: ProfileId,
    host: Weak<ProfileHost>,
    sub: Arc<SubHost>,
}

impl Deref for SubScope {
    type Target = AppHandle;

    fn deref(&self) -> &AppHandle {
        &self.app
    }
}

impl SubScope {
    fn log(&self, message: &str) {
        match self.host.upgrade() {
            Some(host) => host.log(message),
            None => crate::logs::shell(message),
        }
    }

    fn running(&self) -> Option<Arc<Running>> {
        self.host.upgrade()?.get::<Running>()
    }

    fn label(&self, view_id: &str) -> String {
        label_of(&self.profile, view_id)
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn label_of(profile: &ProfileId, view_id: &str) -> String {
    crate::profile_host::ViewAddress::new(profile.clone(), &format!("subview-{view_id}")).label()
}

fn host_state(app: &SubScope) -> Arc<SubHost> {
    Arc::clone(&app.sub)
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn refused(response_type: &str, refusal: Refusal) -> Value {
    json!({
        "type": response_type,
        "success": false,
        "error": { "code": refusal.code(), "message": refusal.message() },
    })
}

fn trust_name(trust: Trust) -> &'static str {
    match trust {
        Trust::FirstParty => "firstParty",
        Trust::Reviewed => "reviewed",
        Trust::External => "external",
    }
}

pub fn entry_json(entry: &Entry) -> Value {
    json!({
        "viewId": entry.view_id,
        "url": entry.url,
        "origin": entry.origin,
        "trust": trust_name(entry.trust),
        "title": entry.title,
        "dev": entry.dev,
    })
}

fn closed_event(app: &SubScope, view_id: &str, reason: &str, result: Option<&Value>) {
    let mut data = json!({ "viewId": view_id, "reason": reason });
    if let (Some(result), Some(map)) = (result, data.as_object_mut()) {
        map.insert("result".into(), result.clone());
    }
    if let Some(host) = app.host.upgrade() {
        push_event(&host, "OnSubWebViewClosed", data);
    }
}

fn destroy_window(app: &SubScope, view_id: &str) {
    let label = app.label(view_id);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.destroy();
    } else if let Some(view) = app.get_webview(&label) {
        let _ = view.close();
        if let Some(main) = crate::window::main_window(app) {
            crate::studio::apply(&main);
        }
    }
}

/// A mini-app profile shows its mini-app on the stage, where a DoU web profile shows the DoU web.
fn on_stage(app: &SubScope) -> bool {
    app.host
        .upgrade()
        .is_some_and(|host| crate::studio::kind::is_mini_app(&host))
        && crate::window::main_window(app).is_some()
}

/// The mini-app a mini-app profile shows on the stage, if one is open.
pub fn stage_view(host: &ProfileHost) -> Option<Webview> {
    let app = host.get::<SubScope>()?;
    let label = app.label(&app.sub.views.current()?.view_id);
    app.get_webview(&label)
        .filter(|view| view.window().label() == crate::window::WINDOW)
}

fn close_view(
    app: &SubScope,
    view_id: Option<&str>,
    reason: &str,
    result: Option<Value>,
) -> Result<(), Refusal> {
    let sub = host_state(app);
    let entry = sub.views.close(view_id)?;
    *lock(&sub.live) = None;
    destroy_window(app, &entry.view_id);
    closed_event(app, &entry.view_id, reason, result.as_ref());
    Ok(())
}

pub fn reset_for_new_host(host: &ProfileHost) {
    // A mini-app profile's mini-app does not hang on its DoU web: a reload of that page keeps it.
    if crate::studio::kind::is_mini_app(host) {
        return;
    }
    let Some(app) = host.get::<SubScope>() else {
        return;
    };
    let app = app.as_ref();
    let sub = host_state(app);
    if let Some(entry) = sub.views.current()
        && sub.views.closed(&entry.view_id)
    {
        *lock(&sub.live) = None;
        destroy_window(app, &entry.view_id);
    }
}

fn abort_view(app: &SubScope, view_id: &str) {
    let sub = host_state(app);
    if sub.views.closed(view_id) {
        *lock(&sub.live) = None;
        destroy_window(app, view_id);
        closed_event(app, view_id, "system", None);
    }
}

fn refresh_title(app: &SubScope, view_id: &str, title: &str) {
    if let Some(window) = app.get_webview_window(&app.label(view_id)) {
        let _ = window.set_title(title);
    }
}

fn context_of(app: &SubScope, entry: &Entry) -> Value {
    let dark = crate::window::main_window(app).and_then(|window| window.theme().ok())
        == Some(tauri::Theme::Dark);
    page::context(
        entry,
        &app.package_info().version.to_string(),
        &language_subtag(sys_locale::get_locale().as_deref()),
        dark,
    )
}

fn new_host(app: &SubScope, entry: &Entry, user_key: bool) -> Arc<BridgeHost> {
    let origin = entry.origin.clone();
    let sender = app.clone();
    let send_label = app.label(&entry.view_id);
    let context_app = app.clone();
    let context_entry = entry.clone();
    let context: ContextFn = Arc::new(move || context_of(&context_app, &context_entry));
    let mut host = BridgeHost::new(Config {
        version: BRIDGE_VERSION.to_string(),
        send_to_web: Arc::new(move |message| {
            let (level, text) = mini_app::bridge_line(true, &message);
            sender.sub.journal.record("bridge", level, text);
            if let Some(view) = sender.get_webview(&send_label) {
                let _ = view.eval(page::deliver_script(&origin, &message));
            }
        }),
        sub_webview_open_scope: None,
        sub_webview_context: Some(context),
        max_message_length: Some(MESSAGE_LIMIT),
    });

    let id = entry.view_id.clone();
    let closer = app.clone();
    host.register(
        "FinishSubWebView",
        sync(move |message| {
            page::finish_reply(&message, |result| {
                close_view(&closer, Some(&id), "page", result.cloned())
            })
        }),
    );

    let id = entry.view_id.clone();
    let titler = app.clone();
    host.register(
        "SetSubWebViewTitle",
        sync(move |message| {
            page::title_reply(&message, |title| {
                let sub = host_state(&titler);
                let shown = lock(&sub.live)
                    .as_mut()
                    .filter(|l| l.entry.view_id == id)
                    .map(|l| {
                        l.titles.requested = Some(title);
                        l.bar_title()
                    });
                if let Some(shown) = shown {
                    refresh_title(&titler, &id, &shown);
                }
            })
        }),
    );

    let id = entry.view_id.clone();
    let guarder = app.clone();
    host.register(
        "SetSubWebViewCloseGuard",
        sync(move |message| {
            let Some(enabled) = message["data"]["enabled"].as_bool() else {
                return refusal_of(
                    "OnSetSubWebViewCloseGuard",
                    "INVALID",
                    "enabled must be a boolean.",
                );
            };
            let sub = host_state(&guarder);
            if let Some(live) = lock(&sub.live).as_mut().filter(|l| l.entry.view_id == id) {
                live.guard.set_enabled(enabled);
            }
            json!({ "type": "OnSetSubWebViewCloseGuard", "success": true, "data": {} })
        }),
    );

    if user_key {
        let origin = entry.origin.clone();
        let keyer = app.clone();
        host.register(
            "GetSubWebViewUserKey",
            sync(move |_| match device_key(&keyer, &origin) {
                Some(key) => {
                    json!({ "type": "OnGetSubWebViewUserKey", "success": true, "data": { "key": key } })
                }
                None => refusal_of(
                    "OnGetSubWebViewUserKey",
                    "UNAVAILABLE",
                    "This device has no id to derive a key from.",
                ),
            }),
        );
    }

    register_storage(&mut host, app, &entry.origin);
    register_devices(&mut host, app, &entry.origin);

    let reports = ErrorReports::default();
    let origin = entry.origin.clone();
    let reporter = app.clone();
    host.register(
        "ReportSubWebViewError",
        sync(move |message| {
            reports.reply(&message, &origin, |error| {
                reporter.log(&format!(
                    "mini-app page error {}: {}{}",
                    error.origin,
                    error.message,
                    error
                        .stack
                        .map(|stack| format!("\n{stack}"))
                        .unwrap_or_default()
                ));
            })
        }),
    );
    Arc::new(host)
}

fn refusal_of(response_type: &str, code: &str, message: &str) -> Value {
    json!({
        "type": response_type,
        "success": false,
        "error": { "code": code, "message": message },
    })
}

fn device_key(app: &SubScope, origin: &str) -> Option<String> {
    let running = app.running()?;
    let device_id = crate::bridge::device_id(&running.paths.device_id());
    mini::user_key(&device_id, origin)
}

fn storage_reply(response_type: &str, result: Result<Value, mini::StorageError>) -> Value {
    match result {
        Ok(data) => json!({ "type": response_type, "success": true, "data": data }),
        Err(error) => refusal_of(response_type, error.code(), error.message()),
    }
}

type StorageCall = fn(&MiniStorage, &Value) -> Result<Value, mini::StorageError>;

/// Each origin's storage, kept in a file of its own (`GetSubWebViewStorage` and the rest).
fn register_storage(host: &mut BridgeHost, app: &SubScope, origin: &str) {
    let storage = host_state(app).records.storage(origin);
    let calls: [(&str, &str, StorageCall); 5] = [
        ("GetSubWebViewStorage", "OnGetSubWebViewStorage", |s, m| {
            s.get(&m["data"]["keys"])
        }),
        ("SetSubWebViewStorage", "OnSetSubWebViewStorage", |s, m| {
            s.set(&m["data"]["entries"])
        }),
        (
            "RemoveSubWebViewStorage",
            "OnRemoveSubWebViewStorage",
            |s, m| s.remove(&m["data"]["keys"]),
        ),
        (
            "ClearSubWebViewStorage",
            "OnClearSubWebViewStorage",
            |s, _| s.clear(),
        ),
        (
            "GetSubWebViewStorageInfo",
            "OnGetSubWebViewStorageInfo",
            |s, _| Ok(s.info()),
        ),
    ];
    for (request, response, work) in calls {
        let storage = Arc::clone(&storage);
        host.register(
            request,
            sync(move |message| storage_reply(response, work(&storage, &message))),
        );
    }
}

fn os_permission(kind: DeviceKind) -> OsPermission {
    match kind {
        DeviceKind::Camera => OsPermission::Unavailable,
        DeviceKind::Microphone => match media::microphone() {
            media::Permission::Granted => OsPermission::Granted,
            media::Permission::NotAsked => OsPermission::NotAsked,
            media::Permission::Denied => OsPermission::Denied,
            media::Permission::Unavailable => OsPermission::Unavailable,
        },
    }
}

const DEVICE_KIND_TEXT: &str = "kind must be camera or microphone.";
const NO_HARDWARE_TEXT: &str = "This device has no such hardware.";

/// Asks the person whether this origin may use the device, then the OS.
fn ask_for_device(
    app: &SubScope,
    records: &Records,
    origin: &str,
    kind: DeviceKind,
) -> &'static str {
    let _one_at_a_time = lock(&records.asking);
    let answer = match records.answers.get(origin, kind) {
        Some(answer) => answer,
        None => {
            let host = origin
                .strip_prefix("https://")
                .or_else(|| origin.strip_prefix("http://"))
                .unwrap_or(origin);
            let allowed = app
                .dialog()
                .message(format!("{host} wants to use your microphone."))
                .title("Microphone")
                .buttons(MessageDialogButtons::OkCancelCustom(
                    "Allow".to_string(),
                    "Don't Allow".to_string(),
                ))
                .blocking_show();
            let answer = if allowed {
                mini::Answer::Allowed
            } else {
                mini::Answer::Refused
            };
            if let Err(error) = records.answers.set(origin, kind, answer) {
                app.log(&format!("mini-app device answer not kept: {error}"));
            }
            answer
        }
    };
    if answer == mini::Answer::Allowed && kind == DeviceKind::Microphone {
        media::ask_microphone();
    }
    mini::page_state(Some(answer), os_permission(kind))
}

/// `GetSubWebViewPermission` and `RequestSubWebViewPermission`: the desktop
/// offers the microphone only; the camera is answered as missing hardware.
fn register_devices(host: &mut BridgeHost, app: &SubScope, origin: &str) {
    let records = Arc::clone(&host_state(app).records);
    let page_origin = origin.to_string();
    host.register(
        "GetSubWebViewPermission",
        sync(move |message| {
            let response = "OnGetSubWebViewPermission";
            let Some(kind) = DeviceKind::parse(&message["data"]["kind"]) else {
                return refusal_of(response, "INVALID", DEVICE_KIND_TEXT);
            };
            let os = os_permission(kind);
            if os == OsPermission::Unavailable {
                return refusal_of(response, "UNAVAILABLE", NO_HARDWARE_TEXT);
            }
            let state = mini::page_state(records.answers.get(&page_origin, kind), os);
            json!({ "type": response, "success": true, "data": { "state": state } })
        }),
    );

    let records = Arc::clone(&host_state(app).records);
    let asker = app.clone();
    let page_origin = origin.to_string();
    host.register(
        "RequestSubWebViewPermission",
        Arc::new(move |message| {
            let (records, app, origin) = (Arc::clone(&records), asker.clone(), page_origin.clone());
            Box::pin(async move {
                let response = "OnRequestSubWebViewPermission";
                let Some(kind) = DeviceKind::parse(&message["data"]["kind"]) else {
                    return Ok(Some(refusal_of(response, "INVALID", DEVICE_KIND_TEXT)));
                };
                if os_permission(kind) == OsPermission::Unavailable {
                    return Ok(Some(refusal_of(response, "UNAVAILABLE", NO_HARDWARE_TEXT)));
                }
                let state = tauri::async_runtime::spawn_blocking(move || {
                    ask_for_device(&app, &records, &origin, kind)
                })
                .await
                .map_err(|e| bridge_host::HandlerError::new("INTERNAL_ERROR", &e.to_string()))?;
                Ok(Some(
                    json!({ "type": response, "success": true, "data": { "state": state } }),
                ))
            })
        }),
    );
}

/// A close the person asked for (the window's close button or Esc). With the
/// page's guard on, the first one is handed to the page as
/// `OnSubWebViewCloseRequested`; a second within three seconds closes.
fn person_closes(app: &SubScope, view_id: &str, trigger: &str) -> bool {
    let sub = host_state(app);
    let asked = {
        let mut live = lock(&sub.live);
        live.as_mut()
            .filter(|l| l.entry.view_id == view_id)
            .and_then(|l| {
                (l.guard.decide(now_ms()) == CloseDecision::Ask).then(|| Arc::clone(&l.host))
            })
    };
    match asked {
        Some(host) => {
            host.push_event("OnSubWebViewCloseRequested", json!({ "trigger": trigger }));
            false
        }
        None => true,
    }
}

pub async fn fetch_manifest(origin: &str) -> Option<Value> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(MANIFEST_TIMEOUT)
        .build()
        .ok()?;
    let mut response = client
        .get(format!("{origin}/.well-known/chatic-app.json"))
        .send()
        .await
        .ok()?;
    if !response.status().is_success()
        || response
            .content_length()
            .is_some_and(|length| length as usize > MANIFEST_LIMIT)
    {
        return None;
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        body.extend_from_slice(&chunk);
        if body.len() > MANIFEST_LIMIT {
            return None;
        }
    }
    serde_json::from_slice(&body).ok()
}

pub async fn fetch_declared(origin: &str) -> Option<Value> {
    fetch_declared_within(origin, MANIFEST_TIMEOUT).await
}

async fn fetch_declared_within(origin: &str, limit: Duration) -> Option<Value> {
    tokio::time::timeout(limit, async {
        if let Some(declared) = fetch_document(origin)
            .await
            .and_then(|html| meta_manifest(&html))
        {
            return Some(declared);
        }
        fetch_manifest(origin).await
    })
    .await
    .ok()
    .flatten()
}

async fn fetch_document(origin: &str) -> Option<String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(MANIFEST_TIMEOUT)
        .build()
        .ok()?;
    let mut response = client
        .get(format!("{origin}/index.html"))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut body = Vec::new();
    while body.len() < DOCUMENT_LIMIT {
        match response.chunk().await.ok()? {
            Some(chunk) => body.extend_from_slice(&chunk),
            None => break,
        }
    }
    body.truncate(DOCUMENT_LIMIT);
    Some(String::from_utf8_lossy(&body).into_owned())
}

fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let entity = rest[1..]
            .find(';')
            .filter(|end| *end > 0 && *end <= 10)
            .map(|end| &rest[1..=end]);
        let decoded = entity.and_then(|name| match name.to_ascii_lowercase().as_str() {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            "nbsp" => Some(' '),
            numeric => numeric
                .strip_prefix("#x")
                .map(|hex| u32::from_str_radix(hex, 16))
                .or_else(|| numeric.strip_prefix('#').map(str::parse::<u32>))
                .and_then(Result::ok)
                .filter(|code| *code > 0)
                .and_then(char::from_u32),
        });
        match (entity, decoded) {
            (Some(name), Some(c)) => {
                out.push(c);
                rest = &rest[name.len() + 2..];
            }
            _ => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn tag_attributes(tag: &str) -> HashMap<String, String> {
    let mut found = HashMap::new();
    let bytes = tag.as_bytes();
    let mut i = 0;
    let is_name =
        |b: u8| !b.is_ascii_whitespace() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'/' | b'=');
    while i < bytes.len() {
        if !is_name(bytes[i]) {
            i += 1;
            continue;
        }
        let start = i;
        while i < bytes.len() && is_name(bytes[i]) {
            i += 1;
        }
        let key = tag[start..i].to_ascii_lowercase();
        let mut j = i;
        while j < bytes.len() && bytes[j].is_ascii_whitespace() {
            j += 1;
        }
        if j >= bytes.len() || bytes[j] != b'=' {
            continue;
        }
        j += 1;
        while j < bytes.len() && bytes[j].is_ascii_whitespace() {
            j += 1;
        }
        let (value, end) = match bytes.get(j) {
            Some(&quote @ (b'"' | b'\'')) => match tag[j + 1..].find(quote as char) {
                Some(len) => (&tag[j + 1..j + 1 + len], j + len + 2),
                None => break,
            },
            Some(_) => {
                let len = tag[j..]
                    .find(|c: char| {
                        c.is_ascii_whitespace() || matches!(c, '"' | '\'' | '=' | '<' | '>' | '`')
                    })
                    .unwrap_or(tag.len() - j);
                if len == 0 {
                    i = j + 1;
                    continue;
                }
                (&tag[j..j + len], j + len)
            }
            None => break,
        };
        found.entry(key).or_insert_with(|| decode_entities(value));
        i = end;
    }
    found
}

fn starts_element(lower: &str, at: usize, name: &str) -> bool {
    lower[at + 1..].starts_with(name)
        && lower[at + 1 + name.len()..]
            .chars()
            .next()
            .is_none_or(|c| c.is_ascii_whitespace() || c == '>' || c == '/')
}

fn clean_text(text: &str) -> String {
    text.chars()
        .map(|c| {
            let code = c as u32;
            if c.is_control()
                || (0x200b..=0x200f).contains(&code)
                || (0x2028..=0x202e).contains(&code)
                || (0x2066..=0x2069).contains(&code)
            {
                ' '
            } else {
                c
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn meta_manifest(html: &str) -> Option<Value> {
    let lower = html.to_ascii_lowercase();
    let mut meta: HashMap<String, String> = HashMap::new();
    let mut title: Option<String> = None;
    let mut i = 0;
    while let Some(found) = lower[i..].find('<') {
        let at = i + found;
        if lower[at..].starts_with("<!--") {
            i = lower[at + 4..]
                .find("-->")
                .map_or(lower.len(), |end| at + 4 + end + 3);
            continue;
        }
        if let Some(hidden) = HIDDEN_ELEMENTS
            .iter()
            .find(|name| starts_element(&lower, at, name))
        {
            let close = format!("</{hidden}");
            i = lower[at + 1..].find(&close).map_or(lower.len(), |end| {
                let from = at + 1 + end;
                lower[from..]
                    .find('>')
                    .map_or(lower.len(), |gt| from + gt + 1)
            });
            continue;
        }
        if starts_element(&lower, at, "title") {
            let open_end = lower[at..].find('>').map(|gt| at + gt + 1);
            let close = open_end
                .and_then(|from| lower[from..].find("</title").map(|end| (from, from + end)));
            if let Some((from, to)) = close {
                title.get_or_insert_with(|| decode_entities(&html[from..to]));
                i = to;
            } else {
                i = at + 1;
            }
            continue;
        }
        if starts_element(&lower, at, "meta") {
            let end = lower[at..].find('>').map_or(lower.len(), |gt| at + gt + 1);
            let attrs = tag_attributes(&html[at + 5..end.min(html.len())]);
            if let Some(name) = attrs.get("name").map(|n| n.trim().to_ascii_lowercase())
                && !name.is_empty()
            {
                meta.entry(name)
                    .or_insert_with(|| attrs.get("content").cloned().unwrap_or_default());
            }
            i = end;
            continue;
        }
        i = at + 1;
    }
    if !meta.contains_key("application-name")
        && !meta.keys().any(|name| name.starts_with("chatic:"))
    {
        return None;
    }
    let name = meta
        .get("application-name")
        .map(|name| clean_text(name))
        .filter(|name| !name.is_empty())
        .or_else(|| title.map(|title| clean_text(&title)));
    let permissions: Vec<&str> = meta
        .get("chatic:permissions")
        .map(|value| {
            value
                .split(',')
                .map(str::trim)
                .filter(|p| !p.is_empty())
                .collect()
        })
        .unwrap_or_default();
    Some(json!({
        "manifestVersion": 1,
        "name": name,
        "display": meta.get("chatic:display").map(|value| value.trim()),
        "permissions": permissions,
    }))
}

fn on_navigate(app: &SubScope, view_id: &str, origin: &str, target: &Url) -> bool {
    match decide_navigation(target.as_str(), origin) {
        Navigation::Load => {
            let sub = host_state(app);
            let shown = lock(&sub.live)
                .as_mut()
                .filter(|l| l.entry.view_id == view_id)
                .map(|l| {
                    l.host = new_host(app, &l.entry, l.user_key);
                    l.titles.document = None;
                    l.bar_title()
                });
            if let Some(shown) = shown {
                refresh_title(app, view_id, &shown);
            }
            true
        }
        Navigation::External => {
            hand_off(app, view_id, target);
            false
        }
        Navigation::Block => false,
    }
}

fn hand_off(app: &SubScope, view_id: &str, target: &Url) {
    let sub = host_state(app);
    let allowed = lock(&sub.live)
        .as_mut()
        .filter(|l| l.entry.view_id == view_id)
        .is_some_and(|l| l.hand_offs.allow(now_ms()));
    if !allowed {
        app.log("mini-app link hand-off dropped: too many in a row");
        return;
    }
    if let Err(error) = app.opener().open_url(target.as_str(), None::<&str>) {
        app.log(&format!("mini-app link hand-off failed: {error}"));
    }
}

/// The two builders a mini-app view is made with: its own window, or a view on the stage.
trait Storage: Sized {
    fn store_identifier(self, id: [u8; 16]) -> Self;
    fn store_directory(self, dir: PathBuf) -> Self;
}

impl<'a, R: tauri::Runtime, M: Manager<R>> Storage for WebviewWindowBuilder<'a, R, M> {
    #[cfg(target_os = "macos")]
    fn store_identifier(self, id: [u8; 16]) -> Self {
        self.data_store_identifier(id)
    }
    #[cfg(not(target_os = "macos"))]
    fn store_identifier(self, _id: [u8; 16]) -> Self {
        self
    }
    fn store_directory(self, dir: PathBuf) -> Self {
        self.data_directory(dir)
    }
}

impl<R: tauri::Runtime> Storage for WebviewBuilder<R> {
    #[cfg(target_os = "macos")]
    fn store_identifier(self, id: [u8; 16]) -> Self {
        self.data_store_identifier(id)
    }
    #[cfg(not(target_os = "macos"))]
    fn store_identifier(self, _id: [u8; 16]) -> Self {
        self
    }
    fn store_directory(self, dir: PathBuf) -> Self {
        self.data_directory(dir)
    }
}

fn isolate_storage<B: Storage>(app: &SubScope, builder: B, origin: &str) -> B {
    let Some(running) = app.running() else {
        return builder;
    };
    let profile = uuid::Uuid::from_bytes(running.paths.store_identifier());
    let store = uuid::Uuid::new_v5(&profile, origin.as_bytes());
    if cfg!(target_os = "macos") {
        builder.store_identifier(*store.as_bytes())
    } else {
        builder.store_directory(
            running
                .paths
                .root()
                .join("subview")
                .join(store.simple().to_string()),
        )
    }
}

#[cfg(target_os = "macos")]
fn with_parent<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>,
    main: &tauri::Window,
) -> Result<WebviewWindowBuilder<'a, tauri::Wry, AppHandle>, String> {
    Ok(builder.parent_raw(main.ns_window().map_err(|e| e.to_string())?))
}

#[cfg(windows)]
fn with_parent<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>,
    main: &tauri::Window,
) -> Result<WebviewWindowBuilder<'a, tauri::Wry, AppHandle>, String> {
    Ok(builder.owner_raw(main.hwnd().map_err(|e| e.to_string())?))
}

#[cfg(not(any(target_os = "macos", windows)))]
fn with_parent<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>,
    main: &tauri::Window,
) -> Result<WebviewWindowBuilder<'a, tauri::Wry, AppHandle>, String> {
    Ok(builder.transient_for_raw(&main.gtk_window().map_err(|e| e.to_string())?))
}

fn build_window(
    app: &SubScope,
    entry: &Entry,
    display: Display,
    title: &str,
) -> Result<(), String> {
    let label = app.label(&entry.view_id);
    let url: Url = entry
        .url
        .parse()
        .map_err(|e: url::ParseError| e.to_string())?;
    let context = context_of(app, entry);
    let mut script = page::page_script(&entry.origin, &context);
    if entry.dev {
        script.push('\n');
        script.push_str(mini_app::CONSOLE_SCRIPT);
    }
    let stage = on_stage(app);
    let capability = CapabilityBuilder::new(format!("sub-view-{}-{}", app.profile, entry.view_id))
        .remote(format!("{}/*", entry.origin));
    let capability = if stage {
        capability.webview(&label)
    } else {
        capability.window(&label)
    };
    app.add_capability(
        capability
            .permission("allow-sub-bridge-request")
            .permission("allow-sub-close-request"),
    )
    .map_err(|e| e.to_string())?;

    let view_id = entry.view_id.clone();
    let origin = entry.origin.clone();
    let nav_app = app.clone();
    let (nav_id, nav_origin) = (view_id.clone(), origin.clone());
    let popup_app = app.clone();
    let (popup_id, popup_origin) = (view_id.clone(), origin.clone());
    let title_app = app.clone();
    let title_id = view_id.clone();
    let on_new_window = move |target: Url| match decide_navigation(target.as_str(), &popup_origin) {
        Navigation::Load => {
            if let Some(view) = popup_app.get_webview(&popup_app.label(&popup_id)) {
                let _ = view.navigate(target);
            }
        }
        Navigation::External => hand_off(&popup_app, &popup_id, &target),
        Navigation::Block => {}
    };
    let on_title = move |document: String| {
        let sub = host_state(&title_app);
        let shown = lock(&sub.live)
            .as_mut()
            .filter(|l| l.entry.view_id == title_id)
            .map(|l| {
                l.titles.document = Some(document);
                l.bar_title()
            });
        if let Some(shown) = shown {
            refresh_title(&title_app, &title_id, &shown);
        }
    };

    if stage && let Some(main) = crate::window::main_window(app) {
        let builder = WebviewBuilder::new(&label, WebviewUrl::External(url))
            .initialization_script(script)
            .disable_drag_drop_handler()
            .on_navigation(move |target| on_navigate(&nav_app, &nav_id, &nav_origin, target))
            .on_new_window(move |target, _features| {
                on_new_window(target);
                NewWindowResponse::Deny
            })
            .on_download(|_, _| false)
            .on_document_title_changed(move |_view, document| on_title(document));
        let builder = isolate_storage(app, builder, &origin);
        let rect = app
            .host
            .upgrade()
            .and_then(|host| crate::studio::pane_of(&main, &host))
            .map(|pane| pane.main);
        let (position, size) = rect.map_or(
            (LogicalPosition::new(0.0, 0.0), LogicalSize::new(1.0, 1.0)),
            |rect| {
                (
                    LogicalPosition::new(rect.x, rect.y),
                    LogicalSize::new(rect.width, rect.height),
                )
            },
        );
        main.add_child(builder, position, size)
            .map_err(|e| e.to_string())?;
        crate::studio::apply(&main);
        return Ok(());
    }

    let mut builder = WebviewWindowBuilder::new(&app.app, &label, WebviewUrl::External(url))
        .title(title)
        .inner_size(960.0, 720.0)
        .decorations(display == Display::Titled)
        .initialization_script(script)
        .on_navigation(move |target| on_navigate(&nav_app, &nav_id, &nav_origin, target))
        .on_new_window(move |target, _features| {
            on_new_window(target);
            NewWindowResponse::Deny
        })
        .on_download(|_, _| false)
        .on_document_title_changed(move |_window, document| on_title(document));
    builder = isolate_storage(app, builder, &origin);
    if let Some(main) = crate::window::main_window(app) {
        builder = with_parent(builder, &main)?;
    }
    let window = builder.build().map_err(|e| e.to_string())?;

    let handle = app.clone();
    let watched = view_id;
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event
            && !person_closes(&handle, &watched, "control")
        {
            api.prevent_close();
        }
        if matches!(event, WindowEvent::Destroyed) {
            let sub = host_state(&handle);
            if sub.views.closed(&watched) {
                *lock(&sub.live) = None;
                closed_event(&handle, &watched, "user", None);
            }
        }
    });
    Ok(())
}

async fn show(app: SubScope, entry: Entry) {
    let manifest = if policy::fetches_manifest(entry.trust) {
        fetch_declared(&entry.origin)
            .await
            .map(|json| policy::read_manifest(&json))
            .unwrap_or_default()
    } else {
        Manifest::default()
    };
    let sub = host_state(&app);
    let shown = {
        let mut live = lock(&sub.live);
        match live.as_mut().filter(|l| l.entry.view_id == entry.view_id) {
            Some(l) => {
                l.display = policy::display_of(entry.trust, &manifest);
                l.titles.manifest_name = manifest.name.clone();
                if manifest.user_key {
                    l.user_key = true;
                    l.host = new_host(&app, &l.entry, true);
                }
                (l.display, l.bar_title())
            }
            None => return,
        }
    };
    match build_window(&app, &entry, shown.0, &shown.1) {
        Ok(_) => {
            if sub
                .views
                .current()
                .is_none_or(|c| c.view_id != entry.view_id)
            {
                destroy_window(&app, &entry.view_id);
            }
        }
        Err(error) => {
            app.log(&format!("mini-app window failed: {error}"));
            abort_view(&app, &entry.view_id);
        }
    }
}

pub fn open_view(app: &SubScope, request: &OpenRequest, dev: bool) -> Result<Entry, Refusal> {
    let sub = host_state(app);
    let entry = sub.views.open(request, dev)?;
    *lock(&sub.live) = Some(Live {
        host: new_host(app, &entry, false),
        entry: entry.clone(),
        titles: Titles::default(),
        display: Display::Titled,
        hand_offs: HandOffs::default(),
        guard: CloseGuard::default(),
        user_key: false,
    });
    tauri::async_runtime::spawn(show(app.clone(), entry.clone()));
    Ok(entry)
}

pub fn open_host_source(
    host: &ProfileHost,
    source: &str,
    port: Option<u16>,
) -> Result<(Entry, Option<u16>), String> {
    open_host_source_with(host, source, port, &Value::Null)
}

pub fn open_host_source_with(
    host: &ProfileHost,
    source: &str,
    port: Option<u16>,
    params: &Value,
) -> Result<(Entry, Option<u16>), String> {
    let app = host
        .get::<SubScope>()
        .ok_or("this profile has no mini-app host")?;
    open_source(&app, source, port, params)
}

pub fn journal_of(host: &ProfileHost) -> Option<Arc<Journal>> {
    Some(Arc::clone(&host.get::<SubScope>()?.sub.journal))
}

fn open_source(
    app: &SubScope,
    source: &str,
    port: Option<u16>,
    params: &Value,
) -> Result<(Entry, Option<u16>), String> {
    let (url, served_port) = match AppSource::parse(source)? {
        AppSource::Default => return Err("a mini-app needs a folder or a URL".to_string()),
        AppSource::Url(url) => (url, None),
        AppSource::Folder(folder) => {
            let sub = host_state(app);
            let known = lock(&sub.served).get(&folder).copied();
            let served = match known {
                Some(port) => (format!("http://localhost:{port}/"), port),
                None => {
                    let served = serve(&folder, port).map_err(|e| e.to_string())?;
                    lock(&sub.served).insert(folder, served.port);
                    (served.url, served.port)
                }
            };
            (served.0, Some(served.1))
        }
    };
    let mut request = parse_dev(&url).map_err(|r| r.message().to_string())?;
    if params.is_object() {
        request.params = params.clone();
    }
    let entry = open_view(app, &request, true).map_err(|r| r.message().to_string())?;
    Ok((entry, served_port))
}

pub struct PendingMini {
    source: Mutex<Option<String>>,
    port: Option<u16>,
    params: Value,
    config: PathBuf,
}

impl PendingMini {
    pub fn new(source: Option<String>, port: Option<u16>, params: Value, config: PathBuf) -> Self {
        Self {
            source: Mutex::new(source),
            port,
            params,
            config,
        }
    }
}

pub fn open_pending_mini(host: &ProfileHost, loaded: &Url) {
    let (Some(pending), Some(running), Some(app)) = (
        host.get::<PendingMini>(),
        host.get::<Running>(),
        host.get::<SubScope>(),
    ) else {
        return;
    };
    let app = app.as_ref();
    // A mini-app profile opens its mini-app once its window has any page, reachable DoU web or not.
    if !crate::studio::kind::is_mini_app(host)
        && crate::bridge::origin_of(&running.web_url) != crate::bridge::origin_of(loaded.as_str())
    {
        return;
    }
    let Some(source) = lock(&pending.source).take() else {
        return;
    };
    match open_source(app, &source, pending.port, &pending.params) {
        Ok((entry, port)) => {
            app.log(&format!("mini-app {} opened from {source}", entry.view_id));
            if port.is_some() && port != pending.port {
                let mut config = crate::app_source::AppConfig::load(&pending.config);
                config.mini_port = port;
                let _ = config.save(&pending.config);
            }
        }
        Err(error) => app.log(&format!("mini-app {source} not opened: {error}")),
    }
}

pub fn list_views(host: &ProfileHost) -> Vec<Value> {
    let Some(app) = host.get::<SubScope>() else {
        return Vec::new();
    };
    host_state(&app)
        .views
        .list()
        .iter()
        .map(entry_json)
        .collect()
}

pub fn close_by_host(host: &ProfileHost, view_id: Option<&str>) -> Result<(), Refusal> {
    match host.get::<SubScope>() {
        Some(app) => close_view(&app, view_id, "host", None),
        None => Err(Refusal::NotOpen),
    }
}

fn within_scope(request: &subview::OpenRequest) -> Result<(), Refusal> {
    match request.trust {
        subview::Trust::External => Err(Refusal::NotAllowed),
        subview::Trust::FirstParty | subview::Trust::Reviewed => Ok(()),
    }
}

fn open(app: &SubScope, message: &Value) -> Value {
    let request = match parse_open(&message["data"]) {
        Ok(request) => request,
        Err(refusal) => return refused("OnOpenSubWebView", refusal),
    };
    if let Err(refusal) = within_scope(&request) {
        return refused("OnOpenSubWebView", refusal);
    }
    match open_view(app, &request, false) {
        Ok(entry) => json!({
            "type": "OnOpenSubWebView",
            "success": true,
            "data": { "viewId": entry.view_id },
        }),
        Err(refusal) => refused("OnOpenSubWebView", refusal),
    }
}

fn close(app: &SubScope, message: &Value) -> Value {
    match close_view(app, message["data"]["viewId"].as_str(), "host", None) {
        Ok(()) => json!({ "type": "OnCloseSubWebView", "success": true, "data": {} }),
        Err(refusal) => refused("OnCloseSubWebView", refusal),
    }
}

pub fn register(host: &mut bridge_host::BridgeHost, context: &Context) {
    let Some(profile) = context.host.upgrade() else {
        return;
    };
    let scope = SubScope {
        app: context.app.clone(),
        profile: profile.id.clone(),
        host: context.host.clone(),
        sub: Arc::new(SubHost {
            views: subview::Views::default(),
            live: Mutex::new(None),
            served: Mutex::new(HashMap::new()),
            records: Arc::new(Records::open(context.data_dir.join("mini-apps"))),
            journal: Arc::new(Journal::default()),
        }),
    };
    profile.put(Arc::new(scope.clone()));

    let app = scope.clone();
    host.register("OpenSubWebView", sync(move |message| open(&app, &message)));

    let app = scope;
    host.register(
        "CloseSubWebView",
        sync(move |message| close(&app, &message)),
    );
}

fn caller(webview: &Webview, app: &SubScope) -> Result<(Entry, Arc<BridgeHost>), String> {
    let url = webview.url().map_err(|e| e.to_string())?;
    let live = lock(&app.sub.live);
    let live = live.as_ref().ok_or("no mini-app is showing")?;
    if webview.label() != app.label(&live.entry.view_id)
        || !policy::accepts_message(Some(url.as_str()), true, &live.entry.origin)
    {
        return Err("the caller is not the mini-app".to_string());
    }
    Ok((live.entry.clone(), Arc::clone(&live.host)))
}

#[tauri::command]
pub async fn sub_bridge_request(
    webview: Webview,
    sub: Scoped<SubScope>,
    message: String,
) -> Result<(), String> {
    let (entry, host) = caller(&webview, &sub)?;
    if entry.dev
        && let Ok(value) = serde_json::from_str::<Value>(&message)
        && let Some((level, text)) = mini_app::console_line(&value)
    {
        sub.sub.journal.record("console", level, text);
        return Ok(());
    }
    let (level, text) = mini_app::bridge_line(false, &message);
    sub.sub.journal.record("bridge", level, text);
    host.handle_message(&message).await;
    Ok(())
}

#[tauri::command]
pub fn sub_close_request(webview: Webview, sub: Scoped<SubScope>) -> Result<(), String> {
    let (entry, _) = caller(&webview, &sub)?;
    if !person_closes(&sub, &entry.view_id, "back") {
        return Ok(());
    }
    close_view(&sub, Some(&entry.view_id), "user", None).map_err(|r| r.message().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_entry_json_names_the_trust_and_the_dev_flag() {
        let request = parse_dev("http://localhost:5100/").expect("request");
        let views = subview::Views::default();
        let entry = views.open(&request, true).expect("open");
        let value = entry_json(&entry);
        assert_eq!(value["trust"], "reviewed");
        assert_eq!(value["dev"], true);
        assert_eq!(value["origin"], "http://localhost:5100");
        assert_eq!(value["viewId"], "sub-1");
    }

    #[tokio::test]
    async fn the_manifest_is_read_from_the_well_known_path_with_a_size_cap() {
        let dir = tempfile::tempdir().expect("dir");
        let root = dir.path().join("app");
        std::fs::create_dir_all(root.join(".well-known")).expect("mkdir");
        std::fs::write(root.join("index.html"), "x").expect("index");
        std::fs::write(
            root.join(".well-known/chatic-app.json"),
            r#"{"manifestVersion":1,"name":"Dev","display":"clean"}"#,
        )
        .expect("manifest");
        let served = serve(&root.canonicalize().expect("root"), None).expect("serve");
        let origin = format!("http://localhost:{}", served.port);
        let json = fetch_manifest(&origin).await.expect("manifest");
        let manifest = policy::read_manifest(&json);
        assert_eq!(manifest.name.as_deref(), Some("Dev"));
        assert_eq!(manifest.display, Some(Display::Clean));

        std::fs::write(
            root.join(".well-known/chatic-app.json"),
            format!("{{\"name\":\"{}\"}}", "x".repeat(MANIFEST_LIMIT)),
        )
        .expect("big");
        assert!(fetch_manifest(&origin).await.is_none());
        std::fs::remove_file(root.join(".well-known/chatic-app.json")).expect("rm");
        assert!(fetch_manifest(&origin).await.is_none());
    }

    #[test]
    fn meta_tags_read_only_what_is_written_in_the_file() {
        let html = r#"<!doctype html><html><head>
            <title>Quiz &amp; tab</title>
            <!-- <meta name="chatic:display" content="titled"> -->
            <script>document.head.append('<meta name="chatic:permissions" content="userKey">')</script>
            <template><meta name="application-name" content="Hidden"></template>
            <META content=" clean " NAME="Chatic:Display">
            <meta name="chatic:permissions" content=" share , userKey,,camera">
            </head><body></body></html>"#;
        let json = meta_manifest(html).expect("has tags");
        assert_eq!(json["name"], "Quiz & tab");
        assert_eq!(json["display"], "clean");
        assert_eq!(json["permissions"], json!(["share", "userKey", "camera"]));
        let manifest = policy::read_manifest(&json);
        assert_eq!(manifest.name.as_deref(), Some("Quiz & tab"));
        assert_eq!(manifest.display, Some(Display::Clean));
        assert!(manifest.user_key);
    }

    #[test]
    fn a_page_without_the_shell_tags_has_no_meta_manifest() {
        let html = r#"<html><head><title>Plain</title><meta name="description" content="x"></head></html>"#;
        assert!(meta_manifest(html).is_none());
    }

    #[test]
    fn wrong_meta_values_fall_back_to_the_defaults() {
        let long = "x".repeat(101);
        let html = format!(
            r#"<head><meta name="application-name" content="{long}"><meta name="chatic:display" content="tv"><meta name="chatic:permissions" content="camera"></head>"#
        );
        let manifest = policy::read_manifest(&meta_manifest(&html).expect("has tags"));
        assert_eq!(manifest.name, None);
        assert_eq!(manifest.display, None);
        assert!(!manifest.user_key);
        let named =
            meta_manifest("<meta name=\"application-name\" content=\" Do&#x55;\u{0}  Quiz \">")
                .expect("has tags");
        assert_eq!(named["name"], "DoU Quiz");
    }

    #[tokio::test]
    async fn the_page_tags_come_first_and_the_manifest_is_read_only_without_them() {
        let dir = tempfile::tempdir().expect("dir");
        let root = dir.path().join("app");
        std::fs::create_dir_all(root.join(".well-known")).expect("mkdir");
        let tags = r#"<head><meta name="application-name" content="Tags"><meta name="chatic:display" content="titled"></head>"#;
        let manifest = r#"{"manifestVersion":1,"name":"Manifest","display":"clean","permissions":["userKey"]}"#;
        std::fs::write(root.join("index.html"), tags).expect("tags only");
        let served = serve(&root.canonicalize().expect("root"), None).expect("serve");
        let origin = format!("http://localhost:{}", served.port);

        let only_tags = policy::read_manifest(&fetch_declared(&origin).await.expect("tags"));
        assert_eq!(only_tags.name.as_deref(), Some("Tags"));
        assert_eq!(only_tags.display, Some(Display::Titled));

        std::fs::write(root.join(".well-known/chatic-app.json"), manifest).expect("both");
        let both = policy::read_manifest(&fetch_declared(&origin).await.expect("both"));
        assert_eq!(both.name.as_deref(), Some("Tags"));
        assert!(!both.user_key);

        std::fs::write(root.join("index.html"), "<title>Plain</title>").expect("manifest only");
        let only_manifest =
            policy::read_manifest(&fetch_declared(&origin).await.expect("manifest"));
        assert_eq!(only_manifest.name.as_deref(), Some("Manifest"));
        assert!(only_manifest.user_key);

        std::fs::remove_file(root.join(".well-known/chatic-app.json")).expect("neither");
        assert!(fetch_declared(&origin).await.is_none());
    }

    #[tokio::test]
    async fn one_time_limit_covers_the_document_and_the_manifest() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind");
        let origin = format!("http://{}", listener.local_addr().expect("addr"));
        tokio::spawn(async move {
            let mut held = Vec::new();
            while let Ok((stream, _)) = listener.accept().await {
                held.push(stream);
            }
        });
        let started = std::time::Instant::now();
        assert!(
            fetch_declared_within(&origin, Duration::from_millis(300))
                .await
                .is_none()
        );
        assert!(started.elapsed() < Duration::from_millis(1500));
    }

    fn trust_of(url: &str) -> Result<(), Refusal> {
        let request = parse_open(&json!({ "url": url })).expect("parses");
        within_scope(&request)
    }

    #[test]
    fn only_hub_hosts_open_and_any_other_https_page_is_refused() {
        assert_eq!(trust_of("https://apps.chatic.io/x"), Ok(()));
        assert_eq!(trust_of("https://apps-dev.chatic.io/x"), Ok(()));
        assert_eq!(trust_of("https://mini.apps.chatic.io/x"), Ok(()));
        assert_eq!(trust_of("https://evil.example/x"), Err(Refusal::NotAllowed));
        assert_eq!(
            trust_of("https://apps.chatic.io.evil.example/x"),
            Err(Refusal::NotAllowed)
        );
    }
}
