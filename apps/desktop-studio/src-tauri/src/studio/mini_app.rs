use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::{Map, Value, json};

use super::kind::{self, ProfileKind};
use crate::profile_host::{Host, ProfileHost};

pub const JOURNAL_MAX: usize = 300;
pub const CONSOLE_TEXT_MAX: usize = 2000;
pub const CONSOLE_TYPE: &str = "StudioConsole";
const CONSOLE_LEVELS: [&str; 5] = ["log", "info", "warn", "error", "debug"];

#[derive(Default)]
pub struct Journal {
    inner: Mutex<Lines>,
}

#[derive(Default)]
struct Lines {
    next: u64,
    entries: VecDeque<Value>,
}

impl Journal {
    pub fn record(&self, source: &str, level: &str, text: String) {
        self.record_at(now_ms(), source, level, text);
    }

    fn record_at(&self, at: u64, source: &str, level: &str, text: String) {
        let mut lines = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        lines.next += 1;
        let seq = lines.next;
        lines.entries.push_back(
            json!({ "seq": seq, "at": at, "source": source, "level": level, "text": text }),
        );
        while lines.entries.len() > JOURNAL_MAX {
            lines.entries.pop_front();
        }
    }

    pub fn since(&self, cursor: u64) -> Value {
        let lines = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let first = lines
            .entries
            .front()
            .and_then(|entry| entry["seq"].as_u64());
        let reset = cursor > lines.next || first.is_some_and(|first| cursor + 1 < first);
        let entries: Vec<Value> = lines
            .entries
            .iter()
            .filter(|entry| reset || entry["seq"].as_u64().is_some_and(|seq| seq > cursor))
            .cloned()
            .collect();
        json!({ "entries": entries, "cursor": lines.next, "reset": reset })
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn cut(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

pub fn console_line(message: &Value) -> Option<(&'static str, String)> {
    if message["type"].as_str() != Some(CONSOLE_TYPE) {
        return None;
    }
    let level = message["data"]["level"].as_str().unwrap_or("log");
    let level = match CONSOLE_LEVELS.iter().find(|known| **known == level) {
        Some(&"log") | None => "info",
        Some(known) => known,
    };
    let text = message["data"]["text"].as_str().unwrap_or("");
    Some((level, cut(text, CONSOLE_TEXT_MAX)))
}

pub fn bridge_line(to_page: bool, message: &str) -> (&'static str, String) {
    let arrow = if to_page {
        "shell → page"
    } else {
        "page → shell"
    };
    let Ok(value) = serde_json::from_str::<Value>(message) else {
        return (
            "warn",
            format!("{arrow} (not JSON, {} bytes)", message.len()),
        );
    };
    let kind = value["type"]
        .as_str()
        .map_or("(no type)".to_string(), |kind| cut(kind, 80));
    match (to_page, value.get("success").and_then(Value::as_bool)) {
        (true, Some(false)) => {
            let code = value["error"]["code"].as_str().unwrap_or("error");
            ("error", format!("{arrow} {kind} {}", cut(code, 80)))
        }
        (true, Some(true)) => ("info", format!("{arrow} {kind} ok")),
        _ => ("info", format!("{arrow} {kind}")),
    }
}

pub const CONSOLE_SCRIPT: &str = "(function () {
if (window.__douStudioConsole) return;
const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
if (!invoke) return;
Object.defineProperty(window, '__douStudioConsole', { value: true });
const show = function (value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack || String(value);
    try { return JSON.stringify(value); } catch (e) { return String(value); }
};
const send = function (level, text) {
    const message = JSON.stringify({ type: 'StudioConsole', data: { level: level, text: String(text).slice(0, 2000) } });
    invoke('sub_bridge_request', { message: message }).catch(function () {});
};
['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    const original = console[level];
    console[level] = function () {
        try { send(level, Array.prototype.map.call(arguments, show).join(' ')); } catch (e) {}
        return original.apply(console, arguments);
    };
});
window.addEventListener('error', function (event) { send('error', event.message || 'error'); });
window.addEventListener('unhandledrejection', function (event) { send('error', 'unhandled rejection: ' + show(event.reason)); });
})();";

pub fn check_source(text: &str) -> Result<String, String> {
    let text = text.trim();
    let usable = text
        .get(..8)
        .is_some_and(|p| p.eq_ignore_ascii_case("https://"))
        || subview::local_origin_of(text).is_some();
    if !usable || url::Url::parse(text).is_err() {
        return Err("a mini-app address is https, or http on localhost".to_string());
    }
    Ok(text.to_string())
}

pub fn check_params(params: Option<&Value>) -> Result<Value, String> {
    match params {
        None | Some(Value::Null) => Ok(Value::Object(Map::new())),
        Some(Value::Object(map))
            if Value::Object(map.clone()).to_string().len() <= subview::DATA_LIMIT =>
        {
            Ok(Value::Object(map.clone()))
        }
        Some(Value::Object(_)) => Err(format!("params are at most {} bytes", subview::DATA_LIMIT)),
        Some(_) => Err("params are an object".to_string()),
    }
}

fn mini_app_profile(host: &ProfileHost) -> Result<(), String> {
    match kind::read(host.paths.root()) {
        ProfileKind::MiniApp => Ok(()),
        ProfileKind::DouWeb => Err("not_mini_app: this is a DoU web profile; the mini-app tab belongs to a mini-app profile".to_string()),
    }
}

fn config_path(host: &ProfileHost) -> std::path::PathBuf {
    host.paths.app_json()
}

pub fn view(host: &ProfileHost) -> Value {
    let config = crate::app_source::AppConfig::load(&config_path(host));
    let views = crate::handlers::list_views(host);
    json!({
        "kind": kind::read(host.paths.root()).as_str(),
        "source": config.mini_app,
        "params": config.mini_params.unwrap_or_else(|| Value::Object(Map::new())),
        "view": views.into_iter().next(),
    })
}

pub fn open(host: &ProfileHost, source: &str, params: Option<&Value>) -> Result<Value, String> {
    mini_app_profile(host)?;
    let source = check_source(source)?;
    let params = check_params(params)?;
    if let Some(open) = crate::handlers::list_views(host).first() {
        let view_id = open["viewId"].as_str().map(str::to_string);
        crate::handlers::close_by_host(host, view_id.as_deref())
            .map_err(|refusal| refusal.message().to_string())?;
    }
    let (entry, _) = crate::handlers::open_host_source_with(host, &source, None, &params)?;
    let path = config_path(host);
    let mut config = crate::app_source::AppConfig::load(&path);
    config.mini_app = Some(source.clone());
    config.mini_params = (params.as_object().is_some_and(|map| !map.is_empty())).then_some(params);
    config.save(&path).map_err(|e| e.to_string())?;
    host.log(&format!(
        "mini-app {} opened from the Studio panel",
        entry.view_id
    ));
    Ok(crate::handlers::entry_json(&entry))
}

pub fn close(host: &ProfileHost) -> Result<Value, String> {
    let current = crate::handlers::list_views(host)
        .first()
        .and_then(|view| view["viewId"].as_str().map(str::to_string));
    match current {
        Some(id) => crate::handlers::close_by_host(host, Some(&id))
            .map(|()| json!({ "closed": true, "viewId": id }))
            .map_err(|refusal| refusal.message().to_string()),
        None => Ok(json!({ "closed": false, "viewId": Value::Null })),
    }
}

#[tauri::command]
pub fn studio_mini_app(host: Host) -> Value {
    view(&host)
}

#[tauri::command]
pub fn studio_mini_app_open(
    host: Host,
    source: String,
    params: Option<Value>,
) -> Result<Value, String> {
    open(&host, &source, params.as_ref())
}

#[tauri::command]
pub fn studio_mini_app_close(host: Host) -> Result<Value, String> {
    close(&host)
}

#[tauri::command]
pub fn studio_mini_app_log(host: Host, cursor: u64) -> Value {
    match crate::handlers::journal_of(&host) {
        Some(journal) => journal.since(cursor),
        None => json!({ "entries": [], "cursor": 0, "reset": false }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_journal_keeps_the_last_lines_and_reads_by_cursor() {
        let journal = Journal::default();
        for n in 0..(JOURNAL_MAX + 5) {
            journal.record_at(n as u64, "console", "info", format!("line {n}"));
        }
        let all = journal.since(0);
        assert_eq!(all["reset"], true);
        assert_eq!(
            all["entries"].as_array().expect("entries").len(),
            JOURNAL_MAX
        );
        assert_eq!(all["entries"][0]["text"], "line 5");
        let cursor = all["cursor"].as_u64().expect("cursor");
        journal.record_at(1, "bridge", "info", "next".to_string());
        let fresh = journal.since(cursor);
        assert_eq!(fresh["reset"], false);
        assert_eq!(fresh["entries"].as_array().expect("entries").len(), 1);
        assert_eq!(fresh["entries"][0]["source"], "bridge");
        assert_eq!(journal.since(cursor + 99)["reset"], true);
    }

    #[test]
    fn an_empty_journal_reads_nothing_without_a_reset() {
        let page = Journal::default().since(0);
        assert_eq!(page["reset"], false);
        assert_eq!(page["entries"], json!([]));
    }

    #[test]
    fn a_console_line_keeps_a_known_level_and_cuts_the_text() {
        let long = "x".repeat(CONSOLE_TEXT_MAX + 10);
        let line = console_line(
            &json!({ "type": CONSOLE_TYPE, "data": { "level": "warn", "text": long } }),
        )
        .expect("line");
        assert_eq!(line.0, "warn");
        assert_eq!(line.1.chars().count(), CONSOLE_TEXT_MAX);
        let odd = console_line(
            &json!({ "type": CONSOLE_TYPE, "data": { "level": "trace", "text": "a" } }),
        );
        assert_eq!(odd, Some(("info", "a".to_string())));
        assert_eq!(console_line(&json!({ "type": "Ping" })), None);
    }

    #[test]
    fn a_bridge_line_names_the_type_and_the_outcome_but_not_the_data() {
        let asked = bridge_line(
            false,
            r#"{"type":"GetSubWebViewStorage","data":{"key":"secret"}}"#,
        );
        assert_eq!(
            asked,
            ("info", "page → shell GetSubWebViewStorage".to_string())
        );
        let answered = bridge_line(
            true,
            r#"{"type":"OnGetSubWebViewUserKey","success":true,"data":{"key":"k"}}"#,
        );
        assert_eq!(
            answered,
            ("info", "shell → page OnGetSubWebViewUserKey ok".to_string())
        );
        let refused = bridge_line(
            true,
            r#"{"type":"OnSetSubWebViewStorage","success":false,"error":{"code":"QUOTA_EXCEEDED"}}"#,
        );
        assert_eq!(
            refused,
            (
                "error",
                "shell → page OnSetSubWebViewStorage QUOTA_EXCEEDED".to_string()
            )
        );
        assert_eq!(bridge_line(false, "hi").0, "warn");
    }

    #[test]
    fn the_panel_opens_https_and_localhost_only() {
        assert!(check_source("https://calc.apps.chatic.io/").is_ok());
        assert!(check_source(" http://localhost:5173/ ").is_ok());
        for bad in [
            "http://example.com/",
            "http://127.0.0.1:5173/",
            "file:///tmp/a",
            "calc",
            "",
        ] {
            assert!(check_source(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn params_are_a_small_object() {
        assert_eq!(check_params(None).expect("none"), json!({}));
        assert_eq!(
            check_params(Some(&json!({ "cloudId": "c" }))).expect("ok"),
            json!({ "cloudId": "c" })
        );
        assert!(check_params(Some(&json!([1]))).is_err());
        let big = json!({ "a": "x".repeat(subview::DATA_LIMIT) });
        assert!(check_params(Some(&big)).is_err());
    }
}
