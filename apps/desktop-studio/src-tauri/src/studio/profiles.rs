use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::locale::{self, Lang, Text};
use std::sync::Arc;

use super::kind::ProfileKind;
use crate::profile::Paths;
use crate::profile_host::ProfileHost;

pub const ID_PREFIX: &str = "studio-profile:";
pub const NEW_ID: &str = "studio-profile-new";
pub const RENAME_ID: &str = "studio-profile-rename";
pub const WINDOW_PREFIX: &str = "studio-profile-window:";
pub const RENAME_EVENT: &str = "studio-profile-rename";
pub const CHANGED_EVENT: &str = "studio-profile";
const HEADER_ID: &str = "studio-profiles";
const NAME_FILE: &str = "profile.json";
const STAGE_FILE: &str = "stage";
const NAME_MAX: usize = 40;
const DOU_LIMIT: std::time::Duration = std::time::Duration::from_secs(20);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kind {
    Default,
    Numbered(u32),
    Other(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub root: PathBuf,
    pub kind: Kind,
}

pub fn kind_of(name: &str, stage_dir: &str) -> Option<Kind> {
    if name == stage_dir {
        return Some(Kind::Default);
    }
    let digits = name.strip_prefix(stage_dir)?.strip_prefix('-')?;
    if digits.is_empty() || digits.starts_with('0') || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    digits
        .parse::<u32>()
        .ok()
        .filter(|number| *number >= 2)
        .map(Kind::Numbered)
}

fn order(kind: &Kind) -> (u8, u32) {
    match kind {
        Kind::Default => (0, 0),
        Kind::Numbered(number) => (1, *number),
        Kind::Other(_) => (2, 0),
    }
}

pub fn same(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(x), Ok(y)) if x == y)
}

pub fn list(default_root: &Path, current: &Path) -> Vec<Entry> {
    list_with(default_root, &[current.to_path_buf()])
}

fn of_other_stage(root: &Path, stage_dir: &str) -> bool {
    std::fs::read_to_string(root.join(STAGE_FILE))
        .map(|text| {
            let recorded = text.trim();
            !recorded.is_empty() && recorded != stage_dir
        })
        .unwrap_or(false)
}

pub fn list_with(default_root: &Path, kept: &[PathBuf]) -> Vec<Entry> {
    let stage_dir = default_root
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut entries: Vec<Entry> = default_root
        .parent()
        .and_then(|parent| std::fs::read_dir(parent).ok())
        .into_iter()
        .flatten()
        .flatten()
        .filter(|item| item.path().is_dir())
        .filter(|item| !of_other_stage(&item.path(), &stage_dir))
        .filter_map(|item| {
            let kind = kind_of(&item.file_name().to_string_lossy(), &stage_dir)?;
            Some(Entry {
                root: item.path(),
                kind,
            })
        })
        .collect();
    if !entries.iter().any(|entry| entry.kind == Kind::Default) {
        entries.push(Entry {
            root: default_root.to_path_buf(),
            kind: Kind::Default,
        });
    }
    for root in kept {
        if entries.iter().any(|entry| same(&entry.root, root)) {
            continue;
        }
        let name = root
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| root.display().to_string());
        entries.push(Entry {
            root: root.clone(),
            kind: Kind::Other(name),
        });
    }
    entries.sort_by_key(|entry| order(&entry.kind));
    entries
}

pub fn other_stage_root(default_root: &Path) -> Option<PathBuf> {
    let other = match default_root.file_name()?.to_str()? {
        "prod" => "dev",
        "dev" => "prod",
        _ => return None,
    };
    Some(default_root.with_file_name(other))
}

pub fn list_all(default_root: &Path, kept: &[PathBuf]) -> Vec<Entry> {
    let mut entries = list_with(default_root, kept);
    let Some(other) = other_stage_root(default_root) else {
        return entries;
    };
    for entry in list_with(&other, &[]) {
        if !entry.root.is_dir() || entries.iter().any(|own| same(&own.root, &entry.root)) {
            continue;
        }
        let name = entry
            .root
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        entries.push(Entry {
            root: entry.root,
            kind: Kind::Other(name),
        });
    }
    entries
}

pub fn stage_kind(default_root: &Path, root: &Path) -> Kind {
    let stage_root = stage_root_for(default_root, root);
    list_with(&stage_root, &[root.to_path_buf()])
        .into_iter()
        .find(|entry| same(&entry.root, root))
        .map(|entry| entry.kind)
        .unwrap_or(Kind::Default)
}

pub fn stage_root_for(default_root: &Path, root: &Path) -> PathBuf {
    let build = if default_root.file_name().is_some_and(|name| name == "prod") {
        "prod"
    } else {
        "dev"
    };
    if crate::profile::stage_of(root, build) == build {
        return default_root.to_path_buf();
    }
    other_stage_root(default_root).unwrap_or_else(|| default_root.to_path_buf())
}

pub fn others(default_root: &Path, current: &Path) -> Vec<PathBuf> {
    list(default_root, current)
        .into_iter()
        .filter(|entry| !same(&entry.root, current))
        .map(|entry| entry.root)
        .collect()
}

pub fn other_roots(app: &AppHandle) -> Vec<PathBuf> {
    let hosted = hosted_roots(app);
    match (default_root(app), current_root(app)) {
        (Some(default_root), Some(current)) => others(&default_root, &current)
            .into_iter()
            .filter(|root| !hosted.iter().any(|own| same(own, root)))
            .collect(),
        _ => Vec::new(),
    }
}

fn stage_flag(default_root: &Path) -> Option<String> {
    (default_root.file_name().is_some_and(|name| name != "prod")).then(|| "--dev".to_string())
}

pub fn profile_command(default_root: &Path, tail: &[&str]) -> Vec<String> {
    stage_flag(default_root)
        .into_iter()
        .chain(std::iter::once("profile".to_string()))
        .chain(tail.iter().map(|arg| (*arg).to_string()))
        .chain(std::iter::once("--json".to_string()))
        .collect()
}

pub fn answer_of(stdout: &str) -> Result<Value, String> {
    let line = stdout
        .lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .ok_or("dou printed nothing")?;
    let value: Value =
        serde_json::from_str(line).map_err(|e| format!("dou printed {line:?}: {e}"))?;
    match value.get("error") {
        Some(error) => Err(error["message"]
            .as_str()
            .unwrap_or("dou profile failed")
            .to_string()),
        None => Ok(value),
    }
}

pub(super) fn dou_profile(default_root: &Path, tail: &[&str]) -> Result<Value, String> {
    let spec = crate::sidecar::beside_app(profile_command(default_root, tail))
        .ok_or("dou was not found beside DoU Studio")?;
    let done = crate::sidecar::run_once(&spec, DOU_LIMIT)?;
    answer_of(&done.stdout).map_err(|error| {
        let detail = done.stderr.trim();
        let error = if done.success || detail.is_empty() {
            error
        } else {
            format!("{error}; {detail}")
        };
        crate::logs::shell_warn(&format!("dou profile failed: {error}"));
        error
    })
}

pub fn create(default_root: &Path) -> Result<PathBuf, String> {
    create_named(default_root, None)
}

pub fn create_named(default_root: &Path, name: Option<&str>) -> Result<PathBuf, String> {
    create_kind(default_root, name, ProfileKind::DouWeb)
}

pub fn create_tail(name: Option<&str>, kind: ProfileKind) -> Vec<&str> {
    let mut tail = vec!["create"];
    if let Some(name) = name {
        tail.extend(["--name", name]);
    }
    if kind != ProfileKind::DouWeb {
        tail.extend(["--kind", kind.as_str()]);
    }
    tail
}

pub fn create_kind(
    default_root: &Path,
    name: Option<&str>,
    kind: ProfileKind,
) -> Result<PathBuf, String> {
    let answer = dou_profile(default_root, &create_tail(name, kind))?;
    let dir = answer["dir"]
        .as_str()
        .map(PathBuf::from)
        .ok_or_else(|| "dou profile create named no folder".to_string())?;
    if super::kind::read(&dir) != kind {
        if is_new_folder(&dir) {
            let _ = std::fs::remove_dir_all(&dir);
        }
        return Err(format!(
            "the dou beside DoU Studio did not record the {} kind; update dou",
            kind.as_str()
        ));
    }
    Ok(dir)
}

pub fn label(lang: Lang, kind: &Kind) -> String {
    match kind {
        Kind::Default => locale::text(lang, Text::DefaultProfile).to_string(),
        Kind::Numbered(number) => format!("{} {number}", locale::text(lang, Text::ProfileNumbered)),
        Kind::Other(name) => name.chars().take(60).collect(),
    }
}

pub fn clean_name(text: &str) -> Option<String> {
    let spaced: String = text
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| !c.is_control())
        .collect();
    let squeezed = spaced
        .split(' ')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let name = squeezed
        .chars()
        .take(NAME_MAX)
        .collect::<String>()
        .trim_end_matches(' ')
        .to_string();
    (!name.is_empty()).then_some(name)
}

pub fn custom_name(root: &Path) -> Option<String> {
    let text = std::fs::read_to_string(root.join(NAME_FILE)).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    clean_name(value["name"].as_str()?)
}

pub fn display_name(lang: Lang, entry: &Entry) -> String {
    custom_name(&entry.root).unwrap_or_else(|| label(lang, &entry.kind))
}

pub fn shows_name(entry: &Entry) -> bool {
    entry.kind != Kind::Default || custom_name(&entry.root).is_some()
}

pub fn window_title(lang: Lang, entry: &Entry) -> String {
    if shows_name(entry) {
        format!("DoU — {}", display_name(lang, entry))
    } else {
        "DoU".to_string()
    }
}

pub fn names_notifications(hosted: usize, entry: &Entry) -> bool {
    hosted > 1 || shows_name(entry)
}

pub fn notification_name(app: &AppHandle, root: &Path) -> Option<String> {
    let default_root = default_root(app)?;
    let entry = list_all(&default_root, &[root.to_path_buf()])
        .into_iter()
        .find(|entry| same(&entry.root, root))?;
    let hosted = crate::profile_host::all(app).len();
    names_notifications(hosted, &entry).then(|| display_name(locale::current(app), &entry))
}

#[cfg(unix)]
pub fn running(root: &Path) -> bool {
    std::os::unix::net::UnixStream::connect(Paths::new(root).shell_sock()).is_ok()
}

#[cfg(not(unix))]
pub fn running(root: &Path) -> bool {
    const ERROR_PIPE_BUSY: i32 = 231;
    let Ok(name) = std::fs::read_to_string(Paths::new(root).shell_pipe()) else {
        return false;
    };
    match std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(name.trim())
    {
        Ok(_) => true,
        Err(error) => error.raw_os_error() == Some(ERROR_PIPE_BUSY),
    }
}

pub fn item_label(lang: Lang, entry: &Entry, current: bool, running: bool) -> String {
    let name = display_name(lang, entry);
    if !current && running {
        format!("{name} · {}", locale::text(lang, Text::ProfileRunning))
    } else {
        name
    }
}

pub fn id_for(root: &Path) -> String {
    format!("{ID_PREFIX}{}", root.display())
}

pub fn window_id_for(root: &Path) -> String {
    format!("{WINDOW_PREFIX}{}", root.display())
}

fn hosted_roots(app: &AppHandle) -> Vec<PathBuf> {
    crate::profile_host::all(app)
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect()
}

pub fn shares_a_window(major: Option<u32>) -> bool {
    major.is_none_or(|major| major >= 14)
}

#[cfg(target_os = "macos")]
fn macos_major() -> Option<u32> {
    static MAJOR: std::sync::OnceLock<Option<u32>> = std::sync::OnceLock::new();
    *MAJOR.get_or_init(|| {
        let output = std::process::Command::new("sw_vers")
            .arg("-productVersion")
            .output()
            .ok()?;
        String::from_utf8_lossy(&output.stdout)
            .trim()
            .split('.')
            .next()?
            .parse()
            .ok()
    })
}

#[cfg(not(target_os = "macos"))]
fn macos_major() -> Option<u32> {
    None
}

pub fn hosts_one_profile() -> bool {
    !shares_a_window(macos_major())
}

pub(super) fn default_root(app: &AppHandle) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    Some(crate::profile::default_root(
        &home,
        crate::bridge::build_stage(),
    ))
}

fn current_root(app: &AppHandle) -> Option<PathBuf> {
    crate::profile_host::focused(app).map(|host| host.paths.root().to_path_buf())
}

pub fn names_of(app: &AppHandle, roots: &[PathBuf]) -> Vec<Option<String>> {
    let Some(default_root) = default_root(app) else {
        return vec![None; roots.len()];
    };
    let lang = locale::current(app);
    let entries = list_all(&default_root, roots);
    roots
        .iter()
        .map(|root| {
            entries
                .iter()
                .find(|entry| same(&entry.root, root))
                .map(|entry| display_name(lang, entry))
        })
        .collect()
}

fn current_entry(app: &AppHandle) -> Option<Entry> {
    let (default_root, current) = (default_root(app)?, current_root(app)?);
    list_all(&default_root, std::slice::from_ref(&current))
        .into_iter()
        .find(|entry| same(&entry.root, &current))
}

pub fn view(app: &AppHandle) -> Value {
    let lang = locale::current(app);
    match current_entry(app) {
        Some(entry) => {
            let kind = super::kind::read(&entry.root);
            json!({
                "name": display_name(lang, &entry),
                "custom": custom_name(&entry.root).is_some(),
                "shown": shows_name(&entry),
                "kind": kind.as_str(),
                "tabs": kind.tabs(),
            })
        }
        None => json!({
            "name": "",
            "custom": false,
            "shown": false,
            "kind": ProfileKind::DouWeb.as_str(),
            "tabs": ProfileKind::DouWeb.tabs(),
        }),
    }
}

pub fn apply_title(app: &AppHandle) {
    let lang = locale::current(app);
    if let (Some(entry), Some(window)) = (current_entry(app), crate::window::main_window(app)) {
        let _ = window.set_title(&window_title(lang, &entry));
    }
}

pub fn append(app: &AppHandle, menu: &Menu<Wry>) -> tauri::Result<()> {
    let (Some(default_root), Some(current)) = (default_root(app), current_root(app)) else {
        return Ok(());
    };
    let lang = locale::current(app);
    let hosted = hosted_roots(app);
    let entries = list_all(&default_root, &hosted);
    let here = entries
        .iter()
        .find(|entry| same(&entry.root, &current))
        .map(|entry| display_name(lang, entry))
        .unwrap_or_default();
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        HEADER_ID,
        format!("{}: {here}", locale::text(lang, Text::ThisWindowProfile)),
        false,
        None::<&str>,
    )?)?;
    for entry in &entries {
        let checked = same(&entry.root, &current);
        let elsewhere = !hosted.iter().any(|own| same(own, &entry.root));
        let running = elsewhere && running(&entry.root);
        menu.append(&CheckMenuItem::with_id(
            app,
            id_for(&entry.root),
            item_label(lang, entry, checked, running),
            true,
            checked,
            None::<&str>,
        )?)?;
    }
    let apart: Vec<&Entry> = entries
        .iter()
        .filter(|entry| !hosted.iter().any(|own| same(own, &entry.root)))
        .collect();
    if !hosts_one_profile() && !apart.is_empty() {
        let window = Submenu::new(app, locale::text(lang, Text::OpenInNewWindow), true)?;
        for entry in apart {
            window.append(&MenuItem::with_id(
                app,
                window_id_for(&entry.root),
                item_label(lang, entry, false, running(&entry.root)),
                true,
                None::<&str>,
            )?)?;
        }
        menu.append(&window)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        RENAME_ID,
        locale::text(lang, Text::RenameProfile),
        true,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(
        app,
        NEW_ID,
        locale::text(lang, Text::NewProfile),
        true,
        None::<&str>,
    )?)?;
    Ok(())
}

pub fn launch_args(root: &Path, default_root: &Path) -> Vec<std::ffi::OsString> {
    if same(root, default_root) {
        Vec::new()
    } else {
        vec!["--profile".into(), root.as_os_str().to_owned()]
    }
}

pub(super) fn spawn(root: &Path, default_root: &Path) -> Result<(), String> {
    Paths::prepare(root).map_err(|e| format!("profile folder: {e}"))?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut command = std::process::Command::new(exe);
    command
        .args(launch_args(root, default_root))
        .env_remove(crate::RESTART_ENV)
        .env(crate::OWN_PROCESS_ENV, "1");
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn show(host: &Arc<ProfileHost>) {
    present(host.app(), |all| all.show(&host.id));
}

pub fn split(app: &AppHandle, ids: &[crate::profile_host::ProfileId]) {
    present(app, |all| all.split(ids));
}

pub fn arrange(
    app: &AppHandle,
    ids: &[crate::profile_host::ProfileId],
    arrangement: Option<super::panel::Arrangement>,
) {
    present(app, |all| all.arrange(ids, arrangement));
}

pub(super) fn present(
    app: &AppHandle,
    change: impl FnOnce(&crate::profile_host::Profiles) -> bool,
) {
    let Some(all) = crate::profile_host::profiles(app) else {
        return;
    };
    let before = all.panes();
    if !change(&all) {
        return;
    }
    let after = all.panes();
    super::switcher::shown(app);
    if let Some(window) = crate::window::main_window(app) {
        if let Err(error) = crate::window::recreate_main(app) {
            crate::logs::shell_warn(&format!(
                "a profile's DoU view could not be added again: {error}"
            ));
        }
        super::panel::apply(&window);
    }
    for (label, view) in app.webview_windows() {
        match crate::profile_host::ViewAddress::parse(&label) {
            Some(address)
                if after.is_shown(&address.profile) && !before.is_shown(&address.profile) =>
            {
                let _ = view.show();
            }
            Some(address)
                if before.is_shown(&address.profile) && !after.is_shown(&address.profile) =>
            {
                let _ = view.hide();
            }
            _ => {}
        }
    }
    let Some(host) = crate::profile_host::focused(app) else {
        return;
    };
    if let Some(view) = crate::handlers::stage_view(&host).or_else(|| host.main_webview()) {
        let _ = view.set_focus();
    }
    if before.focused == after.focused {
        return;
    }
    let _ = app.emit_to(
        crate::window::STUDIO,
        super::CHANGED_EVENT,
        super::view(&host),
    );
    apply_title(app);
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, view(app));
    host.log("this profile now has the focus in the window");
}

pub fn host_for(app: &AppHandle, root: &Path) -> Result<Arc<ProfileHost>, String> {
    if let Some(host) = crate::profile_host::all(app)
        .into_iter()
        .find(|host| same(host.paths.root(), root))
    {
        return Ok(host);
    }
    if hosts_one_profile() {
        return Err("this macOS shows one profile per window".to_string());
    }
    if running(root) {
        return Err(format!(
            "{} runs in another process; quit it there first",
            root.display()
        ));
    }
    let default_root = default_root(app).ok_or("no home folder")?;
    let opening = crate::profile_open::Opening {
        custom: !same(root, &default_root),
        root: root.to_path_buf(),
        ..Default::default()
    };
    match ProfileHost::open(app, opening) {
        Ok(host) => {
            crate::logs::shell(&format!("opened profile {} here", root.display()));
            Ok(host)
        }
        Err(crate::profile_open::OpenError::Hosted(host)) => Ok(host),
        Err(error) => Err(error.to_string()),
    }
}

pub fn rename(app: &AppHandle, dir: Option<PathBuf>, name: &str) -> Result<Value, String> {
    let target = dir.or_else(|| current_root(app)).ok_or("no profile")?;
    let default_root = default_root(app).ok_or("no home folder")?;
    let folder = target.display().to_string();
    dou_profile(
        &stage_root_for(&default_root, &target),
        &["rename", &folder, "--name", name],
    )?;
    apply_title(app);
    let value = view(app);
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, value.clone());
    super::switcher::emit(app);
    crate::logs::shell(&format!("renamed profile {}", target.display()));
    Ok(value)
}

pub fn focus_studio(app: &AppHandle) {
    if let Some(view) = app.get_webview(crate::window::STUDIO) {
        let _ = view.set_focus();
    }
}

pub fn ask_rename(app: &AppHandle) {
    focus_studio(app);
    let _ = app.emit_to(crate::window::STUDIO, RENAME_EVENT, ());
}

pub fn on_menu(app: &AppHandle, id: &str) {
    if id == RENAME_ID {
        if let Some(window) = crate::window::main_window(app) {
            let _ = window.set_focus();
        }
        ask_rename(app);
        return;
    }
    let Some(default_root) = default_root(app) else {
        return;
    };
    if let Some(path) = id.strip_prefix(WINDOW_PREFIX) {
        let target = PathBuf::from(path);
        report(spawn(&target, &default_root), &target, "in a new window");
        return;
    }
    if id == NEW_ID {
        let app = app.clone();
        std::thread::spawn(move || match create(&default_root) {
            Ok(target) => {
                let opener = app.clone();
                let _ = app.run_on_main_thread(move || {
                    open_chosen(&opener, target.clone(), &default_root);
                    let opened = crate::profile_host::all(&opener)
                        .into_iter()
                        .any(|host| same(host.paths.root(), &target));
                    if opened {
                        ask_rename(&opener);
                    }
                });
            }
            Err(error) => crate::logs::shell(&format!("creating a profile failed: {error}")),
        });
        return;
    }
    let Some(path) = id.strip_prefix(ID_PREFIX) else {
        return;
    };
    open_chosen(app, PathBuf::from(path), &default_root);
}

const NEW_FOLDER_FILES: [&str; 2] = [STAGE_FILE, NAME_FILE];

pub fn is_new_folder(root: &Path) -> bool {
    std::fs::read_dir(root).is_ok_and(|items| {
        items.flatten().all(|item| {
            NEW_FOLDER_FILES.contains(&item.file_name().to_string_lossy().as_ref())
                && item.path().is_file()
        })
    })
}

pub fn open_new_with_source(
    app: &AppHandle,
    root: &Path,
    source: &str,
) -> Result<Arc<ProfileHost>, String> {
    if hosts_one_profile() {
        return Err("this macOS shows one profile per window".to_string());
    }
    let default_root = default_root(app).ok_or("no home folder")?;
    let opening = crate::profile_open::Opening {
        custom: !same(root, &default_root),
        root: root.to_path_buf(),
        app: Some(source.to_string()),
        ..Default::default()
    };
    let host = ProfileHost::open(app, opening).map_err(|error| error.to_string())?;
    crate::shell_ui::show_profile(&host);
    crate::logs::shell(&format!(
        "opened new profile {} here on its own source",
        root.display()
    ));
    Ok(host)
}

pub(super) fn open_chosen(app: &AppHandle, target: PathBuf, default_root: &Path) {
    let hosted = crate::profile_host::all(app)
        .into_iter()
        .find(|host| same(host.paths.root(), &target));
    match choose(hosted.is_some(), running(&target), hosts_one_profile()) {
        Choice::Show => {
            if let Some(host) = hosted {
                crate::shell_ui::show_profile(&host);
            }
            return;
        }
        Choice::Elsewhere => {
            bring_forward(target);
            return;
        }
        Choice::Replace => {
            replace(app, &target, default_root);
            return;
        }
        Choice::OpenHere => {}
    }
    let opening = crate::profile_open::Opening {
        custom: !same(&target, default_root),
        root: target.clone(),
        ..Default::default()
    };
    match ProfileHost::open(app, opening) {
        Ok(host) => {
            crate::shell_ui::show_profile(&host);
            crate::logs::shell(&format!("opened profile {} here", target.display()));
        }
        Err(crate::profile_open::OpenError::Held(_)) => bring_forward(target),
        Err(crate::profile_open::OpenError::Hosted(host)) => crate::shell_ui::show_profile(&host),
        Err(error) => report(Err(error.to_string()), &target, "here"),
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Choice {
    Show,
    Elsewhere,
    Replace,
    OpenHere,
}

pub fn choose(hosted: bool, running_elsewhere: bool, one_per_window: bool) -> Choice {
    if hosted {
        Choice::Show
    } else if running_elsewhere {
        Choice::Elsewhere
    } else if one_per_window {
        Choice::Replace
    } else {
        Choice::OpenHere
    }
}

fn report(outcome: Result<(), String>, target: &Path, place: &str) {
    match outcome {
        Ok(()) => crate::logs::shell(&format!("opened profile {} {place}", target.display())),
        Err(error) => crate::logs::shell(&format!(
            "opening profile {} {place} failed: {error}",
            target.display()
        )),
    }
}

fn bring_forward(target: PathBuf) {
    std::thread::spawn(move || {
        let outcome = crate::shell_client::call_until(
            &Paths::new(&target),
            "second_instance",
            json!({ "argv": [] }),
            std::time::Instant::now() + std::time::Duration::from_secs(10),
        )
        .map(|_| ());
        report(outcome, &target, "in the process that holds it");
    });
}

fn replace(app: &AppHandle, target: &Path, default_root: &Path) {
    match spawn(target, default_root) {
        Ok(()) => {
            crate::logs::shell(&format!(
                "this macOS hosts one profile per window; {} replaces this one",
                target.display()
            ));
            app.exit(0);
        }
        Err(error) => report(Err(error), target, "in place of this one"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("../../../../cli/src/profile/profile-folders.json");

    fn save_name(root: &Path, name: Option<&str>) {
        let file = root.join(NAME_FILE);
        match name {
            Some(name) => std::fs::write(file, json!({ "name": name }).to_string()).expect("save"),
            None => {
                let _ = std::fs::remove_file(file);
            }
        }
    }

    #[test]
    fn the_folder_rules_match_the_dou_command() {
        let fixture: Value = serde_json::from_str(FIXTURE).expect("fixture");
        for case in fixture["folders"].as_array().expect("folders") {
            let (stage, name) = (
                case["stage"].as_str().expect("stage"),
                case["name"].as_str().expect("name"),
            );
            let number = kind_of(name, stage).map(|kind| match kind {
                Kind::Default => 1,
                Kind::Numbered(number) => u64::from(number),
                Kind::Other(_) => 0,
            });
            assert_eq!(number, case["number"].as_u64(), "{stage} {name}");
        }
        for case in fixture["next"].as_array().expect("next") {
            let home = tempfile::tempdir().expect("dir");
            let base = home.path().join(".dou");
            std::fs::create_dir_all(&base).expect("mkdir");
            for entry in case["existing"].as_array().expect("existing") {
                let path = base.join(entry["name"].as_str().expect("name"));
                if entry["file"].as_bool() == Some(true) {
                    std::fs::write(&path, b"file").expect("file");
                    continue;
                }
                std::fs::create_dir(&path).expect("mkdir");
                if let Some(stage) = entry["stage"].as_str() {
                    std::fs::write(path.join(STAGE_FILE), format!("{stage}\n")).expect("stage");
                }
            }
            let stage = case["stage"].as_str().expect("stage");
            let listed: Vec<String> = list_with(&base.join(stage), &[])
                .into_iter()
                .filter(|entry| entry.root.is_dir())
                .map(|entry| {
                    entry
                        .root
                        .file_name()
                        .expect("name")
                        .to_string_lossy()
                        .into_owned()
                })
                .collect();
            let expected: Vec<String> = case["listed"]
                .as_array()
                .expect("listed")
                .iter()
                .map(|name| name.as_str().expect("name").to_string())
                .collect();
            assert_eq!(listed, expected, "{case}");
        }
        for case in fixture["names"].as_array().expect("names") {
            let raw = case["raw"].as_str().expect("raw");
            assert_eq!(
                clean_name(raw).as_deref(),
                case["clean"].as_str(),
                "{raw:?}"
            );
        }
    }

    #[test]
    fn studio_asks_dou_for_profile_writes_and_reads_its_json_answer() {
        assert_eq!(
            profile_command(Path::new("/u/.dou/dev"), &["create"]),
            vec!["--dev", "profile", "create", "--json"]
        );
        assert_eq!(
            profile_command(
                Path::new("/u/.dou/prod"),
                &["rename", "/u/.dou/prod-2", "--name", "--Work"]
            ),
            vec![
                "profile",
                "rename",
                "/u/.dou/prod-2",
                "--name",
                "--Work",
                "--json"
            ]
        );
        assert_eq!(
            profile_command(
                Path::new("/u/.dou/prod"),
                &create_tail(Some("Pay"), ProfileKind::MiniApp)
            ),
            vec![
                "profile", "create", "--name", "Pay", "--kind", "mini-app", "--json"
            ]
        );
        assert_eq!(
            create_tail(None, ProfileKind::DouWeb),
            vec!["create"],
            "a DoU web profile is made as before"
        );
        assert_eq!(
            answer_of("noise\n{\"dir\":\"/u/.dou/dev-3\"}\n\n").expect("ok")["dir"],
            "/u/.dou/dev-3"
        );
        assert_eq!(
            answer_of("{\"error\":{\"code\":\"unknown_profile\",\"message\":\"No profile\"}}"),
            Err("No profile".to_string())
        );
        assert!(answer_of("").is_err());
        assert!(answer_of("usage").is_err());
    }

    #[test]
    fn only_the_stage_folder_and_its_numbered_siblings_are_profiles() {
        assert_eq!(kind_of("prod", "prod"), Some(Kind::Default));
        assert_eq!(kind_of("prod-2", "prod"), Some(Kind::Numbered(2)));
        assert_eq!(kind_of("prod-12", "prod"), Some(Kind::Numbered(12)));
        for name in [
            "prod-1", "prod-02", "prod-", "prod-x", "prodx", "dev", "dev-2", "prod-2a",
        ] {
            assert_eq!(kind_of(name, "prod"), None, "{name}");
        }
    }

    #[test]
    fn the_list_puts_the_default_first_and_adds_a_profile_from_elsewhere() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        for name in ["prod", "prod-3", "prod-2", "dev-2", "notes"] {
            std::fs::create_dir_all(base.join(name)).expect("mkdir");
        }
        std::fs::write(base.join("prod-4"), b"file").expect("file");
        let elsewhere = home.path().join("work");
        std::fs::create_dir_all(&elsewhere).expect("mkdir");
        let entries = list(&base.join("prod"), &elsewhere);
        let kinds: Vec<Kind> = entries.iter().map(|entry| entry.kind.clone()).collect();
        assert_eq!(
            kinds,
            vec![
                Kind::Default,
                Kind::Numbered(2),
                Kind::Numbered(3),
                Kind::Other("work".into())
            ]
        );
    }

    #[test]
    fn the_other_profiles_are_the_stage_siblings_without_the_running_one() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        for name in ["prod", "prod-2", "prod-3", "dev"] {
            std::fs::create_dir_all(base.join(name)).expect("mkdir");
        }
        assert_eq!(
            others(&base.join("prod"), &base.join("prod-2")),
            vec![base.join("prod"), base.join("prod-3")]
        );
        assert_eq!(
            others(&base.join("prod"), &base.join("prod")),
            vec![base.join("prod-2"), base.join("prod-3")]
        );
        let elsewhere = home.path().join("work");
        std::fs::create_dir_all(&elsewhere).expect("mkdir");
        assert_eq!(others(&base.join("prod"), &elsewhere).len(), 3);
    }

    #[test]
    fn a_missing_default_is_still_listed() {
        let home = tempfile::tempdir().expect("dir");
        let default_root = home.path().join(".dou").join("dev");
        let entries = list(&default_root, &default_root);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].kind, Kind::Default);
    }

    #[test]
    fn a_saved_name_replaces_the_label_and_clearing_it_brings_the_label_back() {
        let home = tempfile::tempdir().expect("dir");
        let root = home.path().join("prod-2");
        std::fs::create_dir_all(&root).expect("mkdir");
        let entry = Entry {
            root: root.clone(),
            kind: Kind::Numbered(2),
        };
        assert_eq!(display_name(Lang::En, &entry), "Profile 2");
        save_name(&root, Some("Ping B"));
        assert_eq!(display_name(Lang::En, &entry), "Ping B");
        assert_eq!(window_title(Lang::En, &entry), "DoU — Ping B");
        save_name(&root, None);
        assert_eq!(display_name(Lang::Ko, &entry), "프로필 2");
    }

    #[test]
    fn names_are_trimmed_squeezed_and_capped() {
        assert_eq!(clean_name("  a \n\t b  "), Some("a b".into()));
        assert_eq!(clean_name(" \u{7} "), None);
        assert_eq!(
            clean_name(&"x".repeat(80)).map(|n| n.chars().count()),
            Some(40)
        );
    }

    #[test]
    fn the_default_profile_shows_no_name_until_it_is_given_one() {
        let home = tempfile::tempdir().expect("dir");
        let root = home.path().join("prod");
        std::fs::create_dir_all(&root).expect("mkdir");
        let entry = Entry {
            root: root.clone(),
            kind: Kind::Default,
        };
        assert!(!shows_name(&entry));
        assert_eq!(window_title(Lang::Ko, &entry), "DoU");
        save_name(&root, Some("업무"));
        assert!(shows_name(&entry));
        assert_eq!(window_title(Lang::Ko, &entry), "DoU — 업무");
    }

    #[test]
    fn a_notification_names_its_profile_unless_it_is_the_only_unnamed_default_one() {
        let home = tempfile::tempdir().expect("dir");
        let root = home.path().join("prod");
        std::fs::create_dir_all(&root).expect("mkdir");
        let default = Entry {
            root: root.clone(),
            kind: Kind::Default,
        };
        let numbered = Entry {
            root: home.path().join("prod-7"),
            kind: Kind::Numbered(7),
        };
        assert!(!names_notifications(1, &default));
        assert!(names_notifications(2, &default));
        assert!(names_notifications(1, &numbered));
        save_name(&root, Some("업무"));
        assert!(names_notifications(1, &default));
    }

    #[test]
    fn only_another_running_profile_is_marked_and_a_folder_without_a_shell_is_not_running() {
        let home = tempfile::tempdir().expect("dir");
        let entry = Entry {
            root: home.path().to_path_buf(),
            kind: Kind::Numbered(2),
        };
        assert!(!running(home.path()));
        assert_eq!(
            item_label(Lang::En, &entry, false, true),
            "Profile 2 · running"
        );
        assert_eq!(item_label(Lang::En, &entry, true, true), "Profile 2");
        assert_eq!(item_label(Lang::Ko, &entry, false, false), "프로필 2");
    }

    #[test]
    fn a_chosen_profile_is_shown_brought_forward_replaced_or_opened_here() {
        assert_eq!(choose(true, true, true), Choice::Show);
        assert_eq!(choose(true, false, false), Choice::Show);
        assert_eq!(choose(false, true, true), Choice::Elsewhere);
        assert_eq!(choose(false, true, false), Choice::Elsewhere);
        assert_eq!(choose(false, false, true), Choice::Replace);
        assert_eq!(choose(false, false, false), Choice::OpenHere);
    }

    #[test]
    fn only_a_folder_with_no_more_than_its_stage_and_name_is_new() {
        let home = tempfile::tempdir().expect("dir");
        let root = home.path().join("dev-2");
        assert!(!is_new_folder(&root));
        std::fs::create_dir_all(&root).expect("mkdir");
        assert!(is_new_folder(&root));
        std::fs::write(root.join(STAGE_FILE), "dev\n").expect("stage");
        save_name(&root, Some("local"));
        assert!(is_new_folder(&root));
        std::fs::create_dir_all(root.join("node")).expect("node");
        assert!(!is_new_folder(&root));
        std::fs::remove_dir(root.join("node")).expect("rm");
        std::fs::write(root.join("app.json"), "{}").expect("app");
        assert!(!is_new_folder(&root));
    }

    #[test]
    fn the_other_stage_folders_are_listed_after_this_stage_by_folder_name() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        for name in ["prod", "prod-2", "dev", "dev-3", "dev-x"] {
            std::fs::create_dir_all(base.join(name)).expect("mkdir");
        }
        std::fs::write(base.join("prod-2").join(STAGE_FILE), "dev\n").expect("stage");
        let names = |entries: Vec<Entry>| -> Vec<(String, Kind)> {
            entries
                .into_iter()
                .map(|entry| {
                    let name = entry
                        .root
                        .file_name()
                        .unwrap()
                        .to_string_lossy()
                        .into_owned();
                    (name, entry.kind)
                })
                .collect()
        };
        assert_eq!(
            names(list_all(&base.join("prod"), &[])),
            vec![
                ("prod".to_string(), Kind::Default),
                ("dev".to_string(), Kind::Other("dev".to_string())),
                ("dev-3".to_string(), Kind::Other("dev-3".to_string())),
            ]
        );
        std::fs::remove_dir(base.join("dev")).expect("rmdir");
        assert_eq!(
            names(list_all(&base.join("prod"), &[])),
            vec![
                ("prod".to_string(), Kind::Default),
                ("dev-3".to_string(), Kind::Other("dev-3".to_string())),
            ]
        );
        assert_eq!(other_stage_root(&base.join("verify")), None);
    }

    #[test]
    fn a_profile_of_the_other_stage_is_numbered_in_its_stage_and_run_with_its_flag() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        for name in ["prod", "prod-2", "dev", "dev-2"] {
            std::fs::create_dir_all(base.join(name)).expect("mkdir");
        }
        std::fs::write(base.join("dev-2").join(STAGE_FILE), "dev\n").expect("stage");
        let prod = base.join("prod");
        assert_eq!(stage_kind(&prod, &base.join("dev-2")), Kind::Numbered(2));
        assert_eq!(stage_kind(&prod, &base.join("dev")), Kind::Default);
        assert_eq!(stage_kind(&prod, &base.join("prod-2")), Kind::Numbered(2));
        assert_eq!(stage_root_for(&prod, &base.join("dev-2")), base.join("dev"));
        assert_eq!(stage_root_for(&prod, &base.join("prod-2")), prod);
        assert_eq!(
            stage_root_for(&base.join("dev"), &base.join("prod-2")),
            prod
        );
        let folder = base.join("dev-2").display().to_string();
        assert_eq!(
            profile_command(
                &stage_root_for(&prod, &base.join("dev-2")),
                &["delete", &folder]
            ),
            vec!["--dev", "profile", "delete", folder.as_str(), "--json"]
        );
        let prod_folder = base.join("prod-2").display().to_string();
        assert_eq!(
            profile_command(
                &stage_root_for(&prod, &base.join("prod-2")),
                &["delete", &prod_folder]
            ),
            vec!["profile", "delete", prod_folder.as_str(), "--json"]
        );
    }

    #[test]
    fn every_hosted_folder_outside_the_stage_stays_listed() {
        let home = tempfile::tempdir().expect("dir");
        let base = home.path().join(".dou");
        std::fs::create_dir_all(base.join("dev")).expect("mkdir");
        let (x, y) = (home.path().join("x"), home.path().join("y"));
        let entries = list_with(&base.join("dev"), &[x.clone(), y.clone(), base.join("dev")]);
        let roots: Vec<PathBuf> = entries.into_iter().map(|entry| entry.root).collect();
        assert_eq!(roots, vec![base.join("dev"), x, y]);
    }

    #[test]
    fn macos_before_14_hosts_one_profile_and_everything_else_shares_the_window() {
        assert!(shares_a_window(None));
        assert!(shares_a_window(Some(14)));
        assert!(shares_a_window(Some(26)));
        assert!(!shares_a_window(Some(13)));
        assert!(!shares_a_window(Some(12)));
    }

    #[test]
    fn labels_follow_the_language_and_menu_ids_carry_the_folder() {
        assert_eq!(label(Lang::En, &Kind::Numbered(3)), "Profile 3");
        assert_eq!(label(Lang::Ko, &Kind::Numbered(3)), "프로필 3");
        assert_eq!(label(Lang::En, &Kind::Default), "Default profile");
        let root = Path::new("/u/.dou/prod-2");
        assert_eq!(id_for(root).strip_prefix(ID_PREFIX), Some("/u/.dou/prod-2"));
        assert_eq!(
            window_id_for(root).strip_prefix(WINDOW_PREFIX),
            Some("/u/.dou/prod-2")
        );
        assert!(launch_args(Path::new("/u/.dou/prod"), Path::new("/u/.dou/prod")).is_empty());
        assert_eq!(
            launch_args(root, Path::new("/u/.dou/prod")),
            vec![
                std::ffi::OsString::from("--profile"),
                root.as_os_str().to_owned()
            ]
        );
    }
}
