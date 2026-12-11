//! What the shell keeps for a mini-app page, one origin at a time: its
//! storage, the key that names this device to it, and what the person
//! answered when the page asked for the microphone. The rules repeat the
//! phone shell's (`apps/mobile/src/app/services/subWebView/subWebViewStorage.ts`
//! and `subWebViewUserKey.ts`), so a page sees the same answers on both.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

use crate::{read_json, write_json};

/// A page's storage holds at most this many characters, keys and JSON values
/// counted together in UTF-16 units, as the phone counts them.
pub const STORAGE_LIMIT: usize = 1024 * 1024;
pub const STORAGE_KEY_LIMIT: usize = 200;
const USER_KEY_LABEL: &str = "dou-sub-webview-user-key/v1";
const NO_DEVICE_ID: &str = "unknown";

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK: usize = 64;
    let mut block = [0u8; BLOCK];
    if key.len() > BLOCK {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let pad = |byte: u8| block.map(|b| b ^ byte);
    let inner = Sha256::new()
        .chain_update(pad(0x36))
        .chain_update(message)
        .finalize();
    Sha256::new()
        .chain_update(pad(0x5c))
        .chain_update(inner)
        .finalize()
        .into()
}

/// The key a mini-app gets for this device: HMAC-SHA256 of the label and the
/// origin under the device id, in hex. `None` without a usable device id.
pub fn user_key(device_id: &str, origin: &str) -> Option<String> {
    let device_id = device_id.trim();
    if device_id.is_empty() || device_id == NO_DEVICE_ID || origin.is_empty() {
        return None;
    }
    let message = format!("{USER_KEY_LABEL}\n{origin}");
    Some(hex(&hmac_sha256(device_id.as_bytes(), message.as_bytes())))
}

/// The file name a page's records are kept under: no origin text reaches the disk.
pub fn origin_id(origin: &str) -> String {
    hex(&Sha256::digest(origin.as_bytes()))[..32].to_string()
}

fn units(text: &str) -> usize {
    text.encode_utf16().count()
}

fn valid_key(key: &str) -> bool {
    let length = units(key);
    (1..=STORAGE_KEY_LIMIT).contains(&length) && key != "__proto__"
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StorageError {
    Invalid,
    QuotaExceeded,
    Write,
}

impl StorageError {
    pub fn code(self) -> &'static str {
        match self {
            StorageError::Invalid => "INVALID",
            StorageError::QuotaExceeded => "QUOTA_EXCEEDED",
            StorageError::Write => "INTERNAL",
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            StorageError::Invalid => "Keys are 1 to 200 characters; values must be JSON.",
            StorageError::QuotaExceeded => {
                "This would take the page's storage past 1048576 characters."
            }
            StorageError::Write => "The shell could not write the page's storage.",
        }
    }
}

/// One origin's storage: string keys to JSON text, in one file.
pub struct MiniStorage {
    path: PathBuf,
    values: Mutex<Map<String, Value>>,
}

impl MiniStorage {
    pub fn open(dir: &Path, origin: &str) -> Self {
        let path = dir.join(format!("{}.json", origin_id(origin)));
        let values = match read_json(&path) {
            Some(Value::Object(map)) => map,
            _ => Map::new(),
        };
        Self {
            path,
            values: Mutex::new(values),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Map<String, Value>> {
        self.values.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn used(values: &Map<String, Value>) -> usize {
        values
            .iter()
            .map(|(key, value)| units(key) + value.as_str().map_or(0, units))
            .sum()
    }

    fn usage(values: &Map<String, Value>) -> Value {
        json!({ "used": Self::used(values), "limit": STORAGE_LIMIT })
    }

    fn save(&self, values: &Map<String, Value>) -> Result<(), StorageError> {
        write_json(&self.path, &Value::Object(values.clone())).map_err(|_| StorageError::Write)
    }

    fn keys_of(keys: &Value) -> Result<Vec<&str>, StorageError> {
        keys.as_array()
            .ok_or(StorageError::Invalid)?
            .iter()
            .map(|key| key.as_str().filter(|k| valid_key(k)))
            .collect::<Option<Vec<_>>>()
            .ok_or(StorageError::Invalid)
    }

    pub fn get(&self, keys: &Value) -> Result<Value, StorageError> {
        let keys = Self::keys_of(keys)?;
        let values = self.lock();
        let mut entries = Map::new();
        for key in keys {
            let parsed = values
                .get(key)
                .and_then(Value::as_str)
                .and_then(|text| serde_json::from_str::<Value>(text).ok());
            if let Some(value) = parsed {
                entries.insert(key.to_string(), value);
            }
        }
        Ok(json!({ "entries": entries }))
    }

    pub fn set(&self, entries: &Value) -> Result<Value, StorageError> {
        let entries = entries.as_object().ok_or(StorageError::Invalid)?;
        let mut values = self.lock();
        let mut next = values.clone();
        for (key, value) in entries {
            if !valid_key(key) {
                return Err(StorageError::Invalid);
            }
            next.insert(key.clone(), Value::String(value.to_string()));
        }
        if Self::used(&next) > STORAGE_LIMIT {
            return Err(StorageError::QuotaExceeded);
        }
        self.save(&next)?;
        *values = next;
        Ok(Self::usage(&values))
    }

    pub fn remove(&self, keys: &Value) -> Result<Value, StorageError> {
        let keys = Self::keys_of(keys)?;
        let mut values = self.lock();
        let mut next = values.clone();
        for key in keys {
            next.remove(key);
        }
        if next.len() != values.len() {
            self.save(&next)?;
            *values = next;
        }
        Ok(Self::usage(&values))
    }

    pub fn clear(&self) -> Result<Value, StorageError> {
        let mut values = self.lock();
        self.save(&Map::new())?;
        values.clear();
        Ok(json!({}))
    }

    pub fn info(&self) -> Value {
        let values = self.lock();
        let keys: Vec<&String> = values.keys().collect();
        json!({ "keys": keys, "used": Self::used(&values), "limit": STORAGE_LIMIT })
    }
}

/// What the person answered when a page asked for a device.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Answer {
    Allowed,
    Refused,
}

/// The device kinds a page may ask about. The desktop shell offers only the
/// microphone; the camera is answered as missing hardware.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeviceKind {
    Camera,
    Microphone,
}

impl DeviceKind {
    pub fn parse(kind: &Value) -> Option<Self> {
        match kind.as_str()? {
            "camera" => Some(DeviceKind::Camera),
            "microphone" => Some(DeviceKind::Microphone),
            _ => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            DeviceKind::Camera => "camera",
            DeviceKind::Microphone => "microphone",
        }
    }
}

/// The OS permission of a device, as the shell reads it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OsPermission {
    Granted,
    NotAsked,
    Denied,
    Unavailable,
}

/// The state a page is told: `granted` only when the person allowed this
/// origin and the OS allows the app; `blocked` when either refused; else `prompt`.
pub fn page_state(answer: Option<Answer>, os: OsPermission) -> &'static str {
    match (answer, os) {
        (Some(Answer::Refused), _) | (_, OsPermission::Denied) => "blocked",
        (Some(Answer::Allowed), OsPermission::Granted) => "granted",
        _ => "prompt",
    }
}

/// Every origin's answers, in one file.
pub struct DeviceAnswers {
    path: PathBuf,
    values: Mutex<Map<String, Value>>,
}

impl DeviceAnswers {
    pub fn open(path: PathBuf) -> Self {
        let values = match read_json(&path) {
            Some(Value::Object(map)) => map,
            _ => Map::new(),
        };
        Self {
            path,
            values: Mutex::new(values),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Map<String, Value>> {
        self.values.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn get(&self, origin: &str, kind: DeviceKind) -> Option<Answer> {
        match self.lock().get(&origin_id(origin))?[kind.name()].as_str()? {
            "allowed" => Some(Answer::Allowed),
            "refused" => Some(Answer::Refused),
            _ => None,
        }
    }

    pub fn set(&self, origin: &str, kind: DeviceKind, answer: Answer) -> std::io::Result<()> {
        let mut values = self.lock();
        let entry = values.entry(origin_id(origin)).or_insert_with(|| json!({}));
        if let Some(map) = entry.as_object_mut() {
            let text = match answer {
                Answer::Allowed => "allowed",
                Answer::Refused => "refused",
            };
            map.insert(kind.name().to_string(), json!(text));
        }
        write_json(&self.path, &Value::Object(values.clone()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_user_key_is_the_phones_hmac_of_the_origin_under_the_device_id() {
        assert_eq!(
            user_key("dev-1", "https://apps.chatic.io").as_deref(),
            Some("101f94d830d11c715558ca48f8a96caf98765297062befe2be1ed4794f779e05")
        );
        let long = "x".repeat(100);
        assert_eq!(
            user_key(&long, "https://a.test").as_deref(),
            Some("2021367a48e117e50b772e39209d05b2545a0e913a587a20e1f62de3729e6b84")
        );
        assert_eq!(user_key("", "https://a.test"), None);
        assert_eq!(user_key("unknown", "https://a.test"), None);
        assert_eq!(user_key("dev-1", ""), None);
    }

    #[test]
    fn the_origin_id_is_the_phones_storage_id() {
        assert_eq!(
            origin_id("https://apps.chatic.io"),
            "73b752a1d7080e447a1eb4466cc16764"
        );
    }

    fn storage() -> (tempfile::TempDir, MiniStorage) {
        let dir = tempfile::tempdir().unwrap();
        let storage = MiniStorage::open(dir.path(), "https://apps.chatic.io");
        (dir, storage)
    }

    #[test]
    fn values_round_trip_as_json_and_survive_a_reopen() {
        let (dir, storage) = storage();
        let usage = storage
            .set(&json!({ "a": { "n": 1 }, "b": "text" }))
            .unwrap();
        assert_eq!(usage["used"], 1 + 7 + 1 + 6);
        assert_eq!(usage["limit"], STORAGE_LIMIT);
        let got = storage.get(&json!(["a", "b", "missing"])).unwrap();
        assert_eq!(got, json!({ "entries": { "a": { "n": 1 }, "b": "text" } }));
        let again = MiniStorage::open(dir.path(), "https://apps.chatic.io");
        assert_eq!(again.get(&json!(["a"])).unwrap()["entries"]["a"]["n"], 1);
        let other = MiniStorage::open(dir.path(), "https://other.apps.chatic.io");
        assert_eq!(other.info()["keys"], json!([]));
    }

    #[test]
    fn bad_keys_and_entries_are_invalid() {
        let (_dir, storage) = storage();
        let long = "k".repeat(201);
        for keys in [
            json!("a"),
            json!([1]),
            json!([""]),
            json!([long]),
            json!(["__proto__"]),
        ] {
            assert_eq!(storage.get(&keys), Err(StorageError::Invalid), "{keys}");
            assert_eq!(storage.remove(&keys), Err(StorageError::Invalid), "{keys}");
        }
        assert_eq!(storage.set(&json!([1])), Err(StorageError::Invalid));
        assert_eq!(
            storage.set(&json!({ "__proto__": 1 })),
            Err(StorageError::Invalid)
        );
    }

    #[test]
    fn a_write_past_the_limit_is_refused_and_changes_nothing() {
        let (_dir, storage) = storage();
        storage.set(&json!({ "a": 1 })).unwrap();
        let big = "가".repeat(STORAGE_LIMIT);
        assert_eq!(
            storage.set(&json!({ "b": big, "a": 2 })),
            Err(StorageError::QuotaExceeded)
        );
        assert_eq!(storage.get(&json!(["a"])).unwrap()["entries"]["a"], 1);
        assert_eq!(storage.info()["keys"], json!(["a"]));
    }

    #[test]
    fn remove_and_clear_free_the_space() {
        let (_dir, storage) = storage();
        storage.set(&json!({ "a": 1, "b": 2 })).unwrap();
        assert_eq!(storage.remove(&json!(["a", "x"])).unwrap()["used"], 2);
        assert_eq!(storage.clear().unwrap(), json!({}));
        assert_eq!(storage.info()["used"], 0);
    }

    #[test]
    fn a_page_is_told_granted_only_when_both_the_person_and_the_os_allow() {
        use OsPermission::*;
        assert_eq!(page_state(Some(Answer::Allowed), Granted), "granted");
        assert_eq!(page_state(Some(Answer::Allowed), NotAsked), "prompt");
        assert_eq!(page_state(None, Granted), "prompt");
        assert_eq!(page_state(Some(Answer::Refused), Granted), "blocked");
        assert_eq!(page_state(Some(Answer::Allowed), Denied), "blocked");
        assert_eq!(page_state(None, Denied), "blocked");
    }

    #[test]
    fn answers_are_kept_per_origin_and_kind() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("answers.json");
        let answers = DeviceAnswers::open(path.clone());
        assert_eq!(answers.get("https://a.test", DeviceKind::Microphone), None);
        answers
            .set("https://a.test", DeviceKind::Microphone, Answer::Refused)
            .unwrap();
        let again = DeviceAnswers::open(path);
        assert_eq!(
            again.get("https://a.test", DeviceKind::Microphone),
            Some(Answer::Refused)
        );
        assert_eq!(again.get("https://a.test", DeviceKind::Camera), None);
        assert_eq!(again.get("https://b.test", DeviceKind::Microphone), None);
        assert_eq!(
            DeviceKind::parse(&json!("camera")),
            Some(DeviceKind::Camera)
        );
        assert_eq!(DeviceKind::parse(&json!("gps")), None);
    }
}
