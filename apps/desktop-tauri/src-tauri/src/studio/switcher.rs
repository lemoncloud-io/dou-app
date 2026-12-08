use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Webview};

use crate::profile_host::{self, ProfileHost, ProfileId};

pub const CHANGED_EVENT: &str = "studio-profiles";

fn rows_with(app: &AppHandle, selected: Option<&ProfileId>) -> Value {
    let hosts = profile_host::all(app);
    let roots: Vec<PathBuf> = hosts
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect();
    let names = super::profiles::names_of(app, &roots);
    Value::Array(
        hosts
            .iter()
            .zip(names)
            .map(|(host, name)| {
                json!({
                    "id": host.id.as_str(),
                    "name": name.unwrap_or_else(|| host.id.to_string()),
                    "selected": selected == Some(&host.id),
                    "unread": host.unread(),
                })
            })
            .collect(),
    )
}

pub fn rows(app: &AppHandle) -> Value {
    let selected = profile_host::profiles(app).and_then(|all| all.selected_id());
    rows_with(app, selected.as_ref())
}

pub fn emit(app: &AppHandle) {
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, rows(app));
}

pub fn count_hidden(host: &ProfileHost) -> bool {
    if host.is_selected() {
        return false;
    }
    let count = host.count_unread();
    host.log(&format!(
        "a notification was kept for the Studio: this profile is hidden in the window, {count} unread"
    ));
    emit(host.app());
    true
}

pub fn select(app: &AppHandle, id: &str) -> Result<Value, String> {
    let id = ProfileId::parse(id).ok_or("not a profile id")?;
    let host: Arc<ProfileHost> =
        profile_host::find(app, &id).ok_or_else(|| format!("profile {id} is not open"))?;
    let was = profile_host::profiles(app).and_then(|all| all.selected_id());
    let cleared = host.clear_unread();
    let rows = rows_with(app, Some(&id));
    if cleared || was.as_ref() != Some(&id) {
        let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, rows.clone());
    }
    if was.as_ref() != Some(&id) {
        host.log("selected in the Studio");
        super::profiles::show(&host);
    }
    Ok(rows)
}

#[tauri::command]
pub fn studio_profiles(webview: Webview, app: AppHandle) -> Result<Value, String> {
    super::from_studio(&webview)?;
    Ok(rows(&app))
}

#[tauri::command]
pub fn studio_profile_select(
    webview: Webview,
    app: AppHandle,
    id: String,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    select(&app, &id)
}
