use std::sync::Arc;

use bridge_host::{BridgeHost, Handler};
use serde_json::{Value, json};
use shell_data::kv::KvError;

use super::data::ShellData;
use super::{Context, fail, ok, on_data, sync};

fn kv_fail(response: &str, error: KvError) -> Value {
    fail(response, error.code(), error.message())
}

fn key_of(message: &Value) -> &str {
    message["data"]["key"].as_str().unwrap_or_default()
}

pub fn fetch_preference(data: &ShellData, message: &Value) -> Value {
    let key = key_of(message);
    match data.preferences.get(key) {
        Ok(value) => ok(
            "OnFetchPreference",
            json!({ "key": key, "value": value.unwrap_or(Value::Null) }),
        ),
        Err(error) => kv_fail("OnFetchPreference", error),
    }
}

pub fn save_preference(data: &ShellData, message: &Value) -> Value {
    let key = key_of(message);
    let value = message["data"]["value"].clone();
    match data.preferences.set(key, value) {
        Ok(()) => ok("OnSavePreference", json!({ "key": key, "success": true })),
        Err(error) => kv_fail("OnSavePreference", error),
    }
}

pub fn delete_preference(data: &ShellData, message: &Value) -> Value {
    let key = key_of(message);
    match data.preferences.remove(key) {
        Ok(()) => ok("OnDeletePreference", json!({ "key": key, "success": true })),
        Err(error) => kv_fail("OnDeletePreference", error),
    }
}

pub fn save_config_value(data: &ShellData, message: &Value) -> Value {
    let key = key_of(message);
    let Some(value) = message["data"]["value"].as_str() else {
        return fail(
            "OnSaveConfigValue",
            "INVALID",
            "The value must be a string.",
        );
    };
    match data.config.set(key, Value::String(value.to_string())) {
        Ok(()) => ok("OnSaveConfigValue", json!({ "key": key, "success": true })),
        Err(error) => kv_fail("OnSaveConfigValue", error),
    }
}

pub fn clear_config_value(data: &ShellData, message: &Value) -> Value {
    let key = key_of(message);
    match data.config.remove(key) {
        Ok(()) => ok("OnClearConfigValue", json!({ "key": key, "success": true })),
        Err(error) => kv_fail("OnClearConfigValue", error),
    }
}

pub fn set_debug_mode(data: &ShellData, message: &Value) -> Value {
    let Some(enabled) = message["data"]["enabled"].as_bool() else {
        return fail(
            "OnSetDebugMode",
            "INVALID",
            "enabled must be true or false.",
        );
    };
    if !data.set_debug_mode(enabled) {
        return fail(
            "OnSetDebugMode",
            "INTERNAL",
            "The shell could not write its data file.",
        );
    }
    ok("OnSetDebugMode", json!({ "enabled": enabled }))
}

fn then_written(
    data: &Arc<ShellData>,
    context: &Context,
    work: fn(&ShellData, &Value) -> Value,
) -> Handler {
    let data = Arc::clone(data);
    let profile = context.host.clone();
    sync(move |message| {
        let reply = work(&data, &message);
        if reply["success"] == true
            && let Some(profile) = profile.upgrade()
        {
            crate::studio::config_written(&profile);
        }
        reply
    })
}

pub fn register(host: &mut BridgeHost, data: &Arc<ShellData>, context: &Context) {
    host.register("FetchPreference", on_data(data, fetch_preference));
    host.register("SavePreference", on_data(data, save_preference));
    host.register("DeletePreference", on_data(data, delete_preference));
    host.register(
        "SaveConfigValue",
        then_written(data, context, save_config_value),
    );
    host.register(
        "ClearConfigValue",
        then_written(data, context, clear_config_value),
    );
    host.register("SetDebugMode", on_data(data, set_debug_mode));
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
    fn a_saved_preference_is_fetched_and_a_deleted_one_reads_null() {
        let (_dir, data) = data();
        let saved = save_preference(
            &data,
            &msg(json!({ "key": "pushRegistration", "value": "{\"t\":1}" })),
        );
        assert_eq!(saved["type"], "OnSavePreference");
        assert_eq!(
            saved["data"],
            json!({ "key": "pushRegistration", "success": true })
        );
        let fetched = fetch_preference(&data, &msg(json!({ "key": "pushRegistration" })));
        assert_eq!(fetched["data"]["value"], "{\"t\":1}");
        let deleted = delete_preference(&data, &msg(json!({ "key": "pushRegistration" })));
        assert_eq!(deleted["data"]["success"], true);
        let gone = fetch_preference(&data, &msg(json!({ "key": "pushRegistration" })));
        assert_eq!(gone["success"], true);
        assert_eq!(gone["data"]["value"], Value::Null);
    }

    #[test]
    fn an_unknown_preference_key_is_invalid() {
        let (_dir, data) = data();
        for reply in [
            fetch_preference(&data, &msg(json!({ "key": "secret" }))),
            save_preference(&data, &msg(json!({ "key": "secret", "value": 1 }))),
            delete_preference(&data, &msg(json!({}))),
        ] {
            assert_eq!(reply["success"], false);
            assert_eq!(reply["error"]["code"], "INVALID");
        }
    }

    #[test]
    fn config_values_are_strings_and_clear_removes_them() {
        let (_dir, data) = data();
        let bad = save_config_value(&data, &msg(json!({ "key": "api", "value": 3 })));
        assert_eq!(bad["error"]["code"], "INVALID");
        let saved = save_config_value(&data, &msg(json!({ "key": "api", "value": "https://x" })));
        assert_eq!(saved["data"], json!({ "key": "api", "success": true }));
        assert_eq!(data.config.get("api"), Ok(Some(json!("https://x"))));
        clear_config_value(&data, &msg(json!({ "key": "api" })));
        assert_eq!(data.config.get("api"), Ok(None));
    }

    #[test]
    fn debug_mode_answers_what_was_set() {
        let (_dir, data) = data();
        let reply = set_debug_mode(&data, &msg(json!({ "enabled": true })));
        assert_eq!(reply["data"]["enabled"], true);
        assert!(data.debug_mode());
        let bad = set_debug_mode(&data, &msg(json!({ "enabled": "yes" })));
        assert_eq!(bad["error"]["code"], "INVALID");
    }
}
