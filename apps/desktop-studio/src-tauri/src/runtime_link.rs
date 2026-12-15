use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use bridge_host::HandlerError;
use serde_json::{Value, json};
use tokio::sync::oneshot;

use crate::mcp_pipe;
use crate::profile::Paths;
use crate::profile_host::ProfileHost;

pub const METHOD: &str = "dou/runtime";
pub const PUSH: &str = "dou/runtime/push";
pub const HELD: &str = "dou/runtime/held";
pub const PUSHED_TYPES: &[&str] = &["OnRuntimeEvent", "OnRuntimeSessionChanged"];
pub const FORWARDED: &[&str] = &[
    "RuntimeHello",
    "RuntimeCall",
    "RuntimeSubscribe",
    "RuntimeUnsubscribe",
    "FetchSessionOwner",
    "SetSessionOwner",
    "SetDefaultSessionOwner",
];

const UNKNOWN_METHOD: i64 = -32601;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const RETRY_EVERY: Duration = Duration::from_secs(1);
const WATCH_ID: u64 = 0;

#[derive(Debug, Clone, PartialEq)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
}

#[derive(Debug, PartialEq)]
pub enum Inbound {
    Reply {
        id: u64,
        outcome: Result<Value, RpcError>,
    },
    Push {
        kind: String,
        data: Value,
    },
    Held(bool),
    Ignored,
}

pub fn parse_line(line: &str) -> Inbound {
    let Ok(value) = serde_json::from_str::<Value>(line.trim()) else {
        return Inbound::Ignored;
    };
    if let Some(id) = value.get("id").and_then(Value::as_u64) {
        let outcome = match value.get("error") {
            Some(error) => Err(RpcError {
                code: error["code"].as_i64().unwrap_or(0),
                message: error["message"]
                    .as_str()
                    .unwrap_or("engine error")
                    .to_string(),
            }),
            None => Ok(value.get("result").cloned().unwrap_or(Value::Null)),
        };
        return Inbound::Reply { id, outcome };
    }
    match value["method"].as_str() {
        Some(PUSH) => match value["params"]["type"].as_str() {
            Some(kind) if PUSHED_TYPES.contains(&kind) => Inbound::Push {
                kind: kind.to_string(),
                data: value["params"]["data"].clone(),
            },
            _ => Inbound::Ignored,
        },
        Some(HELD) => value["params"]["held"]
            .as_bool()
            .map_or(Inbound::Ignored, Inbound::Held),
        _ => Inbound::Ignored,
    }
}

pub fn request_line(id: u64, params: Value) -> String {
    let mut line =
        json!({ "jsonrpc": "2.0", "id": id, "method": METHOD, "params": params }).to_string();
    line.push('\n');
    line
}

pub fn forward_params(message: &Value) -> Value {
    json!({
        "type": message["type"],
        "data": message.get("data").cloned().unwrap_or_else(|| json!({})),
    })
}

pub fn failure_of(error: &RpcError) -> HandlerError {
    if error.code == UNKNOWN_METHOD {
        HandlerError::new(
            "NOT_FOUND",
            "The running dou is older than this app and cannot share its session. Update dou.",
        )
    } else {
        HandlerError::new("RUNTIME_FAILED", &error.message)
    }
}

pub fn unreachable(engine_expected: bool) -> HandlerError {
    if engine_expected {
        HandlerError::new("RUNTIME_STARTING", "The dou engine is starting.")
    } else {
        HandlerError::new("NOT_FOUND", "No dou engine runs for this app.")
    }
}

type Waiter = oneshot::Sender<Result<Value, RpcError>>;
type OnPush = Box<dyn Fn(&str, Value) + Send + Sync>;
type OnHeld = Box<dyn Fn(bool) + Send + Sync>;

pub struct RuntimeLink {
    writer: Mutex<Option<Box<dyn Write + Send>>>,
    pending: Mutex<HashMap<u64, Waiter>>,
    next: AtomicU64,
    held: Mutex<Option<bool>>,
    engine_expected: AtomicBool,
    stopped: AtomicBool,
    on_push: OnPush,
    on_held: OnHeld,
}

impl RuntimeLink {
    pub fn new(engine_expected: bool, on_push: OnPush, on_held: OnHeld) -> Self {
        Self {
            writer: Mutex::new(None),
            pending: Mutex::new(HashMap::new()),
            next: AtomicU64::new(WATCH_ID + 1),
            held: Mutex::new(None),
            engine_expected: AtomicBool::new(engine_expected),
            stopped: AtomicBool::new(false),
            on_push,
            on_held,
        }
    }

    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
    }

    pub fn stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    pub fn held(&self) -> Option<bool> {
        *self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn set_held(&self, next: Option<bool>) {
        let changed = {
            let mut held = self.held.lock().unwrap_or_else(|e| e.into_inner());
            let changed = *held != next;
            *held = next;
            changed
        };
        if let (true, Some(held)) = (changed, next) {
            (self.on_held)(held);
        }
    }

    fn write(&self, line: &str) -> bool {
        let mut writer = self.writer.lock().unwrap_or_else(|e| e.into_inner());
        let Some(stream) = writer.as_mut() else {
            return false;
        };
        let written = stream
            .write_all(line.as_bytes())
            .and_then(|()| stream.flush());
        if written.is_err() {
            *writer = None;
        }
        written.is_ok()
    }

    pub fn serve(&self, reader: impl Read, mut writer: Box<dyn Write + Send>) {
        self.engine_expected.store(true, Ordering::SeqCst);
        let watch = request_line(WATCH_ID, json!({ "watch": true }));
        if writer
            .write_all(watch.as_bytes())
            .and_then(|()| writer.flush())
            .is_err()
        {
            return;
        }
        *self.writer.lock().unwrap_or_else(|e| e.into_inner()) = Some(writer);
        let mut lines = BufReader::new(reader);
        let mut line = String::new();
        loop {
            line.clear();
            match lines.read_line(&mut line) {
                Ok(0) | Err(_) => break,
                Ok(_) => self.take(&line),
            }
        }
        *self.writer.lock().unwrap_or_else(|e| e.into_inner()) = None;
        let waiting: Vec<Waiter> = self
            .pending
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .drain()
            .map(|(_, waiter)| waiter)
            .collect();
        for waiter in waiting {
            let _ = waiter.send(Err(RpcError {
                code: 0,
                message: "the dou engine went away".to_string(),
            }));
        }
        self.set_held(None);
    }

    fn take(&self, line: &str) {
        match parse_line(line) {
            Inbound::Reply {
                id: WATCH_ID,
                outcome,
            } => {
                if let Ok(result) = outcome {
                    self.set_held(result["held"].as_bool());
                }
            }
            Inbound::Reply { id, outcome } => {
                let waiter = self
                    .pending
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .remove(&id);
                if let Some(waiter) = waiter {
                    let _ = waiter.send(outcome);
                }
            }
            Inbound::Push { kind, data } => (self.on_push)(&kind, data),
            Inbound::Held(held) => self.set_held(Some(held)),
            Inbound::Ignored => {}
        }
    }

    pub async fn forward(&self, message: &Value) -> Result<Value, HandlerError> {
        let id = self.next.fetch_add(1, Ordering::SeqCst);
        let (sender, receiver) = oneshot::channel();
        self.pending
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id, sender);
        if !self.write(&request_line(id, forward_params(message))) {
            self.pending
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&id);
            return Err(unreachable(self.engine_expected.load(Ordering::SeqCst)));
        }
        match tokio::time::timeout(REQUEST_TIMEOUT, receiver).await {
            Ok(Ok(Ok(reply))) => Ok(reply),
            Ok(Ok(Err(error))) if error.code == 0 => Err(unreachable(true)),
            Ok(Ok(Err(error))) => Err(failure_of(&error)),
            Ok(Err(_)) => Err(unreachable(true)),
            Err(_) => {
                self.pending
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .remove(&id);
                Err(HandlerError::new(
                    "TIMEOUT",
                    "The dou engine did not answer in time.",
                ))
            }
        }
    }
}

pub const START_PAGE: &str = "start.html";

pub fn start_url() -> Option<url::Url> {
    let base = if cfg!(windows) {
        "http://tauri.localhost/"
    } else {
        "tauri://localhost/"
    };
    url::Url::parse(base).ok()?.join(START_PAGE).ok()
}

pub fn is_start_page(url: &url::Url) -> bool {
    start_url().is_some_and(|page| {
        page.scheme() == url.scheme()
            && page.host_str() == url.host_str()
            && page.port_or_known_default() == url.port_or_known_default()
            && page.path() == url.path()
    })
}

pub fn shows_web_after(held: bool, on_start_page: bool) -> Option<bool> {
    match (held, on_start_page) {
        (false, false) => Some(false),
        (true, true) => Some(true),
        _ => None,
    }
}

/// A session change may be a sign-out; the shell then checks whether the engine still holds a session.
pub fn signs_guest_in_after(pushed: &str) -> bool {
    pushed == "OnRuntimeSessionChanged"
}

pub struct MainWeb(pub String);

fn steer_main(host: &ProfileHost, held: bool) {
    let Some(window) = host.main_webview() else {
        return;
    };
    let on_page = window.url().is_ok_and(|url| is_start_page(&url));
    let target = match shows_web_after(held, on_page) {
        Some(true) => host
            .get::<MainWeb>()
            .and_then(|web| url::Url::parse(&web.0).ok()),
        Some(false) => start_url(),
        None => None,
    };
    if let Some(target) = target {
        let _ = window.navigate(target);
    }
}

/// Moves the DoU window off its start page when the engine already holds a session.
pub fn leave_start_page_if_held(host: &ProfileHost) {
    if host
        .get::<RuntimeLink>()
        .is_some_and(|link| link.held() == Some(true))
    {
        steer_main(host, true);
    }
}

/// Loads the web again in the DoU window, as the account a pairing just signed in.
pub fn reload_main_web(host: &ProfileHost) {
    if let (Some(window), Some(web)) = (
        host.main_webview(),
        host.get::<MainWeb>()
            .and_then(|web| url::Url::parse(&web.0).ok()),
    ) {
        let _ = window.navigate(web);
    }
}

pub fn keep_on_start_page(host: &ProfileHost, loading: &url::Url) {
    let signed_out = host
        .get::<RuntimeLink>()
        .is_some_and(|link| link.held() == Some(false));
    if signed_out
        && !is_start_page(loading)
        && let (Some(window), Some(page)) = (host.main_webview(), start_url())
    {
        let _ = window.navigate(page);
    }
}

pub fn install(host: &Arc<ProfileHost>, web_url: String, engine_expected: bool) {
    let pushes = host.weak();
    let holds = host.weak();
    let link = Arc::new(RuntimeLink::new(
        engine_expected,
        Box::new(move |kind, data| {
            if let Some(host) = pushes.upgrade() {
                crate::bridge::push_event(&host, kind, data);
                if signs_guest_in_after(kind) {
                    crate::guest_start::ensure(&host);
                }
            }
        }),
        Box::new(move |held| {
            if let Some(host) = holds.upgrade() {
                steer_main(&host, held);
                if !held {
                    crate::guest_start::ensure(&host);
                }
            }
        }),
    ));
    let paths = host.paths.clone();
    host.put(Arc::new(MainWeb(web_url)));
    host.put(Arc::new(crate::start_page::StartPage {
        paths: paths.clone(),
    }));
    host.put(Arc::new(crate::guest_start::GuestStart::new()));
    host.put(Arc::clone(&link));
    start(link, paths);
}

pub fn start(link: Arc<RuntimeLink>, paths: Paths) {
    std::thread::spawn(move || {
        while !link.stopped() {
            if let Ok(mcp_pipe::Link { reader, writer, .. }) =
                mcp_pipe::connect_waiting(&paths, Duration::ZERO, None)
            {
                link.serve(reader, writer);
            }
            std::thread::sleep(RETRY_EVERY);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reply_carries_its_id_and_result_or_error() {
        assert_eq!(
            parse_line("{\"jsonrpc\":\"2.0\",\"id\":3,\"result\":{\"type\":\"OnRuntimeCall\"}}\n"),
            Inbound::Reply {
                id: 3,
                outcome: Ok(json!({ "type": "OnRuntimeCall" }))
            }
        );
        assert_eq!(
            parse_line(
                "{\"jsonrpc\":\"2.0\",\"id\":4,\"error\":{\"code\":-32601,\"message\":\"unknown method dou/runtime\"}}"
            ),
            Inbound::Reply {
                id: 4,
                outcome: Err(RpcError {
                    code: -32601,
                    message: "unknown method dou/runtime".to_string()
                })
            }
        );
    }

    #[test]
    fn only_runtime_events_and_session_changes_are_pushed_to_the_page() {
        assert_eq!(
            parse_line(
                "{\"method\":\"dou/runtime/push\",\"params\":{\"type\":\"OnRuntimeEvent\",\"data\":{\"seq\":1}}}"
            ),
            Inbound::Push {
                kind: "OnRuntimeEvent".to_string(),
                data: json!({ "seq": 1 })
            }
        );
        assert_eq!(
            parse_line(
                "{\"method\":\"dou/runtime/push\",\"params\":{\"type\":\"OnOAuthLogin\",\"data\":{}}}"
            ),
            Inbound::Ignored
        );
        assert_eq!(
            parse_line("{\"method\":\"notifications/claude/channel\",\"params\":{}}"),
            Inbound::Ignored
        );
        assert_eq!(parse_line("not json"), Inbound::Ignored);
    }

    #[test]
    fn a_hold_change_is_read_from_its_notification() {
        assert_eq!(
            parse_line("{\"method\":\"dou/runtime/held\",\"params\":{\"held\":true}}"),
            Inbound::Held(true)
        );
        assert_eq!(
            parse_line("{\"method\":\"dou/runtime/held\",\"params\":{}}"),
            Inbound::Ignored
        );
    }

    #[test]
    fn a_page_request_is_forwarded_as_its_type_and_data_only() {
        let message = json!({ "type": "RuntimeCall", "nonce": "n", "refId": "r", "data": { "target": "session" } });
        assert_eq!(
            forward_params(&message),
            json!({ "type": "RuntimeCall", "data": { "target": "session" } })
        );
        assert_eq!(
            forward_params(&json!({ "type": "FetchSessionOwner" })),
            json!({ "type": "FetchSessionOwner", "data": {} })
        );
        let line = request_line(7, json!({ "watch": true }));
        assert!(line.ends_with('\n'));
        assert_eq!(
            serde_json::from_str::<Value>(&line).expect("json")["method"],
            METHOD
        );
    }

    #[test]
    fn an_old_engine_lets_the_page_keep_its_own_session_and_a_starting_one_asks_it_to_retry() {
        let old = failure_of(&RpcError {
            code: UNKNOWN_METHOD,
            message: "unknown method dou/runtime".to_string(),
        });
        assert_eq!(old.code, "NOT_FOUND");
        assert_eq!(unreachable(true).code, "RUNTIME_STARTING");
        assert_eq!(unreachable(false).code, "NOT_FOUND");
    }

    struct Pipe(std::sync::mpsc::Sender<String>);

    impl Write for Pipe {
        fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
            let _ = self.0.send(String::from_utf8_lossy(data).to_string());
            Ok(data.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn link_with_log() -> (Arc<RuntimeLink>, Arc<Mutex<Vec<String>>>) {
        let log = Arc::new(Mutex::new(Vec::new()));
        let pushes = Arc::clone(&log);
        let holds = Arc::clone(&log);
        let link = Arc::new(RuntimeLink::new(
            true,
            Box::new(move |kind, data| {
                pushes.lock().expect("log").push(format!("{kind} {data}"));
            }),
            Box::new(move |held| holds.lock().expect("log").push(format!("held {held}"))),
        ));
        (link, log)
    }

    #[test]
    fn the_link_watches_the_hold_pushes_events_and_forgets_the_hold_when_the_engine_leaves() {
        let (link, log) = link_with_log();
        let (sent, written) = std::sync::mpsc::channel();
        let engine = "{\"jsonrpc\":\"2.0\",\"id\":0,\"result\":{\"held\":false}}\n\
                      {\"jsonrpc\":\"2.0\",\"method\":\"dou/runtime/held\",\"params\":{\"held\":true}}\n\
                      {\"jsonrpc\":\"2.0\",\"method\":\"dou/runtime/push\",\"params\":{\"type\":\"OnRuntimeSessionChanged\",\"data\":{\"seq\":2}}}\n";
        link.serve(std::io::Cursor::new(engine), Box::new(Pipe(sent)));
        let first = written.recv().expect("watch line");
        assert!(first.contains("\"watch\":true"), "{first}");
        assert_eq!(
            *log.lock().expect("log"),
            vec![
                "held false".to_string(),
                "held true".to_string(),
                "OnRuntimeSessionChanged {\"seq\":2}".to_string(),
            ]
        );
        assert_eq!(link.held(), None);
    }

    #[test]
    fn a_session_change_is_when_the_shell_checks_for_a_missing_session() {
        assert!(signs_guest_in_after("OnRuntimeSessionChanged"));
        assert!(!signs_guest_in_after("OnRuntimeEvent"));
    }

    #[test]
    fn the_window_moves_only_between_the_web_and_the_start_page() {
        assert_eq!(shows_web_after(false, false), Some(false));
        assert_eq!(shows_web_after(true, true), Some(true));
        assert_eq!(shows_web_after(true, false), None);
        assert_eq!(shows_web_after(false, true), None);
    }

    #[test]
    fn the_start_page_is_the_local_page_whatever_its_query() {
        let page = start_url().expect("url");
        assert!(page.as_str().ends_with("/start.html"));
        let mut with_query = page.clone();
        with_query.set_query(Some("x=1"));
        assert!(is_start_page(&with_query));
        assert!(!is_start_page(
            &url::Url::parse("https://dou.chatic.io/start.html").expect("url")
        ));
        assert!(!is_start_page(&page.join("offline.html").expect("url")));
    }

    #[tokio::test]
    async fn a_request_without_an_engine_fails_at_once() {
        let (link, _log) = link_with_log();
        let error = link
            .forward(&json!({ "type": "RuntimeHello", "data": {} }))
            .await
            .expect_err("no engine");
        assert_eq!(error.code, "RUNTIME_STARTING");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_request_is_answered_by_the_reply_with_its_id() {
        use std::os::unix::net::UnixStream;
        let (link, _log) = link_with_log();
        let (shell_side, mut engine_side) = UnixStream::pair().expect("pair");
        let reader = shell_side.try_clone().expect("clone");
        let serving = Arc::clone(&link);
        std::thread::spawn(move || serving.serve(reader, Box::new(shell_side)));
        let engine = std::thread::spawn(move || {
            let mut lines = BufReader::new(engine_side.try_clone().expect("clone"));
            let mut line = String::new();
            lines.read_line(&mut line).expect("watch");
            line.clear();
            lines.read_line(&mut line).expect("request");
            let request: Value = serde_json::from_str(&line).expect("json");
            assert_eq!(request["params"]["type"], "FetchSessionOwner");
            let reply = json!({ "jsonrpc": "2.0", "id": request["id"], "result": { "type": "OnFetchSessionOwner", "success": true } });
            engine_side
                .write_all(format!("{reply}\n").as_bytes())
                .expect("reply");
        });
        let mut answer = Err(unreachable(true));
        for _ in 0..50 {
            answer = link
                .forward(&json!({ "type": "FetchSessionOwner", "data": {} }))
                .await;
            if answer.is_ok() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert_eq!(
            answer.expect("answered"),
            json!({ "type": "OnFetchSessionOwner", "success": true })
        );
        engine.join().expect("engine");
    }
}
