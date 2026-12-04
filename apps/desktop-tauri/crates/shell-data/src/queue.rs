use std::collections::{HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{Map, Value};

use crate::{read_json, write_json};

pub const FETCH_MAX: usize = 500;
const ID_MAX: usize = 128;

#[derive(Debug, Clone, Copy)]
pub struct Caps {
    pub entries: usize,
    pub bytes: usize,
}

/// What the log upload queue holds: the phone shell's numbers
/// (`APP_STAT_QUEUE_CAPACITY` order of magnitude), oldest dropped first.
pub const LOG_CAPS: Caps = Caps {
    entries: 2000,
    bytes: 2 * 1024 * 1024,
};

pub const REPORT_CAPS: Caps = Caps {
    entries: 50,
    bytes: 256 * 1024,
};

struct Inner {
    entries: VecDeque<(String, Value, usize)>,
    bytes: usize,
    dirty: bool,
}

/// A bounded queue of JSON objects, each with a string `id`, kept in one file.
/// The page reads a batch, uploads it and acknowledges the ids it sent.
pub struct Queue {
    path: PathBuf,
    caps: Caps,
    inner: Mutex<Inner>,
}

fn id_of(entry: &Value) -> Option<String> {
    entry["id"]
        .as_str()
        .filter(|id| !id.is_empty() && id.len() <= ID_MAX)
        .map(str::to_string)
}

impl Queue {
    pub fn open(path: PathBuf, caps: Caps) -> Self {
        let queue = Self {
            path,
            caps,
            inner: Mutex::new(Inner {
                entries: VecDeque::new(),
                bytes: 0,
                dirty: false,
            }),
        };
        if let Some(Value::Array(saved)) = read_json(&queue.path) {
            for entry in saved {
                queue.push(entry);
            }
            queue.lock().dirty = false;
        }
        queue
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Adds an entry, giving it an id when it has none. An entry that is not an
    /// object, or larger than the whole queue, is dropped. Returns whether it was kept.
    pub fn push(&self, entry: Value) -> bool {
        let Value::Object(mut map) = entry else {
            return false;
        };
        let id = match id_of(&Value::Object(map.clone())) {
            Some(id) => id,
            None => {
                let id = uuid::Uuid::new_v4().to_string();
                map.insert("id".into(), Value::String(id.clone()));
                id
            }
        };
        let entry = Value::Object(map);
        let size = entry.to_string().len();
        if size > self.caps.bytes {
            return false;
        }
        let mut inner = self.lock();
        inner.entries.retain(|(known, _, _)| known != &id);
        inner.bytes = inner.entries.iter().map(|(_, _, size)| size).sum();
        while inner.entries.len() >= self.caps.entries || inner.bytes + size > self.caps.bytes {
            let Some((_, _, dropped)) = inner.entries.pop_front() else {
                break;
            };
            inner.bytes -= dropped;
        }
        inner.entries.push_back((id, entry, size));
        inner.bytes += size;
        inner.dirty = true;
        true
    }

    pub fn fetch(&self, limit: Option<u64>) -> Vec<Value> {
        let limit = limit
            .and_then(|limit| usize::try_from(limit).ok())
            .unwrap_or(FETCH_MAX)
            .min(FETCH_MAX);
        self.lock()
            .entries
            .iter()
            .take(limit)
            .map(|(_, entry, _)| entry.clone())
            .collect()
    }

    pub fn ack(&self, ids: &[String]) -> usize {
        let doomed: HashSet<&String> = ids.iter().collect();
        let mut inner = self.lock();
        let before = inner.entries.len();
        inner.entries.retain(|(id, _, _)| !doomed.contains(id));
        if inner.entries.len() != before {
            inner.bytes = inner.entries.iter().map(|(_, _, size)| size).sum();
            inner.dirty = true;
        }
        inner.entries.len()
    }

    pub fn clear(&self) -> usize {
        let mut inner = self.lock();
        if !inner.entries.is_empty() {
            inner.entries.clear();
            inner.bytes = 0;
            inner.dirty = true;
        }
        0
    }

    pub fn len(&self) -> usize {
        self.lock().entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn bytes(&self) -> usize {
        self.lock().bytes
    }

    /// Writes the queue when it changed since the last write.
    pub fn flush(&self) -> std::io::Result<()> {
        let snapshot = {
            let mut inner = self.lock();
            if !inner.dirty {
                return Ok(());
            }
            inner.dirty = false;
            Value::Array(inner.entries.iter().map(|(_, e, _)| e.clone()).collect())
        };
        let written = write_json(&self.path, &snapshot);
        if written.is_err() {
            self.lock().dirty = true;
        }
        written
    }
}

/// Turns a `SendLog` payload into an upload-queue entry the way the phone
/// shell does: `debug` is dropped unless asked for, the tag defaults to
/// `WEBVIEW`, the source to `web`, and the time to now.
pub fn log_entry(payload: &Value, now_ms: u64, keep_debug: bool) -> Option<Value> {
    let Value::Object(fields) = payload else {
        return None;
    };
    let message = fields.get("message")?.as_str()?;
    let level = fields
        .get("level")
        .and_then(Value::as_str)
        .unwrap_or("info");
    if !matches!(level, "debug" | "info" | "warn" | "error") {
        return None;
    }
    if level == "debug" && !keep_debug {
        return None;
    }
    let mut entry: Map<String, Value> = fields.clone();
    entry.insert("message".into(), Value::String(message.to_string()));
    entry.insert("level".into(), Value::String(level.to_string()));
    if !entry.get("tag").is_some_and(Value::is_string) {
        entry.insert("tag".into(), Value::String("WEBVIEW".into()));
    }
    if !entry.get("source").is_some_and(Value::is_string) {
        entry.insert("source".into(), Value::String("web".into()));
    }
    if !entry.get("timestamp").is_some_and(Value::is_number) {
        entry.insert("timestamp".into(), Value::from(now_ms));
    }
    Some(Value::Object(entry))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn queue(caps: Caps) -> (tempfile::TempDir, PathBuf, Queue) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("q.json");
        let queue = Queue::open(path.clone(), caps);
        (dir, path, queue)
    }

    #[test]
    fn entries_get_ids_are_fetched_in_order_and_leave_when_acknowledged() {
        let (_dir, _path, queue) = queue(LOG_CAPS);
        assert!(queue.push(json!({ "id": "a", "message": "1" })));
        assert!(queue.push(json!({ "message": "2" })));
        let batch = queue.fetch(Some(10));
        assert_eq!(batch.len(), 2);
        assert_eq!(batch[0]["id"], "a");
        let second = batch[1]["id"].as_str().unwrap().to_string();
        assert!(!second.is_empty());
        assert_eq!(queue.ack(&["a".into(), "unknown".into()]), 1);
        assert_eq!(queue.fetch(None)[0]["id"], second.as_str());
        assert_eq!(queue.clear(), 0);
        assert!(queue.is_empty());
    }

    #[test]
    fn the_oldest_entries_go_first_when_a_cap_is_reached() {
        let (_dir, _path, queue) = queue(Caps {
            entries: 3,
            bytes: 1024,
        });
        for i in 0..5 {
            queue.push(json!({ "id": format!("e{i}") }));
        }
        let ids: Vec<Value> = queue.fetch(None).iter().map(|e| e["id"].clone()).collect();
        assert_eq!(ids, vec![json!("e2"), json!("e3"), json!("e4")]);
        assert!(!queue.push(json!({ "id": "big", "pad": "x".repeat(2000) })));
        queue.push(json!({ "id": "mid", "pad": "x".repeat(1000) }));
        assert_eq!(queue.len(), 1);
        assert!(queue.bytes() <= 1024);
    }

    #[test]
    fn a_pushed_id_replaces_its_earlier_copy() {
        let (_dir, _path, queue) = queue(LOG_CAPS);
        queue.push(json!({ "id": "a", "n": 1 }));
        queue.push(json!({ "id": "a", "n": 2 }));
        assert_eq!(queue.len(), 1);
        assert_eq!(queue.fetch(None)[0]["n"], 2);
    }

    #[test]
    fn the_fetch_limit_is_capped_and_non_objects_are_dropped() {
        let (_dir, _path, queue) = queue(LOG_CAPS);
        for i in 0..(FETCH_MAX + 5) {
            queue.push(json!({ "id": format!("e{i}") }));
        }
        assert_eq!(queue.fetch(Some(100_000)).len(), FETCH_MAX);
        assert_eq!(queue.fetch(Some(2)).len(), 2);
        assert!(!queue.push(json!("text")));
    }

    #[test]
    fn a_flushed_queue_comes_back_after_a_restart() {
        let (_dir, path, queue) = queue(LOG_CAPS);
        queue.push(json!({ "id": "a" }));
        queue.flush().unwrap();
        queue.push(json!({ "id": "b" }));
        let again = Queue::open(path.clone(), LOG_CAPS);
        assert_eq!(again.len(), 1);
        queue.flush().unwrap();
        assert_eq!(Queue::open(path, LOG_CAPS).len(), 2);
    }

    #[test]
    fn a_log_entry_follows_the_phone_defaults() {
        let entry = log_entry(&json!({ "message": "hi" }), 42, false).unwrap();
        assert_eq!(entry["level"], "info");
        assert_eq!(entry["tag"], "WEBVIEW");
        assert_eq!(entry["source"], "web");
        assert_eq!(entry["timestamp"], 42);
        let kept = log_entry(
            &json!({ "message": "x", "level": "error", "tag": "NET", "timestamp": 7, "attrs": { "a": "b" } }),
            42,
            false,
        )
        .unwrap();
        assert_eq!(kept["tag"], "NET");
        assert_eq!(kept["timestamp"], 7);
        assert_eq!(kept["attrs"]["a"], "b");
        assert!(log_entry(&json!({ "message": "x", "level": "debug" }), 0, false).is_none());
        assert!(log_entry(&json!({ "message": "x", "level": "debug" }), 0, true).is_some());
        assert!(log_entry(&json!({ "message": "x", "level": "loud" }), 0, true).is_none());
        assert!(log_entry(&json!({ "level": "info" }), 0, true).is_none());
        assert!(log_entry(&json!("x"), 0, true).is_none());
    }
}
