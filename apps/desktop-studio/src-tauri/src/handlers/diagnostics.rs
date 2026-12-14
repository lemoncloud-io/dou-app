use std::collections::HashSet;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Instant;

use bridge_host::BridgeHost;
use serde_json::{Value, json};
use shell_data::queue::log_entry;

use super::data::{PERF_TRACES_MAX, ShellData, now_ms};
use super::{Context, fail, ok, on_data, sync};

const TRACE_TEXT_MAX: usize = 128;

fn id_list(message: &Value, field: &str) -> Option<Vec<String>> {
    message["data"][field]
        .as_array()?
        .iter()
        .map(|id| id.as_str().map(str::to_string))
        .collect()
}

/// Keeps a page log the way the phone shell does, for the page's uploader to
/// read back with `FetchLogUploadQueue`. A warning or an error also goes to
/// `webview.log`. The page posts logs without waiting, so nothing is answered.
pub fn send_log(data: &ShellData, message: &Value) -> Option<(String, String)> {
    let entry = log_entry(&message["data"], now_ms(), data.debug_mode())?;
    let level = entry["level"].as_str().unwrap_or("info").to_string();
    let line = format!(
        "[{}] {}",
        entry["tag"].as_str().unwrap_or_default(),
        entry["message"].as_str().unwrap_or_default()
    );
    data.logs.push(entry);
    matches!(level.as_str(), "warn" | "error").then_some((level, line))
}

pub fn fetch_log_upload_queue(data: &ShellData, message: &Value) -> Value {
    let logs = data.logs.fetch(message["data"]["limit"].as_u64());
    ok(
        "OnFetchLogUploadQueue",
        json!({ "logs": logs, "size": data.logs.len() }),
    )
}

pub fn ack_log_upload_queue(data: &ShellData, message: &Value) -> Value {
    let Some(ids) = id_list(message, "ids") else {
        return fail("OnAckLogUploadQueue", "INVALID", "ids must list strings.");
    };
    let size = data.logs.ack(&ids);
    let _ = data.logs.flush();
    ok("OnAckLogUploadQueue", json!({ "size": size }))
}

pub fn clear_log_upload_queue(data: &ShellData, _message: &Value) -> Value {
    let size = data.logs.clear();
    let _ = data.logs.flush();
    ok("OnClearLogUploadQueue", json!({ "size": size }))
}

pub fn fetch_pending_reports(data: &ShellData, _message: &Value) -> Value {
    ok(
        "OnFetchPendingReports",
        json!({ "reports": data.reports.fetch(None) }),
    )
}

pub fn ack_pending_reports(data: &ShellData, message: &Value) -> Value {
    let Some(ids) = id_list(message, "ids") else {
        return fail("OnAckPendingReports", "INVALID", "ids must list strings.");
    };
    let size = data.reports.ack(&ids);
    let _ = data.reports.flush();
    ok("OnAckPendingReports", json!({ "size": size }))
}

pub fn send_boot_metrics(data: &ShellData, message: &Value) -> Value {
    let cold = !data.booted.swap(true, Ordering::Relaxed);
    if !data
        .boots
        .add(&message["data"], cold, &data.app_version, now_ms())
    {
        return fail(
            "OnSendBootMetrics",
            "INVALID",
            "Boot metrics need marks and must be small.",
        );
    }
    data.log(&format!(
        "boot metrics ({}): {}",
        if cold { "cold" } else { "reload" },
        message["data"]["marks"]
    ));
    ok("OnSendBootMetrics", json!({}))
}

pub fn fetch_boot_records(data: &ShellData, _message: &Value) -> Value {
    ok(
        "OnFetchBootRecords",
        json!({
            "records": data.boots.list(),
            "contentProcessReloadCount": 0,
            "lastForegroundResumeMs": Value::Null,
        }),
    )
}

pub fn clear_boot_records(data: &ShellData, _message: &Value) -> Value {
    ok(
        "OnClearBootRecords",
        json!({ "success": data.boots.clear() }),
    )
}

fn trace_text(message: &Value, field: &str) -> Option<String> {
    message["data"][field]
        .as_str()
        .filter(|text| !text.is_empty() && text.len() <= TRACE_TEXT_MAX)
        .map(str::to_string)
}

pub fn start_perf_trace(data: &ShellData, message: &Value) -> Value {
    let (Some(id), Some(_name)) = (trace_text(message, "id"), trace_text(message, "name")) else {
        return fail(
            "OnStartPerfTrace",
            "INVALID",
            "A trace needs a short id and name.",
        );
    };
    let mut perf = data.perf.lock().unwrap_or_else(|e| e.into_inner());
    if perf.len() >= PERF_TRACES_MAX
        && let Some(oldest) = perf
            .iter()
            .min_by_key(|(_, started)| **started)
            .map(|(id, _)| id.clone())
    {
        perf.remove(&oldest);
    }
    perf.insert(id, Instant::now());
    ok("OnStartPerfTrace", json!({}))
}

fn short_map(value: &Value) -> String {
    let text = value.to_string();
    crate::fcm::clip(&text, 1000)
}

/// Writes a finished trace to `shell.log` with its duration when the shell saw it start.
pub fn stop_perf_trace(data: &ShellData, message: &Value) -> Value {
    let (Some(id), Some(name)) = (trace_text(message, "id"), trace_text(message, "name")) else {
        return fail(
            "OnStopPerfTrace",
            "INVALID",
            "A trace needs a short id and name.",
        );
    };
    let started = data
        .perf
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&id);
    let took = started
        .map(|at| format!("{} ms", at.elapsed().as_millis()))
        .unwrap_or_else(|| "start not seen".to_string());
    data.log(&format!(
        "perf {name}: {took}, attributes {}, metrics {}",
        short_map(&message["data"]["attributes"]),
        short_map(&message["data"]["metrics"]),
    ));
    ok("OnStopPerfTrace", json!({}))
}

fn entry(name: &str, count: usize, bytes: u64) -> Value {
    json!({ "name": name, "count": count, "bytes": bytes })
}

/// Answers in the phone's shape. The desktop has no SQLite or MMKV, so the
/// shell's own stores are listed under `mmkv`, the key-value list.
pub fn fetch_native_storage_summary(data: &ShellData, _message: &Value) -> Value {
    let (files, file_bytes) = data.files.usage();
    let as_u64 = |n: usize| u64::try_from(n).unwrap_or(u64::MAX);
    ok(
        "OnFetchNativeStorageSummary",
        json!({
            "sqlite": [],
            "mmkv": [
                entry("files", files, file_bytes),
                entry("preferences", data.preferences.len(), as_u64(data.preferences.bytes())),
                entry("config", data.config.len(), as_u64(data.config.bytes())),
                entry("state", 1, as_u64(data.state_bytes())),
                entry("logUploadQueue", data.logs.len(), as_u64(data.logs.bytes())),
                entry("pendingReports", data.reports.len(), as_u64(data.reports.bytes())),
                entry("bootRecords", data.boots.list().len(), 0),
            ],
            "unrecoverableTables": [],
            "keptTables": [],
        }),
    )
}

/// Empties the shell-owned files, keeping the ones a transfer still needs.
pub fn clear_native_cache(data: &ShellData, _message: &Value) -> Value {
    let keep: HashSet<String> = data.registry().files_in_use();
    let (_removed, failed) = data.files.clear(&keep);
    let (cleared, failed): (Vec<&str>, Vec<&str>) = if failed == 0 {
        (vec!["files"], vec![])
    } else {
        (vec![], vec!["files"])
    };
    let kept: Vec<&str> = if keep.is_empty() {
        vec![]
    } else {
        vec!["transfers"]
    };
    ok(
        "OnClearNativeCache",
        json!({ "cleared": cleared, "kept": kept, "failed": failed }),
    )
}

pub fn register(host: &mut BridgeHost, data: &Arc<ShellData>, context: &Context) {
    let shared = Arc::clone(data);
    let profile = context.host.clone();
    host.register(
        "SendLog",
        Arc::new(move |message| {
            if let Some((level, line)) = send_log(&shared, &message)
                && let Some(logs) = profile
                    .upgrade()
                    .and_then(|host| host.get::<crate::logs::Logs>())
            {
                logs.webview_event(&level, &line);
            }
            Box::pin(std::future::ready(Ok(None)))
        }),
    );
    host.register("FetchLogUploadQueue", on_data(data, fetch_log_upload_queue));
    host.register("AckLogUploadQueue", on_data(data, ack_log_upload_queue));
    host.register("ClearLogUploadQueue", on_data(data, clear_log_upload_queue));
    host.register("FetchPendingReports", on_data(data, fetch_pending_reports));
    host.register("AckPendingReports", on_data(data, ack_pending_reports));
    host.register("SendBootMetrics", on_data(data, send_boot_metrics));
    host.register("FetchBootRecords", on_data(data, fetch_boot_records));
    host.register("ClearBootRecords", on_data(data, clear_boot_records));
    host.register("StartPerfTrace", on_data(data, start_perf_trace));
    host.register("StopPerfTrace", on_data(data, stop_perf_trace));
    host.register(
        "FetchNativeStorageSummary",
        on_data(data, fetch_native_storage_summary),
    );
    host.register("ClearNativeCache", on_data(data, clear_native_cache));
    let window_app = context.app.clone();
    host.register(
        "FirstScreenReady",
        sync(move |_| {
            if let Some(window) = crate::window::main_window(&window_app)
                && !window.is_visible().unwrap_or(true)
            {
                let _ = window.show();
            }
            ok("OnFirstScreenReady", json!({}))
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn data() -> (tempfile::TempDir, ShellData) {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "1.2.3".into());
        (dir, data)
    }

    fn msg(data: Value) -> Value {
        json!({ "type": "x", "data": data })
    }

    #[test]
    fn sent_logs_reach_the_upload_queue_and_leave_when_acknowledged() {
        let (_dir, data) = data();
        assert_eq!(
            send_log(
                &data,
                &msg(json!({ "id": "a", "message": "hi", "level": "info" }))
            ),
            None
        );
        let warned = send_log(
            &data,
            &msg(json!({ "message": "careful", "level": "warn", "tag": "NET" })),
        );
        assert_eq!(warned, Some(("warn".into(), "[NET] careful".into())));
        assert_eq!(
            send_log(&data, &msg(json!({ "message": "x", "level": "debug" }))),
            None
        );
        let batch = fetch_log_upload_queue(&data, &msg(json!({ "limit": 10 })));
        assert_eq!(batch["data"]["size"], 2);
        assert_eq!(batch["data"]["logs"][0]["id"], "a");
        let acked = ack_log_upload_queue(&data, &msg(json!({ "ids": ["a"] })));
        assert_eq!(acked["data"]["size"], 1);
        assert_eq!(
            ack_log_upload_queue(&data, &msg(json!({ "ids": [1] })))["error"]["code"],
            "INVALID"
        );
        assert_eq!(
            clear_log_upload_queue(&data, &msg(json!({})))["data"]["size"],
            0
        );
    }

    #[test]
    fn debug_logs_are_kept_in_debug_mode() {
        let (_dir, data) = data();
        data.set_debug_mode(true);
        send_log(&data, &msg(json!({ "message": "x", "level": "debug" })));
        assert_eq!(data.logs.len(), 1);
    }

    #[test]
    fn pending_reports_list_and_acknowledge() {
        let (_dir, data) = data();
        data.reports
            .push(json!({ "id": "r1", "category": "crash", "detectedAt": 1 }));
        let listed = fetch_pending_reports(&data, &msg(json!({})));
        assert_eq!(listed["data"]["reports"][0]["id"], "r1");
        assert_eq!(
            ack_pending_reports(&data, &msg(json!({ "ids": ["r1"] })))["data"]["size"],
            0
        );
    }

    #[test]
    fn the_first_boot_is_cold_and_the_next_is_a_reload() {
        let (_dir, data) = data();
        send_boot_metrics(&data, &msg(json!({ "marks": { "appRenderMs": 3 } })));
        send_boot_metrics(&data, &msg(json!({ "marks": {} })));
        let records = fetch_boot_records(&data, &msg(json!({})));
        let list = records["data"]["records"].as_array().unwrap();
        assert_eq!(list[0]["type"], "cold");
        assert_eq!(list[0]["appVersion"], "1.2.3");
        assert_eq!(list[1]["type"], "reload");
        assert_eq!(records["data"]["contentProcessReloadCount"], 0);
        assert_eq!(
            send_boot_metrics(&data, &msg(json!({})))["error"]["code"],
            "INVALID"
        );
        assert_eq!(
            clear_boot_records(&data, &msg(json!({})))["data"]["success"],
            true
        );
    }

    #[test]
    fn perf_traces_need_an_id_and_a_name_and_stop_forgets_the_start() {
        let (_dir, data) = data();
        assert_eq!(
            start_perf_trace(&data, &msg(json!({ "id": "t" })))["error"]["code"],
            "INVALID"
        );
        start_perf_trace(&data, &msg(json!({ "id": "t", "name": "room_open" })));
        assert_eq!(data.perf.lock().unwrap().len(), 1);
        let stopped = stop_perf_trace(
            &data,
            &msg(
                json!({ "id": "t", "name": "room_open", "attributes": {}, "metrics": { "n": 1 } }),
            ),
        );
        assert_eq!(stopped["type"], "OnStopPerfTrace");
        assert!(data.perf.lock().unwrap().is_empty());
        for i in 0..(PERF_TRACES_MAX + 5) {
            start_perf_trace(&data, &msg(json!({ "id": format!("t{i}"), "name": "n" })));
        }
        assert_eq!(data.perf.lock().unwrap().len(), PERF_TRACES_MAX);
    }

    #[test]
    fn the_storage_summary_counts_files_and_clearing_keeps_running_uploads() {
        let (_dir, data) = data();
        data.files.write("a.png", b"123").unwrap();
        let summary = fetch_native_storage_summary(&data, &msg(json!({})));
        assert_eq!(summary["data"]["sqlite"], json!([]));
        assert_eq!(
            summary["data"]["mmkv"][0],
            json!({ "name": "files", "count": 1, "bytes": 3 })
        );
        let cleared = clear_native_cache(&data, &msg(json!({ "includeInvitedClouds": false })));
        assert_eq!(cleared["data"]["cleared"], json!(["files"]));
        assert_eq!(data.files.usage(), (0, 0));
    }
}
