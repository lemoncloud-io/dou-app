use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{SyncSender, sync_channel};
use std::time::{Duration, Instant};

use serde_json::{Map, Value, json};

use super::state::Area;
use crate::profile_host::ProfileHost;

pub const PAGE_TIMEOUT: Duration = Duration::from_secs(5);
pub const TEXT_MAX: usize = 10_000;
pub const SELECTOR_MAX: usize = 1_000;
pub const QUERY_MAX: u64 = 500;
pub const SCROLL_MAX: f64 = 1_000_000.0;
pub const REPLY_MAX: usize = 1024 * 1024;
pub const SCRIPT_MAX: usize = 100_000;
pub const EVAL_RESULT_MAX: usize = 64 * 1024;
pub const EVAL_TIMEOUT_MAX_MS: u64 = 30_000;
pub const EXPECT_TIMEOUT_MAX_MS: u64 = 5_000;
pub const PATH_MAX: usize = 2_048;
pub const ROLE_MAX: usize = 40;
pub const COUNT_MAX: u64 = 100_000;
pub const CANDIDATES_MAX: usize = 10;
pub const EXPECT_STEP: Duration = Duration::from_millis(100);
pub const NAVIGATE_SETTLE: Duration = Duration::from_millis(300);
const LOCATION: &str = "page.location";

const METHODS: [&str; 8] = [
    "page.scroll",
    "page.click",
    "page.type",
    "page.key",
    "page.query",
    "page.eval",
    "page.expect",
    "page.navigate",
];

const EXPECT_FLAGS: [&str; 5] = ["visible", "enabled", "checked", "expanded", "selected"];

const NAMED_KEYS: [&str; 13] = [
    "Enter",
    "Escape",
    "Tab",
    "Backspace",
    "Delete",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
];

const MODIFIERS: [&str; 4] = ["shift", "ctrl", "alt", "meta"];

const PAGE_CODES: [&str; 11] = [
    "not_found",
    "ambiguous",
    "stale_ref",
    "bad_target",
    "not_editable",
    "bad_params",
    "page_failed",
    "page_timeout",
    "script_failed",
    "not_serialisable",
    "too_large",
];

const SCRIPT: &str = include_str!("input.js");
const EVAL_SCRIPT: &str = include_str!("eval.js");

#[derive(Debug, Clone, PartialEq)]
pub struct PageError {
    pub code: &'static str,
    pub message: String,
    pub area: Option<Area>,
    pub candidates: Option<Value>,
}

impl PageError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            area: None,
            candidates: None,
        }
    }

    fn bad(message: impl Into<String>) -> Self {
        Self::new("bad_params", message)
    }

    pub fn to_json(&self) -> Value {
        let mut out = json!({ "code": self.code, "message": self.message, "area": self.area.map(Area::name) });
        if let Some(candidates) = &self.candidates {
            out["candidates"] = candidates.clone();
        }
        out
    }
}

pub fn is_page_method(method: &str) -> bool {
    METHODS.contains(&method)
}

pub fn area_of(method: &str) -> Area {
    match method {
        "page.query" | "page.expect" => Area::Shot,
        "page.eval" => Area::Eval,
        _ => Area::Input,
    }
}

pub fn eval_allowed(origin: &str) -> bool {
    crate::app_source::is_loopback_web(origin)
}

pub fn eval_refused(origin: &str) -> PageError {
    PageError {
        code: "not_allowed",
        message: format!(
            "page_eval runs only on a profile whose page is a local web (localhost or 127.0.0.1); this profile shows {origin}"
        ),
        area: Some(Area::Eval),
        candidates: None,
    }
}

pub fn timeout_of(method: &str, params: &Value) -> Duration {
    match (method, params["timeoutMs"].as_u64()) {
        ("page.eval", Some(ms)) => Duration::from_millis(ms),
        _ => PAGE_TIMEOUT,
    }
}

fn finite(value: &Value, name: &str, limit: f64) -> Result<f64, PageError> {
    value
        .as_f64()
        .filter(|n| n.is_finite() && n.abs() <= limit)
        .ok_or_else(|| PageError::bad(format!("{name} must be a number within ±{limit}")))
}

fn target(value: &Value, required: bool) -> Result<Option<Value>, PageError> {
    let object = match value {
        Value::Null if !required => return Ok(None),
        Value::Object(object) => object,
        _ => {
            return Err(PageError::bad(
                "target must be { ref }, { role, name? }, { selector }, { text } or { x, y }",
            ));
        }
    };
    let kinds = ["ref", "role", "selector", "text", "x"]
        .iter()
        .filter(|key| object.contains_key(**key))
        .count();
    if kinds != 1 || (object.contains_key("name") && !object.contains_key("role")) {
        return Err(PageError::bad(
            "target takes exactly one of ref, role (with an optional name), selector, text, or x and y",
        ));
    }
    if let Some(reference) = object.get("ref") {
        return match reference.as_str() {
            Some(text) if is_ref(text) => Ok(Some(json!({ "ref": text }))),
            _ => Err(PageError::bad(
                "target.ref must be a ref page_query gave, such as e12",
            )),
        };
    }
    if let Some(role) = object.get("role") {
        let role = match role.as_str() {
            Some(text)
                if (1..=ROLE_MAX).contains(&text.len())
                    && text.chars().all(|c| c.is_ascii_lowercase()) =>
            {
                text
            }
            _ => {
                return Err(PageError::bad(format!(
                    "target.role must be 1 to {ROLE_MAX} lower-case letters, such as button or link"
                )));
            }
        };
        return match object.get("name") {
            None => Ok(Some(json!({ "role": role }))),
            Some(name) => match name.as_str() {
                Some(text) if !text.trim().is_empty() && text.len() <= SELECTOR_MAX => {
                    Ok(Some(json!({ "role": role, "name": text })))
                }
                _ => Err(PageError::bad(format!(
                    "target.name must be 1 to {SELECTOR_MAX} characters"
                ))),
            },
        };
    }
    if let Some(selector) = object.get("selector") {
        return match selector.as_str() {
            Some(text) if !text.trim().is_empty() && text.len() <= SELECTOR_MAX => {
                Ok(Some(json!({ "selector": text })))
            }
            _ => Err(PageError::bad(format!(
                "target.selector must be 1 to {SELECTOR_MAX} characters"
            ))),
        };
    }
    if let Some(text) = object.get("text") {
        return match text.as_str() {
            Some(text) if !text.trim().is_empty() && text.len() <= SELECTOR_MAX => {
                Ok(Some(json!({ "text": text })))
            }
            _ => Err(PageError::bad(format!(
                "target.text must be 1 to {SELECTOR_MAX} characters"
            ))),
        };
    }
    let x = finite(
        object.get("x").unwrap_or(&Value::Null),
        "target.x",
        SCROLL_MAX,
    )?;
    let y = finite(
        object.get("y").unwrap_or(&Value::Null),
        "target.y",
        SCROLL_MAX,
    )?;
    Ok(Some(json!({ "x": x, "y": y })))
}

fn is_ref(text: &str) -> bool {
    let digits = text.strip_prefix('e').unwrap_or_default();
    (1..=12).contains(&digits.len())
        && digits.chars().all(|c| c.is_ascii_digit())
        && !digits.starts_with('0')
}

fn expectation(params: &Value) -> Result<Value, PageError> {
    let mut out = Map::new();
    for flag in EXPECT_FLAGS {
        match &params[flag] {
            Value::Null => {}
            Value::Bool(want) => {
                out.insert(flag.into(), json!(want));
            }
            Value::String(mixed) if flag == "checked" && mixed == "mixed" => {
                out.insert(flag.into(), json!("mixed"));
            }
            _ => return Err(PageError::bad(format!("{flag} must be a boolean"))),
        }
    }
    for field in ["value", "text"] {
        match &params[field] {
            Value::Null => {}
            Value::String(text)
                if text.chars().count() <= TEXT_MAX
                    && (field == "value" || !text.trim().is_empty()) =>
            {
                out.insert(field.into(), json!(text));
            }
            _ => {
                return Err(PageError::bad(format!(
                    "{field} must be a string of at most {TEXT_MAX} characters"
                )));
            }
        }
    }
    match &params["count"] {
        Value::Null => {}
        count => match count.as_u64().filter(|n| *n <= COUNT_MAX) {
            Some(n) => {
                out.insert("count".into(), json!(n));
            }
            None => return Err(PageError::bad(format!("count must be 0 to {COUNT_MAX}"))),
        },
    }
    if out.is_empty() {
        return Err(PageError::bad(
            "expect needs at least one of visible, enabled, checked, expanded, selected, value, text or count",
        ));
    }
    Ok(Value::Object(out))
}

fn app_path(value: &Value) -> Result<String, PageError> {
    match value.as_str() {
        Some(path)
            if path.starts_with('/')
                && !path.starts_with("//")
                && path.len() <= PATH_MAX
                && !path.contains('\\')
                && !path.chars().any(char::is_control) =>
        {
            Ok(path.to_string())
        }
        _ => Err(PageError::bad(format!(
            "path must start with one / (not //), hold no backslash or control character, and be at most {PATH_MAX} bytes"
        ))),
    }
}

fn axis_pair(value: &Value, name: &str, ends: bool) -> Result<Value, PageError> {
    let Value::Object(object) = value else {
        return Err(PageError::bad(format!("{name} must be {{ x?, y? }}")));
    };
    if object.keys().any(|key| key != "x" && key != "y") || object.is_empty() {
        return Err(PageError::bad(format!("{name} takes x and/or y")));
    }
    let mut out = Map::new();
    for (key, item) in object {
        let entry = match item.as_str() {
            Some("end") if ends => json!("end"),
            Some("start") if ends => json!(0),
            _ => json!(finite(item, &format!("{name}.{key}"), SCROLL_MAX)?),
        };
        out.insert(key.clone(), entry);
    }
    Ok(Value::Object(out))
}

fn key_name(value: &Value) -> Result<String, PageError> {
    let key = value.as_str().unwrap_or_default();
    let single = key.chars().count() == 1 && !key.chars().any(char::is_control);
    if NAMED_KEYS.contains(&key) || single {
        Ok(key.to_string())
    } else {
        Err(PageError::bad(format!(
            "key must be one character or one of {}",
            NAMED_KEYS.join(", ")
        )))
    }
}

fn modifiers(value: &Value) -> Result<Vec<String>, PageError> {
    match value {
        Value::Null => Ok(Vec::new()),
        Value::Array(items) => items
            .iter()
            .map(|item| match item.as_str() {
                Some(name) if MODIFIERS.contains(&name) => Ok(name.to_string()),
                _ => Err(PageError::bad(format!(
                    "modifiers take {}",
                    MODIFIERS.join(", ")
                ))),
            })
            .collect(),
        _ => Err(PageError::bad("modifiers must be a list")),
    }
}

pub fn checked(method: &str, params: &Value) -> Result<Value, PageError> {
    let params = match params {
        Value::Null => &Value::Object(Map::new()),
        Value::Object(_) => params,
        _ => return Err(PageError::bad("params must be an object")),
    };
    let mut out = Map::new();
    let insert_target = |out: &mut Map<String, Value>, required: bool| {
        target(&params["target"], required).map(|found| {
            if let Some(found) = found {
                out.insert("target".into(), found);
            }
        })
    };
    match method {
        "page.click" => insert_target(&mut out, true)?,
        "page.type" => {
            insert_target(&mut out, false)?;
            let clears = params["clear"] == json!(true);
            match params["text"].as_str() {
                Some(text) if (clears || !text.is_empty()) && text.chars().count() <= TEXT_MAX => {
                    out.insert("text".into(), json!(text));
                }
                _ => {
                    return Err(PageError::bad(format!(
                        "text must be 1 to {TEXT_MAX} characters, or empty with clear true"
                    )));
                }
            }
            match &params["clear"] {
                Value::Null => {}
                Value::Bool(clear) => {
                    out.insert("clear".into(), json!(clear));
                }
                _ => return Err(PageError::bad("clear must be a boolean")),
            }
        }
        "page.key" => {
            insert_target(&mut out, false)?;
            out.insert("key".into(), json!(key_name(&params["key"])?));
            out.insert("modifiers".into(), json!(modifiers(&params["modifiers"])?));
        }
        "page.scroll" => {
            insert_target(&mut out, false)?;
            match (&params["by"], &params["to"]) {
                (Value::Null, Value::Null) | (Value::Object(_), Value::Object(_)) => {
                    return Err(PageError::bad("page.scroll takes by or to, not both"));
                }
                (by, Value::Null) => {
                    out.insert("by".into(), axis_pair(by, "by", false)?);
                }
                (Value::Null, to) => {
                    out.insert("to".into(), axis_pair(to, "to", true)?);
                }
                _ => return Err(PageError::bad("page.scroll takes by or to, not both")),
            }
        }
        "page.query" => {
            insert_target(&mut out, false)?;
            match &params["limit"] {
                Value::Null => {}
                limit => match limit.as_u64().filter(|n| (1..=QUERY_MAX).contains(n)) {
                    Some(n) => {
                        out.insert("limit".into(), json!(n));
                    }
                    None => {
                        return Err(PageError::bad(format!("limit must be 1 to {QUERY_MAX}")));
                    }
                },
            }
        }
        "page.expect" => {
            insert_target(&mut out, true)?;
            out.insert("expect".into(), expectation(&params["expect"])?);
            match &params["timeoutMs"] {
                Value::Null => {}
                ms => match ms.as_u64().filter(|n| *n <= EXPECT_TIMEOUT_MAX_MS) {
                    Some(n) => {
                        out.insert("timeoutMs".into(), json!(n));
                    }
                    None => {
                        return Err(PageError::bad(format!(
                            "timeoutMs must be 0 to {EXPECT_TIMEOUT_MAX_MS}"
                        )));
                    }
                },
            }
        }
        "page.navigate" => {
            out.insert("path".into(), json!(app_path(&params["path"])?));
        }
        LOCATION => {}
        "page.eval" => {
            match params["script"].as_str() {
                Some(script) if !script.trim().is_empty() && script.len() <= SCRIPT_MAX => {
                    out.insert("script".into(), json!(script));
                }
                _ => {
                    return Err(PageError::bad(format!(
                        "script must be 1 to {SCRIPT_MAX} bytes of JavaScript"
                    )));
                }
            }
            match &params["timeoutMs"] {
                Value::Null => {}
                ms => match ms
                    .as_u64()
                    .filter(|n| (1..=EVAL_TIMEOUT_MAX_MS).contains(n))
                {
                    Some(n) => {
                        out.insert("timeoutMs".into(), json!(n));
                    }
                    None => {
                        return Err(PageError::bad(format!(
                            "timeoutMs must be 1 to {EVAL_TIMEOUT_MAX_MS}"
                        )));
                    }
                },
            }
        }
        _ => return Err(PageError::bad(format!("unknown page method {method}"))),
    }
    Ok(Value::Object(out))
}

pub fn js_literal(value: &Value) -> String {
    serde_json::to_string(value)
        .unwrap_or_else(|_| "null".to_string())
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
        .replace('<', "\\u003c")
}

pub fn script(
    origin: &str,
    id: &str,
    method: &str,
    params: &Value,
    deadline_ms: u64,
    ref_from: u64,
) -> String {
    let body = if method == "page.eval" {
        EVAL_SCRIPT
    } else {
        SCRIPT
    };
    format!(
        "(() => {{\nif (location.origin !== {origin}) return;\nconst ID = {id};\nconst METHOD = {method};\nconst PARAMS = {params};\nconst DEADLINE = {deadline_ms};\nconst REF_FROM = {ref_from};\n{body}\n}})();",
        origin = js_literal(&json!(origin)),
        id = js_literal(&json!(id)),
        method = js_literal(&json!(method)),
        params = js_literal(params),
    )
}

#[derive(Default)]
pub struct PageReplies {
    waiting: Mutex<HashMap<String, SyncSender<Value>>>,
    ref_next: AtomicU64,
}

impl PageReplies {
    fn wait_for(&self, id: &str) -> std::sync::mpsc::Receiver<Value> {
        let (sender, receiver) = sync_channel(1);
        self.waiting
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .insert(id.to_string(), sender);
        receiver
    }

    fn forget(&self, id: &str) {
        self.waiting
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(id);
    }

    pub fn ref_from(&self) -> u64 {
        self.ref_next.load(Ordering::Relaxed).max(1)
    }

    pub fn deliver(&self, id: &str, reply: Value) -> bool {
        if let Some(next) = reply["refNext"].as_u64() {
            self.ref_next.fetch_max(next, Ordering::Relaxed);
        }
        let sender = self
            .waiting
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(id);
        sender.is_some_and(|sender| sender.try_send(reply).is_ok())
    }

    #[cfg(test)]
    fn pending(&self) -> usize {
        self.waiting
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .len()
    }
}

pub fn outcome(reply: Value) -> Result<Value, PageError> {
    if reply["ok"] == true {
        return Ok(reply.get("result").cloned().unwrap_or(Value::Null));
    }
    let limit = match reply["code"].as_str() {
        Some("ambiguous") => 4_000,
        Some("script_failed") => 2_000,
        _ => 500,
    };
    let code = reply["code"]
        .as_str()
        .and_then(|code| PAGE_CODES.iter().find(|known| **known == code).copied())
        .unwrap_or("page_failed");
    let message: String = reply["message"]
        .as_str()
        .unwrap_or("the page could not do this")
        .chars()
        .take(limit)
        .collect();
    let mut error = PageError::new(code, message);
    if code == "ambiguous" {
        error.candidates = reply["candidates"]
            .as_array()
            .map(|list| Value::Array(list.iter().take(CANDIDATES_MAX).cloned().collect()));
    }
    Err(error)
}

pub fn capped(method: &str, result: Value) -> Result<Value, PageError> {
    if method != "page.eval" {
        return Ok(result);
    }
    let size = result.to_string().len();
    if size > EVAL_RESULT_MAX {
        return Err(PageError::new(
            "too_large",
            format!("the result is {size} bytes as JSON; return at most {EVAL_RESULT_MAX}"),
        ));
    }
    Ok(result)
}

pub fn await_reply(
    replies: &PageReplies,
    id: &str,
    send: impl FnOnce() -> Result<(), String>,
    timeout: Duration,
) -> Result<Value, PageError> {
    let receiver = replies.wait_for(id);
    if let Err(error) = send() {
        replies.forget(id);
        return Err(PageError::new("page_failed", error));
    }
    let reply = receiver.recv_timeout(timeout);
    replies.forget(id);
    match reply {
        Ok(reply) => outcome(reply),
        Err(_) => Err(PageError::new(
            "page_timeout",
            format!(
                "the page did not answer within {} s; it may be loading or busy, and an action it had already started may still have happened, so check with page_query or a screenshot before trying again",
                timeout.as_secs_f64()
            ),
        )),
    }
}

fn retried(error: &PageError) -> bool {
    matches!(error.code, "not_found" | "ambiguous")
}

pub fn expect_until(
    wait: Duration,
    step: Duration,
    mut attempt: impl FnMut() -> Result<Value, PageError>,
) -> Result<Value, PageError> {
    let until = Instant::now() + wait;
    loop {
        let outcome = attempt();
        let passed = matches!(&outcome, Ok(answer) if answer["ok"] == true);
        let done = match &outcome {
            Ok(_) => passed,
            Err(error) => !retried(error),
        };
        if done || Instant::now() + step > until {
            return outcome;
        }
        std::thread::sleep(step);
    }
}

fn expect_wait(params: &Value) -> Duration {
    Duration::from_millis(params["timeoutMs"].as_u64().unwrap_or(0))
}

pub fn request(host: &ProfileHost, method: &str, params: &Value) -> Result<Value, PageError> {
    if method == "page.expect" {
        let params = checked(method, params)?;
        let wait = expect_wait(&params);
        let mut once = params.clone();
        if let Some(object) = once.as_object_mut() {
            object.remove("timeoutMs");
        }
        return expect_until(wait, EXPECT_STEP, || request_once(host, method, &once));
    }
    if method == "page.navigate" {
        let moved = request_once(host, method, params)?;
        std::thread::sleep(NAVIGATE_SETTLE);
        return request_once(host, LOCATION, &json!({})).or(Ok(moved));
    }
    request_once(host, method, params)
}

fn request_once(host: &ProfileHost, method: &str, params: &Value) -> Result<Value, PageError> {
    let params = checked(method, params)?;
    let area = area_of(method);
    super::agent_may_with_studio(host, area).map_err(|error| PageError {
        code: "not_allowed",
        message: error.message,
        area: Some(area),
        candidates: None,
    })?;
    let origin = crate::bridge::origin(host)
        .ok_or_else(|| PageError::new("page_failed", "this profile's page is not ready yet"))?;
    if area == Area::Eval && !eval_allowed(&origin) {
        return Err(eval_refused(&origin));
    }
    let timeout = timeout_of(method, &params);
    let replies = host
        .get::<PageReplies>()
        .ok_or_else(|| PageError::new("page_failed", "this profile's page is not ready yet"))?;
    let webview = host
        .main_webview()
        .ok_or_else(|| PageError::new("page_failed", "this profile has no DoU page"))?;
    let id = uuid::Uuid::new_v4().simple().to_string();
    let ref_from = replies.ref_from();
    let started = Instant::now();
    let deadline_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|now| (now + timeout).as_millis() as u64)
        .unwrap_or(0);
    host.log(&format!("page {method} {id} started"));
    let result = await_reply(
        &replies,
        &id,
        || {
            webview
                .eval(script(&origin, &id, method, &params, deadline_ms, ref_from))
                .map_err(|e| e.to_string())
        },
        timeout,
    )
    .and_then(|result| capped(method, result));
    host.log(&format!(
        "page {method} {id} {} in {} ms",
        match &result {
            Ok(_) => "answered",
            Err(error) => error.code,
        },
        started.elapsed().as_millis()
    ));
    result
}

#[tauri::command]
pub fn page_reply(
    webview: tauri::Webview,
    host: crate::profile_host::Host,
    bridge: crate::profile_host::Scoped<crate::bridge::Bridge>,
    id: String,
    reply: Value,
) -> Result<(), String> {
    bridge.admit_web(&webview)?;
    if id.len() > 64 || reply.to_string().len() > REPLY_MAX {
        return Err("the reply is too large".to_string());
    }
    if let Some(replies) = host.get::<PageReplies>() {
        replies.deliver(&id, reply);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOSTILE: [&str; 8] = [
        "\"]'); alert(1); //",
        "</script><script>alert(1)</script>",
        "`${alert(1)}`",
        "a\u{2028}b\u{2029}c",
        "\\\"; alert(1); \"",
        "\n})(); alert(1); (() => {\n",
        "\u{0}\u{1f}",
        "'; }); fetch('https://evil.test'); //",
    ];

    fn literal_round_trips(literal: &str, value: &Value) {
        assert!(!literal.contains('\n'), "{literal}");
        assert!(!literal.contains('\u{2028}') && !literal.contains('\u{2029}'));
        assert!(!literal.contains('<'), "{literal}");
        let back: Value = serde_json::from_str(literal).expect("a JSON literal");
        assert_eq!(&back, value);
    }

    #[test]
    fn hostile_selectors_and_text_stay_inside_their_string_literals() {
        for hostile in HOSTILE {
            for params in [
                json!({ "target": { "selector": hostile } }),
                json!({ "target": { "text": hostile }, "text": hostile }),
            ] {
                let literal = js_literal(&params);
                literal_round_trips(&literal, &params);
                let built = script(
                    "https://dou-dev.chatic.io",
                    "abc",
                    "page.type",
                    &params,
                    42,
                    1,
                );
                let prefix = format!(
                    "(() => {{\nif (location.origin !== \"https://dou-dev.chatic.io\") return;\nconst ID = \"abc\";\nconst METHOD = \"page.type\";\nconst PARAMS = {literal};\nconst DEADLINE = 42;\nconst REF_FROM = 1;\n"
                );
                assert!(built.starts_with(&prefix), "{hostile}");
                assert!(built.ends_with(&format!("{SCRIPT}\n}})();")));
                assert_eq!(built.len(), prefix.len() + SCRIPT.len() + "\n})();".len());
            }
        }
    }

    #[test]
    fn a_hostile_origin_or_id_is_quoted_too() {
        let built = script(
            "https://a\"; alert(1); \"",
            "x\"; alert(2); \"",
            "page.key",
            &json!({}),
            1,
            1,
        );
        assert!(built.contains("location.origin !== \"https://a\\\"; alert(1); \\\"\""));
        assert!(built.contains("const ID = \"x\\\"; alert(2); \\\"\";"));
    }

    #[test]
    fn the_script_answers_through_page_reply_and_checks_the_origin_first() {
        let built = script(
            "https://dou.chatic.io",
            "id",
            "page.query",
            &json!({}),
            7,
            3,
        );
        assert!(built.contains("\nconst DEADLINE = 7;\n"));
        assert!(SCRIPT.contains("if (Date.now() > DEADLINE)"));
        assert!(
            built.starts_with(
                "(() => {\nif (location.origin !== \"https://dou.chatic.io\") return;"
            )
        );
        assert!(
            SCRIPT.contains(
                "invoke('page_reply', { id: ID, reply: { ...reply, refNext: REFS.next } })"
            )
        );
        assert!(!SCRIPT.contains("eval("));
        assert!(!SCRIPT.contains("new Function"));
        assert!(!SCRIPT.contains("innerHTML"));
    }

    #[test]
    fn targets_take_exactly_one_kind() {
        let ok = |params: Value| checked("page.click", &params).expect("ok")["target"].clone();
        assert_eq!(
            ok(json!({ "target": { "selector": "#send" } })),
            json!({ "selector": "#send" })
        );
        assert_eq!(
            ok(json!({ "target": { "text": "Send" } })),
            json!({ "text": "Send" })
        );
        assert_eq!(
            ok(json!({ "target": { "x": 10, "y": 20.5 } })),
            json!({ "x": 10.0, "y": 20.5 })
        );
        for bad in [
            json!({}),
            json!({ "target": "#send" }),
            json!({ "target": {} }),
            json!({ "target": { "selector": "a", "text": "b" } }),
            json!({ "target": { "selector": "" } }),
            json!({ "target": { "selector": "a".repeat(SELECTOR_MAX + 1) } }),
            json!({ "target": { "x": 1 } }),
            json!({ "target": { "x": "1", "y": 2 } }),
            json!({ "target": { "x": f64::MAX, "y": 2 } }),
        ] {
            assert_eq!(
                checked("page.click", &bad).expect_err("bad").code,
                "bad_params",
                "{bad}"
            );
        }
    }

    #[test]
    fn role_name_and_ref_targets_are_checked_like_the_others() {
        let ok = |params: Value| checked("page.click", &params).expect("ok")["target"].clone();
        assert_eq!(
            ok(json!({ "target": { "role": "button", "name": "Send" } })),
            json!({ "role": "button", "name": "Send" })
        );
        assert_eq!(
            ok(json!({ "target": { "role": "tab" } })),
            json!({ "role": "tab" })
        );
        assert_eq!(
            ok(json!({ "target": { "ref": "e12" } })),
            json!({ "ref": "e12" })
        );
        for bad in [
            json!({ "target": { "name": "Send" } }),
            json!({ "target": { "role": "button", "selector": "#a" } }),
            json!({ "target": { "role": "button", "ref": "e1" } }),
            json!({ "target": { "ref": "e1", "text": "Send" } }),
            json!({ "target": { "role": "" } }),
            json!({ "target": { "role": "Button" } }),
            json!({ "target": { "role": "button\"]" } }),
            json!({ "target": { "role": "a".repeat(ROLE_MAX + 1) } }),
            json!({ "target": { "role": "button", "name": " " } }),
            json!({ "target": { "role": "button", "name": 3 } }),
            json!({ "target": { "ref": "12" } }),
            json!({ "target": { "ref": "e" } }),
            json!({ "target": { "ref": "e0" } }),
            json!({ "target": { "ref": "e01" } }),
            json!({ "target": { "ref": "e1x" } }),
            json!({ "target": { "ref": "e1234567890123" } }),
            json!({ "target": { "ref": 1 } }),
        ] {
            assert_eq!(
                checked("page.click", &bad).expect_err("bad").code,
                "bad_params",
                "{bad}"
            );
        }
    }

    #[test]
    fn expect_needs_a_target_an_assertion_and_a_short_wait() {
        let target = json!({ "role": "checkbox", "name": "Mute" });
        assert_eq!(
            checked(
                "page.expect",
                &json!({ "target": target, "expect": { "checked": true, "count": 1, "other": 1 }, "timeoutMs": 2000 })
            )
            .expect("expect"),
            json!({ "target": target, "expect": { "checked": true, "count": 1 }, "timeoutMs": 2000 })
        );
        assert_eq!(
            checked(
                "page.expect",
                &json!({ "target": { "ref": "e3" }, "expect": { "checked": "mixed", "value": "", "text": "Hi" } })
            )
            .expect("expect")["expect"],
            json!({ "checked": "mixed", "value": "", "text": "Hi" })
        );
        assert_eq!(
            checked(
                "page.expect",
                &json!({ "target": { "selector": "li" }, "expect": { "count": 0 }, "timeoutMs": 0 })
            )
            .expect("expect")["expect"],
            json!({ "count": 0 })
        );
        for bad in [
            json!({ "expect": { "visible": true } }),
            json!({ "target": target }),
            json!({ "target": target, "expect": {} }),
            json!({ "target": target, "expect": { "visible": "yes" } }),
            json!({ "target": target, "expect": { "expanded": "mixed" } }),
            json!({ "target": target, "expect": { "text": "" } }),
            json!({ "target": target, "expect": { "value": 3 } }),
            json!({ "target": target, "expect": { "count": -1 } }),
            json!({ "target": target, "expect": { "count": COUNT_MAX + 1 } }),
            json!({ "target": target, "expect": { "count": 1 }, "timeoutMs": EXPECT_TIMEOUT_MAX_MS + 1 }),
            json!({ "target": target, "expect": { "count": 1 }, "timeoutMs": "5" }),
        ] {
            assert_eq!(
                checked("page.expect", &bad).expect_err("bad").code,
                "bad_params",
                "{bad}"
            );
        }
        assert_eq!(
            timeout_of("page.expect", &json!({ "timeoutMs": 3000 })),
            PAGE_TIMEOUT
        );
    }

    #[test]
    fn expect_asks_again_until_it_passes_or_the_wait_ends() {
        let step = Duration::from_millis(5);
        let mut calls = 0;
        let passed = expect_until(Duration::from_secs(1), step, || {
            calls += 1;
            Ok(json!({ "ok": calls == 3, "actual": { "count": calls } }))
        });
        assert_eq!(passed.expect("passed")["actual"]["count"], 3);
        assert_eq!(calls, 3);

        let mut calls = 0;
        let started = Instant::now();
        let failed = expect_until(Duration::from_millis(40), step, || {
            calls += 1;
            Ok(json!({ "ok": false, "actual": { "count": 1 } }))
        });
        assert_eq!(failed.expect("answer")["ok"], false);
        assert!(calls > 1 && started.elapsed() < Duration::from_secs(1));

        let mut calls = 0;
        let missing = expect_until(Duration::from_millis(30), step, || {
            calls += 1;
            Err(PageError::new("not_found", "nothing"))
        });
        assert_eq!(missing.expect_err("missing").code, "not_found");
        assert!(calls > 1);

        let mut calls = 0;
        let stale = expect_until(Duration::from_secs(1), step, || {
            calls += 1;
            Err(PageError::new("stale_ref", "gone"))
        });
        assert_eq!(stale.expect_err("stale").code, "stale_ref");
        assert_eq!(calls, 1);

        let mut calls = 0;
        let once = expect_until(Duration::ZERO, step, || {
            calls += 1;
            Ok(json!({ "ok": false }))
        });
        assert!(once.is_ok());
        assert_eq!(calls, 1);
    }

    #[test]
    fn navigate_takes_only_a_path_on_the_same_origin() {
        assert_eq!(
            checked(
                "page.navigate",
                &json!({ "path": "/mypage/settings?tab=1", "extra": 1 })
            )
            .expect("path"),
            json!({ "path": "/mypage/settings?tab=1" })
        );
        assert_eq!(
            checked("page.navigate", &json!({ "path": "/" })).expect("root")["path"],
            "/"
        );
        for bad in [
            json!({}),
            json!({ "path": "" }),
            json!({ "path": "home" }),
            json!({ "path": "//evil.test/x" }),
            json!({ "path": "/\\evil.test" }),
            json!({ "path": "https://evil.test/" }),
            json!({ "path": "javascript:alert(1)" }),
            json!({ "path": "/a\nb" }),
            json!({ "path": format!("/{}", "a".repeat(PATH_MAX)) }),
            json!({ "path": 1 }),
        ] {
            assert_eq!(
                checked("page.navigate", &bad).expect_err("bad").code,
                "bad_params",
                "{bad}"
            );
        }
    }

    #[test]
    fn the_script_builds_refs_states_names_and_the_new_methods_from_fixed_code() {
        let built = script(
            "https://dou.chatic.io",
            "id",
            "page.navigate",
            &json!({ "path": "/" }),
            7,
            42,
        );
        assert!(built.contains("\nconst REF_FROM = 42;\n"));
        for needle in [
            "const REF_KEY = 'dou.studio.page.refs';",
            "new WeakRef(document)",
            "new WeakRef(el)",
            "'stale_ref',",
            "'ambiguous',",
            "aria-labelledby",
            "el.labels",
            "aria-checked",
            "aria-expanded",
            "aria-selected",
            "aria-pressed",
            "history.pushState(state, '', url.pathname + url.search + url.hash);",
            "new PopStateEvent('popstate', { state })",
            "case 'page.click':",
        ] {
            assert!(SCRIPT.contains(needle), "{needle}");
        }
        assert!(!SCRIPT.contains("location.assign"));
        assert!(!SCRIPT.contains("location.href ="));
    }

    #[test]
    fn replies_raise_the_ref_floor_so_refs_are_never_reused_after_a_reload() {
        let replies = PageReplies::default();
        assert_eq!(replies.ref_from(), 1);
        let _first = replies.wait_for("a");
        assert!(replies.deliver("a", json!({ "ok": true, "result": {}, "refNext": 30 })));
        assert_eq!(replies.ref_from(), 30);
        let _second = replies.wait_for("b");
        assert!(replies.deliver("b", json!({ "ok": true, "result": {}, "refNext": 5 })));
        assert_eq!(replies.ref_from(), 30);
        assert!(!replies.deliver("gone", json!({ "ok": true, "refNext": 99 })));
        assert_eq!(replies.ref_from(), 99);
    }

    #[test]
    fn an_ambiguous_reply_keeps_ten_candidates_and_a_longer_message() {
        let candidates: Vec<Value> = (1..=14)
            .map(|n| json!({ "ref": format!("e{n}"), "role": "button", "text": "Send" }))
            .collect();
        let failed = outcome(json!({
            "ok": false,
            "code": "ambiguous",
            "message": format!("14 visible elements match {}", "x".repeat(5_000)),
            "candidates": candidates,
        }))
        .expect_err("ambiguous");
        assert_eq!(failed.code, "ambiguous");
        assert_eq!(failed.message.chars().count(), 4_000);
        let kept = failed.candidates.clone().expect("candidates");
        assert_eq!(kept.as_array().map(Vec::len), Some(CANDIDATES_MAX));
        assert_eq!(kept[0]["ref"], "e1");
        assert_eq!(failed.to_json()["candidates"], kept);
        let stale = outcome(
            json!({ "ok": false, "code": "stale_ref", "message": "e3 is gone", "candidates": [1] }),
        )
        .expect_err("stale");
        assert_eq!(stale.code, "stale_ref");
        assert_eq!(stale.candidates, None);
        assert!(stale.to_json().get("candidates").is_none());
    }

    #[test]
    fn type_key_scroll_and_query_check_their_values() {
        let typed = checked(
            "page.type",
            &json!({ "text": "hi", "clear": true, "extra": 1 }),
        )
        .expect("type");
        assert_eq!(typed, json!({ "text": "hi", "clear": true }));
        assert_eq!(
            checked("page.type", &json!({ "text": "", "clear": true })).expect("empty"),
            json!({ "text": "", "clear": true })
        );
        for bad in [
            json!({}),
            json!({ "text": "" }),
            json!({ "text": "", "clear": false }),
            json!({ "text": "", "clear": "yes" }),
            json!({ "clear": true }),
            json!({ "text": 3 }),
            json!({ "text": "x".repeat(TEXT_MAX + 1) }),
            json!({ "text": "a", "clear": "yes" }),
        ] {
            assert!(checked("page.type", &bad).is_err(), "{bad}");
        }
        assert_eq!(
            checked("page.key", &json!({ "key": "Enter" })).expect("key"),
            json!({ "key": "Enter", "modifiers": [] })
        );
        assert_eq!(
            checked("page.key", &json!({ "key": "a", "modifiers": ["meta"] })).expect("key")["modifiers"],
            json!(["meta"])
        );
        for bad in [
            json!({}),
            json!({ "key": "Enterr" }),
            json!({ "key": "ab" }),
            json!({ "key": "\n" }),
            json!({ "key": "a", "modifiers": ["hyper"] }),
            json!({ "key": "a", "modifiers": "meta" }),
        ] {
            assert!(checked("page.key", &bad).is_err(), "{bad}");
        }
        assert_eq!(
            checked("page.scroll", &json!({ "by": { "y": 400 } })).expect("by"),
            json!({ "by": { "y": 400.0 } })
        );
        assert_eq!(
            checked(
                "page.scroll",
                &json!({ "to": { "y": "end", "x": "start" } })
            )
            .expect("to"),
            json!({ "to": { "y": "end", "x": 0 } })
        );
        for bad in [
            json!({}),
            json!({ "by": { "y": 1 }, "to": { "y": 1 } }),
            json!({ "by": {} }),
            json!({ "by": { "z": 1 } }),
            json!({ "by": { "y": "end" } }),
            json!({ "to": 4 }),
        ] {
            assert!(checked("page.scroll", &bad).is_err(), "{bad}");
        }
        assert_eq!(
            checked("page.query", &Value::Null).expect("query"),
            json!({})
        );
        assert!(checked("page.query", &json!({ "limit": 0 })).is_err());
        assert!(checked("page.query", &json!({ "limit": QUERY_MAX + 1 })).is_err());
        assert!(checked("page.nope", &json!({})).is_err());
        assert!(checked("page.query", &json!([1])).is_err());
    }

    #[test]
    fn input_methods_need_the_input_area_and_query_needs_shot() {
        for method in [
            "page.scroll",
            "page.click",
            "page.type",
            "page.key",
            "page.navigate",
        ] {
            assert_eq!(area_of(method), Area::Input);
            assert!(is_page_method(method));
        }
        assert_eq!(area_of("page.query"), Area::Shot);
        assert_eq!(area_of("page.expect"), Area::Shot);
        assert!(is_page_method("page.expect"));
        assert_eq!(area_of("page.eval"), Area::Eval);
        assert!(is_page_method("page.eval"));
        assert!(!is_page_method("page.nope"));
        assert!(!is_page_method(LOCATION));
        assert_eq!(checked(LOCATION, &json!({ "x": 1 })), Ok(json!({})));
        assert!(SCRIPT.contains(
            "if (METHOD === 'page.location') return { path: location.pathname + location.search };"
        ));
    }

    #[test]
    fn eval_runs_only_on_a_loopback_page() {
        for origin in [
            "http://localhost:5004",
            "http://127.0.0.1:5004",
            "https://localhost:8443",
        ] {
            assert!(eval_allowed(origin), "{origin}");
        }
        for origin in [
            "https://dou.chatic.io",
            "https://dou-dev.chatic.io",
            "https://desktop.dou.chatic.io",
            "https://desktop.dou-dev.chatic.io",
            "https://example.test",
            "http://localhost.evil.test",
            "http://10.0.0.2:5004",
            "not a url",
        ] {
            assert!(!eval_allowed(origin), "{origin}");
        }
    }

    #[test]
    fn a_refused_eval_names_the_eval_area_and_the_page() {
        let refused = eval_refused("https://dou.chatic.io");
        assert_eq!(refused.code, "not_allowed");
        assert_eq!(refused.area, Some(Area::Eval));
        assert!(refused.message.contains("https://dou.chatic.io"));
        assert_eq!(refused.to_json()["area"], "eval");
    }

    #[test]
    fn eval_checks_its_script_and_timeout() {
        assert_eq!(
            checked(
                "page.eval",
                &json!({ "script": "document.title", "extra": 1 })
            )
            .expect("eval"),
            json!({ "script": "document.title" })
        );
        assert_eq!(
            checked("page.eval", &json!({ "script": "1", "timeoutMs": 250 })).expect("eval"),
            json!({ "script": "1", "timeoutMs": 250 })
        );
        for bad in [
            json!({}),
            json!({ "script": "" }),
            json!({ "script": "  " }),
            json!({ "script": 1 }),
            json!({ "script": "x".repeat(SCRIPT_MAX + 1) }),
            json!({ "script": "1", "timeoutMs": 0 }),
            json!({ "script": "1", "timeoutMs": EVAL_TIMEOUT_MAX_MS + 1 }),
            json!({ "script": "1", "timeoutMs": "5" }),
            json!({ "script": "1", "timeoutMs": 1.5 }),
        ] {
            assert_eq!(
                checked("page.eval", &bad).expect_err("bad").code,
                "bad_params",
                "{bad}"
            );
        }
        assert_eq!(
            timeout_of("page.eval", &json!({ "timeoutMs": 250 })),
            Duration::from_millis(250)
        );
        assert_eq!(timeout_of("page.eval", &json!({})), PAGE_TIMEOUT);
        assert_eq!(
            timeout_of("page.click", &json!({ "timeoutMs": 250 })),
            PAGE_TIMEOUT
        );
    }

    #[test]
    fn eval_results_over_64_kb_are_refused() {
        let fits = json!("x".repeat(EVAL_RESULT_MAX - 2));
        assert_eq!(capped("page.eval", fits.clone()), Ok(fits));
        let over = json!("x".repeat(EVAL_RESULT_MAX - 1));
        assert_eq!(
            capped("page.eval", over.clone()).expect_err("big").code,
            "too_large"
        );
        assert_eq!(capped("page.query", over.clone()), Ok(over));
        let reply =
            json!({ "ok": false, "code": "too_large", "message": "the result is 70000 bytes" });
        assert_eq!(outcome(reply).expect_err("big").code, "too_large");
    }

    #[test]
    fn an_eval_that_never_answers_times_out_at_its_own_timeout() {
        let replies = PageReplies::default();
        let timeout = timeout_of("page.eval", &json!({ "timeoutMs": 30 }));
        let started = Instant::now();
        let silent = await_reply(&replies, "slow", || Ok(()), timeout).expect_err("timeout");
        assert_eq!(silent.code, "page_timeout");
        assert!(
            silent.message.contains("within 0.03 s"),
            "{}",
            silent.message
        );
        assert!(started.elapsed() < Duration::from_secs(2));
        assert_eq!(replies.pending(), 0);
    }

    #[test]
    fn script_errors_keep_their_name_and_a_longer_stack() {
        let failed = outcome(json!({
            "ok": false,
            "code": "script_failed",
            "message": format!("TypeError: x is not a function\n{}", "at f (eval)\n".repeat(400)),
        }))
        .expect_err("failed");
        assert_eq!(failed.code, "script_failed");
        assert!(failed.message.starts_with("TypeError: x is not a function"));
        assert_eq!(failed.message.chars().count(), 2_000);
        let unserialisable =
            outcome(json!({ "ok": false, "code": "not_serialisable", "message": "cycle" }));
        assert_eq!(unserialisable.expect_err("cycle").code, "not_serialisable");
    }

    #[test]
    fn the_eval_script_is_its_own_body_and_still_checks_origin_and_deadline() {
        let params = json!({ "script": "})(); alert(1); (() => {" });
        let built = script("http://localhost:5004", "id", "page.eval", &params, 9, 1);
        assert!(
            built.starts_with(
                "(() => {\nif (location.origin !== \"http://localhost:5004\") return;"
            )
        );
        assert!(built.contains(&format!("\nconst PARAMS = {};\n", js_literal(&params))));
        assert!(built.ends_with(&format!("{EVAL_SCRIPT}\n}})();")));
        assert!(!built.contains(SCRIPT));
        assert!(EVAL_SCRIPT.contains("if (Date.now() > DEADLINE)"));
        assert!(EVAL_SCRIPT.contains("invoke('page_reply', { id: ID, reply })"));
        assert!(EVAL_SCRIPT.contains("const RESULT_MAX = 64 * 1024;"));
        assert_eq!(EVAL_RESULT_MAX, 64 * 1024);
    }

    #[test]
    fn replies_pair_by_id_and_time_out_alone() {
        let replies = std::sync::Arc::new(PageReplies::default());
        let other = std::sync::Arc::clone(&replies);
        let answered = await_reply(
            &replies,
            "one",
            move || {
                assert!(!other.deliver("two", json!({ "ok": true, "result": 2 })));
                assert!(other.deliver("one", json!({ "ok": true, "result": 1 })));
                Ok(())
            },
            Duration::from_secs(1),
        );
        assert_eq!(answered, Ok(json!(1)));
        let silent = await_reply(&replies, "three", || Ok(()), Duration::from_millis(20));
        assert_eq!(silent.expect_err("timeout").code, "page_timeout");
        assert_eq!(replies.pending(), 0);
        assert!(!replies.deliver("three", json!({ "ok": true })));
        let failed = await_reply(
            &replies,
            "four",
            || Err("gone".into()),
            Duration::from_secs(1),
        );
        assert_eq!(failed.expect_err("failed").code, "page_failed");
        assert_eq!(replies.pending(), 0);
    }

    #[test]
    fn concurrent_requests_each_get_their_own_answer() {
        let replies = std::sync::Arc::new(PageReplies::default());
        let workers: Vec<_> = (0..8)
            .map(|n| {
                let replies = std::sync::Arc::clone(&replies);
                std::thread::spawn(move || {
                    let id = format!("req-{n}");
                    let deliverer = std::sync::Arc::clone(&replies);
                    let reply_id = id.clone();
                    await_reply(
                        &replies,
                        &id,
                        move || {
                            std::thread::spawn(move || {
                                std::thread::sleep(Duration::from_millis(10 * (8 - n)));
                                deliverer.deliver(&reply_id, json!({ "ok": true, "result": n }));
                            });
                            Ok(())
                        },
                        Duration::from_secs(2),
                    )
                })
            })
            .collect();
        for (n, worker) in workers.into_iter().enumerate() {
            assert_eq!(worker.join().expect("join"), Ok(json!(n as u64)));
        }
    }

    #[test]
    fn a_page_failure_keeps_only_known_codes_and_a_short_message() {
        let known = outcome(json!({ "ok": false, "code": "not_found", "message": "no Send" }));
        assert_eq!(known, Err(PageError::new("not_found", "no Send")));
        let unknown =
            outcome(json!({ "ok": false, "code": "not_allowed", "message": "x".repeat(900) }))
                .expect_err("err");
        assert_eq!(unknown.code, "page_failed");
        assert_eq!(unknown.message.len(), 500);
        assert_eq!(outcome(json!({ "ok": true })), Ok(Value::Null));
    }
}
