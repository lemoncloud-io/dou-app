use serde_json::{Value, json};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::profile_host::Host;

use super::skin;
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
pub fn studio_notification_settings(app: AppHandle) -> Result<(), StudioError> {
    let url = crate::os_notifications::settings_url(&app.config().identifier)
        .ok_or_else(|| StudioError::unavailable("only macOS has this settings page"))?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| StudioError::failed(e.to_string()))
}

#[tauri::command]
pub fn studio_perms_set(host: Host, area: String, allowed: bool) -> Result<Value, StudioError> {
    let area =
        Area::parse(&area).ok_or_else(|| StudioError::unknown_key(&format!("perms.{area}")))?;
    super::set_perm(&host, area, allowed, Origin::Person)
}

#[tauri::command]
pub async fn studio_skin_export(host: Host, name: String) -> Result<Value, StudioError> {
    let studio = super::ready(&host)?;
    let skin = studio
        .snapshot()
        .theme
        .skins
        .get(&name)
        .cloned()
        .ok_or_else(|| StudioError::bad_value("name", "a saved skin name"))?;
    let text = skin::file_text(&skin)?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    let app = host.app();
    let mut dialog = app
        .dialog()
        .file()
        .set_file_name(skin::file_name(&skin))
        .add_filter("DoU skin", &["json"]);
    if let Some(window) = crate::window::main_window(app) {
        dialog = dialog.set_parent(&window);
    }
    dialog.save_file(move |chosen| {
        let _ = tx.send(chosen);
    });
    let Some(path) = rx.await.ok().flatten().and_then(|p| p.into_path().ok()) else {
        return Ok(json!({ "saved": false }));
    };
    tokio::fs::write(&path, text)
        .await
        .map_err(|e| StudioError::failed(e.to_string()))?;
    let file = path.file_name().map(|n| n.to_string_lossy().into_owned());
    Ok(json!({ "saved": true, "file": file }))
}
