use serde_json::Value;
use tauri::AppHandle;

use super::state::{Area, Origin, StudioError};

#[tauri::command]
pub fn studio_get(app: AppHandle) -> Value {
    super::view(&app)
}

#[tauri::command]
pub fn studio_set(app: AppHandle, key: String, value: Value) -> Result<Value, StudioError> {
    super::set(&app, &key, &value, Origin::Person)
}

#[tauri::command]
pub async fn studio_events(cursor: u64, timeout_ms: Option<u64>) -> Result<Value, StudioError> {
    let wait = timeout_ms.unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || {
        super::events_after(cursor, wait).and_then(|page| {
            serde_json::to_value(page).map_err(|e| StudioError::failed(e.to_string()))
        })
    })
    .await
    .map_err(|e| StudioError::failed(e.to_string()))?
}

#[tauri::command]
pub fn studio_push(
    app: AppHandle,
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
    super::push(&app, &params, Origin::Person)
}

#[tauri::command]
pub fn studio_perms_set(app: AppHandle, area: String, allowed: bool) -> Result<Value, StudioError> {
    let area =
        Area::parse(&area).ok_or_else(|| StudioError::unknown_key(&format!("perms.{area}")))?;
    super::set_perm(&app, area, allowed, Origin::Person)
}
