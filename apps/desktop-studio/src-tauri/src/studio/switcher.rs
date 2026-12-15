use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Webview};

use crate::profile_host::{self, MAX_PANES, ProfileHost, ProfileId};

pub const CHANGED_EVENT: &str = "studio-profiles";

pub const COLORS: [&str; 8] = [
    "#3b82f6", "#f97316", "#a855f7", "#14b8a6", "#ec4899", "#eab308", "#ef4444", "#22c55e",
];

fn numbered(id: &str) -> (&str, usize) {
    id.rsplit_once(['-', '_'])
        .filter(|(base, number)| !base.is_empty() && number.bytes().all(|b| b.is_ascii_digit()))
        .and_then(|(base, number)| Some((base, number.parse::<usize>().ok()?)))
        .unwrap_or((id, 1))
}

pub fn color_of(id: &str) -> &'static str {
    let (base, number) = numbered(id);
    let hash = base.bytes().fold(0x811c_9dc5_u32, |hash, byte| {
        (hash ^ u32::from(byte)).wrapping_mul(0x0100_0193)
    });
    let hash = (hash ^ (hash >> 16)).wrapping_mul(0x85eb_ca6b);
    let hash = hash ^ (hash >> 13);
    COLORS[(hash as usize).wrapping_add(number.saturating_sub(1)) % COLORS.len()]
}

pub fn listing(app: &AppHandle) -> Value {
    let Some(all) = profile_host::profiles(app) else {
        return json!({ "profiles": [], "panes": [], "focused": null });
    };
    let panes = all.panes();
    let hosts: Vec<Arc<ProfileHost>> = all.ordered().iter().filter_map(|id| all.get(id)).collect();
    let roots: Vec<PathBuf> = hosts
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect();
    let names = super::profiles::names_of(app, &roots);
    let dir_of = |id: &ProfileId| {
        hosts
            .iter()
            .find(|host| &host.id == id)
            .map(|host| host.paths.root().display().to_string())
    };
    let profiles: Vec<Value> = hosts
        .iter()
        .zip(names)
        .map(|(host, name)| {
            json!({
                "id": host.id.as_str(),
                "dir": host.paths.root().display().to_string(),
                "name": name.unwrap_or_else(|| host.id.to_string()),
                "color": color_of(host.id.as_str()),
                "focused": panes.focused.as_ref() == Some(&host.id),
                "shown": panes.is_shown(&host.id),
                "closable": all.may_close(&host.id).is_ok(),
                "unread": host.unread(),
                "stage": host.paths.stage(),
                "loopback": host
                    .get::<crate::shell_host::Running>()
                    .is_some_and(|running| crate::app_source::is_loopback_web(&running.web_url)),
            })
        })
        .collect();
    json!({
        "build": crate::bridge::build_stage(),
        "profiles": profiles,
        "panes": panes.shown.iter().filter_map(dir_of).collect::<Vec<_>>(),
        "focused": panes.focused.as_ref().and_then(dir_of),
        "sharesWindow": !super::profiles::hosts_one_profile(),
    })
}

pub fn panes(app: &AppHandle) -> Value {
    let listing = listing(app);
    json!({ "panes": listing["panes"], "focused": listing["focused"] })
}

pub fn emit(app: &AppHandle) {
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, listing(app));
}

pub fn count_hidden(host: &ProfileHost) -> bool {
    if host.is_shown() {
        return false;
    }
    let count = host.count_unread();
    host.log(&format!(
        "a notification was kept for the Studio: this profile is not on screen, {count} unread"
    ));
    emit(host.app());
    true
}

pub fn shown(app: &AppHandle) {
    for host in profile_host::all(app) {
        if host.is_shown() {
            host.clear_unread();
        }
    }
    emit(app);
}

pub fn select(app: &AppHandle, id: &str) -> Result<Value, String> {
    let id = ProfileId::parse(id).ok_or("not a profile id")?;
    let host: Arc<ProfileHost> =
        profile_host::find(app, &id).ok_or_else(|| format!("profile {id} is not open"))?;
    if host.is_focused() {
        if host.clear_unread() {
            emit(app);
        }
    } else {
        host.log("focused in the Studio");
        super::profiles::show(&host);
    }
    Ok(listing(app))
}

pub fn split_count(app: &AppHandle, count: usize) -> Result<Value, String> {
    if !(1..=MAX_PANES).contains(&count) {
        return Err(format!("a split has 1 to {MAX_PANES} panes"));
    }
    let ordered = profile_host::profiles(app)
        .map(|all| all.ordered())
        .unwrap_or_default();
    let ids: Vec<ProfileId> = ordered.into_iter().take(count).collect();
    super::profiles::split(app, &ids);
    Ok(listing(app))
}

#[tauri::command]
pub fn studio_profiles(webview: Webview, app: AppHandle) -> Result<Value, String> {
    super::from_studio(&webview)?;
    Ok(listing(&app))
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

#[tauri::command]
pub fn studio_split(webview: Webview, app: AppHandle, count: usize) -> Result<Value, String> {
    super::from_studio(&webview)?;
    split_count(&app, count)
}

pub fn pane_script(origin: &str) -> String {
    let origin = Value::String(origin.to_string());
    format!(
        "(() => {{\n\
         if (location.origin !== {origin}) return;\n\
         const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;\n\
         if (!invoke) return;\n\
         window.addEventListener('pointerdown', e => {{ if (e.isTrusted) invoke('pane_pointer').catch(() => {{}}); }}, {{ capture: true, passive: true }});\n\
         }})();"
    )
}

#[tauri::command]
pub fn pane_pointer(
    webview: Webview,
    host: crate::profile_host::Host,
    bridge: crate::profile_host::Scoped<crate::bridge::Bridge>,
) -> Result<(), String> {
    bridge.admit_web(&webview)?;
    if !host.is_focused() && host.is_shown() {
        super::profiles::show(&host);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pane_script_runs_only_on_the_web_origin() {
        let script = pane_script("https://dou-dev.chatic.io");
        assert!(script.contains("location.origin !== \"https://dou-dev.chatic.io\""));
        assert!(script.contains("invoke('pane_pointer')"));
        assert!(script.contains("if (e.isTrusted)"));
        let hostile = pane_script("https://a\"; alert(1); \"");
        assert!(hostile.contains("\\\"; alert(1); \\\""));
    }

    #[test]
    fn a_profile_keeps_one_colour_from_its_id() {
        assert_eq!(color_of("prod"), color_of("prod"));
        assert!(COLORS.contains(&color_of("")));
        assert!(COLORS.contains(&color_of("-")));
        assert_eq!(numbered("prod-3"), ("prod", 3));
        assert_eq!(numbered("prod_2"), ("prod", 2));
        assert_eq!(numbered("prod"), ("prod", 1));
        assert_eq!(numbered("-7"), ("-7", 1));
        assert_eq!(numbered("a-b"), ("a-b", 1));
        for base in ["prod", "dev", "work"] {
            let siblings: std::collections::HashSet<&str> = std::iter::once(base.to_string())
                .chain((2..=8).map(|n| format!("{base}-{n}")))
                .map(|id| color_of(&id))
                .collect();
            assert_eq!(siblings.len(), COLORS.len(), "{base}");
        }
    }
}
