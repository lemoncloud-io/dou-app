use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Webview};

use super::panel::Place;
use crate::profile_host::{self, MAX_PANES, ProfileHost, ProfileId};
use crate::shell_sock::SplitRequest;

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
                "badge": host
                    .get::<crate::handlers::data::ShellData>()
                    .map_or(0, |shell| shell.badge_count()),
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
        "arrangement": panes.arrangement().value(panes.shown.len()),
        "rev": all.rev(),
        "sharesWindow": !super::profiles::hosts_one_profile(),
        "window": crate::window::main_window(app).and_then(|w| super::panel::window_frame(&w)),
    })
}

pub fn panes(app: &AppHandle) -> Value {
    let listing = listing(app);
    json!({
        "panes": listing["panes"],
        "focused": listing["focused"],
        "arrangement": listing["arrangement"],
        "rev": listing["rev"],
    })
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

pub fn check_rev(app: &AppHandle, rev: Option<u64>) -> Result<(), String> {
    profile_host::profiles(app).map_or(Ok(()), |all| all.check_rev(rev))
}

pub fn arrange(
    app: &AppHandle,
    mut ids: Vec<ProfileId>,
    request: &SplitRequest,
) -> Result<Value, String> {
    let all = profile_host::profiles(app).ok_or("no profile registry")?;
    let now = all.panes();
    if ids.is_empty()
        && let Some(count) = request.count
    {
        ids = all.ordered().into_iter().take(count).collect();
        if ids.len() < count {
            return Err(format!(
                "bad_value: this layout shows {count} profiles and DoU Studio hosts {}",
                ids.len()
            ));
        }
    }
    let count = if ids.is_empty() {
        now.shown.len()
    } else {
        ids.len()
    };
    if let Some(weights) = &request.weights
        && weights.len() != count
    {
        return Err(format!(
            "bad_value: weights must have one number per pane: {count} on screen"
        ));
    }
    super::profiles::arrange(app, &ids, request.arrangement(&now.arrangement()));
    Ok(panes(app))
}

pub fn place(app: &AppHandle, place: Place, rev: Option<u64>) -> Result<Value, String> {
    let all = profile_host::profiles(app).ok_or("no profile registry")?;
    all.check_rev(rev)?;
    let window = crate::window::main_window(app).ok_or("unavailable: the main window is gone")?;
    let mut placed = super::panel::place(&window, place)?;
    all.bump();
    super::panel::note_screen(app, "window");
    super::panel::apply(&window);
    placed["rev"] = json!(all.rev());
    Ok(placed)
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
pub fn studio_split_set(
    webview: Webview,
    app: AppHandle,
    ids: Option<Vec<String>>,
    preset: Option<String>,
    weights: Option<Vec<f64>>,
    direction: Option<String>,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    let ids = ids
        .unwrap_or_default()
        .iter()
        .map(|id| ProfileId::parse(id).ok_or_else(|| format!("{id} is not a profile id")))
        .collect::<Result<Vec<_>, String>>()?;
    let params = json!({ "preset": preset, "weights": weights, "direction": direction });
    let request = if params
        .as_object()
        .is_some_and(|p| p.values().all(Value::is_null))
    {
        SplitRequest::default()
    } else {
        crate::shell_sock::split_request(&params).map_err(|(_, message)| message)?
    };
    if ids.is_empty() && request == SplitRequest::default() {
        return Err("pass ids, preset, weights or direction".to_string());
    }
    arrange(&app, ids, &request)
}

#[tauri::command]
pub fn studio_window_place(
    webview: Webview,
    app: AppHandle,
    area: String,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    let area = Place::parse(&area).ok_or("area must be left, right, full or center")?;
    place(&app, area, None)
}

pub const PANE_PREFIX: &str = "studio-pane:";

pub fn pane_menu_id(at: usize, id: &ProfileId) -> String {
    format!("{PANE_PREFIX}{at}:{id}")
}

pub fn parse_pane_menu_id(menu_id: &str) -> Option<(usize, ProfileId)> {
    let (at, id) = menu_id.strip_prefix(PANE_PREFIX)?.split_once(':')?;
    Some((
        at.parse().ok().filter(|at| *at < MAX_PANES)?,
        ProfileId::parse(id)?,
    ))
}

pub fn put_in_pane(shown: &[ProfileId], at: usize, id: &ProfileId) -> Vec<ProfileId> {
    let mut next = shown.to_vec();
    if at >= next.len() {
        return next;
    }
    match next.iter().position(|shown| shown == id) {
        Some(from) => next.swap(from, at),
        None => next[at] = id.clone(),
    }
    next
}

pub fn on_pane_menu(app: &AppHandle, menu_id: &str) {
    let Some((at, id)) = parse_pane_menu_id(menu_id) else {
        return;
    };
    let Some(all) = profile_host::profiles(app) else {
        return;
    };
    let next = put_in_pane(&all.panes().shown, at, &id);
    super::profiles::arrange(app, &next, None);
    crate::shell_ui::panes_changed(app);
}

#[tauri::command]
pub fn studio_pane_menu(
    webview: Webview,
    app: AppHandle,
    at: usize,
    x: f64,
    y: f64,
) -> Result<(), String> {
    use tauri::menu::{CheckMenuItem, Menu};
    super::from_studio(&webview)?;
    let window = crate::window::main_window(&app).ok_or("the main window is gone")?;
    let all = profile_host::profiles(&app).ok_or("no profile registry")?;
    let panes = all.panes();
    let here = panes.shown.get(at).cloned().ok_or("no pane there")?;
    let failed = |e: tauri::Error| e.to_string();
    let menu = Menu::new(&app).map_err(failed)?;
    let listed = listing(&app);
    for row in listed["profiles"].as_array().into_iter().flatten() {
        let Some(id) = row["id"].as_str().and_then(ProfileId::parse) else {
            continue;
        };
        let name = row["name"].as_str().unwrap_or(id.as_str()).to_string();
        let item = CheckMenuItem::with_id(
            &app,
            pane_menu_id(at, &id),
            name,
            id != here,
            id == here,
            None::<&str>,
        )
        .map_err(failed)?;
        menu.append(&item).map_err(failed)?;
    }
    window
        .popup_menu_at(&menu, tauri::LogicalPosition::new(x.max(0.0), y.max(0.0)))
        .map_err(failed)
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
    fn a_pane_menu_puts_a_profile_in_that_pane_or_swaps_it_there() {
        let [a, b, c] = ["a", "b", "c"].map(|id| ProfileId::parse(id).expect("id"));
        let shown = vec![a.clone(), b.clone()];
        assert_eq!(put_in_pane(&shown, 0, &c), vec![c.clone(), b.clone()]);
        assert_eq!(put_in_pane(&shown, 0, &b), vec![b.clone(), a.clone()]);
        assert_eq!(put_in_pane(&shown, 1, &b), shown);
        assert_eq!(put_in_pane(&shown, 5, &c), shown);
        assert_eq!(parse_pane_menu_id(&pane_menu_id(1, &c)), Some((1, c)));
        for bad in [
            "studio-pane:9:a",
            "studio-pane:x:a",
            "studio-pane:1",
            "studio-tab-close:a",
        ] {
            assert_eq!(parse_pane_menu_id(bad), None, "{bad}");
        }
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
