use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde_json::{Value, json};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, LogicalPosition, Manager, Webview};

use super::kind::ProfileKind;
use super::profiles::{self, Kind, same};
use crate::locale::{self, Text};
use crate::profile::Paths;
use crate::profile_host::{self, CloseRefusal, ProfileHost, ProfileId, ViewAddress};

pub const TAB_PREFIX: &str = "studio-tab-";
pub const DELETE_EVENT: &str = "studio-profile-delete";
pub const FAILED_EVENT: &str = "studio-profile-failed";
const STATUS_WAIT: Duration = Duration::from_millis(1500);
const HUB_FILE: &str = "hub.json";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TabAction {
    Rename,
    Put(Side),
    Window,
    Close,
    Delete,
}

impl TabAction {
    const ALL: [(Self, &'static str); 6] = [
        (Self::Rename, "rename"),
        (Self::Put(Side::Left), "left"),
        (Self::Put(Side::Right), "right"),
        (Self::Window, "window"),
        (Self::Close, "close"),
        (Self::Delete, "delete"),
    ];

    fn name(self) -> &'static str {
        Self::ALL
            .iter()
            .find(|(action, _)| *action == self)
            .map(|(_, name)| *name)
            .unwrap_or_default()
    }

    pub fn menu_id(self, id: &ProfileId) -> String {
        format!("{TAB_PREFIX}{}:{id}", self.name())
    }

    pub fn parse(menu_id: &str) -> Option<(Self, ProfileId)> {
        let (name, id) = menu_id.strip_prefix(TAB_PREFIX)?.split_once(':')?;
        let action = Self::ALL
            .iter()
            .find(|(_, known)| *known == name)
            .map(|(action, _)| *action)?;
        Some((action, ProfileId::parse(id)?))
    }
}

pub fn placed(
    shown: &[ProfileId],
    id: &ProfileId,
    side: Side,
    spare: Option<&ProfileId>,
) -> Vec<ProfileId> {
    let mut panes: Vec<ProfileId> = shown.to_vec();
    if panes.len() < 2 {
        let other = panes
            .iter()
            .find(|shown| *shown != id)
            .or(spare.filter(|spare| *spare != id))
            .cloned();
        return match (other, side) {
            (Some(other), Side::Left) => vec![id.clone(), other],
            (Some(other), Side::Right) => vec![other, id.clone()],
            (None, _) => vec![id.clone()],
        };
    }
    let target = match side {
        Side::Left => 0,
        Side::Right => panes.len() - 1,
    };
    match panes.iter().position(|shown| shown == id) {
        Some(at) => panes.swap(at, target),
        None => panes[target] = id.clone(),
    }
    panes
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Shown,
    Open,
    Elsewhere,
    Stopped,
}

impl Status {
    pub fn of(hosted: bool, shown: bool, running_elsewhere: bool) -> Self {
        match (hosted, shown, running_elsewhere) {
            (true, true, _) => Self::Shown,
            (true, false, _) => Self::Open,
            (false, _, true) => Self::Elsewhere,
            (false, _, false) => Self::Stopped,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Shown => "shown",
            Self::Open => "open",
            Self::Elsewhere => "elsewhere",
            Self::Stopped => "stopped",
        }
    }
}

pub fn deletable(kind: &Kind, hub_default: bool, starting: bool) -> bool {
    matches!(kind, Kind::Numbered(_)) && !hub_default && !starting
}

pub fn hub_default(default_root: &Path) -> PathBuf {
    std::fs::read_to_string(default_root.join(HUB_FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value["default"].as_str().map(PathBuf::from))
        .filter(|chosen| chosen.is_absolute())
        .unwrap_or_else(|| default_root.to_path_buf())
}

pub fn account_of(status: &Value) -> Value {
    json!({
        "signedIn": status["signedIn"] == true,
        "guest": status["guest"] == true,
        "userName": status["userName"].as_str(),
        "cloudName": status["cloudName"].as_str(),
    })
}

fn hosted(app: &AppHandle, root: &Path) -> Option<Arc<ProfileHost>> {
    profile_host::all(app)
        .into_iter()
        .find(|host| same(host.paths.root(), root))
}

fn refusal(error: CloseRefusal) -> String {
    error.message().to_string()
}

fn close_views(app: &AppHandle, host: &ProfileHost) {
    for view in crate::handlers::list_views(host) {
        if let Some(id) = view["viewId"].as_str() {
            let _ = crate::handlers::close_by_host(host, Some(id));
        }
    }
    let ours =
        |label: &str| ViewAddress::parse(label).is_some_and(|address| address.profile == host.id);
    for (label, window) in app.webview_windows() {
        if ours(&label) {
            let _ = window.destroy();
        }
    }
    for (label, view) in app.webviews() {
        if ours(&label) {
            let _ = view.close();
        }
    }
}

pub fn take_off_screen(app: &AppHandle, root: &Path) -> Result<Arc<ProfileHost>, String> {
    let host = hosted(app, root).ok_or_else(|| refusal(CloseRefusal::NotHosted))?;
    profile_host::profiles(app)
        .ok_or("no profile registry")?
        .may_close(&host.id)
        .map_err(refusal)?;
    close_views(app, &host);
    profiles::present(app, |all| all.remove(&host.id).is_some());
    super::switcher::shown(app);
    crate::shell_ui::panes_changed(app);
    Ok(host)
}

pub fn close(app: &AppHandle, root: &Path) -> Result<Value, String> {
    let wanted = root.to_path_buf();
    let host = crate::shell_host::on_main(app, move |app| take_off_screen(app, &wanted))?;
    let dir = host.paths.root().display().to_string();
    crate::profile_open::shut(&host);
    drop(host);
    crate::logs::shell(&format!("closed profile {dir}"));
    crate::handlers::simple::refresh_icon_badge(app);
    super::switcher::emit(app);
    let mut answer = super::switcher::panes(app);
    answer["closed"] = Value::String(dir);
    Ok(answer)
}

pub fn is_hub_default(default_root: &Path, root: &Path) -> bool {
    same(root, &hub_default(default_root))
        || profiles::other_stage_root(default_root)
            .is_some_and(|other| same(root, &hub_default(&other)))
}

fn may_delete(app: &AppHandle, default_root: &Path, root: &Path) -> Result<(), String> {
    let kind = profiles::stage_kind(default_root, root);
    let starting = profile_host::profiles(app)
        .and_then(|all| all.starting())
        .and_then(|id| profile_host::find(app, &id))
        .is_some_and(|host| same(host.paths.root(), root));
    if deletable(&kind, is_hub_default(default_root, root), starting) {
        Ok(())
    } else {
        Err("not_allowed: the default profile, the one Claude reaches by default and the one that started DoU Studio are not deleted".to_string())
    }
}

pub fn delete(app: &AppHandle, root: &Path) -> Result<Value, String> {
    let default_root = profiles::default_root(app).ok_or("no home folder")?;
    may_delete(app, &default_root, root)?;
    if hosted(app, root).is_some() {
        close(app, root)?;
    }
    let folder = root.display().to_string();
    let answer = profiles::dou_profile(
        &profiles::stage_root_for(&default_root, root),
        &["delete", &folder],
    )?;
    crate::logs::shell(&format!("deleted profile {folder}"));
    super::switcher::emit(app);
    Ok(answer)
}

pub fn stage_root(home: &Path, build: &str, stage: Option<&str>) -> Result<PathBuf, String> {
    match stage.map(str::trim).filter(|stage| !stage.is_empty()) {
        None => Ok(crate::profile::default_root(home, build)),
        Some(stage @ ("prod" | "dev")) => Ok(crate::profile::default_root(home, stage)),
        Some(_) => Err("stage is prod or dev".to_string()),
    }
}

pub fn new_source(source: Option<&str>, stage_web: &str) -> Result<Option<String>, String> {
    let Some(source) = source.map(str::trim).filter(|source| !source.is_empty()) else {
        return Ok(None);
    };
    let wanted = if source == "prod" || source == "dev" {
        crate::app_source::deployed_web(source)
    } else if crate::app_source::is_loopback_web(source) {
        source.to_string()
    } else {
        return Err("source is prod, dev or an http://localhost address".to_string());
    };
    Ok((wanted.trim_end_matches('/') != stage_web.trim_end_matches('/')).then_some(wanted))
}

fn open_new(app: &AppHandle, root: &Path, source: Option<&str>) -> Result<(), String> {
    let host = match source {
        Some(source) => profiles::open_new_with_source(app, root, source),
        None => profiles::host_for(app, root),
    }
    .inspect_err(|_| {
        if profiles::is_new_folder(root) {
            let _ = std::fs::remove_dir_all(root);
        }
    })?;
    profiles::show(&host);
    crate::shell_ui::panes_changed(app);
    profiles::focus_studio(app);
    Ok(())
}

pub fn create(
    app: &AppHandle,
    stage: Option<&str>,
    source: Option<&str>,
    name: Option<&str>,
    kind: Option<&str>,
) -> Result<Value, String> {
    let kind = match kind {
        None => ProfileKind::DouWeb,
        Some(text) => ProfileKind::parse(text).ok_or("kind is dou-web or mini-app")?,
    };
    if profiles::hosts_one_profile() {
        return Err("this macOS shows one profile per window".to_string());
    }
    let home = app.path().home_dir().map_err(|_| "no home folder")?;
    let stage_root = stage_root(&home, crate::bridge::build_stage(), stage)?;
    let stage = crate::profile::stage_of(&stage_root, crate::bridge::build_stage());
    let source = new_source(source, &crate::window::web_url_for(stage))?;
    let name = name.and_then(profiles::clean_name);
    let target = profiles::create_kind(&stage_root, name.as_deref(), kind)?;
    let opened = target.clone();
    let wanted = source.clone();
    crate::shell_host::on_main(app, move |app| open_new(app, &opened, wanted.as_deref()))?;
    crate::logs::shell(&format!(
        "created {stage} profile {}{}",
        target.display(),
        if source.is_some() {
            " on its own source"
        } else {
            ""
        }
    ));
    Ok(json!({
        "dir": target.display().to_string(),
        "stage": stage,
        "source": source,
        "kind": kind.as_str(),
    }))
}

pub fn show(app: &AppHandle, root: &Path) -> Result<(), String> {
    let default_root = profiles::default_root(app).ok_or("no home folder")?;
    let target = root.to_path_buf();
    app.run_on_main_thread({
        let app = app.clone();
        move || profiles::open_chosen(&app, target, &default_root)
    })
    .map_err(|e| e.to_string())
}

pub fn listing(app: &AppHandle) -> Value {
    let Some(default_root) = profiles::default_root(app) else {
        return json!({ "profiles": [] });
    };
    let lang = locale::current(app);
    let hosts = profile_host::all(app);
    let roots: Vec<PathBuf> = hosts
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect();
    let registry = profile_host::profiles(app);
    let panes = registry.as_ref().map(|all| all.panes()).unwrap_or_default();
    let starting = registry.as_ref().and_then(|all| all.starting());
    let chosen = hub_default(&default_root);
    let entries = profiles::list_all(&default_root, &roots);
    let statuses: Vec<(Status, Option<&Arc<ProfileHost>>)> = entries
        .iter()
        .map(|entry| {
            let host = hosts
                .iter()
                .find(|host| same(host.paths.root(), &entry.root));
            let shown = host.is_some_and(|host| panes.is_shown(&host.id));
            let elsewhere = host.is_none() && profiles::running(&entry.root);
            (Status::of(host.is_some(), shown, elsewhere), host)
        })
        .collect();
    let accounts: Vec<Value> = std::thread::scope(|scope| {
        let asks: Vec<_> = entries
            .iter()
            .zip(&statuses)
            .map(|(entry, (status, _))| {
                let paths = Paths::new(&entry.root);
                let alive = *status != Status::Stopped;
                scope.spawn(move || {
                    alive
                        .then(|| {
                            crate::mcp_pipe::request_within(
                                &paths,
                                crate::guest_start::STATUS,
                                json!({}),
                                STATUS_WAIT,
                            )
                            .ok()
                        })
                        .flatten()
                        .map(|status| account_of(&status))
                        .unwrap_or(Value::Null)
                })
            })
            .collect();
        asks.into_iter()
            .map(|ask| ask.join().unwrap_or(Value::Null))
            .collect()
    });
    let rows: Vec<Value> = entries
        .iter()
        .zip(statuses)
        .zip(accounts)
        .map(|((entry, (status, host)), account)| {
            let is_starting = host.is_some_and(|host| starting.as_ref() == Some(&host.id));
            let is_default = same(&entry.root, &chosen);
            let closable = host.is_some_and(|host| {
                registry
                    .as_ref()
                    .is_some_and(|all| all.may_close(&host.id).is_ok())
            });
            json!({
                "dir": entry.root.display().to_string(),
                "id": host.map(|host| host.id.to_string()),
                "name": profiles::display_name(lang, entry),
                "color": host.map(|host| super::switcher::color_of(host.id.as_str())),
                "status": status.name(),
                "focused": host.is_some_and(|host| panes.focused.as_ref() == Some(&host.id)),
                "starting": is_starting,
                "closable": closable,
                "default": is_default,
                "deletable": deletable(
                    &profiles::stage_kind(&default_root, &entry.root),
                    is_default || is_hub_default(&default_root, &entry.root),
                    is_starting,
                ),
                "account": account,
                "stage": Paths::new(&entry.root).stage(),
                "kind": super::kind::read(&entry.root).as_str(),
                "engine": host.map_or(Value::Null, |host| super::engine_view(host)),
                "loopback": host.is_some_and(|host| {
                    host.get::<crate::shell_host::Running>()
                        .is_some_and(|running| crate::app_source::is_loopback_web(&running.web_url))
                }),
            })
        })
        .collect();
    json!({
        "profiles": rows,
        "build": crate::bridge::build_stage(),
        "sharesWindow": !profiles::hosts_one_profile(),
    })
}

pub fn tab_menu(app: &AppHandle, id: &ProfileId, x: f64, y: f64) -> Result<(), String> {
    let window = crate::window::main_window(app).ok_or("the main window is gone")?;
    let all = profile_host::profiles(app).ok_or("no profile registry")?;
    let host = all
        .get(id)
        .ok_or_else(|| format!("profile {id} is not open"))?;
    let lang = locale::current(app);
    let closable = all.may_close(id).is_ok();
    let many = all.ids().len() > 1;
    let default_root = profiles::default_root(app).ok_or("no home folder")?;
    let kind = profiles::stage_kind(&default_root, host.paths.root());
    let removable = closable
        && deletable(
            &kind,
            is_hub_default(&default_root, host.paths.root()),
            false,
        );
    let failed = |e: tauri::Error| e.to_string();
    let item = |action: TabAction, text: Text, enabled: bool| {
        MenuItem::with_id(
            app,
            action.menu_id(id),
            locale::text(lang, text),
            enabled,
            None::<&str>,
        )
        .map_err(failed)
    };
    let separator = || PredefinedMenuItem::separator(app).map_err(failed);
    let menu = Menu::with_items(
        app,
        &[
            &item(TabAction::Rename, Text::RenameTab, true)?,
            &separator()?,
            &item(TabAction::Put(Side::Left), Text::PutLeft, many)?,
            &item(TabAction::Put(Side::Right), Text::PutRight, many)?,
            &item(
                TabAction::Window,
                Text::OpenInNewWindow,
                closable && !profiles::hosts_one_profile(),
            )?,
            &separator()?,
            &item(TabAction::Close, Text::CloseProfile, closable)?,
            &item(TabAction::Delete, Text::DeleteProfile, removable)?,
        ],
    )
    .map_err(failed)?;
    window
        .popup_menu_at(&menu, LogicalPosition::new(x.max(0.0), y.max(0.0)))
        .map_err(failed)
}

fn in_background(
    app: &AppHandle,
    what: &'static str,
    work: impl FnOnce(&AppHandle) -> Result<(), String> + Send + 'static,
) {
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(error) = work(&app) {
            crate::logs::shell_warn(&format!("{what} failed: {error}"));
            let _ = app.emit_to(crate::window::STUDIO, FAILED_EVENT, error);
            let _ = app.emit_to(
                crate::window::STUDIO,
                super::profiles::CHANGED_EVENT,
                profiles::view(&app),
            );
        }
    });
}

pub fn on_menu(app: &AppHandle, menu_id: &str) {
    let Some((action, id)) = TabAction::parse(menu_id) else {
        return;
    };
    let Some(host) = profile_host::find(app, &id) else {
        return;
    };
    let root = host.paths.root().to_path_buf();
    match action {
        TabAction::Rename => {
            profiles::show(&host);
            profiles::ask_rename(app);
        }
        TabAction::Put(side) => {
            let Some(all) = profile_host::profiles(app) else {
                return;
            };
            let spare = all
                .focused_id()
                .filter(|focused| focused != &id)
                .or_else(|| all.ordered().into_iter().find(|other| other != &id));
            let panes = placed(&all.panes().shown, &id, side, spare.as_ref());
            profiles::split(app, &panes);
            profiles::show(&host);
            crate::shell_ui::panes_changed(app);
        }
        TabAction::Window => {
            in_background(app, "opening the profile in a new window", move |app| {
                close(app, &root)?;
                let default_root = profiles::default_root(app).ok_or("no home folder")?;
                profiles::spawn(&root, &default_root)
            })
        }
        TabAction::Close => in_background(app, "closing the profile", move |app| {
            close(app, &root).map(|_| ())
        }),
        TabAction::Delete => {
            let name = profiles::names_of(app, std::slice::from_ref(&root))
                .pop()
                .flatten()
                .unwrap_or_else(|| id.to_string());
            if let Err(error) = super::set_expanded(app, true) {
                crate::logs::shell_warn(&format!("the Studio panel could not open: {error}"));
            }
            let _ = app.emit_to(
                crate::window::STUDIO,
                DELETE_EVENT,
                json!({ "dir": root.display().to_string(), "name": name }),
            );
        }
    }
}

fn folder(dir: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(dir);
    if path.is_absolute() {
        Ok(path)
    } else {
        Err("dir must be an absolute folder".to_string())
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn studio_profiles_all(webview: Webview, app: AppHandle) -> Result<Value, String> {
    super::from_studio(&webview)?;
    blocking(move || Ok(listing(&app))).await
}

#[tauri::command]
pub async fn studio_profile_close(
    webview: Webview,
    app: AppHandle,
    dir: String,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    let root = folder(&dir)?;
    blocking(move || close(&app, &root)).await
}

#[tauri::command]
pub async fn studio_profile_delete(
    webview: Webview,
    app: AppHandle,
    dir: String,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    let root = folder(&dir)?;
    blocking(move || delete(&app, &root)).await
}

#[tauri::command]
pub async fn studio_profile_create(
    webview: Webview,
    app: AppHandle,
    stage: Option<String>,
    source: Option<String>,
    name: Option<String>,
    kind: Option<String>,
) -> Result<Value, String> {
    super::from_studio(&webview)?;
    blocking(move || {
        create(
            &app,
            stage.as_deref(),
            source.as_deref(),
            name.as_deref(),
            kind.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub fn studio_profile_show(webview: Webview, app: AppHandle, dir: String) -> Result<(), String> {
    super::from_studio(&webview)?;
    show(&app, &folder(&dir)?)
}

#[tauri::command]
pub fn studio_profile_menu(
    webview: Webview,
    app: AppHandle,
    id: String,
    x: f64,
    y: f64,
) -> Result<(), String> {
    super::from_studio(&webview)?;
    let id = ProfileId::parse(&id).ok_or("not a profile id")?;
    tab_menu(&app, &id, x, y)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(names: &[&str]) -> Vec<ProfileId> {
        names
            .iter()
            .map(|name| ProfileId::parse(name).expect("id"))
            .collect()
    }

    #[test]
    fn a_tab_menu_id_names_its_action_and_profile() {
        let id = ProfileId::parse("prod-2").expect("id");
        for (action, _) in TabAction::ALL {
            assert_eq!(
                TabAction::parse(&action.menu_id(&id)),
                Some((action, id.clone()))
            );
        }
        assert_eq!(
            TabAction::Put(Side::Right).menu_id(&id),
            "studio-tab-right:prod-2"
        );
        for other in [
            "studio-tab-rename",
            "studio-tab-nope:prod",
            "studio-tab-close:a b",
            "studio-profile:/x",
        ] {
            assert_eq!(TabAction::parse(other), None, "{other}");
        }
    }

    #[test]
    fn putting_a_tab_left_or_right_makes_a_split_or_swaps_it_in() {
        let [a, b, c, d] = <[ProfileId; 4]>::try_from(ids(&["a", "b", "c", "d"])).expect("4");
        assert_eq!(
            placed(std::slice::from_ref(&a), &b, Side::Left, None),
            vec![b.clone(), a.clone()]
        );
        assert_eq!(
            placed(std::slice::from_ref(&a), &b, Side::Right, None),
            vec![a.clone(), b.clone()]
        );
        assert_eq!(
            placed(std::slice::from_ref(&a), &a, Side::Right, Some(&c)),
            vec![c.clone(), a.clone()]
        );
        assert_eq!(
            placed(std::slice::from_ref(&a), &a, Side::Left, None),
            vec![a.clone()]
        );
        assert_eq!(
            placed(&[a.clone(), b.clone(), c.clone()], &d, Side::Right, None),
            vec![a.clone(), b.clone(), d.clone()]
        );
        assert_eq!(
            placed(&[a.clone(), b.clone(), c.clone()], &c, Side::Left, None),
            vec![c.clone(), b.clone(), a.clone()]
        );
        assert_eq!(
            placed(&[a.clone(), b.clone()], &a, Side::Left, None),
            vec![a, b]
        );
    }

    #[test]
    fn a_profile_status_says_where_it_runs() {
        assert_eq!(Status::of(true, true, false), Status::Shown);
        assert_eq!(Status::of(true, false, true), Status::Open);
        assert_eq!(Status::of(false, false, true), Status::Elsewhere);
        assert_eq!(Status::of(false, false, false), Status::Stopped);
        let names: Vec<&str> = [
            Status::Shown,
            Status::Open,
            Status::Elsewhere,
            Status::Stopped,
        ]
        .iter()
        .map(|status| status.name())
        .collect();
        assert_eq!(names, ["shown", "open", "elsewhere", "stopped"]);
    }

    #[test]
    fn only_a_numbered_profile_that_is_neither_default_nor_starting_is_deleted() {
        assert!(deletable(&Kind::Numbered(2), false, false));
        assert!(!deletable(&Kind::Numbered(2), true, false));
        assert!(!deletable(&Kind::Numbered(2), false, true));
        assert!(!deletable(&Kind::Default, false, false));
        assert!(!deletable(&Kind::Other("work".into()), false, false));
    }

    #[test]
    fn a_numbered_profile_of_the_other_stage_is_deleted_by_the_same_rule() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        for name in ["prod", "dev", "dev-2", "dev-3"] {
            std::fs::create_dir_all(base.join(name)).expect("mkdir");
        }
        let prod = base.join("prod");
        let kind = |name: &str| profiles::stage_kind(&prod, &base.join(name));
        let hub = |name: &str| is_hub_default(&prod, &base.join(name));
        assert!(deletable(&kind("dev-2"), hub("dev-2"), false));
        assert!(!deletable(&kind("dev-2"), hub("dev-2"), true));
        assert!(!deletable(&kind("dev"), hub("dev"), false));
        std::fs::write(
            base.join("dev").join(HUB_FILE),
            json!({ "default": base.join("dev-3") }).to_string(),
        )
        .expect("hub");
        assert!(hub("dev-3"));
        assert!(!deletable(&kind("dev-3"), hub("dev-3"), false));
        assert!(deletable(&kind("dev-2"), hub("dev-2"), false));
    }

    #[test]
    fn the_hub_default_is_read_from_hub_json_and_falls_back_to_the_stage_folder() {
        let home = tempfile::tempdir().expect("dir");
        let root = home.path().join("prod");
        std::fs::create_dir_all(&root).expect("mkdir");
        assert_eq!(hub_default(&root), root);
        let chosen = home.path().join("prod-2");
        std::fs::write(
            root.join(HUB_FILE),
            json!({ "default": chosen.display().to_string() }).to_string(),
        )
        .expect("write");
        assert_eq!(hub_default(&root), chosen);
        std::fs::write(root.join(HUB_FILE), r#"{"default":"prod-3"}"#).expect("write");
        assert_eq!(hub_default(&root), root);
        std::fs::write(root.join(HUB_FILE), "not json").expect("write");
        assert_eq!(hub_default(&root), root);
    }

    #[test]
    fn the_hub_file_name_matches_the_dou_command() {
        let folders = include_str!("../../../../cli/src/profile/folders.ts");
        assert!(folders.contains(&format!("export const HUB_FILE = '{HUB_FILE}';")));
    }

    #[test]
    fn a_new_profile_goes_to_the_folder_of_its_stage() {
        let home = Path::new("/h");
        let prod = home.join(".dou").join("prod");
        let dev = home.join(".dou").join("dev");
        assert_eq!(stage_root(home, "prod", None), Ok(prod.clone()));
        assert_eq!(stage_root(home, "prod", Some(" ")), Ok(prod.clone()));
        assert_eq!(stage_root(home, "prod", Some("prod")), Ok(prod.clone()));
        assert_eq!(stage_root(home, "prod", Some("dev")), Ok(dev.clone()));
        assert_eq!(stage_root(home, "dev", Some("prod")), Ok(prod));
        assert_eq!(stage_root(home, "dev", None), Ok(dev));
        assert!(stage_root(home, "prod", Some("staging")).is_err());
    }

    #[test]
    fn a_new_profile_source_is_a_deployed_web_or_a_loopback_address() {
        let prod = crate::window::PROD_WEB_URL;
        let dev = crate::window::DEV_WEB_URL;
        let baked = "http://localhost:4173";
        assert_eq!(new_source(None, prod), Ok(None));
        assert_eq!(new_source(Some("  "), prod), Ok(None));
        assert_eq!(new_source(Some("prod"), prod), Ok(None));
        assert_eq!(new_source(Some("prod"), &format!("{prod}/")), Ok(None));
        assert_eq!(new_source(Some("prod"), baked), Ok(Some(prod.to_string())));
        assert_eq!(new_source(Some("dev"), prod), Ok(Some(dev.to_string())));
        assert_eq!(
            new_source(Some(" http://localhost:5003 "), prod),
            Ok(Some("http://localhost:5003".to_string()))
        );
        assert_eq!(
            new_source(Some("http://127.0.0.1:4200"), dev),
            Ok(Some("http://127.0.0.1:4200".to_string()))
        );
        for refused in [
            "https://example.com",
            "/Users/me/dist",
            "staging",
            "localhost:5003",
        ] {
            assert!(new_source(Some(refused), prod).is_err(), "{refused}");
        }
    }

    #[test]
    fn an_account_keeps_only_what_the_list_shows() {
        let account = account_of(&json!({
            "signedIn": true,
            "guest": false,
            "userName": "Ping B",
            "cloudName": "Lab",
            "token": "secret",
        }));
        assert_eq!(
            account,
            json!({ "signedIn": true, "guest": false, "userName": "Ping B", "cloudName": "Lab" })
        );
        assert_eq!(
            account_of(&json!({})),
            json!({ "signedIn": false, "guest": false, "userName": null, "cloudName": null })
        );
    }
}
