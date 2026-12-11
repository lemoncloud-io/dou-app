use std::sync::{Arc, Mutex};

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::locale::{Lang, Text, current, text};

pub const SHORTCUT: &str = "CommandOrControl+Alt+D";
const OPEN_ID: &str = "tray-open";
const STUDIO_ID: &str = "tray-studio";
const LOGIN_ID: &str = "tray-login";
const QUIT_ID: &str = "tray-quit";
const STATUS_ID: &str = "tray-status";
const PROFILE_PREFIX: &str = "tray-profile:";
const TRAY_ID: &str = "main";
const STATUS_EVERY: std::time::Duration = std::time::Duration::from_secs(3);

pub fn status_line(state: &serde_json::Value, attached: bool, lang: Lang) -> String {
    let guest = state["engine"]["guest"] == true;
    let key = match state["engine"]["kind"].as_str() {
        Some("running") if guest && attached => Text::GuestShared,
        Some("running") if guest => Text::Guest,
        Some("running") if attached => Text::SignedInShared,
        Some("running") => Text::SignedIn,
        Some("starting") => Text::Starting,
        Some("failed") => Text::Stopped,
        _ => Text::SignedOut,
    };
    text(lang, key).to_string()
}

struct TrayItems {
    status: MenuItem<tauri::Wry>,
    open: MenuItem<tauri::Wry>,
    studio: MenuItem<tauri::Wry>,
    login: CheckMenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    listed: Mutex<Vec<TrayProfile>>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TrayProfile {
    pub id: String,
    pub name: String,
    pub selected: bool,
}

pub fn profile_item_id(id: &str) -> String {
    format!("{PROFILE_PREFIX}{id}")
}

pub fn profile_of_item(item: &str) -> Option<crate::profile_host::ProfileId> {
    crate::profile_host::ProfileId::parse(item.strip_prefix(PROFILE_PREFIX)?)
}

fn hosted_profiles(app: &AppHandle) -> Vec<TrayProfile> {
    let hosts = crate::profile_host::all(app);
    let selected = crate::profile_host::profiles(app).and_then(|all| all.focused_id());
    let lang = current(app);
    let roots: Vec<std::path::PathBuf> = hosts
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect();
    let entries = app
        .path()
        .home_dir()
        .map(|home| {
            let default_root = crate::profile::default_root(&home, crate::bridge::build_stage());
            crate::studio::profiles::list_with(&default_root, &roots)
        })
        .unwrap_or_default();
    hosts
        .iter()
        .map(|host| TrayProfile {
            id: host.id.to_string(),
            name: entries
                .iter()
                .find(|entry| crate::studio::profiles::same(&entry.root, host.paths.root()))
                .map(|entry| crate::studio::profiles::display_name(lang, entry))
                .unwrap_or_else(|| host.id.to_string()),
            selected: selected.as_ref() == Some(&host.id),
        })
        .collect()
}

fn build_menu(
    app: &AppHandle,
    items: &TrayItems,
    profiles: &[TrayProfile],
) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::with_items(app, &[&items.status, &PredefinedMenuItem::separator(app)?])?;
    for profile in profiles {
        menu.append(&CheckMenuItem::with_id(
            app,
            profile_item_id(&profile.id),
            &profile.name,
            true,
            profile.selected,
            None::<&str>,
        )?)?;
    }
    if !profiles.is_empty() {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    menu.append_items(&[
        &items.open,
        &items.studio,
        &PredefinedMenuItem::separator(app)?,
        &items.login,
        &PredefinedMenuItem::separator(app)?,
        &items.quit,
    ])?;
    Ok(menu)
}

pub fn refresh_tray(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || refresh_tray_now(&handle));
}

fn refresh_tray_now(app: &AppHandle) {
    let Some(items) = app.try_state::<TrayItems>() else {
        return;
    };
    let profiles = hosted_profiles(app);
    if *items.listed.lock().unwrap_or_else(|e| e.into_inner()) == profiles {
        return;
    }
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    match build_menu(app, &items, &profiles) {
        Ok(menu) => {
            if tray.set_menu(Some(menu)).is_ok() {
                *items.listed.lock().unwrap_or_else(|e| e.into_inner()) = profiles;
            }
        }
        Err(error) => eprintln!("the tray menu could not be rebuilt: {error}"),
    }
}

fn pick_profile(app: &AppHandle, item: &str) {
    let Some(host) = profile_of_item(item).and_then(|id| crate::profile_host::find(app, &id))
    else {
        return;
    };
    if let Some(items) = app.try_state::<TrayItems>() {
        items
            .listed
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clear();
    }
    show_profile(&host);
}

pub fn relabel(app: &AppHandle) {
    let lang = current(app);
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.open.set_text(text(lang, Text::OpenDou));
        let _ = items.studio.set_text(text(lang, Text::ShowStudio));
        let _ = items.quit.set_text(text(lang, Text::Quit));
    }
    if let Some(login) = app.try_state::<LoginCheck>() {
        let _ = login.0.set_text(text(lang, Text::OpenAtLogin));
    }
    refresh_tray(app);
    let _ = crate::window::set_menu(app);
}

fn watch_status(app: &AppHandle, item: MenuItem<tauri::Wry>) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut last = String::new();
        loop {
            let Some(host) = crate::profile_host::focused(&app) else {
                tokio::time::sleep(STATUS_EVERY).await;
                continue;
            };
            let Some(agent) = host.get::<crate::agent::Agent>() else {
                tokio::time::sleep(STATUS_EVERY).await;
                continue;
            };
            let web_url = crate::bridge::origin(&host).unwrap_or_default();
            let lang = current(&app);
            let line = tauri::async_runtime::spawn_blocking(move || {
                let attached = agent
                    .sidecar()
                    .is_some_and(|s| s.status() == crate::sidecar::Status::Attached);
                status_line(
                    &crate::agent::commands::current_state(&agent, &web_url),
                    attached,
                    lang,
                )
            })
            .await
            .unwrap_or_default();
            if !line.is_empty() && line != last {
                let _ = item.set_text(&line);
                last = line;
            }
            refresh_tray(&app);
            tokio::time::sleep(STATUS_EVERY).await;
        }
    });
}

#[derive(Debug, PartialEq, Eq)]
pub enum Toggle {
    Show,
    Hide,
}

pub fn toggle_action(visible: bool, minimized: bool, focused: bool) -> Toggle {
    if visible && !minimized && focused {
        Toggle::Hide
    } else {
        Toggle::Show
    }
}

pub fn show_profile(host: &Arc<crate::profile_host::ProfileHost>) {
    let handle = host.app().clone();
    let host = Arc::clone(host);
    if let Err(error) = handle.clone().run_on_main_thread(move || {
        crate::studio::profiles::show(&host);
        show_main_now(&handle);
        refresh_tray_now(&handle);
    }) {
        eprintln!("the main window could not be shown: {error}");
    }
}

pub fn show_main(app: &AppHandle) {
    let handle = app.clone();
    if let Err(error) = app.run_on_main_thread(move || show_main_now(&handle)) {
        eprintln!("the main window could not be shown: {error}");
    }
}

pub fn panes_changed(app: &AppHandle) {
    if crate::window::main_window(app).is_none() {
        show_main_now(app);
    }
    refresh_tray_now(app);
}

fn show_main_now(app: &AppHandle) {
    if crate::window::main_webview(app).is_none() {
        if let Err(error) = crate::window::recreate_main(app) {
            crate::logs::shell_warn(&format!("the main window could not be reopened: {error}"));
            return;
        }
        crate::logs::shell("the main window opened again");
    }
    show_in_dock(app);
    let _ = crate::window::reveal(app);
    bring_app_forward();
}

#[cfg(target_os = "macos")]
fn bring_app_forward() {
    if let Some(main_thread) = objc2::MainThreadMarker::new() {
        #[expect(
            deprecated,
            reason = "NSApplication.activate() needs macOS 14; this call still activates there and on older systems"
        )]
        objc2_app_kit::NSApplication::sharedApplication(main_thread)
            .activateIgnoringOtherApps(true);
    }
}

#[cfg(not(target_os = "macos"))]
fn bring_app_forward() {}

#[cfg(target_os = "macos")]
static DOCK_HIDDEN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(target_os = "macos")]
pub fn show_in_dock(app: &AppHandle) {
    use std::sync::atomic::Ordering;
    if DOCK_HIDDEN.swap(false, Ordering::SeqCst)
        && let Err(error) = app.set_dock_visibility(true)
    {
        eprintln!("the Dock icon could not be shown: {error}");
    }
}

#[cfg(not(target_os = "macos"))]
pub fn show_in_dock(_app: &AppHandle) {}

#[cfg(any(target_os = "macos", test))]
pub fn only_window_left(labels: &[String], closed: &str) -> bool {
    labels.iter().all(|label| label == closed)
}

#[cfg(target_os = "macos")]
pub fn leave_dock_when_last_closes(app: &AppHandle, closed: &str) {
    let labels: Vec<String> = app.windows().into_keys().collect();
    if !only_window_left(&labels, closed) {
        return;
    }
    crate::logs::shell("the last window closed; the app keeps running in the menu bar");
    DOCK_HIDDEN.store(true, std::sync::atomic::Ordering::SeqCst);
    if let Err(error) = app.set_dock_visibility(false) {
        eprintln!("the Dock icon could not be hidden: {error}");
    }
}

fn open_compact(app: &AppHandle) {
    if let Err(error) = crate::studio::set_expanded(app, false) {
        eprintln!("the Studio panel could not close: {error}");
    }
    show_main(app);
}

fn show_studio(app: &AppHandle) {
    show_in_dock(app);
    crate::studio::show(app);
    bring_app_forward();
}

struct LoginCheck(CheckMenuItem<tauri::Wry>);

pub fn refresh_login_check(app: &AppHandle) {
    if let Some(check) = app.try_state::<LoginCheck>() {
        let _ = check.0.set_checked(crate::login_item::is_on(app));
    }
}

fn toggle_main(app: &AppHandle) {
    let Some(window) = crate::window::main_window(app) else {
        show_main(app);
        return;
    };
    let action = toggle_action(
        window.is_visible().unwrap_or(false),
        window.is_minimized().unwrap_or(false),
        window.is_focused().unwrap_or(false),
    );
    match action {
        Toggle::Hide => {
            let _ = window.hide();
        }
        Toggle::Show => show_main(app),
    }
}

pub fn shortcut_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                toggle_main(app);
            }
        })
        .build()
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    if let Err(error) = app.global_shortcut().register(SHORTCUT) {
        eprintln!("the {SHORTCUT} shortcut is unavailable: {error}");
    }

    let lang = current(app);
    let status = MenuItem::with_id(
        app,
        STATUS_ID,
        text(lang, Text::Starting),
        false,
        None::<&str>,
    )?;
    let open = MenuItem::with_id(app, OPEN_ID, text(lang, Text::OpenDou), true, None::<&str>)?;
    let studio = MenuItem::with_id(
        app,
        STUDIO_ID,
        text(lang, Text::ShowStudio),
        true,
        Some("CmdOrCtrl+Shift+A"),
    )?;
    let login = CheckMenuItem::with_id(
        app,
        LOGIN_ID,
        text(lang, Text::OpenAtLogin),
        true,
        crate::login_item::is_on(app),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, QUIT_ID, text(lang, Text::Quit), true, None::<&str>)?;
    app.manage(LoginCheck(login.clone()));
    let items = TrayItems {
        status: status.clone(),
        open,
        studio,
        login,
        quit,
        listed: Mutex::new(Vec::new()),
    };
    let profiles = hosted_profiles(app);
    let menu = build_menu(app, &items, &profiles)?;
    *items.listed.lock().unwrap_or_else(|e| e.into_inner()) = profiles;
    app.manage(items);
    watch_status(app, status);
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("DoU")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            OPEN_ID => open_compact(app),
            STUDIO_ID => show_studio(app),
            LOGIN_ID => crate::login_item::toggle(app),
            QUIT_ID => app.exit(0),
            other if other.starts_with(PROFILE_PREFIX) => pick_profile(app, other),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_focused_visible_window_hides_and_anything_else_shows() {
        assert_eq!(toggle_action(true, false, true), Toggle::Hide);
        assert_eq!(toggle_action(true, false, false), Toggle::Show);
        assert_eq!(toggle_action(false, false, false), Toggle::Show);
        assert_eq!(toggle_action(true, true, true), Toggle::Show);
    }

    #[test]
    fn the_dock_icon_goes_only_when_the_closing_window_was_the_last() {
        let labels = |names: &[&str]| names.iter().map(|n| n.to_string()).collect::<Vec<_>>();
        assert!(only_window_left(&labels(&["main"]), "main"));
        assert!(only_window_left(&labels(&[]), "main"));
        assert!(!only_window_left(&labels(&["main", "sub-view-1"]), "main"));
    }

    #[test]
    fn the_status_line_says_whether_the_engine_is_signed_in() {
        use serde_json::json;
        let state = |kind: &str| json!({ "engine": { "kind": kind } });
        assert_eq!(status_line(&state("running"), false, Lang::En), "Signed in");
        assert_eq!(
            status_line(&state("running"), true, Lang::En),
            "Signed in · shared with the dou command"
        );
        assert_eq!(status_line(&state("starting"), true, Lang::En), "Starting…");
        assert_eq!(
            status_line(&state("stopped"), false, Lang::En),
            "Not signed in — open Studio"
        );
        assert_eq!(
            status_line(&state("failed"), false, Lang::En),
            "DoU stopped — see Studio"
        );
        assert_eq!(status_line(&state("running"), false, Lang::Ko), "로그인됨");
    }

    #[test]
    fn the_status_line_says_when_the_engine_is_a_guest() {
        use serde_json::json;
        let guest = json!({ "engine": { "kind": "running", "guest": true } });
        assert_eq!(status_line(&guest, false, Lang::Ko), "게스트로 쓰는 중");
        assert_eq!(
            status_line(&guest, true, Lang::En),
            "Using DoU as a guest · shared with the dou command"
        );
    }

    #[test]
    fn a_tray_profile_item_carries_the_profile_id() {
        let item = profile_item_id("prod-2");
        assert_eq!(item, "tray-profile:prod-2");
        assert_eq!(
            profile_of_item(&item).map(|id| id.to_string()),
            Some("prod-2".to_string())
        );
        assert!(profile_of_item("tray-open").is_none());
        assert!(profile_of_item("tray-profile:a b").is_none());
    }

    #[test]
    fn the_shortcut_parses() {
        assert!(
            SHORTCUT
                .parse::<tauri_plugin_global_shortcut::Shortcut>()
                .is_ok()
        );
    }
}
