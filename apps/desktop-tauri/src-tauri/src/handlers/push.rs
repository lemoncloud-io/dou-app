use std::sync::Arc;

use bridge_host::BridgeHost;
use serde_json::{Value, json};

use super::data::ShellData;
use super::{ok, on_data};

/// The badge the page last set with `SetBadgeCount`; the shell holds no other count.
pub fn fetch_badge_count(data: &ShellData, _message: &Value) -> Value {
    ok("OnFetchBadgeCount", json!({ "count": data.badge_count() }))
}

/// No push service sets a base badge on the desktop, so it is null as on iOS.
pub fn fetch_badge_base(_data: &ShellData, _message: &Value) -> Value {
    ok("OnFetchBadgeBase", json!({ "base": Value::Null }))
}

/// Hands over, once, the cloud marks of the pushes the sidecar delivered.
pub fn fetch_push_marks(data: &ShellData, _message: &Value) -> Value {
    ok(
        "OnFetchPushMarks",
        json!({ "marks": data.drain_push_marks() }),
    )
}

pub fn register(host: &mut BridgeHost, data: &Arc<ShellData>) {
    host.register("FetchBadgeCount", on_data(data, fetch_badge_count));
    host.register("FetchBadgeBase", on_data(data, fetch_badge_base));
    host.register("FetchPushMarks", on_data(data, fetch_push_marks));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn badge_base_is_null_and_marks_drain_once() {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "v".into());
        data.set_badge_count(3);
        let none = json!({});
        assert_eq!(fetch_badge_count(&data, &none)["data"]["count"], 3);
        assert_eq!(fetch_badge_base(&data, &none)["data"]["base"], Value::Null);
        data.record_push_mark(json!({ "cid": "c1" }).as_object().unwrap());
        assert_eq!(
            fetch_push_marks(&data, &none)["data"]["marks"],
            json!([{ "cid": "c1" }])
        );
        assert_eq!(fetch_push_marks(&data, &none)["data"]["marks"], json!([]));
    }
}
