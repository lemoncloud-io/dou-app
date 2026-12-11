use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::locale::{self, Lang, Text};
use std::sync::Arc;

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
const NAME_MAX: usize = 40;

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

pub fn next_root(default_root: &Path, entries: &[Entry]) -> PathBuf {
    let stage_dir = default_root
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut next = entries
        .iter()
        .filter_map(|entry| match entry.kind {
            Kind::Numbered(number) => Some(number),
            _ => None,
        })
        .max()
        .map_or(2, |number| number + 1);
    loop {
        let candidate = default_root.with_file_name(format!("{stage_dir}-{next}"));
        if candidate.symlink_metadata().is_err() {
            return candidate;
        }
        next += 1;
    }
}

pub fn label(lang: Lang, kind: &Kind) -> String {
    match kind {
        Kind::Default => locale::text(lang, Text::DefaultProfile).to_string(),
        Kind::Numbered(number) => format!("{} {number}", locale::text(lang, Text::ProfileNumbered)),
        Kind::Other(name) => name.chars().take(60).collect(),
    }
}

pub fn clean_name(text: &str) -> Option<String> {
    let name: String = text
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(NAME_MAX)
        .collect();
    (!name.is_empty()).then_some(name)
}

pub fn custom_name(root: &Path) -> Option<String> {
    let text = std::fs::read_to_string(root.join(NAME_FILE)).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    clean_name(value["name"].as_str()?)
}

pub fn save_name(root: &Path, name: Option<&str>) -> std::io::Result<()> {
    let file = root.join(NAME_FILE);
    match name {
        Some(name) => std::fs::write(file, json!({ "name": name }).to_string()),
        None => match std::fs::remove_file(file) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        },
    }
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

fn default_root(app: &AppHandle) -> Option<PathBuf> {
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
    let entries = list_with(&default_root, roots);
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
    list(&default_root, &current)
        .into_iter()
        .find(|entry| same(&entry.root, &current))
}

pub fn view(app: &AppHandle) -> Value {
    let lang = locale::current(app);
    match current_entry(app) {
        Some(entry) => json!({
            "name": display_name(lang, &entry),
            "custom": custom_name(&entry.root).is_some(),
            "shown": shows_name(&entry),
        }),
        None => json!({ "name": "", "custom": false, "shown": false }),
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
    let entries = list_with(&default_root, &hosted);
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

fn spawn(root: &Path, default_root: &Path) -> Result<(), String> {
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

fn present(app: &AppHandle, change: impl FnOnce(&crate::profile_host::Profiles) -> bool) {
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
    if let Some(view) = host.main_webview() {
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

pub fn rename(app: &AppHandle, name: &str) -> Result<Value, String> {
    let current = current_root(app).ok_or("no profile")?;
    save_name(&current, clean_name(name).as_deref()).map_err(|e| e.to_string())?;
    apply_title(app);
    let value = view(app);
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, value.clone());
    if let Some(host) = crate::profile_host::focused(app) {
        host.log(&format!("renamed profile {}", current.display()));
    }
    Ok(value)
}

pub fn on_menu(app: &AppHandle, id: &str) {
    if id == RENAME_ID {
        if let Some(window) = crate::window::main_window(app) {
            let _ = window.set_focus();
        }
        let _ = app.emit_to(crate::window::STUDIO, RENAME_EVENT, ());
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
    let target = if id == NEW_ID {
        next_root(&default_root, &list_with(&default_root, &hosted_roots(app)))
    } else if let Some(path) = id.strip_prefix(ID_PREFIX) {
        PathBuf::from(path)
    } else {
        return;
    };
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
            replace(app, &target, &default_root);
            return;
        }
        Choice::OpenHere => {}
    }
    let opening = crate::profile_open::Opening {
        custom: !same(&target, &default_root),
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
        assert_eq!(next_root(&base.join("prod"), &entries), base.join("prod-5"));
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
    fn a_missing_default_is_still_listed_and_the_first_new_one_is_two() {
        let home = tempfile::tempdir().expect("dir");
        let default_root = home.path().join(".dou").join("dev");
        let entries = list(&default_root, &default_root);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].kind, Kind::Default);
        assert_eq!(
            next_root(&default_root, &entries),
            home.path().join(".dou").join("dev-2")
        );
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
        save_name(&root, Some("Ping B")).expect("save");
        assert_eq!(display_name(Lang::En, &entry), "Ping B");
        assert_eq!(window_title(Lang::En, &entry), "DoU — Ping B");
        save_name(&root, None).expect("clear");
        save_name(&root, None).expect("clear twice");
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
        save_name(&root, Some("업무")).expect("save");
        assert!(shows_name(&entry));
        assert_eq!(window_title(Lang::Ko, &entry), "DoU — 업무");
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
