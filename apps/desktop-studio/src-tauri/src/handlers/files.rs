use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use crate::profile_host::Scope;
use base64::Engine as _;
use bridge_host::{BridgeHost, Handler};
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::{Client, redirect};
use serde_json::{Value, json};
use shell_data::files::{id_of, uri_of};
use shell_data::transfers::{
    DOWNLOAD_MAX, Direction, Downloaded, Failure, Outcome, Refused, StartRequest, download_name,
    parse_start,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncWriteExt;

use super::data::ShellData;
use super::{fail, ok};

/// The largest file the page may hand over as base64: its biggest image.
pub const TEMP_FILE_MAX: usize = 20 * 1024 * 1024;
pub const CLIPBOARD_MAX: usize = 64 * 1024;
const PROGRESS_EVERY: Duration = Duration::from_millis(250);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const READ_TIMEOUT: Duration = Duration::from_secs(60);
const REDIRECTS_MAX: usize = 5;
const CONTENT_TYPE_MAX: usize = 255;

pub fn write_temp_file(data: &ShellData, message: &Value) -> Value {
    let Some(base64) = message["data"]["base64"].as_str() else {
        return fail("OnWriteTempFile", "INVALID", "base64 is required.");
    };
    if base64.len() > TEMP_FILE_MAX.div_ceil(3) * 4 {
        return fail(
            "OnWriteTempFile",
            "TOO_LARGE",
            "The file is larger than the shell takes.",
        );
    }
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(base64) else {
        return fail("OnWriteTempFile", "INVALID", "base64 does not decode.");
    };
    let name = message["data"]["fileName"].as_str().unwrap_or("file");
    match data.files.write(name, &bytes) {
        Ok(file) => ok("OnWriteTempFile", json!({ "uri": uri_of(&file.id) })),
        Err(error) => fail("OnWriteTempFile", "SOURCE", &error.to_string()),
    }
}

fn located(data: &ShellData, message: &Value) -> Option<shell_data::files::Located> {
    data.files.resolve(message["data"]["uri"].as_str()?)
}

fn transfer_id(message: &Value) -> String {
    message["data"]["transferId"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}

fn ids(message: &Value) -> Option<Vec<String>> {
    message["data"]["transferIds"]
        .as_array()?
        .iter()
        .map(|id| id.as_str().map(str::to_string))
        .collect()
}

pub fn list_file_transfers(data: &ShellData, _message: &Value) -> Value {
    ok(
        "OnListFileTransfers",
        json!({ "transfers": data.registry().list() }),
    )
}

pub fn ack_file_transfers(data: &ShellData, message: &Value) -> Value {
    let Some(ids) = ids(message) else {
        return fail(
            "OnAckFileTransfers",
            "INVALID",
            "transferIds must list strings.",
        );
    };
    let remaining = data.registry().ack(&ids);
    ok("OnAckFileTransfers", json!({ "remaining": remaining }))
}

/// A resolver that drops loopback, private and link-local addresses, so a
/// transfer cannot reach the machine or its network through a public name.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found = tokio::net::lookup_host((name.as_str(), 0)).await?;
            let public = unfurl::public_only(found);
            if public.is_empty() {
                return Err("the host resolves only to private addresses".into());
            }
            Ok(Box::new(public.into_iter()) as Addrs)
        })
    }
}

fn reachable(url: &url::Url) -> bool {
    url.scheme() == "https" && unfurl::is_fetchable(url)
}

pub(super) fn client() -> Option<Client> {
    Client::builder()
        .dns_resolver(Arc::new(PublicOnly))
        .redirect(redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= REDIRECTS_MAX || !reachable(attempt.url()) {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .build()
        .ok()
}

fn send_state(app: &Scope, state: Value) {
    if let Some(host) = app.host() {
        crate::bridge::push_event(&host, "OnFileTransferState", state);
    }
}

fn content_type_of(response: &reqwest::Response) -> Option<String> {
    response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)?
        .to_str()
        .ok()
        .filter(|text| text.len() <= CONTENT_TYPE_MAX && !text.chars().any(char::is_control))
        .map(str::to_string)
}

fn network(error: &reqwest::Error) -> Outcome {
    Outcome::Failed(Failure::Network, error.to_string())
}

async fn run_upload(client: Client, request: StartRequest, source: PathBuf) -> Outcome {
    let body = match tokio::fs::read(&source).await {
        Ok(body) => body,
        Err(error) => return Outcome::Failed(Failure::Source, error.to_string()),
    };
    let mut call = client.put(request.url.clone());
    for (name, value) in &request.headers {
        call = call.header(name, value);
    }
    if let Some(content_type) = &request.content_type
        && !request
            .headers
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
    {
        call = call.header(reqwest::header::CONTENT_TYPE, content_type);
    }
    match call.body(body).send().await {
        Ok(response) => Outcome::Responded {
            http_status: response.status().as_u16(),
            file: None,
        },
        Err(error) => network(&error),
    }
}

/// Removes a download's file unless it finished, also when a cancel drops the task.
struct Partial {
    data: Arc<ShellData>,
    id: Option<String>,
}

impl Drop for Partial {
    fn drop(&mut self) {
        if let Some(id) = self.id.take() {
            let _ = self.data.files.remove(&id);
        }
    }
}

async fn run_download(
    client: Client,
    request: StartRequest,
    data: Arc<ShellData>,
    app: Scope,
) -> Outcome {
    let mut call = client.get(request.url.clone());
    for (name, value) in &request.headers {
        call = call.header(name, value);
    }
    let mut response = match call.send().await {
        Ok(response) => response,
        Err(error) => return network(&error),
    };
    let status = response.status().as_u16();
    if !response.status().is_success() {
        return Outcome::Responded {
            http_status: status,
            file: None,
        };
    }
    let total = response.content_length().unwrap_or(0);
    if total > DOWNLOAD_MAX {
        return Outcome::Failed(
            Failure::Source,
            "the file is larger than the shell keeps".into(),
        );
    }
    let content_type = content_type_of(&response);
    let (id, path) = match data.files.reserve(&download_name(&request)) {
        Ok(reserved) => reserved,
        Err(error) => return Outcome::Failed(Failure::System, error.to_string()),
    };
    let mut partial = Partial {
        data: Arc::clone(&data),
        id: Some(id.clone()),
    };
    let failed = |failure: Failure, message: String| Outcome::Failed(failure, message);
    let mut file = match tokio::fs::File::create(&path).await {
        Ok(file) => file,
        Err(error) => return failed(Failure::System, error.to_string()),
    };
    let mut written: u64 = 0;
    let mut told = Instant::now();
    loop {
        let chunk = match response.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break,
            Err(error) => return failed(Failure::Network, error.to_string()),
        };
        written += chunk.len() as u64;
        if written > DOWNLOAD_MAX {
            return failed(
                Failure::Source,
                "the file is larger than the shell keeps".into(),
            );
        }
        if let Err(error) = file.write_all(&chunk).await {
            return failed(Failure::System, error.to_string());
        }
        if told.elapsed() >= PROGRESS_EVERY {
            told = Instant::now();
            if let Some(state) = data
                .registry()
                .progress(&request.transfer_id, written, total)
            {
                send_state(&app, state);
            }
        }
    }
    if let Err(error) = file.flush().await {
        return failed(Failure::System, error.to_string());
    }
    partial.id = None;
    Outcome::Responded {
        http_status: status,
        file: Some(Downloaded {
            uri: uri_of(&id),
            size: written,
            content_type,
        }),
    }
}

fn start_failure(code: &str, message: &str) -> Value {
    fail("OnStartFileTransfer", code, message)
}

/// Starts an upload of a shell-owned file or a download into one. The answer
/// says the transfer started; its progress and end come as `OnFileTransferState`.
pub fn start_file_transfer(data: &Arc<ShellData>, app: &Scope, message: &Value) -> Value {
    let request = match parse_start(&message["data"]) {
        Ok(request) => request,
        Err(reason) => return start_failure("INVALID", reason),
    };
    if !reachable(&request.url) {
        return start_failure("INVALID", "The address is not a public https address.");
    }
    let Some(client) = client() else {
        return start_failure("SYSTEM", "The shell could not make an HTTP client.");
    };
    let (total, source) = match request.direction {
        Direction::Upload => {
            let file = request
                .file_uri
                .as_deref()
                .and_then(|uri| data.files.resolve(uri));
            match file {
                Some(file) => (file.size, Some(file)),
                None => return start_failure("SOURCE", "The file to upload is not the shell's."),
            }
        }
        Direction::Download => (0, None),
    };
    let started =
        data.registry()
            .begin(&request, total, source.as_ref().map(|file| file.id.clone()));
    let started = match started {
        Ok(state) => state,
        Err(Refused::Duplicate) => return start_failure("INVALID", Refused::Duplicate.message()),
        Err(Refused::Busy) => return start_failure("SYSTEM", Refused::Busy.message()),
    };
    send_state(app, started);
    let transfer_id = request.transfer_id.clone();
    let task = {
        let data = Arc::clone(data);
        let app = app.clone();
        let transfer_id = transfer_id.clone();
        tauri::async_runtime::spawn(async move {
            let outcome = match source {
                Some(file) => run_upload(client, request, file.path).await,
                None => run_download(client, request, Arc::clone(&data), app.clone()).await,
            };
            let ended = data.registry().finish(&transfer_id, outcome);
            match ended {
                Ok(state) => send_state(&app, state),
                Err(Some(late)) => {
                    if let Some(id) = id_of(&late.uri) {
                        let _ = data.files.remove(&id);
                    }
                }
                Err(None) => {}
            }
            data.tasks
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&transfer_id);
        })
    };
    if data.registry().is_running(&transfer_id) {
        data.tasks
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(transfer_id.clone(), task);
    }
    ok("OnStartFileTransfer", json!({ "transferId": transfer_id }))
}

pub fn cancel_file_transfer(data: &ShellData, app: &Scope, message: &Value) -> Value {
    let transfer_id = transfer_id(message);
    if let Some(state) = data.registry().cancel(&transfer_id) {
        if let Some(task) = data
            .tasks
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&transfer_id)
        {
            task.abort();
        }
        send_state(app, state);
    }
    ok("OnCancelFileTransfer", json!({ "transferId": transfer_id }))
}

pub fn open_file(data: &ShellData, app: &Scope, message: &Value) -> Value {
    let Some(file) = located(data, message) else {
        return fail("OnOpenFile", "SOURCE", "The file is not the shell's.");
    };
    match app
        .opener()
        .open_path(file.path.to_string_lossy(), None::<&str>)
    {
        Ok(()) => ok("OnOpenFile", json!({})),
        Err(error) => fail("OnOpenFile", "NO_HANDLER", &error.to_string()),
    }
}

/// Asks where to save a shell-owned file and copies it there. The answer
/// names the saved file only, never its folder.
async fn save_file(data: Arc<ShellData>, app: Scope, message: Value) -> Value {
    let Some(file) = located(&data, &message) else {
        return fail("OnSaveFile", "SOURCE", "The file is not the shell's.");
    };
    if data.saving.swap(true, Ordering::SeqCst) {
        return fail("OnSaveFile", "BUSY", "A save dialog is already open.");
    }
    let name = message["data"]["name"]
        .as_str()
        .map(shell_data::files::safe_name)
        .unwrap_or_else(|| file.name.clone());
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some(window) = crate::window::main_window(&app) {
        dialog = dialog.set_parent(&window);
    }
    dialog.save_file(move |chosen| {
        let _ = tx.send(chosen);
    });
    let chosen = rx.await.ok().flatten();
    data.saving.store(false, Ordering::SeqCst);
    let Some(target) = chosen.and_then(|chosen| chosen.into_path().ok()) else {
        return ok("OnSaveFile", json!({ "saved": false }));
    };
    match tokio::fs::copy(&file.path, &target).await {
        Ok(_) => {
            let shown = target
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or(name);
            ok("OnSaveFile", json!({ "saved": true, "location": shown }))
        }
        Err(error) => fail("OnSaveFile", "INTERNAL", &error.to_string()),
    }
}

pub fn copy_text(message: &Value) -> Result<String, Value> {
    match message["data"]["text"].as_str() {
        Some(text) if text.len() <= CLIPBOARD_MAX => Ok(text.to_string()),
        Some(_) => Err(fail(
            "OnCopyToClipboard",
            "INVALID",
            "The text is longer than the shell copies.",
        )),
        None => Err(fail("OnCopyToClipboard", "INVALID", "text is required.")),
    }
}

fn copy_to_clipboard(text: &str) -> Value {
    let copied = arboard::Clipboard::new()
        .and_then(|mut clipboard| clipboard.set_text(text))
        .is_ok();
    ok("OnCopyToClipboard", json!({ "copied": copied }))
}

/// The system settings screen for privacy (microphone, files, notifications).
pub fn settings_address() -> Option<&'static str> {
    if cfg!(target_os = "macos") {
        Some("x-apple.systempreferences:com.apple.preference.security?Privacy")
    } else if cfg!(windows) {
        Some("ms-settings:privacy")
    } else {
        None
    }
}

fn blocking_with_app(
    data: &Arc<ShellData>,
    app: &Scope,
    work: fn(&ShellData, &Scope, &Value) -> Value,
) -> Handler {
    let data = Arc::clone(data);
    let app = app.clone();
    Arc::new(move |message| {
        let data = Arc::clone(&data);
        let app = app.clone();
        Box::pin(async move {
            tauri::async_runtime::spawn_blocking(move || Some(work(&data, &app, &message)))
                .await
                .map_err(|e| bridge_host::HandlerError::new("INTERNAL_ERROR", &e.to_string()))
        })
    })
}

pub fn register(host: &mut BridgeHost, data: &Arc<ShellData>, context: &super::Context) {
    let app = &context.scope();
    host.register("WriteTempFile", super::blocking(data, write_temp_file));
    let (shared, handle) = (Arc::clone(data), app.clone());
    host.register(
        "StartFileTransfer",
        Arc::new(move |message| {
            let reply = start_file_transfer(&shared, &handle, &message);
            Box::pin(std::future::ready(Ok(Some(reply))))
        }),
    );
    host.register(
        "CancelFileTransfer",
        blocking_with_app(data, app, cancel_file_transfer),
    );
    host.register(
        "ListFileTransfers",
        super::on_data(data, list_file_transfers),
    );
    host.register("AckFileTransfers", super::on_data(data, ack_file_transfers));
    host.register("OpenFile", blocking_with_app(data, app, open_file));
    let (shared, handle) = (Arc::clone(data), app.clone());
    host.register(
        "SaveFile",
        Arc::new(move |message| {
            let (data, app) = (Arc::clone(&shared), handle.clone());
            Box::pin(async move { Ok(Some(save_file(data, app, message).await)) })
        }),
    );
    host.register(
        "CopyToClipboard",
        Arc::new(move |message| {
            Box::pin(async move {
                let text = match copy_text(&message) {
                    Ok(text) => text,
                    Err(reply) => return Ok(Some(reply)),
                };
                tauri::async_runtime::spawn_blocking(move || Some(copy_to_clipboard(&text)))
                    .await
                    .map_err(|e| bridge_host::HandlerError::new("INTERNAL_ERROR", &e.to_string()))
            })
        }),
    );
    let handle = app.clone();
    host.register(
        "OpenSettings",
        super::sync(move |_| {
            let opened = settings_address()
                .map(|address| handle.opener().open_url(address, None::<&str>).is_ok())
                .unwrap_or(false);
            if opened {
                ok("OnOpenSettings", json!({}))
            } else {
                fail(
                    "OnOpenSettings",
                    "NO_HANDLER",
                    "The system settings could not be opened.",
                )
            }
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn data() -> (tempfile::TempDir, ShellData) {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "v".into());
        (dir, data)
    }

    fn msg(data: Value) -> Value {
        json!({ "type": "x", "data": data })
    }

    #[test]
    fn a_temp_file_comes_back_as_an_opaque_uri_never_a_path() {
        let (dir, data) = data();
        let reply = write_temp_file(
            &data,
            &msg(json!({ "base64": "aGVsbG8=", "fileName": "../../a.png" })),
        );
        let uri = reply["data"]["uri"].as_str().unwrap();
        assert!(uri.starts_with("dou-file:"));
        assert!(!uri.contains('/'));
        assert!(!reply.to_string().contains(&*dir.path().to_string_lossy()));
        let file = data.files.resolve(uri).unwrap();
        assert_eq!(file.name, "a.png");
        assert_eq!(std::fs::read(file.path).unwrap(), b"hello");
    }

    #[test]
    fn a_bad_or_oversize_temp_file_is_refused() {
        let (_dir, data) = data();
        let bad = write_temp_file(&data, &msg(json!({ "base64": "***" })));
        assert_eq!(bad["error"]["code"], "INVALID");
        let missing = write_temp_file(&data, &msg(json!({})));
        assert_eq!(missing["error"]["code"], "INVALID");
        let big = "A".repeat(TEMP_FILE_MAX.div_ceil(3) * 4 + 4);
        let large = write_temp_file(&data, &msg(json!({ "base64": big })));
        assert_eq!(large["error"]["code"], "TOO_LARGE");
        assert_eq!(data.files.usage(), (0, 0));
    }

    #[test]
    fn only_public_https_addresses_are_reachable() {
        let ok = |url: &str| reachable(&url::Url::parse(url).unwrap());
        assert!(ok("https://bucket.example.test/a"));
        assert!(!ok("http://bucket.example.test/a"));
        assert!(!ok("https://127.0.0.1/a"));
        assert!(!ok("https://localhost/a"));
        assert!(!ok("https://10.0.0.1/a"));
        assert!(!ok("https://169.254.169.254/latest"));
    }

    #[test]
    fn list_and_ack_answer_in_the_page_shape() {
        let (_dir, data) = data();
        let listed = list_file_transfers(&data, &msg(json!({})));
        assert_eq!(listed["data"]["transfers"], json!([]));
        let acked = ack_file_transfers(&data, &msg(json!({ "transferIds": ["x"] })));
        assert_eq!(acked["data"]["remaining"], 0);
        let bad = ack_file_transfers(&data, &msg(json!({ "transferIds": "x" })));
        assert_eq!(bad["error"]["code"], "INVALID");
    }

    #[test]
    fn clipboard_text_is_required_and_capped() {
        assert_eq!(
            copy_text(&msg(json!({ "text": "hi" }))),
            Ok("hi".to_string())
        );
        assert!(copy_text(&msg(json!({}))).is_err());
        assert!(copy_text(&msg(json!({ "text": "x".repeat(CLIPBOARD_MAX + 1) }))).is_err());
    }

    #[test]
    fn the_settings_address_is_a_system_scheme() {
        if let Some(address) = settings_address() {
            assert!(!address.starts_with("http"));
        }
    }
}
