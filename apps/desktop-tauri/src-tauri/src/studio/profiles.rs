use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::locale::{self, Lang, Text};
use crate::profile::Paths;

pub const ID_PREFIX: &str = "studio-profile:";
pub const NEW_ID: &str = "studio-profile-new";
pub const RENAME_ID: &str = "studio-profile-rename";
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

fn same(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(x), Ok(y)) if x == y)
}

pub fn list(default_root: &Path, current: &Path) -> Vec<Entry> {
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
    if !entries.iter().any(|entry| same(&entry.root, current)) {
        let name = current
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| current.display().to_string());
        entries.push(Entry {
            root: current.to_path_buf(),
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
    let hosted: Vec<PathBuf> = crate::profile_host::all(app)
        .iter()
        .map(|host| host.paths.root().to_path_buf())
        .collect();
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

fn default_root(app: &AppHandle) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    Some(crate::profile::default_root(
        &home,
        crate::bridge::build_stage(),
    ))
}

fn current_root(app: &AppHandle) -> Option<PathBuf> {
    crate::profile_host::selected(app).map(|host| host.paths.root().to_path_buf())
}

pub fn name_of(app: &AppHandle, root: &Path) -> Option<String> {
    let entry = list(&default_root(app)?, root)
        .into_iter()
        .find(|entry| same(&entry.root, root))?;
    Some(display_name(locale::current(app), &entry))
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
    let entries = list(&default_root, &current);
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
        let running = !checked && running(&entry.root);
        menu.append(&CheckMenuItem::with_id(
            app,
            id_for(&entry.root),
            item_label(lang, entry, checked, running),
            true,
            checked,
            None::<&str>,
        )?)?;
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

fn open(root: &Path, default_root: &Path) -> Result<(), String> {
    Paths::prepare(root).map_err(|e| format!("profile folder: {e}"))?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut command = std::process::Command::new(exe);
    command
        .args(launch_args(root, default_root))
        .env_remove(crate::RESTART_ENV);
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn rename(app: &AppHandle, name: &str) -> Result<Value, String> {
    let current = current_root(app).ok_or("no profile")?;
    save_name(&current, clean_name(name).as_deref()).map_err(|e| e.to_string())?;
    apply_title(app);
    let value = view(app);
    let _ = app.emit_to(crate::window::STUDIO, CHANGED_EVENT, value.clone());
    crate::logs::shell(&format!("renamed profile {}", current.display()));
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
    let (Some(default_root), Some(current)) = (default_root(app), current_root(app)) else {
        return;
    };
    let target = if id == NEW_ID {
        next_root(&default_root, &list(&default_root, &current))
    } else if let Some(path) = id.strip_prefix(ID_PREFIX) {
        PathBuf::from(path)
    } else {
        return;
    };
    if same(&target, &current) {
        if let Some(window) = crate::window::main_window(app) {
            let _ = window.set_focus();
        }
        return;
    }
    match open(&target, &default_root) {
        Ok(()) => crate::logs::shell(&format!("opened profile {}", target.display())),
        Err(error) => crate::logs::shell(&format!(
            "opening profile {} failed: {error}",
            target.display()
        )),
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
    fn labels_follow_the_language_and_menu_ids_carry_the_folder() {
        assert_eq!(label(Lang::En, &Kind::Numbered(3)), "Profile 3");
        assert_eq!(label(Lang::Ko, &Kind::Numbered(3)), "프로필 3");
        assert_eq!(label(Lang::En, &Kind::Default), "Default profile");
        let root = Path::new("/u/.dou/prod-2");
        assert_eq!(id_for(root).strip_prefix(ID_PREFIX), Some("/u/.dou/prod-2"));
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
