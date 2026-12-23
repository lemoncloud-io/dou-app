use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::state::{Origin, StudioError};
use crate::profile_host::ProfileHost;

pub const KEY: &str = "env.stage";

pub fn wanted(value: &Value) -> Result<&'static str, String> {
    match value.as_str().map(str::trim) {
        Some("prod") => Ok("prod"),
        Some("dev") => Ok("dev"),
        _ => Err("prod or dev".to_string()),
    }
}

pub fn target(home: &Path, stage: &str, hosted: &[PathBuf]) -> PathBuf {
    let default_root = crate::profile::default_root(home, stage);
    let entries = super::profiles::list_with(&default_root, &[]);
    entries
        .iter()
        .filter(|entry| !super::local_server::is_local_profile(&entry.root))
        .find(|entry| {
            hosted
                .iter()
                .any(|root| super::profiles::same(root, &entry.root))
        })
        .or_else(|| {
            entries
                .iter()
                .find(|entry| !super::local_server::is_local_profile(&entry.root))
        })
        .map(|entry| entry.root.clone())
        .unwrap_or(default_root)
}

pub fn set(host: &ProfileHost, value: &Value, origin: Origin) -> Result<Value, StudioError> {
    if origin == Origin::Agent {
        return Err(StudioError::unavailable(
            "a profile of the other stage is opened with profile_create or profile_show",
        ));
    }
    let stage = wanted(value).map_err(|wanted| StudioError::bad_value(KEY, &wanted))?;
    if stage == host.paths.stage() && !super::local_server::applied(&host.paths) {
        return Ok(json!({ "key": KEY, "stage": stage, "switched": false }));
    }
    open_stage(host, stage)
}

pub fn open_stage(host: &ProfileHost, stage: &'static str) -> Result<Value, StudioError> {
    let current = host.paths.stage();
    let app = host.app();
    let home = tauri::Manager::path(app)
        .home_dir()
        .map_err(|_| StudioError::unavailable("no home folder"))?;
    let hosted: Vec<PathBuf> = crate::profile_host::all(app)
        .into_iter()
        .map(|other| other.paths.root().to_path_buf())
        .collect();
    let root = target(&home, stage, &hosted);
    let shown = root.clone();
    app.run_on_main_thread({
        let app = app.clone();
        move || match super::profiles::host_for(&app, &shown) {
            Ok(other) => {
                super::profiles::show(&other);
                crate::shell_ui::panes_changed(&app);
            }
            Err(message) => crate::logs::shell_warn(&format!(
                "the {} profile could not be shown: {message}",
                shown.display()
            )),
        }
    })
    .map_err(|error| StudioError::unavailable(&error.to_string()))?;
    host.log(&format!(
        "switching the window from the {current} profile to the {stage} profile {}",
        root.display()
    ));
    Ok(json!({
        "key": KEY,
        "stage": stage,
        "switched": true,
        "dir": root.display().to_string(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stage_is_prod_or_dev() {
        assert_eq!(wanted(&json!("dev")), Ok("dev"));
        assert_eq!(wanted(&json!(" prod ")), Ok("prod"));
        assert!(wanted(&json!("staging")).is_err());
        assert!(wanted(&json!(null)).is_err());
    }

    #[test]
    fn the_target_is_a_hosted_profile_of_that_stage_or_its_default_folder() {
        let home = tempfile::tempdir().expect("home");
        let dou = home.path().join(".dou");
        for name in ["prod", "dev", "dev-2", "dev-3"] {
            std::fs::create_dir_all(dou.join(name)).expect("folder");
        }
        assert_eq!(target(home.path(), "dev", &[]), dou.join("dev"));
        assert_eq!(
            target(home.path(), "dev", &[dou.join("prod"), dou.join("dev-3")]),
            dou.join("dev-3")
        );
        assert_eq!(
            target(home.path(), "prod", &[dou.join("dev-2")]),
            dou.join("prod")
        );
        super::super::local_server::apply(&crate::profile::Paths::new(dou.join("dev-3")))
            .expect("local");
        assert_eq!(
            target(home.path(), "dev", &[dou.join("prod"), dou.join("dev-3")]),
            dou.join("dev")
        );
        let empty = tempfile::tempdir().expect("empty");
        assert_eq!(
            target(empty.path(), "dev", &[]),
            empty.path().join(".dou").join("dev")
        );
    }
}
