use serde_json::{Map, Value};

use super::state::StudioError;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Bool,
    Choice(&'static [&'static str]),
    Number(f64, f64),
    Text(usize),
}

pub const SANDBOX_KEY: &str = "checkout.sandbox";

pub const SHELL_KEYS: &[(&str, Kind)] = &[
    ("ui.theme", Kind::Choice(&["light", "dark", "system"])),
    ("ui.language", Kind::Choice(&["system", "ko", "en"])),
    ("ui.blurLastMessage", Kind::Bool),
    ("ui.onboardingCompleted", Kind::Bool),
    ("debug.overlayEnabled", Kind::Bool),
    (
        "debug.mockService.mode",
        Kind::Choice(&["off", "local", "fixture"]),
    ),
    ("debug.mockService.baseUrl", Kind::Text(2048)),
    ("debug.overlay.backdropOpacity", Kind::Number(0.0, 1.0)),
    ("debug.overlay.contentOpacity", Kind::Number(0.0, 1.0)),
    ("log.upload.enabled", Kind::Bool),
    ("log.upload.hold", Kind::Bool),
    ("log.keepDebug", Kind::Bool),
    ("log.console.mirror", Kind::Bool),
    ("log.perf.runId", Kind::Text(128)),
    ("system.overridesUnlocked", Kind::Bool),
    ("system.remote.enabled", Kind::Bool),
    (SANDBOX_KEY, Kind::Bool),
];

pub const PORT_KEYS: &[&str] = &[
    "port.storage",
    "port.transport",
    "port.auth",
    "port.foreground",
    "port.db",
    "port.checkout",
    "port.media",
    "port.files",
    "port.links",
    "port.appShell",
    "port.signIn",
    "port.diagnostics",
    "port.push",
    "port.logSink",
    "port.engine",
];

pub fn kind_of(key: &str) -> Option<Kind> {
    SHELL_KEYS
        .iter()
        .find(|(name, _)| *name == key)
        .map(|(_, kind)| *kind)
}

fn describe(kind: Kind) -> String {
    match kind {
        Kind::Bool => "true, false or null".to_string(),
        Kind::Choice(values) => format!("{} or null", values.join(", ")),
        Kind::Number(min, max) => format!("a number from {min} to {max} or null"),
        Kind::Text(max) => format!("text of at most {max} characters or null"),
    }
}

fn fits(kind: Kind, value: &Value) -> bool {
    match (kind, value) {
        (Kind::Bool, Value::Bool(_)) => true,
        (Kind::Choice(values), Value::String(text)) => values.contains(&text.as_str()),
        (Kind::Number(min, max), Value::Number(n)) => {
            n.as_f64().is_some_and(|n| (min..=max).contains(&n))
        }
        (Kind::Text(max), Value::String(text)) => {
            text.chars().count() <= max && !text.chars().any(char::is_control)
        }
        _ => false,
    }
}

pub fn encode(key: &str, value: &Value) -> Result<Option<String>, StudioError> {
    let full = format!("app.{key}");
    if key == SANDBOX_KEY {
        return Err(StudioError::unknown_key(&full));
    }
    let kind = kind_of(key).ok_or_else(|| StudioError::unknown_key(&full))?;
    if value.is_null() {
        return Ok(None);
    }
    if !fits(kind, value) {
        return Err(StudioError::bad_value(&full, &describe(kind)));
    }
    Ok(Some(value.to_string()))
}

pub fn decode(raw: &Value) -> Value {
    raw.as_str()
        .and_then(|text| serde_json::from_str(text).ok())
        .unwrap_or(Value::Null)
}

pub fn bag(read: impl Fn(&str) -> Option<Value>) -> Map<String, Value> {
    SHELL_KEYS
        .iter()
        .map(|(key, _)| *key)
        .chain(PORT_KEYS.iter().copied())
        .filter_map(|key| match read(key) {
            Some(Value::String(raw)) => Some((key.to_string(), Value::String(raw))),
            _ => None,
        })
        .collect()
}

pub fn app_view(read: impl Fn(&str) -> Option<Value>) -> Map<String, Value> {
    SHELL_KEYS
        .iter()
        .filter(|(key, _)| *key != SANDBOX_KEY)
        .map(|(key, _)| {
            (
                key.to_string(),
                read(key).as_ref().map_or(Value::Null, decode),
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn registry_modules() -> Vec<String> {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../libs/foundation/config/src/registry");
        let mut files: Vec<_> = std::fs::read_dir(&dir)
            .expect("the config registry folder")
            .filter_map(|entry| entry.ok().map(|e| e.path()))
            .filter(|path| {
                let name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or_default();
                name.ends_with(".ts") && !name.ends_with(".spec.ts")
            })
            .collect();
        files.sort();
        assert!(files.len() > 10, "{}", dir.display());
        files
            .iter()
            .map(|path| std::fs::read_to_string(path).expect("read"))
            .collect()
    }

    fn shell_writable_in_registry() -> Vec<String> {
        let mut keys = Vec::new();
        for module in registry_modules() {
            let mut current: Option<String> = None;
            for line in module.lines() {
                let trimmed = line.trim();
                if line.starts_with("    '")
                    && let Some((key, _)) = trimmed[1..].split_once("': ")
                {
                    current = Some(key.to_string());
                }
                let shell = (trimmed.starts_with("writableBy:") && trimmed.contains("'shell'"))
                    || trimmed.contains("choice(");
                if shell && let Some(key) = current.take() {
                    keys.push(key);
                }
            }
        }
        keys.sort();
        keys.dedup();
        keys
    }

    #[test]
    fn the_studio_writes_exactly_the_keys_the_registry_lets_the_shell_write() {
        let mut ours: Vec<String> = SHELL_KEYS
            .iter()
            .map(|(k, _)| k.to_string())
            .chain(PORT_KEYS.iter().map(|k| k.to_string()))
            .collect();
        ours.sort();
        assert_eq!(ours, shell_writable_in_registry());
    }

    #[test]
    fn values_are_checked_by_type_and_stored_as_json_text() {
        assert_eq!(
            encode("ui.theme", &json!("dark")),
            Ok(Some("\"dark\"".into()))
        );
        assert_eq!(
            encode("log.keepDebug", &json!(true)),
            Ok(Some("true".into()))
        );
        assert_eq!(
            encode("debug.overlay.contentOpacity", &json!(0.5)),
            Ok(Some("0.5".into()))
        );
        assert_eq!(encode("ui.language", &Value::Null), Ok(None));
        for (key, value) in [
            ("ui.theme", json!("pink")),
            ("ui.theme", json!(true)),
            ("log.keepDebug", json!("true")),
            ("debug.overlay.contentOpacity", json!(2)),
            ("log.perf.runId", json!("a\nb")),
            ("log.perf.runId", json!("x".repeat(129))),
        ] {
            assert_eq!(encode(key, &value).expect_err(key).code, "bad_value");
        }
        for key in [
            "feature.auth.socialLogin",
            "debug.entryCode",
            "port.auth",
            SANDBOX_KEY,
        ] {
            assert_eq!(
                encode(key, &json!(true)).expect_err(key).code,
                "unknown_key"
            );
        }
    }

    #[test]
    fn the_bag_carries_only_shell_keys_as_stored_text() {
        let stored = json!({ "ui.theme": "\"dark\"", "other": "\"x\"", "log.keepDebug": true, "port.db": "\"db.idb\"" });
        let read = |key: &str| stored.get(key).cloned();
        let bag = bag(read);
        assert_eq!(
            Value::Object(bag),
            json!({ "ui.theme": "\"dark\"", "port.db": "\"db.idb\"" })
        );
        let view = app_view(read);
        assert_eq!(view["ui.theme"], "dark");
        assert_eq!(view["log.keepDebug"], Value::Null);
        assert!(!view.contains_key(SANDBOX_KEY));
    }
}
