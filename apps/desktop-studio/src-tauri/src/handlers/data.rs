use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use shell_data::boot::BootRecords;
use shell_data::files::FileStore;
use shell_data::kv::{KvStore, PREFERENCE_KEYS};
use shell_data::queue::{LOG_CAPS, Queue, REPORT_CAPS};
use shell_data::transfers::Registry;
use tauri::async_runtime::JoinHandle;

const STATE_KEYS: &[&str] = &["debugMode"];
const FLUSH_EVERY: Duration = Duration::from_secs(2);
pub const PUSH_MARKS_MAX: usize = 50;
pub const PERF_TRACES_MAX: usize = 64;

/// What the shell keeps for the DoU window, under `shell-data/` in the profile.
pub struct ShellData {
    pub preferences: KvStore,
    pub config: KvStore,
    state: KvStore,
    pub logs: Queue,
    pub reports: Queue,
    pub boots: BootRecords,
    pub files: FileStore,
    pub transfers: Mutex<Registry>,
    pub tasks: Mutex<HashMap<String, JoinHandle<()>>>,
    pub badge: AtomicI64,
    pub push_marks: Mutex<Vec<Value>>,
    pub perf: Mutex<HashMap<String, Instant>>,
    pub booted: AtomicBool,
    pub saving: AtomicBool,
    pub app_version: String,
    pub shell_log: OnceLock<Arc<crate::logs::Sink>>,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

impl ShellData {
    /// Opens the stores. Files left by an earlier run are removed: a file id
    /// lives only as long as the process that handed it out.
    pub fn open(dir: &Path, app_version: String) -> Self {
        let files = FileStore::new(dir.join("files"));
        files.clear(&HashSet::new());
        Self {
            preferences: KvStore::open(dir.join("preferences.json"), Some(PREFERENCE_KEYS)),
            config: KvStore::open(dir.join("config.json"), None),
            state: KvStore::open(dir.join("state.json"), Some(STATE_KEYS)),
            logs: Queue::open(dir.join("log-upload-queue.json"), LOG_CAPS),
            reports: Queue::open(dir.join("pending-reports.json"), REPORT_CAPS),
            boots: BootRecords::open(dir.join("boot-records.json")),
            files,
            transfers: Mutex::new(Registry::default()),
            tasks: Mutex::new(HashMap::new()),
            badge: AtomicI64::new(0),
            push_marks: Mutex::new(Vec::new()),
            perf: Mutex::new(HashMap::new()),
            booted: AtomicBool::new(false),
            saving: AtomicBool::new(false),
            app_version,
            shell_log: OnceLock::new(),
        }
    }

    pub fn log(&self, message: &str) {
        match self.shell_log.get() {
            Some(sink) => {
                eprintln!("{message}");
                sink.stamped("shell", message);
            }
            None => crate::logs::shell(message),
        }
    }

    pub fn debug_mode(&self) -> bool {
        matches!(self.state.get("debugMode"), Ok(Some(Value::Bool(true))))
    }

    pub fn set_debug_mode(&self, enabled: bool) -> bool {
        self.state.set("debugMode", Value::Bool(enabled)).is_ok()
    }

    pub fn state_bytes(&self) -> usize {
        self.state.bytes()
    }

    pub fn registry(&self) -> std::sync::MutexGuard<'_, Registry> {
        self.transfers.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn badge_count(&self) -> i64 {
        self.badge.load(Ordering::Relaxed)
    }

    pub fn set_badge_count(&self, count: i64) {
        self.badge.store(count.max(0), Ordering::Relaxed);
    }

    /// Keeps the cloud context of a push the way the phone's push marks do,
    /// for the page to drain with `FetchPushMarks`.
    pub fn record_push_mark(&self, data: &serde_json::Map<String, Value>) {
        let mut mark = serde_json::Map::new();
        for key in ["cid", "uid", "channelId", "sid", "channelName"] {
            if let Some(text) = data.get(key).and_then(Value::as_str).map(str::trim)
                && !text.is_empty()
            {
                mark.insert(key.into(), Value::String(crate::fcm::clip(text, 256)));
            }
        }
        if mark.is_empty() {
            return;
        }
        let mut marks = self.push_marks.lock().unwrap_or_else(|e| e.into_inner());
        if marks.len() >= PUSH_MARKS_MAX {
            marks.remove(0);
        }
        marks.push(Value::Object(mark));
    }

    pub fn drain_push_marks(&self) -> Vec<Value> {
        std::mem::take(&mut *self.push_marks.lock().unwrap_or_else(|e| e.into_inner()))
    }

    pub fn flush(&self) {
        let _ = self.logs.flush();
        let _ = self.reports.flush();
    }
}

pub fn data_dir(profile_root: &Path) -> PathBuf {
    profile_root.join("shell-data")
}

/// Writes the queues every few seconds when they changed.
pub fn keep_flushed(data: &Arc<ShellData>) {
    let data = Arc::clone(data);
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(FLUSH_EVERY);
        loop {
            tick.tick().await;
            let data = Arc::clone(&data);
            let _ = tauri::async_runtime::spawn_blocking(move || data.flush()).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn push_marks_keep_the_cloud_keys_drain_once_and_are_capped() {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "0.0.1".into());
        let push = |value: Value| data.record_push_mark(value.as_object().unwrap());
        push(json!({ "cid": "c1", "channelId": "ch", "body": "secret", "sid": "" }));
        push(json!({ "title": "nothing to keep" }));
        assert_eq!(
            data.drain_push_marks(),
            vec![json!({ "cid": "c1", "channelId": "ch" })]
        );
        assert!(data.drain_push_marks().is_empty());
        for i in 0..(PUSH_MARKS_MAX + 3) {
            push(json!({ "cid": format!("c{i}") }));
        }
        let marks = data.drain_push_marks();
        assert_eq!(marks.len(), PUSH_MARKS_MAX);
        assert_eq!(marks[0]["cid"], "c3");
    }

    #[test]
    fn files_from_an_earlier_run_are_gone_and_debug_mode_persists() {
        let dir = tempfile::tempdir().unwrap();
        let first = ShellData::open(dir.path(), "v".into());
        let file = first.files.write("a.png", b"1").unwrap();
        assert!(first.set_debug_mode(true));
        let second = ShellData::open(dir.path(), "v".into());
        assert!(second.files.locate(&file.id).is_none());
        assert!(second.debug_mode());
    }

    #[test]
    fn a_negative_badge_reads_as_zero() {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "v".into());
        data.set_badge_count(-4);
        assert_eq!(data.badge_count(), 0);
        data.set_badge_count(7);
        assert_eq!(data.badge_count(), 7);
    }
}
