use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{Map, Value};

use crate::{read_json, write_json};

/// The preference keys the phone shell keeps (`PreferenceKey` in the bridge
/// messages). Any other key is refused.
pub const PREFERENCE_KEYS: &[&str] = &[
    "isFirstRun",
    "theme",
    "language",
    "debugSettings",
    "blurLastMessage",
    "pushRegistration",
];

pub const KEY_MAX: usize = 256;
pub const VALUE_MAX: usize = 64 * 1024;
pub const TOTAL_MAX: usize = 256 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KvError {
    UnknownKey,
    TooLarge,
    Write,
}

impl KvError {
    pub fn code(self) -> &'static str {
        match self {
            KvError::UnknownKey | KvError::TooLarge => "INVALID",
            KvError::Write => "INTERNAL",
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            KvError::UnknownKey => "The key is not one the shell keeps.",
            KvError::TooLarge => "The key or value is larger than the shell keeps.",
            KvError::Write => "The shell could not write its data file.",
        }
    }
}

/// A small JSON object kept in one file. Every change is written at once.
pub struct KvStore {
    path: PathBuf,
    allowed: Option<&'static [&'static str]>,
    values: Mutex<Map<String, Value>>,
}

impl KvStore {
    pub fn open(path: PathBuf, allowed: Option<&'static [&'static str]>) -> Self {
        let values = match read_json(&path) {
            Some(Value::Object(map)) => map,
            _ => Map::new(),
        };
        Self {
            path,
            allowed,
            values: Mutex::new(values),
        }
    }

    fn check_key(&self, key: &str) -> Result<(), KvError> {
        if key.is_empty() || key.len() > KEY_MAX {
            return Err(KvError::TooLarge);
        }
        match self.allowed {
            Some(keys) if !keys.contains(&key) => Err(KvError::UnknownKey),
            _ => Ok(()),
        }
    }

    pub fn get(&self, key: &str) -> Result<Option<Value>, KvError> {
        self.check_key(key)?;
        let values = self.values.lock().unwrap_or_else(|e| e.into_inner());
        Ok(values.get(key).cloned())
    }

    pub fn set(&self, key: &str, value: Value) -> Result<(), KvError> {
        self.check_key(key)?;
        if value.to_string().len() > VALUE_MAX {
            return Err(KvError::TooLarge);
        }
        let mut values = self.values.lock().unwrap_or_else(|e| e.into_inner());
        let mut next = values.clone();
        next.insert(key.to_string(), value);
        if Value::Object(next.clone()).to_string().len() > TOTAL_MAX {
            return Err(KvError::TooLarge);
        }
        write_json(&self.path, &Value::Object(next.clone())).map_err(|_| KvError::Write)?;
        *values = next;
        Ok(())
    }

    pub fn remove(&self, key: &str) -> Result<(), KvError> {
        self.check_key(key)?;
        let mut values = self.values.lock().unwrap_or_else(|e| e.into_inner());
        if !values.contains_key(key) {
            return Ok(());
        }
        let mut next = values.clone();
        next.remove(key);
        write_json(&self.path, &Value::Object(next.clone())).map_err(|_| KvError::Write)?;
        *values = next;
        Ok(())
    }

    pub fn bytes(&self) -> usize {
        let values = self.values.lock().unwrap_or_else(|e| e.into_inner());
        Value::Object(values.clone()).to_string().len()
    }

    pub fn len(&self) -> usize {
        self.values.lock().unwrap_or_else(|e| e.into_inner()).len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn store(allowed: Option<&'static [&'static str]>) -> (tempfile::TempDir, PathBuf, KvStore) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("prefs.json");
        let store = KvStore::open(path.clone(), allowed);
        (dir, path, store)
    }

    #[test]
    fn a_saved_value_survives_a_new_open_and_a_removed_one_does_not() {
        let (_dir, path, store) = store(Some(PREFERENCE_KEYS));
        store.set("theme", json!("dark")).unwrap();
        store.set("pushRegistration", json!("{\"a\":1}")).unwrap();
        store.remove("theme").unwrap();
        let again = KvStore::open(path, Some(PREFERENCE_KEYS));
        assert_eq!(again.get("theme"), Ok(None));
        assert_eq!(again.get("pushRegistration"), Ok(Some(json!("{\"a\":1}"))));
    }

    #[test]
    fn a_key_outside_the_list_is_refused() {
        let (_dir, _path, store) = store(Some(PREFERENCE_KEYS));
        assert_eq!(store.set("token", json!("x")), Err(KvError::UnknownKey));
        assert_eq!(store.get("token"), Err(KvError::UnknownKey));
        assert_eq!(store.remove("token"), Err(KvError::UnknownKey));
    }

    #[test]
    fn oversize_keys_values_and_totals_are_refused_and_keep_the_old_content() {
        let (_dir, path, store) = store(None);
        store.set("a", json!("1")).unwrap();
        assert_eq!(
            store.set(&"k".repeat(KEY_MAX + 1), json!("1")),
            Err(KvError::TooLarge)
        );
        assert_eq!(store.set("", json!("1")), Err(KvError::TooLarge));
        assert_eq!(
            store.set("b", json!("v".repeat(VALUE_MAX))),
            Err(KvError::TooLarge)
        );
        for i in 0..4 {
            store
                .set(&format!("c{i}"), json!("v".repeat(60_000)))
                .unwrap();
        }
        assert_eq!(
            store.set("d", json!("v".repeat(60_000))),
            Err(KvError::TooLarge)
        );
        let again = KvStore::open(path, None);
        assert_eq!(again.len(), 5);
        assert_eq!(again.get("d"), Ok(None));
    }

    #[test]
    fn a_damaged_file_opens_empty() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("prefs.json");
        std::fs::write(&path, "[1,2]").unwrap();
        let store = KvStore::open(path, None);
        assert!(store.is_empty());
    }
}
