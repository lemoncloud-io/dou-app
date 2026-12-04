use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{Value, json};

use crate::{read_json, write_json};

pub const KEEP: usize = 20;
const PAYLOAD_MAX: usize = 32 * 1024;

/// The last boots the page reported with `SendBootMetrics`, newest last, in
/// the phone's `BootRecord` shape. The desktop has no native marks, so
/// `native` is empty and `totalMs` is null.
pub struct BootRecords {
    path: PathBuf,
    records: Mutex<Vec<Value>>,
}

impl BootRecords {
    pub fn open(path: PathBuf) -> Self {
        let records = match read_json(&path) {
            Some(Value::Array(records)) => records,
            _ => Vec::new(),
        };
        Self {
            path,
            records: Mutex::new(records),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Vec<Value>> {
        self.records.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Records one boot. The first boot of the process is `cold`, the rest are
    /// page reloads. A payload without `marks` or larger than the cap is refused.
    pub fn add(&self, payload: &Value, cold: bool, app_version: &str, now_ms: u64) -> bool {
        if !payload["marks"].is_object() || payload.to_string().len() > PAYLOAD_MAX {
            return false;
        }
        let record = json!({
            "finalizedAt": now_ms,
            "type": if cold { "cold" } else { "reload" },
            "appVersion": app_version,
            "native": {},
            "web": payload,
            "totalMs": Value::Null,
        });
        let mut records = self.lock();
        records.push(record);
        let extra = records.len().saturating_sub(KEEP);
        records.drain(..extra);
        let _ = write_json(&self.path, &Value::Array(records.clone()));
        true
    }

    pub fn list(&self) -> Vec<Value> {
        self.lock().clone()
    }

    pub fn clear(&self) -> bool {
        let mut records = self.lock();
        records.clear();
        write_json(&self.path, &Value::Array(Vec::new())).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boots_are_kept_newest_last_up_to_the_cap_and_survive_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("boot.json");
        let records = BootRecords::open(path.clone());
        assert!(records.add(&json!({ "marks": { "appRenderMs": 1 } }), true, "0.1.0", 10));
        for i in 0..KEEP {
            assert!(records.add(&json!({ "marks": {} }), false, "0.1.0", 11 + i as u64));
        }
        let list = BootRecords::open(path).list();
        assert_eq!(list.len(), KEEP);
        assert_eq!(list[0]["type"], "reload");
        assert_eq!(list[KEEP - 1]["finalizedAt"], 10 + KEEP as u64);
        assert_eq!(list[0]["totalMs"], Value::Null);
    }

    #[test]
    fn a_payload_without_marks_or_too_large_is_refused_and_clear_empties() {
        let dir = tempfile::tempdir().unwrap();
        let records = BootRecords::open(dir.path().join("boot.json"));
        assert!(!records.add(&json!({}), true, "v", 0));
        assert!(!records.add(
            &json!({ "marks": {}, "pad": "x".repeat(PAYLOAD_MAX) }),
            true,
            "v",
            0
        ));
        records.add(&json!({ "marks": {} }), true, "v", 0);
        assert!(records.clear());
        assert!(records.list().is_empty());
    }
}
