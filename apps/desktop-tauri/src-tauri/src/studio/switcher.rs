use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Webview};

use crate::profile_host::{self, ProfileHost, ProfileId};

pub const CHANGED_EVENT: &str = "studio-profiles";

fn row(app: &AppHandle, host: &ProfileHost, selected: Option<&ProfileId>) -> Value {
    let name =
        super::profiles::name_of(app, host.paths.root()).unwrap_or_else(|| host.id.to_string());
    json!({
        "id": host.id.as_str(),
        "name": name,
        "selected": selected == Some(&host.id),
        "unread": host.unread(),
    })
}

pub fn rows(app: &AppHandle) -> Value {
    let selected = profile_host::profiles(app).and_then(|all| all.selected_id());
    Value::Array(
        profile_host::all(app)
            .iter()
            .map(|host| row(app, host, selected.as_ref()))
            .collect(),
    )
}

pub fn emit(app: &AppHandle) {
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, rows(app));
}

pub fn count_hidden(host: &ProfileHost) -> bool {
    if host.is_selected() {
        return false;
    }
    let count = host.count_unread();
    host.log(&format!("notification kept for Studio, {count} unread"));
    emit(host.app());
    true
}

pub fn select(app: &AppHandle, id: &str) -> Result<Value, String> {
    let id = ProfileId::parse(id).ok_or("not a profile id")?;
    let changed = profile_host::profiles(app)
        .ok_or("no profiles")?
        .select(&id)
        .ok_or_else(|| format!("profile {id} is not open"))?;
    let host = profile_host::find(app, &id).ok_or_else(|| format!("profile {id} is not open"))?;
    let cleared = host.clear_unread();
    if changed {
        host.log("selected in Studio");
        super::profiles::apply_title(app);
        let _ = app.emit_to(
            crate::window::STUDIO,
            super::profiles::CHANGED_EVENT,
            super::profiles::view(app),
        );
        super::emit_changed(&host);
    }
    if changed || cleared {
        emit(app);
    }
    Ok(rows(app))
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
