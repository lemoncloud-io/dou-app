pub mod back;
pub mod data;
mod diagnostics;
mod files;
pub mod limits;
mod notify;
mod oauth;
mod prefs;
mod push;
mod record;
mod runtime;
pub mod simple;
mod storage;
pub mod subview;
mod unfurl;
mod update;
mod video;

use std::future::ready;
use std::path::PathBuf;
use std::sync::{Arc, Weak};

use bridge_host::{BridgeHost, Handler, HandlerError};
use serde_json::{Value, json};
use tauri::AppHandle;
use vault::Vault;

use crate::profile_host::ProfileHost;
use data::ShellData;

pub const HANDLED: &[&str] = &[
    "WebAppReady",
    "Ping",
    "AckAppEvent",
    "SavePreference",
    "FetchFcmToken",
    "SetBadgeCount",
    "OpenURL",
    "ShowNotification",
    "OpenSubWebView",
    "CloseSubWebView",
    "StartUpdateDownload",
    "RestartToUpdate",
    "StorageGet",
    "StorageSave",
    "StorageClear",
    "OAuthLogin",
    "FetchUrlMetadata",
    "FetchPreference",
    "DeletePreference",
    "SaveConfigValue",
    "ClearConfigValue",
    "SetDebugMode",
    "SendLog",
    "FetchLogUploadQueue",
    "AckLogUploadQueue",
    "ClearLogUploadQueue",
    "FetchPendingReports",
    "AckPendingReports",
    "SendBootMetrics",
    "FetchBootRecords",
    "ClearBootRecords",
    "StartPerfTrace",
    "StopPerfTrace",
    "FetchNativeStorageSummary",
    "ClearNativeCache",
    "FirstScreenReady",
    "FetchBadgeCount",
    "FetchBadgeBase",
    "FetchPushMarks",
    "WriteTempFile",
    "StartFileTransfer",
    "CancelFileTransfer",
    "ListFileTransfers",
    "AckFileTransfers",
    "OpenFile",
    "SaveFile",
    "CopyToClipboard",
    "OpenSettings",
    "RuntimeHello",
    "RuntimeCall",
    "RuntimeSubscribe",
    "RuntimeUnsubscribe",
    "FetchSessionOwner",
    "SetSessionOwner",
    "SetDefaultSessionOwner",
    "SetCanGoBack",
    "CheckAppUpdate",
    "RequestPermission",
    "StartAudioRecording",
    "StopAudioRecording",
    "PrepareVideo",
    "ReadVideoFrame",
];

pub struct Context {
    pub app: AppHandle,
    pub host: Weak<ProfileHost>,
    pub vault: Arc<Vault>,
    pub stage: String,
    pub data_dir: PathBuf,
    pub app_version: String,
}

impl Context {
    pub fn scope(&self) -> crate::profile_host::Scope {
        crate::profile_host::Scope::new(self.app.clone(), self.host.clone())
    }
}

pub fn sync(f: impl Fn(Value) -> Value + Send + Sync + 'static) -> Handler {
    Arc::new(move |message| Box::pin(ready(Ok(Some(f(message))))))
}

pub fn ok(response: &str, data: Value) -> Value {
    json!({ "type": response, "success": true, "data": data })
}

pub fn fail(response: &str, code: &str, message: &str) -> Value {
    json!({
        "type": response,
        "success": false,
        "error": { "code": code, "message": message },
    })
}

/// A handler that does its work off the async threads: it may block on a
/// file, the OS media framework or a question to the person.
pub fn off_thread<S: Send + Sync + 'static>(
    state: &Arc<S>,
    work: fn(&S, &Value) -> Value,
) -> Handler {
    let state = Arc::clone(state);
    Arc::new(move |message| {
        let state = Arc::clone(&state);
        Box::pin(async move {
            tauri::async_runtime::spawn_blocking(move || Some(work(&state, &message)))
                .await
                .map_err(|e| HandlerError::new("INTERNAL_ERROR", &e.to_string()))
        })
    })
}

/// A handler over the shell's data that answers at once (no file is written).
pub fn on_data(data: &Arc<ShellData>, work: fn(&ShellData, &Value) -> Value) -> Handler {
    let data = Arc::clone(data);
    sync(move |message| work(&data, &message))
}

/// A handler over the shell's data that writes files, off the async threads.
pub fn blocking(data: &Arc<ShellData>, work: fn(&ShellData, &Value) -> Value) -> Handler {
    let data = Arc::clone(data);
    Arc::new(move |message| {
        let data = Arc::clone(&data);
        Box::pin(async move {
            tauri::async_runtime::spawn_blocking(move || Some(work(&data, &message)))
                .await
                .map_err(|e| HandlerError::new("INTERNAL_ERROR", &e.to_string()))
        })
    })
}

pub fn register_all(host: &mut BridgeHost, context: &Context) {
    let data = Arc::new(ShellData::open(
        &context.data_dir,
        context.app_version.clone(),
    ));
    data::keep_flushed(&data);
    if let Some(profile) = context.host.upgrade() {
        if let Some(logs) = profile.get::<crate::logs::Logs>() {
            let _ = data.shell_log.set(Arc::clone(&logs.shell));
        }
        profile.put(Arc::clone(&data));
    }
    prefs::register(host, &data, context);
    diagnostics::register(host, &data, context);
    push::register(host, &data);
    files::register(host, &data, context);
    record::register(host, context, &data);
    video::register(host, &data);
    back::register(host, context);
    simple::register(host, context);
    notify::register(host, context);
    subview::register(host, context);
    update::register(host, context);
    storage::register(host, context);
    oauth::register(host, context);
    unfurl::register(host, context);
    runtime::register(host, context);
}

pub use notify::{listen_for_taps, present as present_notification};
pub use oauth::listen as listen_for_sign_in;
pub use oauth::take_links as deliver_links;
pub use oauth::take_offered as take_offered_sign_in;
pub use subview::{
    PendingMini, SubScope, close_by_host, entry_json, journal_of, list_views, open_host_source,
    open_host_source_with, open_pending_mini, reset_for_new_host, stage_view, sub_bridge_request,
    sub_close_request,
};
pub use update::pubkey as update_pubkey;

/// Keeps the cloud context of a push for `FetchPushMarks`.
pub fn record_push_mark(host: &ProfileHost, data: &serde_json::Map<String, Value>) {
    if let Some(shell) = host.get::<ShellData>() {
        shell.record_push_mark(data);
    }
}

/// Writes the shell's queues before the app quits.
pub fn flush_data(app: &AppHandle) {
    for host in crate::profile_host::all(app) {
        if let Some(shell) = host.get::<ShellData>() {
            shell.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bridge_host::{BRIDGE_VERSION, Config};

    #[test]
    fn handled_has_no_duplicates() {
        let mut names = HANDLED.to_vec();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), HANDLED.len());
    }

    #[test]
    fn handled_equals_what_the_handlers_register() {
        let sources = [
            include_str!("back.rs"),
            include_str!("diagnostics.rs"),
            include_str!("record.rs"),
            include_str!("video.rs"),
            include_str!("files.rs"),
            include_str!("prefs.rs"),
            include_str!("push.rs"),
            include_str!("notify.rs"),
            include_str!("oauth.rs"),
            include_str!("runtime.rs"),
            include_str!("simple.rs"),
            include_str!("storage.rs"),
            include_str!("subview.rs"),
            include_str!("unfurl.rs"),
            include_str!("update.rs"),
        ];
        let mut registered: Vec<String> = Vec::new();
        for source in sources {
            let production = source.split("#[cfg(test)]").next().unwrap_or(source);
            let main_host = production
                .split("pub fn register(")
                .nth(1)
                .and_then(|body| body.split("\n}\n").next())
                .expect("a register function");
            for part in main_host.split("host.register(").skip(1) {
                let name = part.split('"').nth(1).expect("a quoted message name");
                registered.push(name.to_string());
            }
        }
        registered.extend(["WebAppReady".to_string(), "Ping".to_string()]);
        registered.sort_unstable();
        let mut handled: Vec<String> = HANDLED.iter().map(|s| s.to_string()).collect();
        handled.sort_unstable();
        assert_eq!(registered, handled);
    }

    #[test]
    fn a_fresh_host_knows_only_the_built_ins() {
        let host = BridgeHost::new(Config {
            version: BRIDGE_VERSION.to_string(),
            send_to_web: Arc::new(|_| {}),
            sub_webview_open_scope: None,
            sub_webview_context: None,
            max_message_length: None,
        });
        assert_eq!(host.registered(), ["WebAppReady", "Ping"]);
    }
}
