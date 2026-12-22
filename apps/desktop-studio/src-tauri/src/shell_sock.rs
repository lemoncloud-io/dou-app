use std::io;
use std::sync::Arc;

use base64::Engine as _;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};

use crate::profile::Paths;

pub const MAX_REQUEST: u64 = 1024 * 1024;

pub trait Host: Send + Sync + 'static {
    fn reload(&self) -> Result<(), String>;
    fn app_source(&self) -> Value;
    fn set_app_source(&self, text: &str) -> Result<Value, String>;
    fn screenshot(&self, scope: &str) -> Result<Vec<u8>, String>;
    fn logs_tail(&self, file: &str, lines: usize) -> Result<Vec<String>, String>;
    fn focus(&self);
    fn profile_open(&self, dir: &str, source: Option<&str>) -> Result<Value, String>;
    fn mini_app_open(&self, source: &str) -> Result<Value, String>;
    fn mini_app_list(&self) -> Value;
    fn mini_app_close(&self, view_id: Option<&str>) -> Result<Value, String>;
    fn second_instance(&self, argv: Vec<String>, profile: Option<&str>);
    fn sign_in_link(&self, url: &str) -> bool;
    fn push_token(&self, token: Option<String>);
    fn push_message(&self, push: crate::fcm::Push);
    fn permit(&self, area: &str) -> Result<(), String>;
    fn studio(&self, method: &str, params: &Value) -> Result<Value, Value>;
    fn profiles_list(&self) -> Value;
    fn profiles_show(&self, dir: &str, rev: Option<u64>) -> Result<Value, String>;
    fn profiles_split(&self, request: SplitRequest) -> Result<Value, String>;
    fn window_place(&self, place: Place, rev: Option<u64>) -> Result<Value, String>;
    fn profiles_close(&self, dir: &str) -> Result<Value, String>;
    fn page(&self, method: &str, params: &Value) -> Result<Value, Value>;
}

fn page_call(host: &dyn Host, method: &str, params: &Value) -> Result<Value, Value> {
    use crate::studio::input;
    let checked = input::checked(method, params).map_err(|e| e.to_json())?;
    let area = input::area_of(method);
    host.permit(area.name()).map_err(|message| {
        let message = message
            .strip_prefix("not_allowed: ")
            .unwrap_or(&message)
            .to_string();
        json!({ "code": "not_allowed", "message": message, "area": area.name() })
    })?;
    host.page(method, &checked)
}

use crate::profile_host::MAX_PANES;
use crate::studio::panel::{Arrangement, Direction, MAX_WEIGHT, Place, Preset};

#[derive(Debug, Clone, PartialEq, Default)]
pub struct SplitRequest {
    pub dirs: Option<Vec<String>>,
    pub count: Option<usize>,
    pub direction: Option<Direction>,
    pub weights: Option<Vec<f64>>,
    pub rev: Option<u64>,
}

impl SplitRequest {
    pub fn arrangement(&self, kept: &Arrangement) -> Option<Arrangement> {
        if self.direction.is_none() && self.weights.is_none() {
            return None;
        }
        Some(Arrangement {
            direction: self.direction.unwrap_or(kept.direction),
            weights: self.weights.clone().unwrap_or_else(|| kept.weights.clone()),
        })
    }
}

fn bad(message: impl Into<String>) -> (i64, String) {
    (-32602, message.into())
}

fn rev_of(params: &Value) -> Result<Option<u64>, (i64, String)> {
    match params.get("rev") {
        None | Some(Value::Null) => Ok(None),
        Some(rev) => rev
            .as_u64()
            .map(Some)
            .ok_or_else(|| bad("rev must be a whole number from profiles.list")),
    }
}

pub fn split_request(params: &Value) -> Result<SplitRequest, (i64, String)> {
    let dirs = match params.get("dirs") {
        None | Some(Value::Null) => None,
        Some(dirs) => Some(
            dirs.as_array()
                .filter(|dirs| (1..=MAX_PANES).contains(&dirs.len()))
                .and_then(|dirs| dirs.iter().map(absolute_dir).collect::<Option<Vec<_>>>())
                .ok_or_else(|| bad(format!("dirs must be 1 to {MAX_PANES} absolute folders")))?,
        ),
    };
    let preset = match params.get("preset") {
        None | Some(Value::Null) => None,
        Some(name) => Some(
            name.as_str()
                .and_then(Preset::parse)
                .ok_or_else(|| bad(format!("preset must be one of {}", Preset::names())))?,
        ),
    };
    let direction = match params.get("direction") {
        None | Some(Value::Null) => None,
        Some(name) => Some(
            name.as_str()
                .and_then(Direction::parse)
                .ok_or_else(|| bad("direction must be row, column or grid"))?,
        ),
    };
    let weights = match params.get("weights") {
        None | Some(Value::Null) => None,
        Some(weights) => Some(
            weights
                .as_array()
                .filter(|weights| (1..=MAX_PANES).contains(&weights.len()))
                .and_then(|weights| {
                    weights
                        .iter()
                        .map(|w| {
                            w.as_f64()
                                .filter(|w| crate::studio::panel::valid_weight(*w))
                        })
                        .collect::<Option<Vec<_>>>()
                })
                .ok_or_else(|| {
                    bad(format!(
                        "weights must be 1 to {MAX_PANES} numbers above 0 and at most {MAX_WEIGHT}"
                    ))
                })?,
        ),
    };
    let rev = rev_of(params)?;
    if preset.is_some() && (direction.is_some() || weights.is_some()) {
        return Err(bad(
            "preset sets the direction and weights; pass preset or direction and weights",
        ));
    }
    if dirs.is_none() && preset.is_none() && direction.is_none() && weights.is_none() {
        return Err(bad(format!(
            "dirs must be 1 to {MAX_PANES} absolute folders, or pass preset, weights or direction"
        )));
    }
    let count = preset
        .map(|p| p.count)
        .or(dirs.as_ref().map(Vec::len))
        .or(weights.as_ref().map(Vec::len));
    if let (Some(preset), Some(dirs)) = (preset, &dirs)
        && dirs.len() != preset.count
    {
        return Err(bad(format!(
            "preset {} shows {} profiles; dirs has {}",
            preset.name,
            preset.count,
            dirs.len()
        )));
    }
    if let (Some(weights), Some(dirs)) = (&weights, &dirs)
        && weights.len() != dirs.len()
    {
        return Err(bad("weights must have one number per folder in dirs"));
    }
    let (direction, weights) = match preset {
        Some(preset) => (Some(preset.direction), Some(preset.weights.to_vec())),
        None => (direction, weights),
    };
    Ok(SplitRequest {
        count: if dirs.is_some() || preset.is_some() {
            count
        } else {
            None
        },
        dirs,
        direction,
        weights,
        rev,
    })
}

fn absolute_dir(value: &Value) -> Option<String> {
    value
        .as_str()
        .filter(|dir| std::path::Path::new(dir).is_absolute())
        .map(str::to_string)
}

fn profiles_call(host: &dyn Host, method: &str, params: &Value) -> Result<Value, (i64, String)> {
    enum Checked {
        List,
        Show(String, Option<u64>),
        Close(String),
        Split(SplitRequest),
        Place(Place, Option<u64>),
    }
    let dir = || absolute_dir(&params["dir"]).ok_or_else(|| bad("dir must be an absolute folder"));
    let checked = match method {
        "profiles.list" => Checked::List,
        "profiles.show" => Checked::Show(dir()?, rev_of(params)?),
        "profiles.close" => Checked::Close(dir()?),
        "profiles.split" => Checked::Split(split_request(params)?),
        "window.place" => Checked::Place(
            params["area"]
                .as_str()
                .and_then(Place::parse)
                .ok_or_else(|| bad("area must be left, right, full or center"))?,
            rev_of(params)?,
        ),
        _ => return Err((-32601, format!("unknown method {method}"))),
    };
    host.permit("screen").map_err(|e| (-32000, e))?;
    match checked {
        Checked::List => Ok(host.profiles_list()),
        Checked::Show(dir, rev) => host.profiles_show(&dir, rev),
        Checked::Close(dir) => host.profiles_close(&dir),
        Checked::Split(request) => host.profiles_split(request),
        Checked::Place(place, rev) => host.window_place(place, rev),
    }
    .map_err(|e| (-32000, e))
}

pub const STUDIO_ERROR: i64 = -32010;
pub const SIGN_IN_LINK_MAX: usize = 8 * 1024;

fn failure(id: &Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

fn studio_failure(id: &Value, error: Value) -> Value {
    let message = format!(
        "{}: {}",
        error["code"].as_str().unwrap_or("failed"),
        error["message"].as_str().unwrap_or_default()
    );
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": STUDIO_ERROR, "message": message, "data": error } })
}

fn success(id: &Value, result: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "result": result })
}

fn same_build(exe: Option<&Value>) -> bool {
    match exe {
        None | Some(Value::Null) => true,
        Some(Value::String(exe)) => std::env::current_exe()
            .and_then(|own| own.canonicalize())
            .is_ok_and(|own| std::path::Path::new(exe) == own),
        Some(_) => false,
    }
}

pub fn dispatch(host: &dyn Host, line: &str) -> Value {
    let Ok(request) = serde_json::from_str::<Value>(line) else {
        return failure(&Value::Null, -32700, "parse error");
    };
    let id = request.get("id").cloned().unwrap_or(Value::Null);
    let Some(method) = request["method"].as_str() else {
        return failure(&id, -32600, "invalid request");
    };
    let params = &request["params"];
    if method.starts_with("studio.") {
        return match host.studio(method, params) {
            Ok(result) => success(&id, result),
            Err(error) => studio_failure(&id, error),
        };
    }
    if crate::studio::input::is_page_method(method) {
        return match page_call(host, method, params) {
            Ok(result) => success(&id, result),
            Err(error) => studio_failure(&id, error),
        };
    }
    if method == "env_file" {
        return match host.studio(method, params) {
            Ok(result) => success(&id, result),
            Err(error) => studio_failure(&id, error),
        };
    }
    if method.starts_with("profiles.") || method.starts_with("window.") {
        return match profiles_call(host, method, params) {
            Ok(result) => success(&id, result),
            Err((code, message)) => failure(&id, code, &message),
        };
    }
    let outcome: Result<Value, (i64, String)> = match method {
        "reload" => host
            .reload()
            .map(|()| json!({ "reloaded": true }))
            .map_err(|e| (-32000, e)),
        "app_source" => match params.get("set") {
            None | Some(Value::Null) => Ok(host.app_source()),
            Some(Value::String(text)) => host
                .permit("env")
                .and_then(|()| host.set_app_source(text))
                .map_err(|e| (-32000, e)),
            Some(_) => Err((-32602, "set must be a string".to_string())),
        },
        "screenshot" => match params.get("scope") {
            None | Some(Value::Null) => Ok("window"),
            Some(Value::String(scope)) if crate::snapshot::SCOPES.contains(&scope.as_str()) => {
                Ok(scope.as_str())
            }
            Some(_) => Err((-32602, "scope must be window or page".to_string())),
        }
        .and_then(|scope| {
            host.permit("shot")
                .and_then(|()| host.screenshot(scope))
                .map_err(|e| (-32000, e))
        })
        .map(|png| {
            json!({
                "format": "png",
                "base64": base64::engine::general_purpose::STANDARD.encode(png),
            })
        }),
        "logs_tail" => {
            let file = params["file"].as_str().unwrap_or("shell");
            let lines = params["lines"].as_u64().unwrap_or(100) as usize;
            host.permit("logs")
                .and_then(|()| host.logs_tail(file, lines))
                .map(|lines| json!({ "file": file, "lines": lines }))
                .map_err(|e| (-32000, e))
        }
        "mini_app_open" => match params["source"].as_str() {
            Some(source) if !source.trim().is_empty() => {
                host.mini_app_open(source.trim()).map_err(|e| (-32000, e))
            }
            _ => Err((-32602, "source must be a folder or a URL".to_string())),
        },
        "mini_app_list" => Ok(host.mini_app_list()),
        "mini_app_close" => match params.get("viewId") {
            None | Some(Value::Null) => host.mini_app_close(None).map_err(|e| (-32000, e)),
            Some(Value::String(id)) => host.mini_app_close(Some(id)).map_err(|e| (-32000, e)),
            Some(_) => Err((-32602, "viewId must be a string".to_string())),
        },
        "focus" => {
            host.focus();
            Ok(json!({ "focused": true }))
        }
        "profile_open" => match params["dir"].as_str() {
            Some(dir) if !dir.is_empty() => match params.get("source") {
                None | Some(Value::Null) => host.profile_open(dir, None).map_err(|e| (-32000, e)),
                Some(Value::String(source)) => host
                    .profile_open(dir, Some(source))
                    .map_err(|e| (-32000, e)),
                Some(_) => Err((-32602, "source must be a string".to_string())),
            },
            _ => Err((-32602, "dir must be a folder".to_string())),
        },
        "second_instance" => match params["argv"].as_array().map(|a| {
            a.iter()
                .map(|v| v.as_str().map(str::to_string))
                .collect::<Option<Vec<_>>>()
        }) {
            Some(Some(_)) if !same_build(params.get("exe")) => Err((
                -32000,
                "another build of the app is running here; it does not take this start".to_string(),
            )),
            Some(Some(argv)) => match params.get("profile") {
                None | Some(Value::Null) => {
                    host.second_instance(argv, None);
                    Ok(json!({ "accepted": true }))
                }
                Some(Value::String(dir)) if std::path::Path::new(dir).is_absolute() => {
                    host.second_instance(argv, Some(dir));
                    Ok(json!({ "accepted": true }))
                }
                Some(_) => Err((-32602, "profile must be an absolute folder".to_string())),
            },
            _ => Err((-32602, "argv must be a list of strings".to_string())),
        },
        "sign_in_link" => match params["url"].as_str() {
            Some(url) if !url.is_empty() && url.len() <= SIGN_IN_LINK_MAX => {
                Ok(json!({ "accepted": host.sign_in_link(url) }))
            }
            _ => Err((-32602, "url must be a sign-in link".to_string())),
        },
        "push_token" => match params.get("token") {
            None | Some(Value::Null) => {
                host.push_token(None);
                Ok(json!({ "accepted": true }))
            }
            Some(Value::String(token)) if token.len() <= crate::fcm::TOKEN_MAX => {
                host.push_token(Some(token.clone()));
                Ok(json!({ "accepted": true }))
            }
            Some(_) => Err((-32602, "token must be a string or null".to_string())),
        },
        "push_message" => match crate::fcm::push_of(params) {
            Some(push) => {
                host.push_message(push);
                Ok(json!({ "accepted": true }))
            }
            None => Err((-32602, "a push needs a data object".to_string())),
        },
        _ => Err((-32601, format!("unknown method {method}"))),
    };
    match outcome {
        Ok(result) => success(&id, result),
        Err((code, message)) => failure(&id, code, &message),
    }
}

async fn serve_stream<S>(host: Arc<dyn Host>, stream: S)
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let (reader, mut writer) = tokio::io::split(stream);
    let mut reader = BufReader::new(reader);
    loop {
        let mut line = String::new();
        match (&mut reader).take(MAX_REQUEST).read_line(&mut line).await {
            Ok(0) | Err(_) => return,
            Ok(read) if read as u64 >= MAX_REQUEST && !line.ends_with('\n') => return,
            Ok(_) => {}
        }
        let worker = Arc::clone(&host);
        let reply = tokio::task::spawn_blocking(move || dispatch(&*worker, line.trim()))
            .await
            .unwrap_or_else(|_| failure(&Value::Null, -32603, "internal error"));
        let mut text = reply.to_string();
        text.push('\n');
        if writer.write_all(text.as_bytes()).await.is_err() || writer.flush().await.is_err() {
            return;
        }
    }
}

#[cfg(unix)]
pub fn endpoint_file(paths: &Paths) -> std::path::PathBuf {
    paths.shell_sock()
}

#[cfg(windows)]
pub fn endpoint_file(paths: &Paths) -> std::path::PathBuf {
    paths.shell_pipe()
}

pub struct Listener(tauri::async_runtime::JoinHandle<()>);

impl Drop for Listener {
    fn drop(&mut self) {
        self.0.abort();
    }
}

#[cfg(unix)]
pub fn start(paths: &Paths, host: Arc<dyn Host>) -> io::Result<Listener> {
    use std::os::unix::fs::PermissionsExt;
    let path = paths.shell_sock();
    let _ = std::fs::remove_file(&path);
    let listener = tauri::async_runtime::block_on(async { tokio::net::UnixListener::bind(&path) })?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    Ok(Listener(tauri::async_runtime::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            tauri::async_runtime::spawn(serve_stream(Arc::clone(&host), stream));
        }
    })))
}

#[cfg(windows)]
pub fn start(paths: &Paths, host: Arc<dyn Host>) -> io::Result<Listener> {
    use tokio::net::windows::named_pipe::ServerOptions;
    let name = format!(r"\\.\pipe\dou-shell-{}", uuid::Uuid::new_v4().simple());
    let first = tauri::async_runtime::block_on(async {
        ServerOptions::new()
            .first_pipe_instance(true)
            .reject_remote_clients(true)
            .create(&name)
    })?;
    std::fs::write(paths.shell_pipe(), &name)?;
    Ok(Listener(tauri::async_runtime::spawn(async move {
        let mut next = first;
        loop {
            if next.connect().await.is_err() {
                return;
            }
            let connected = next;
            next = match ServerOptions::new()
                .reject_remote_clients(true)
                .create(&name)
            {
                Ok(server) => server,
                Err(_) => return,
            };
            tauri::async_runtime::spawn(serve_stream(Arc::clone(&host), connected));
        }
    })))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[derive(Default)]
    struct Fake {
        calls: Mutex<Vec<String>>,
    }

    impl Host for Fake {
        fn reload(&self) -> Result<(), String> {
            self.calls.lock().expect("lock").push("reload".into());
            Ok(())
        }
        fn app_source(&self) -> Value {
            json!({ "source": null, "url": "https://x.test" })
        }
        fn set_app_source(&self, text: &str) -> Result<Value, String> {
            if text == "bad" {
                Err("refused".into())
            } else {
                Ok(json!({ "restarting": true, "source": text }))
            }
        }
        fn screenshot(&self, scope: &str) -> Result<Vec<u8>, String> {
            Ok(if scope == "page" {
                vec![0x89, b'P', b'N', b'G', 0]
            } else {
                vec![0x89, b'P', b'N', b'G']
            })
        }
        fn logs_tail(&self, file: &str, lines: usize) -> Result<Vec<String>, String> {
            Ok(vec![format!("{file}:{lines}")])
        }
        fn focus(&self) {
            self.calls.lock().expect("lock").push("focus".into());
        }
        fn profile_open(&self, dir: &str, source: Option<&str>) -> Result<Value, String> {
            let dir = match source {
                Some(source) => format!("{dir}@{source}"),
                None => dir.to_string(),
            };
            let dir = dir.as_str();
            self.calls
                .lock()
                .expect("lock")
                .push(format!("profile:{dir}"));
            Ok(json!({ "opening": dir }))
        }
        fn mini_app_open(&self, source: &str) -> Result<Value, String> {
            if source == "bad" {
                Err("refused".into())
            } else {
                self.calls
                    .lock()
                    .expect("lock")
                    .push(format!("open:{source}"));
                Ok(json!({ "viewId": "sub-1" }))
            }
        }
        fn mini_app_list(&self) -> Value {
            json!({ "views": [{ "viewId": "sub-1" }] })
        }
        fn mini_app_close(&self, view_id: Option<&str>) -> Result<Value, String> {
            self.calls
                .lock()
                .expect("lock")
                .push(format!("close:{}", view_id.unwrap_or("-")));
            Ok(json!({ "closed": true }))
        }
        fn second_instance(&self, argv: Vec<String>, profile: Option<&str>) {
            self.calls.lock().expect("lock").push(match profile {
                Some(dir) => format!("second:{}@{dir}", argv.join(",")),
                None => format!("second:{}", argv.join(",")),
            });
        }
        fn sign_in_link(&self, url: &str) -> bool {
            self.calls.lock().expect("lock").push(format!("link:{url}"));
            url.contains("nonce=mine")
        }
        fn push_token(&self, token: Option<String>) {
            self.calls
                .lock()
                .expect("lock")
                .push(format!("token:{}", token.unwrap_or_else(|| "-".into())));
        }
        fn push_message(&self, push: crate::fcm::Push) {
            self.calls.lock().expect("lock").push(format!(
                "push:{}:{}",
                push.title,
                push.data.len()
            ));
        }
        fn permit(&self, area: &str) -> Result<(), String> {
            let denied = format!("deny-{area}");
            if self.calls.lock().expect("lock").contains(&denied) {
                Err(format!("not_allowed: {area}"))
            } else {
                Ok(())
            }
        }
        fn studio(&self, method: &str, params: &Value) -> Result<Value, Value> {
            if params["key"] == "theme.token.--x" {
                return Err(
                    json!({ "code": "not_allowed", "message": "the agent may not change theme", "area": "theme" }),
                );
            }
            Ok(json!({ "method": method, "params": params }))
        }
        fn profiles_list(&self) -> Value {
            json!({ "profiles": [], "panes": ["/h/prod"], "focused": "/h/prod" })
        }
        fn profiles_show(&self, dir: &str, rev: Option<u64>) -> Result<Value, String> {
            if rev == Some(1) {
                return Err(crate::profile_host::screen_changed(1, 2));
            }
            self.calls.lock().expect("lock").push(format!("show:{dir}"));
            Ok(json!({ "panes": [dir], "focused": dir }))
        }
        fn profiles_close(&self, dir: &str) -> Result<Value, String> {
            if dir.ends_with("prod") {
                return Err(
                    "not_allowed: this profile started DoU Studio and closes only when Studio quits"
                        .into(),
                );
            }
            self.calls
                .lock()
                .expect("lock")
                .push(format!("close-profile:{dir}"));
            Ok(json!({ "closed": dir, "panes": [], "focused": null }))
        }
        fn profiles_split(&self, request: SplitRequest) -> Result<Value, String> {
            if request.rev == Some(1) {
                return Err(crate::profile_host::screen_changed(1, 2));
            }
            let dirs = request.dirs.clone().unwrap_or_default();
            if dirs.iter().any(|dir| dir.ends_with("elsewhere")) {
                return Err("elsewhere runs in another process".into());
            }
            self.calls.lock().expect("lock").push(format!(
                "split:{}:{:?}:{:?}:{:?}",
                dirs.join(","),
                request.count,
                request.direction.map(Direction::name),
                request.weights
            ));
            Ok(json!({ "panes": dirs, "focused": dirs.first() }))
        }
        fn window_place(&self, place: Place, rev: Option<u64>) -> Result<Value, String> {
            if rev == Some(1) {
                return Err(crate::profile_host::screen_changed(1, 2));
            }
            self.calls
                .lock()
                .expect("lock")
                .push(format!("place:{}", place.name()));
            Ok(json!({ "area": place.name(), "rev": 3 }))
        }
        fn page(&self, method: &str, params: &Value) -> Result<Value, Value> {
            self.calls
                .lock()
                .expect("lock")
                .push(format!("{method}:{params}"));
            if params["target"]["text"] == "missing" {
                return Err(json!({ "code": "not_found", "message": "no missing" }));
            }
            if params["target"]["name"] == "Twice" {
                return Err(crate::studio::input::PageError {
                    candidates: Some(json!([{ "ref": "e4" }, { "ref": "e9" }])),
                    ..crate::studio::input::PageError::new("ambiguous", "2 visible elements match")
                }
                .to_json());
            }
            if params["target"]["ref"] == "e1" {
                return Err(json!({ "code": "stale_ref", "message": "e1 is gone" }));
            }
            Ok(json!({ "method": method }))
        }
    }

    fn ask(host: &Fake, request: Value) -> Value {
        dispatch(host, &request.to_string())
    }

    #[test]
    fn every_method_answers_json_rpc() {
        let host = Fake::default();
        let reply = ask(
            &host,
            json!({ "jsonrpc": "2.0", "id": 7, "method": "reload" }),
        );
        assert_eq!(reply["id"], 7);
        assert_eq!(reply["result"]["reloaded"], true);
        let get = ask(&host, json!({ "id": 1, "method": "app_source" }));
        assert_eq!(get["result"]["url"], "https://x.test");
        let set = ask(
            &host,
            json!({ "id": 1, "method": "app_source", "params": { "set": "./dist" } }),
        );
        assert_eq!(set["result"]["restarting"], true);
        let shot = ask(&host, json!({ "id": 1, "method": "screenshot" }));
        assert_eq!(shot["result"]["format"], "png");
        assert_eq!(shot["result"]["base64"], "iVBORw==");
        let page = ask(
            &host,
            json!({ "id": 1, "method": "screenshot", "params": { "scope": "page" } }),
        );
        assert_eq!(page["result"]["base64"], "iVBORwA=");
        let wrong = ask(
            &host,
            json!({ "id": 1, "method": "screenshot", "params": { "scope": "studio" } }),
        );
        assert_eq!(wrong["error"]["code"], -32602);
        let tail = ask(
            &host,
            json!({ "id": 1, "method": "logs_tail", "params": { "file": "webview", "lines": 5 } }),
        );
        assert_eq!(tail["result"]["lines"][0], "webview:5");
        let default_tail = ask(&host, json!({ "id": 1, "method": "logs_tail" }));
        assert_eq!(default_tail["result"]["lines"][0], "shell:100");
    }

    #[test]
    fn the_push_methods_reach_the_host() {
        let host = Fake::default();
        let token = ask(
            &host,
            json!({ "id": 1, "method": "push_token", "params": { "token": "t1" } }),
        );
        assert_eq!(token["result"]["accepted"], true);
        ask(
            &host,
            json!({ "id": 2, "method": "push_token", "params": { "token": null } }),
        );
        let push = ask(
            &host,
            json!({ "id": 3, "method": "push_message", "params": { "title": "Alex", "data": { "cid": "c" } } }),
        );
        assert_eq!(push["result"]["accepted"], true);
        let bad = ask(
            &host,
            json!({ "id": 4, "method": "push_message", "params": { "title": "Alex" } }),
        );
        assert_eq!(bad["error"]["code"], -32602);
        let long = ask(
            &host,
            json!({ "id": 5, "method": "push_token", "params": { "token": "a".repeat(crate::fcm::TOKEN_MAX + 1) } }),
        );
        assert_eq!(long["error"]["code"], -32602);
        assert_eq!(
            *host.calls.lock().expect("lock"),
            vec!["token:t1", "token:-", "push:Alex:1"]
        );
    }

    #[test]
    fn bad_input_gets_a_json_rpc_error() {
        let host = Fake::default();
        assert_eq!(dispatch(&host, "{ nope")["error"]["code"], -32700);
        assert_eq!(ask(&host, json!({ "id": 1 }))["error"]["code"], -32600);
        assert_eq!(
            ask(&host, json!({ "id": 1, "method": "nope" }))["error"]["code"],
            -32601
        );
        assert_eq!(
            ask(
                &host,
                json!({ "id": 1, "method": "app_source", "params": { "set": 5 } })
            )["error"]["code"],
            -32602
        );
        let refused = ask(
            &host,
            json!({ "id": 1, "method": "app_source", "params": { "set": "bad" } }),
        );
        assert_eq!(refused["error"]["message"], "refused");
    }

    #[test]
    fn profile_open_takes_a_folder() {
        let host = Fake::default();
        let opened = ask(
            &host,
            json!({ "id": 1, "method": "profile_open", "params": { "dir": "/h/dev-2" } }),
        );
        assert_eq!(opened["result"]["opening"], "/h/dev-2");
        let missing = ask(&host, json!({ "id": 2, "method": "profile_open" }));
        assert_eq!(missing["error"]["code"], -32602);
        ask(
            &host,
            json!({ "id": 3, "method": "profile_open", "params": { "dir": "/h/dev-3", "source": "http://localhost:5003" } }),
        );
        let bad = ask(
            &host,
            json!({ "id": 4, "method": "profile_open", "params": { "dir": "/h/dev-4", "source": 1 } }),
        );
        assert_eq!(bad["error"]["code"], -32602);
        assert_eq!(
            host.calls.lock().expect("lock").as_slice(),
            ["profile:/h/dev-2", "profile:/h/dev-3@http://localhost:5003"]
        );
    }

    fn at(name: &str) -> String {
        if cfg!(windows) {
            format!("C:\\h\\{name}")
        } else {
            format!("/h/{name}")
        }
    }

    #[test]
    fn the_profile_methods_list_show_and_split_within_the_screen_area() {
        let host = Fake::default();
        let list = ask(&host, json!({ "id": 1, "method": "profiles.list" }));
        assert_eq!(list["result"]["focused"], "/h/prod");
        let show = ask(
            &host,
            json!({ "id": 2, "method": "profiles.show", "params": { "dir": at("prod-2") } }),
        );
        assert_eq!(show["result"]["focused"], at("prod-2"));
        let split = ask(
            &host,
            json!({ "id": 3, "method": "profiles.split", "params": { "dirs": [at("a"), at("b")] } }),
        );
        assert_eq!(split["result"]["panes"], json!([at("a"), at("b")]));
        assert_eq!(
            *host.calls.lock().expect("lock"),
            vec![
                format!("show:{}", at("prod-2")),
                format!("split:{},{}:Some(2):None:None", at("a"), at("b"))
            ]
        );
        for params in [json!({}), json!({ "dir": "relative" }), json!({ "dir": 3 })] {
            let reply = ask(
                &host,
                json!({ "id": 4, "method": "profiles.show", "params": params }),
            );
            assert_eq!(reply["error"]["code"], -32602, "{params}");
        }
        for dirs in [
            json!([]),
            json!([at("a"), at("b"), at("c"), at("d"), at("e")]),
            json!([at("a"), "b"]),
            json!(at("a")),
        ] {
            let reply = ask(
                &host,
                json!({ "id": 5, "method": "profiles.split", "params": { "dirs": dirs } }),
            );
            assert_eq!(reply["error"]["code"], -32602, "{dirs}");
        }
        let held = ask(
            &host,
            json!({ "id": 6, "method": "profiles.split", "params": { "dirs": [at("elsewhere")] } }),
        );
        assert_eq!(held["error"]["code"], -32000);
        let closed = ask(
            &host,
            json!({ "id": 7, "method": "profiles.close", "params": { "dir": at("prod-2") } }),
        );
        assert_eq!(closed["result"]["closed"], at("prod-2"));
        assert_eq!(
            host.calls.lock().expect("lock").last().map(String::as_str),
            Some(format!("close-profile:{}", at("prod-2")).as_str())
        );
        let starting = ask(
            &host,
            json!({ "id": 7, "method": "profiles.close", "params": { "dir": at("prod") } }),
        );
        assert_eq!(starting["error"]["code"], -32000);
        assert!(
            starting["error"]["message"]
                .as_str()
                .is_some_and(|m| m.starts_with("not_allowed: "))
        );
        for params in [
            json!({}),
            json!({ "dir": "prod-2" }),
            json!({ "dir": [at("a")] }),
        ] {
            let reply = ask(
                &host,
                json!({ "id": 7, "method": "profiles.close", "params": params }),
            );
            assert_eq!(reply["error"]["code"], -32602, "{params}");
        }
        let unknown = ask(&host, json!({ "id": 7, "method": "profiles.hide" }));
        assert_eq!(unknown["error"]["code"], -32601);
        host.calls.lock().expect("lock").push("deny-screen".into());
        for method in [
            "profiles.list",
            "profiles.show",
            "profiles.split",
            "profiles.close",
        ] {
            let refused = ask(
                &host,
                json!({ "id": 8, "method": method, "params": { "dir": at("x"), "dirs": [at("x")] } }),
            );
            assert_eq!(refused["error"]["code"], -32000, "{method}");
            assert!(
                refused["error"]["message"]
                    .as_str()
                    .is_some_and(|m| m.contains("screen")),
                "{method}"
            );
        }
    }

    #[test]
    fn a_split_takes_a_preset_or_weights_and_a_stale_rev_is_screen_changed() {
        let host = Fake::default();
        let call = |params: Value| {
            ask(
                &host,
                json!({ "id": 9, "method": "profiles.split", "params": params }),
            )
        };
        let preset = call(json!({ "preset": "two-one" }));
        assert!(preset.get("result").is_some(), "{preset}");
        let weighted =
            call(json!({ "dirs": [at("a"), at("b")], "weights": [2, 1], "direction": "column" }));
        assert!(weighted.get("result").is_some(), "{weighted}");
        let only = call(json!({ "weights": [1, 3] }));
        assert!(only.get("result").is_some(), "{only}");
        assert_eq!(
            host.calls.lock().expect("lock")[..],
            [
                "split::Some(2):Some(\"row\"):Some([2.0, 1.0])".to_string(),
                format!(
                    "split:{},{}:Some(2):Some(\"column\"):Some([2.0, 1.0])",
                    at("a"),
                    at("b")
                ),
                "split::None:None:Some([1.0, 3.0])".to_string(),
            ]
        );
        for params in [
            json!({}),
            json!({ "preset": "diagonal" }),
            json!({ "preset": "halves", "weights": [1, 1] }),
            json!({ "preset": "halves", "dirs": [at("a")] }),
            json!({ "dirs": [at("a"), at("b")], "weights": [1] }),
            json!({ "weights": [0, 1] }),
            json!({ "weights": [1, 1000] }),
            json!({ "weights": [1, 1, 1, 1, 1] }),
            json!({ "direction": "diagonal" }),
            json!({ "preset": "halves", "rev": -1 }),
            json!({ "preset": "halves", "rev": "7" }),
        ] {
            assert_eq!(call(params.clone())["error"]["code"], -32602, "{params}");
        }
        let stale = call(json!({ "preset": "halves", "rev": 1 }));
        assert_eq!(stale["error"]["code"], -32000);
        assert!(
            stale["error"]["message"]
                .as_str()
                .is_some_and(|m| m.starts_with("screen_changed: ")),
            "{stale}"
        );
        let show = ask(
            &host,
            json!({ "id": 10, "method": "profiles.show", "params": { "dir": at("a"), "rev": 1 } }),
        );
        assert!(
            show["error"]["message"]
                .as_str()
                .is_some_and(|m| m.starts_with("screen_changed: "))
        );
    }

    #[test]
    fn a_direction_alone_keeps_the_weights_on_screen() {
        let kept = Arrangement {
            direction: Direction::Row,
            weights: vec![2.0, 1.0],
        };
        let turned = split_request(&json!({ "direction": "column" })).expect("request");
        assert_eq!(
            turned.arrangement(&kept),
            Some(Arrangement {
                direction: Direction::Column,
                weights: vec![2.0, 1.0],
            })
        );
        let order = split_request(&json!({ "dirs": [at("a"), at("b")] })).expect("request");
        assert_eq!(order.arrangement(&kept), None);
    }

    #[test]
    fn window_place_snaps_to_a_named_area_within_the_screen_area() {
        let host = Fake::default();
        for area in ["left", "right", "full", "center"] {
            let placed = ask(
                &host,
                json!({ "id": 1, "method": "window.place", "params": { "area": area } }),
            );
            assert_eq!(placed["result"]["area"], area);
        }
        for params in [
            json!({}),
            json!({ "area": "top" }),
            json!({ "area": "left", "rev": 2.5 }),
        ] {
            let reply = ask(
                &host,
                json!({ "id": 2, "method": "window.place", "params": params }),
            );
            assert_eq!(reply["error"]["code"], -32602, "{params}");
        }
        let stale = ask(
            &host,
            json!({ "id": 3, "method": "window.place", "params": { "area": "left", "rev": 1 } }),
        );
        assert!(
            stale["error"]["message"]
                .as_str()
                .is_some_and(|m| m.starts_with("screen_changed: "))
        );
        assert_eq!(
            ask(&host, json!({ "id": 4, "method": "window.move" }))["error"]["code"],
            -32601
        );
        host.calls.lock().expect("lock").push("deny-screen".into());
        let refused = ask(
            &host,
            json!({ "id": 5, "method": "window.place", "params": { "area": "left" } }),
        );
        assert!(
            refused["error"]["message"]
                .as_str()
                .is_some_and(|m| m.contains("screen"))
        );
    }

    #[test]
    fn the_page_methods_check_params_and_areas_before_the_page_runs() {
        let host = Fake::default();
        let clicked = ask(
            &host,
            json!({ "id": 1, "method": "page.click", "params": { "target": { "text": "Send" }, "extra": 1 } }),
        );
        assert_eq!(clicked["result"]["method"], "page.click");
        let missing = ask(
            &host,
            json!({ "id": 2, "method": "page.click", "params": { "target": { "text": "missing" } } }),
        );
        assert_eq!(missing["error"]["code"], STUDIO_ERROR);
        assert_eq!(missing["error"]["data"]["code"], "not_found");
        let bad = ask(
            &host,
            json!({ "id": 3, "method": "page.type", "params": { "text": "" } }),
        );
        assert_eq!(bad["error"]["data"]["code"], "bad_params");
        assert_eq!(
            *host.calls.lock().expect("lock"),
            vec![
                r#"page.click:{"target":{"text":"Send"}}"#.to_string(),
                r#"page.click:{"target":{"text":"missing"}}"#.to_string(),
            ]
        );
        host.calls.lock().expect("lock").push("deny-input".into());
        for (method, params) in [
            ("page.scroll", json!({ "by": { "y": 100 } })),
            ("page.click", json!({ "target": { "selector": "#a" } })),
            ("page.type", json!({ "text": "hi" })),
            ("page.key", json!({ "key": "Enter" })),
            ("page.navigate", json!({ "path": "/mypage" })),
        ] {
            let refused = ask(
                &host,
                json!({ "id": 4, "method": method, "params": params }),
            );
            assert_eq!(refused["error"]["data"]["code"], "not_allowed", "{method}");
            assert_eq!(refused["error"]["data"]["area"], "input", "{method}");
            assert!(
                refused["error"]["message"]
                    .as_str()
                    .is_some_and(|m| m.starts_with("not_allowed: ")),
                "{method}"
            );
        }
        let query = ask(&host, json!({ "id": 5, "method": "page.query" }));
        assert_eq!(query["result"]["method"], "page.query");
        host.calls.lock().expect("lock").push("deny-shot".into());
        let hidden = ask(&host, json!({ "id": 6, "method": "page.query" }));
        assert_eq!(hidden["error"]["data"]["area"], "shot");
        let unseen = ask(
            &host,
            json!({ "id": 8, "method": "page.expect", "params": { "target": { "ref": "e2" }, "expect": { "visible": true } } }),
        );
        assert_eq!(unseen["error"]["data"]["area"], "shot");
        let unknown = ask(&host, json!({ "id": 7, "method": "page.nope" }));
        assert_eq!(unknown["error"]["code"], -32601);
    }

    #[test]
    fn expect_navigate_and_the_new_targets_reach_the_page_with_their_errors() {
        let host = Fake::default();
        let expected = ask(
            &host,
            json!({ "id": 1, "method": "page.expect", "params": { "target": { "role": "switch", "name": "Mute" }, "expect": { "checked": true }, "timeoutMs": 1000 } }),
        );
        assert_eq!(expected["result"]["method"], "page.expect");
        let moved = ask(
            &host,
            json!({ "id": 2, "method": "page.navigate", "params": { "path": "/mypage/settings" } }),
        );
        assert_eq!(moved["result"]["method"], "page.navigate");
        let outside = ask(
            &host,
            json!({ "id": 3, "method": "page.navigate", "params": { "path": "//evil.test" } }),
        );
        assert_eq!(outside["error"]["data"]["code"], "bad_params");
        let twice = ask(
            &host,
            json!({ "id": 4, "method": "page.click", "params": { "target": { "role": "button", "name": "Twice" } } }),
        );
        assert_eq!(twice["error"]["code"], STUDIO_ERROR);
        assert_eq!(twice["error"]["data"]["code"], "ambiguous");
        assert_eq!(twice["error"]["data"]["candidates"][1]["ref"], "e9");
        assert!(
            twice["error"]["message"]
                .as_str()
                .is_some_and(|m| m.starts_with("ambiguous: "))
        );
        let stale = ask(
            &host,
            json!({ "id": 5, "method": "page.click", "params": { "target": { "ref": "e1" } } }),
        );
        assert_eq!(stale["error"]["data"]["code"], "stale_ref");
        let nameless = ask(
            &host,
            json!({ "id": 6, "method": "page.click", "params": { "target": { "name": "Send" } } }),
        );
        assert_eq!(nameless["error"]["data"]["code"], "bad_params");
        assert_eq!(
            *host.calls.lock().expect("lock"),
            vec![
                r#"page.expect:{"expect":{"checked":true},"target":{"name":"Mute","role":"switch"},"timeoutMs":1000}"#.to_string(),
                r#"page.navigate:{"path":"/mypage/settings"}"#.to_string(),
                r#"page.click:{"target":{"name":"Twice","role":"button"}}"#.to_string(),
                r#"page.click:{"target":{"ref":"e1"}}"#.to_string(),
            ]
        );
    }

    #[test]
    fn page_eval_needs_the_eval_area_and_a_script() {
        let host = Fake::default();
        let ran = ask(
            &host,
            json!({ "id": 1, "method": "page.eval", "params": { "script": "document.title", "timeoutMs": 500 } }),
        );
        assert_eq!(ran["result"]["method"], "page.eval");
        let empty = ask(
            &host,
            json!({ "id": 2, "method": "page.eval", "params": { "script": "" } }),
        );
        assert_eq!(empty["error"]["data"]["code"], "bad_params");
        host.calls.lock().expect("lock").push("deny-eval".into());
        let refused = ask(
            &host,
            json!({ "id": 3, "method": "page.eval", "params": { "script": "1" } }),
        );
        assert_eq!(refused["error"]["data"]["code"], "not_allowed");
        assert_eq!(refused["error"]["data"]["area"], "eval");
        assert_eq!(
            host.calls
                .lock()
                .expect("lock")
                .iter()
                .filter(|call| call.starts_with("page.eval:"))
                .count(),
            1
        );
    }

    #[test]
    fn the_mini_app_methods_open_list_and_close() {
        let host = Fake::default();
        let opened = ask(
            &host,
            json!({ "id": 1, "method": "mini_app_open", "params": { "source": " ./dist " } }),
        );
        assert_eq!(opened["result"]["viewId"], "sub-1");
        let listed = ask(&host, json!({ "id": 2, "method": "mini_app_list" }));
        assert_eq!(listed["result"]["views"][0]["viewId"], "sub-1");
        let closed = ask(
            &host,
            json!({ "id": 3, "method": "mini_app_close", "params": { "viewId": "sub-1" } }),
        );
        assert_eq!(closed["result"]["closed"], true);
        ask(&host, json!({ "id": 4, "method": "mini_app_close" }));
        assert_eq!(
            host.calls.lock().expect("lock").as_slice(),
            ["open:./dist", "close:sub-1", "close:-"]
        );
        let refused = ask(
            &host,
            json!({ "id": 5, "method": "mini_app_open", "params": { "source": "bad" } }),
        );
        assert_eq!(refused["error"]["message"], "refused");
        for params in [json!({}), json!({ "source": 5 }), json!({ "source": "  " })] {
            let reply = ask(
                &host,
                json!({ "id": 6, "method": "mini_app_open", "params": params }),
            );
            assert_eq!(reply["error"]["code"], -32602);
        }
        let bad = ask(
            &host,
            json!({ "id": 7, "method": "mini_app_close", "params": { "viewId": 1 } }),
        );
        assert_eq!(bad["error"]["code"], -32602);
    }

    #[test]
    fn the_env_file_call_reaches_the_studio_under_its_own_name() {
        let host = Fake::default();
        let set = ask(
            &host,
            json!({ "id": 1, "method": "env_file", "params": { "set": "/a/dev.env" } }),
        );
        assert_eq!(set["result"]["method"], "env_file");
        assert_eq!(set["result"]["params"]["set"], "/a/dev.env");
    }

    #[test]
    fn studio_methods_reach_the_studio_and_refusals_carry_the_area() {
        let host = Fake::default();
        let get = ask(&host, json!({ "id": 1, "method": "studio.get" }));
        assert_eq!(get["result"]["method"], "studio.get");
        let set = ask(
            &host,
            json!({ "id": 2, "method": "studio.set", "params": { "key": "net.offline", "value": true } }),
        );
        assert_eq!(set["result"]["params"]["value"], true);
        let refused = ask(
            &host,
            json!({ "id": 3, "method": "studio.set", "params": { "key": "theme.token.--x", "value": "1px" } }),
        );
        assert_eq!(refused["error"]["code"], STUDIO_ERROR);
        assert_eq!(refused["error"]["data"]["code"], "not_allowed");
        assert_eq!(refused["error"]["data"]["area"], "theme");
        assert!(
            refused["error"]["message"]
                .as_str()
                .expect("message")
                .starts_with("not_allowed: ")
        );
    }

    #[test]
    fn logs_follow_the_agent_table() {
        let host = Fake::default();
        host.calls.lock().expect("lock").push("deny-logs".into());
        let tail = ask(&host, json!({ "id": 1, "method": "logs_tail" }));
        assert_eq!(tail["error"]["code"], -32000);
        assert!(
            tail["error"]["message"]
                .as_str()
                .expect("m")
                .starts_with("not_allowed")
        );
        host.calls.lock().expect("lock").push("deny-env".into());
        let source = ask(
            &host,
            json!({ "id": 3, "method": "app_source", "params": { "set": "./dist" } }),
        );
        assert!(
            source["error"]["message"]
                .as_str()
                .expect("m")
                .starts_with("not_allowed")
        );
        let read = ask(&host, json!({ "id": 4, "method": "app_source" }));
        assert_eq!(read["result"]["url"], "https://x.test");
        let shot = ask(&host, json!({ "id": 2, "method": "screenshot" }));
        assert_eq!(shot["result"]["format"], "png");
    }

    #[test]
    fn a_second_instance_hands_over_its_arguments() {
        let host = Fake::default();
        let reply = ask(
            &host,
            json!({ "id": 1, "method": "second_instance", "params": { "argv": ["a", "chatic://x"] } }),
        );
        assert_eq!(reply["result"]["accepted"], true);
        assert_eq!(
            host.calls.lock().expect("lock").as_slice(),
            ["second:a,chatic://x"]
        );
        let bad = ask(
            &host,
            json!({ "id": 1, "method": "second_instance", "params": { "argv": [1] } }),
        );
        assert_eq!(bad["error"]["code"], -32602);
    }

    #[test]
    fn a_second_instance_can_name_the_profile_it_was_started_for() {
        let host = Fake::default();
        let dir = std::env::temp_dir().join("prod-3");
        let dir = dir.to_str().expect("utf-8");
        let reply = ask(
            &host,
            json!({ "id": 1, "method": "second_instance", "params": { "argv": [], "profile": dir } }),
        );
        assert_eq!(reply["result"]["accepted"], true);
        assert_eq!(
            host.calls.lock().expect("lock").as_slice(),
            [format!("second:@{dir}")]
        );
        let other = ask(
            &host,
            json!({ "id": 3, "method": "second_instance", "params": { "argv": [], "profile": dir, "exe": "/nowhere/dou-studio" } }),
        );
        assert_eq!(other["error"]["code"], -32000);
        let own = std::env::current_exe()
            .and_then(|exe| exe.canonicalize())
            .expect("exe");
        let same = ask(
            &host,
            json!({ "id": 4, "method": "second_instance", "params": { "argv": [], "profile": dir, "exe": own } }),
        );
        assert_eq!(same["result"]["accepted"], true);
        for profile in [json!("relative/prod-3"), json!(3)] {
            let bad = ask(
                &host,
                json!({ "id": 2, "method": "second_instance", "params": { "argv": [], "profile": profile } }),
            );
            assert_eq!(bad["error"]["code"], -32602);
        }
    }

    #[test]
    fn a_sign_in_link_from_another_profile_answers_whether_it_was_taken() {
        let host = Fake::default();
        let mine = "dou-studio://oauth?provider=google&code=c&nonce=mine";
        let theirs = "dou-studio://oauth?provider=google&code=c&nonce=other";
        let taken = ask(
            &host,
            json!({ "id": 1, "method": "sign_in_link", "params": { "url": mine } }),
        );
        assert_eq!(taken["result"]["accepted"], true);
        let passed = ask(
            &host,
            json!({ "id": 2, "method": "sign_in_link", "params": { "url": theirs } }),
        );
        assert_eq!(passed["result"]["accepted"], false);
        for params in [
            json!({}),
            json!({ "url": 1 }),
            json!({ "url": "" }),
            json!({ "url": "a".repeat(SIGN_IN_LINK_MAX + 1) }),
        ] {
            let bad = ask(
                &host,
                json!({ "id": 3, "method": "sign_in_link", "params": params }),
            );
            assert_eq!(bad["error"]["code"], -32602);
        }
        assert_eq!(
            host.calls.lock().expect("lock").as_slice(),
            [format!("link:{mine}"), format!("link:{theirs}")]
        );
    }

    #[test]
    fn an_oversized_line_without_a_newline_closes_the_connection() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_time()
            .build()
            .expect("runtime");
        runtime.block_on(async {
            let (mut client, server) = tokio::io::duplex(4 * 1024 * 1024);
            let handle = tokio::spawn(serve_stream(Arc::new(Fake::default()), server));
            client
                .write_all(&vec![b'x'; MAX_REQUEST as usize])
                .await
                .expect("write");
            tokio::time::timeout(std::time::Duration::from_secs(5), handle)
                .await
                .expect("the connection closes")
                .expect("task");
        });
    }

    #[cfg(unix)]
    #[test]
    fn the_socket_is_private_and_answers_a_client() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().expect("temp dir");
        let paths = Paths::prepare(&dir.path().join("p")).expect("prepare");
        let listener = start(&paths, Arc::new(Fake::default())).expect("start");
        let mode = std::fs::metadata(paths.shell_sock())
            .expect("meta")
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
        let reply = crate::shell_client::call(&paths, "focus", json!({})).expect("call");
        assert_eq!(reply["focused"], true);
        let error = crate::shell_client::call(&paths, "nope", json!({})).expect_err("unknown");
        assert!(error.contains("unknown method"));
        drop(listener);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        while std::os::unix::net::UnixStream::connect(paths.shell_sock()).is_ok() {
            assert!(
                std::time::Instant::now() < deadline,
                "a dropped listener still answers"
            );
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
}
