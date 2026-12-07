use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

use crate::agent::Agent;
use crate::logs;
use crate::profile::Paths;

const FILE: &str = "login-item.json";
const SIGN_IN_TICK: Duration = Duration::from_secs(10);

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    #[serde(default)]
    pub decided: bool,
}

pub struct LoginItem {
    file: PathBuf,
    profile: Option<PathBuf>,
}

impl LoginItem {
    pub fn new(paths: &Paths, profile: Option<PathBuf>) -> Self {
        Self {
            file: paths.root().join(FILE),
            profile,
        }
    }

    pub fn choice(&self) -> Choice {
        std::fs::read(&self.file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn decide(&self) {
        let text = serde_json::to_vec(&Choice { decided: true }).unwrap_or_default();
        if let Err(error) = std::fs::write(&self.file, text) {
            logs::shell(&format!("{FILE} could not be written: {error}"));
        }
    }
}

pub fn stable_profile(dir: &Path) -> PathBuf {
    let absolute = std::path::absolute(dir).unwrap_or_else(|_| dir.to_path_buf());
    if cfg!(windows) {
        return absolute;
    }
    if let Ok(found) = dir.canonicalize() {
        return found;
    }
    match (absolute.parent(), absolute.file_name()) {
        (Some(parent), Some(name)) => parent
            .canonicalize()
            .map(|parent| parent.join(name))
            .unwrap_or(absolute),
        _ => absolute,
    }
}

pub fn label(identifier: &str, profile: Option<&Path>) -> String {
    let identifier = if cfg!(debug_assertions) {
        format!("{identifier}.debug")
    } else {
        identifier.to_string()
    };
    match profile {
        None => identifier,
        Some(dir) => {
            let key =
                uuid::Uuid::new_v5(&uuid::Uuid::NAMESPACE_URL, dir.to_string_lossy().as_bytes());
            format!("{identifier}.{}", &key.simple().to_string()[..8])
        }
    }
}

pub fn launch_args(profile: Option<&Path>) -> Vec<String> {
    match profile {
        None => Vec::new(),
        Some(dir) => {
            let dir = std::path::absolute(dir)
                .unwrap_or_else(|_| dir.to_path_buf())
                .to_string_lossy()
                .into_owned();
            let dir = if cfg!(windows) {
                format!("\"{dir}\"")
            } else {
                dir
            };
            vec!["--profile".to_string(), dir]
        }
    }
}

pub fn unsafe_profile(profile: Option<&Path>) -> bool {
    profile.is_some_and(|dir| dir.to_string_lossy().contains(['&', '<', '>', '"']))
}

pub fn plugin(label: String, profile: Option<&Path>) -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let builder = tauri_plugin_autostart::Builder::new()
        .app_name(label)
        .args(launch_args(profile));
    #[cfg(target_os = "macos")]
    let builder = builder.macos_launcher(tauri_plugin_autostart::MacosLauncher::LaunchAgent);
    builder.build()
}

pub fn unstable_path(exe: &Path) -> bool {
    let text = exe.to_string_lossy();
    text.contains("/AppTranslocation/") || text.starts_with("/Volumes/")
}

fn current_exe() -> Result<PathBuf, String> {
    std::env::current_exe()
        .and_then(|exe| exe.canonicalize())
        .map_err(|e| e.to_string())
}

pub fn is_on(app: &AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

fn set(app: &AppHandle, on: bool) -> Result<(), String> {
    if !on {
        return app.autolaunch().disable().map_err(|e| e.to_string());
    }
    if unstable_path(&current_exe()?) {
        return Err(
            "the app runs from a disk image or a translocated copy; move it to Applications first"
                .to_string(),
        );
    }
    if app
        .try_state::<LoginItem>()
        .is_some_and(|item| unsafe_profile(item.profile.as_deref()))
    {
        return Err("the profile path holds a character a login item cannot carry".to_string());
    }
    app.autolaunch().enable().map_err(|e| e.to_string())
}

pub fn refresh_registration(app: &AppHandle) {
    if !is_on(app) || current_exe().is_ok_and(|exe| unstable_path(&exe)) {
        return;
    }
    if let Err(error) = set(app, true) {
        logs::shell(&format!("open at login could not be refreshed: {error}"));
    }
}

pub fn toggle(app: &AppHandle) {
    let on = !is_on(app);
    match set(app, on) {
        Ok(()) => {
            logs::shell(&format!("open at login turned {}", on_off(on)));
            if let Some(item) = app.try_state::<LoginItem>() {
                item.decide();
            }
        }
        Err(error) => logs::shell(&format!("open at login stays as it was: {error}")),
    }
    crate::shell_ui::refresh_login_check(app);
}

fn on_off(on: bool) -> &'static str {
    if on { "on" } else { "off" }
}

pub fn turns_on_by_itself(choice: Choice, release: bool) -> bool {
    release && !choice.decided
}

/// The device guest the app starts as is not a sign-in: open at login turns on after the first account.
pub fn signed_in_to_an_account(status: &serde_json::Value) -> bool {
    status["signedIn"] == true && status["guest"] != true
}

pub fn watch_first_sign_in(app: &AppHandle) {
    let Some(item) = app.try_state::<LoginItem>() else {
        return;
    };
    if !turns_on_by_itself(item.choice(), !cfg!(debug_assertions)) {
        return;
    }
    let Some(agent) = app.try_state::<Arc<Agent>>().map(|a| Arc::clone(&a)) else {
        return;
    };
    if agent.sidecar().is_none() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(SIGN_IN_TICK).await;
            if app
                .try_state::<LoginItem>()
                .is_none_or(|item| item.choice().decided)
            {
                return;
            }
            let probe = Arc::clone(&agent);
            let signed_in = tauri::async_runtime::spawn_blocking(move || {
                crate::mcp_pipe::request(probe.paths(), "dou/status", json!({}))
                    .is_ok_and(|status| signed_in_to_an_account(&status))
            })
            .await
            .unwrap_or(false);
            if !signed_in {
                continue;
            }
            if app
                .try_state::<LoginItem>()
                .is_none_or(|item| item.choice().decided)
            {
                return;
            }
            match set(&app, true) {
                Ok(()) => {
                    logs::shell("open at login turned on after the first sign-in");
                    if let Some(item) = app.try_state::<LoginItem>() {
                        item.decide();
                    }
                }
                Err(error) => logs::shell(&format!("open at login was not turned on: {error}")),
            }
            crate::shell_ui::refresh_login_check(&app);
            return;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_account_sign_in_turns_open_at_login_on() {
        use serde_json::json;
        assert!(signed_in_to_an_account(
            &json!({ "signedIn": true, "guest": false })
        ));
        assert!(signed_in_to_an_account(&json!({ "signedIn": true })));
        assert!(!signed_in_to_an_account(
            &json!({ "signedIn": true, "guest": true })
        ));
        assert!(!signed_in_to_an_account(&json!({ "signedIn": false })));
    }

    #[test]
    fn the_default_profile_uses_the_identifier_and_another_profile_gets_its_own_label() {
        let base = if cfg!(debug_assertions) {
            "io.chatic.app.debug"
        } else {
            "io.chatic.app"
        };
        assert_eq!(label("io.chatic.app", None), base);
        let one = label("io.chatic.app", Some(Path::new("/tmp/one")));
        let two = label("io.chatic.app", Some(Path::new("/tmp/two")));
        assert!(one.starts_with(&format!("{base}.")));
        assert_eq!(one.len(), base.len() + 1 + 8);
        assert_ne!(one, two);
        assert_eq!(one, label("io.chatic.app", Some(Path::new("/tmp/one"))));
    }

    #[test]
    fn a_custom_profile_is_passed_back_as_an_absolute_path() {
        assert!(launch_args(None).is_empty());
        let args = launch_args(Some(Path::new("relative/profile")));
        assert_eq!(args[0], "--profile");
        let dir = PathBuf::from(args[1].trim_matches('"'));
        assert_eq!(
            dir,
            std::path::absolute("relative/profile").expect("absolute")
        );
        assert_eq!(cfg!(windows), args[1].starts_with('"'));
    }

    #[test]
    fn the_same_folder_named_two_ways_gets_one_profile_path() {
        let dir = tempfile::tempdir().expect("dir");
        let existing = dir.path().join("p");
        std::fs::create_dir(&existing).expect("create");
        let dotted = dir.path().join(".").join("p");
        assert_eq!(stable_profile(&existing), stable_profile(&dotted));
        let missing = dir.path().join("q");
        let found = stable_profile(&missing);
        assert!(found.is_absolute());
        assert_eq!(found, stable_profile(&dir.path().join(".").join("q")));
    }

    #[test]
    fn a_profile_path_with_markup_characters_is_not_registered() {
        assert!(!unsafe_profile(None));
        assert!(!unsafe_profile(Some(Path::new("/Users/a b/p"))));
        assert!(unsafe_profile(Some(Path::new("/Users/a&b/p"))));
        assert!(unsafe_profile(Some(Path::new("/Users/a<b/p"))));
    }

    #[test]
    fn a_disk_image_or_translocated_copy_is_not_registered() {
        assert!(unstable_path(Path::new(
            "/private/var/folders/x/AppTranslocation/ABC/d/DoU.app/Contents/MacOS/DoU"
        )));
        assert!(unstable_path(Path::new(
            "/Volumes/DoU/DoU.app/Contents/MacOS/DoU"
        )));
        assert!(!unstable_path(Path::new(
            "/Applications/DoU.app/Contents/MacOS/DoU"
        )));
    }

    #[test]
    fn only_an_undecided_release_build_turns_itself_on() {
        let undecided = Choice::default();
        let decided = Choice { decided: true };
        assert!(turns_on_by_itself(undecided, true));
        assert!(!turns_on_by_itself(decided, true));
        assert!(!turns_on_by_itself(undecided, false));
    }

    #[test]
    fn the_choice_file_reads_back_and_a_missing_or_broken_file_is_undecided() {
        let dir = tempfile::tempdir().expect("dir");
        let item = LoginItem {
            file: dir.path().join(FILE),
            profile: None,
        };
        assert_eq!(item.choice(), Choice::default());
        std::fs::write(&item.file, "not json").expect("write");
        assert_eq!(item.choice(), Choice::default());
        item.decide();
        assert!(item.choice().decided);
    }
}
