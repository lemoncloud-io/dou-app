use serde_json::Value;

use crate::profile_host::Host;

use super::state::{Area, Origin, StudioError};

#[tauri::command]
pub fn studio_get(host: Host) -> Value {
    super::view(&host)
}

#[tauri::command]
pub fn studio_set(host: Host, key: String, value: Value) -> Result<Value, StudioError> {
    super::set(&host, &key, &value, Origin::Person)
}

#[tauri::command]
pub async fn studio_events(
    host: Host,
    cursor: u64,
    timeout_ms: Option<u64>,
) -> Result<Value, StudioError> {
    let wait = timeout_ms.unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || {
        super::events_after(&host, cursor, wait).and_then(|page| {
            serde_json::to_value(page).map_err(|e| StudioError::failed(e.to_string()))
        })
    })
    .await
    .map_err(|e| StudioError::failed(e.to_string()))?
}

#[tauri::command]
pub fn studio_push(
    host: Host,
    title: String,
    body: Option<String>,
    room_id: Option<String>,
    cid: Option<String>,
    sid: Option<String>,
) -> Result<Value, StudioError> {
    let params = serde_json::json!({
        "title": title,
        "body": body,
        "roomId": room_id,
        "cid": cid,
        "sid": sid,
    });
    super::push(&host, &params, Origin::Person)
}

#[tauri::command]
pub fn studio_perms_set(host: Host, area: String, allowed: bool) -> Result<Value, StudioError> {
    let area =
        Area::parse(&area).ok_or_else(|| StudioError::unknown_key(&format!("perms.{area}")))?;
    super::set_perm(&host, area, allowed, Origin::Person)
}
