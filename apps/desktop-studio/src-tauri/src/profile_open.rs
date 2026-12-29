use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::app_source::{AppConfig, AppSource};
use crate::profile::{Lock, LockError, Paths};
use crate::profile_host::{ProfileHost, Profiles};
use crate::{agent, bridge, fcm, handlers, logs, mcp_pipe, runtime_link, shell_host, shell_sock};
use crate::{sidecar, studio, window};

#[derive(Default)]
pub struct Opening {
    pub root: PathBuf,
    pub custom: bool,
    pub restarting: bool,
    pub app: Option<String>,
    pub mini_app: Option<String>,
}

pub enum OpenError {
    Held(Paths),
    Hosted(Arc<ProfileHost>),
    Failed(String),
}

impl std::fmt::Display for OpenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Held(paths) => write!(f, "{} is open in another process", paths.root().display()),
            Self::Hosted(host) => write!(f, "{} is already open here", host.paths.root().display()),
            Self::Failed(message) => f.write_str(message),
        }
    }
}

impl From<String> for OpenError {
    fn from(message: String) -> Self {
        Self::Failed(message)
    }
}

pub fn vault_account(custom: bool, paths: &Paths) -> String {
    if custom {
        let id = paths.store_identifier();
        format!(
            "vault-key-{}",
            id.iter().map(|b| format!("{b:02x}")).collect::<String>()
        )
    } else {
        "vault-key".to_string()
    }
}

impl ProfileHost {
    pub fn open(app: &AppHandle, opening: Opening) -> Result<Arc<ProfileHost>, OpenError> {
        let paths = Paths::prepare(&opening.root).map_err(|e| format!("profile folder: {e}"))?;
        let root = paths.root().to_path_buf();
        let profiles = app
            .try_state::<Profiles>()
            .ok_or_else(|| "no profile registry".to_string())?;
        if let Some(host) = profiles.by_root(&root) {
            return Err(OpenError::Hosted(host));
        }
        let lock = if opening.restarting {
            Lock::acquire_within(&paths, Duration::from_secs(10))
        } else {
            Lock::acquire(&paths)
        };
        let lock = match lock {
            Ok(lock) => lock,
            Err(LockError::Held) => return Err(OpenError::Held(paths)),
            Err(LockError::Io(e)) => return Err(OpenError::Failed(format!("profile lock: {e}"))),
        };
        let _ = std::fs::remove_file(shell_sock::endpoint_file(&paths));
        let _ = std::fs::remove_file(paths.stopped_marker());
        let handle = app.clone();
        let custom = opening.custom;
        let host = profiles
            .insert(&root, |id| {
                Arc::new(ProfileHost::new(id, paths.clone(), custom, handle))
            })
            .map_err(OpenError::Hosted)?;
        host.put(Arc::new(lock));
        if let Err(error) = start(&host, &opening) {
            host.warn(&format!("the profile did not start: {error}"));
            profiles.remove(&host.id);
            if let Some(view) = host.main_webview() {
                let _ = view.close();
            }
            if let Some(logs) = host.get::<logs::Logs>() {
                logs::remove_shell(&logs);
            }
            host.close();
            return Err(OpenError::Failed(error));
        }
        Ok(host)
    }

    pub fn close(&self) {
        drop(self.take::<shell_sock::Listener>());
        if let Some(link) = self.get::<runtime_link::RuntimeLink>() {
            link.stop();
        }
        let _ = std::fs::remove_file(shell_sock::endpoint_file(&self.paths));
        let engine_served_here = self
            .get::<agent::Agent>()
            .is_some_and(|agent| agent.shutdown());
        release_files(&self.paths, engine_served_here, self.take::<Lock>());
    }
}

pub fn release_files(paths: &Paths, engine_served_here: bool, lock: Option<Arc<Lock>>) {
    let _ = std::fs::remove_file(shell_sock::endpoint_file(paths));
    if engine_served_here {
        let _ = std::fs::remove_file(mcp_pipe::endpoint_file(paths));
    }
    drop(lock);
}

fn start(host: &Arc<ProfileHost>, opening: &Opening) -> Result<(), String> {
    let paths = host.paths.clone();
    let logs = Arc::new(logs::Logs::open(&paths.logs_dir()));
    logs::install_shell(&logs);
    host.put(logs);
    host.log(&format!("shell start, profile {}", paths.root().display()));

    let config_path = paths.app_json();
    let mut config = AppConfig::load(&config_path);
    let default_web = window::web_url_for(paths.stage());
    let source = match &opening.app {
        Some(wanted) => {
            let source =
                AppSource::parse_main(wanted, "--app", "the start stops", |l| host.warn(l))?;
            config.app = Some(match &source {
                AppSource::Folder(folder) => folder.display().to_string(),
                _ => wanted.clone(),
            });
            source
        }
        None => AppSource::from_config(&config, &default_web, |l| host.warn(l)),
    };
    let resolved = crate::app_source::resolve_source(source, &default_web, config.port)?;
    if resolved.port.is_some() && resolved.port != config.port {
        config.port = resolved.port;
    }
    if let Some(wanted) = &opening.mini_app {
        if wanted == "none" {
            config.mini_app = None;
            config.mini_port = None;
        } else {
            let source = AppSource::parse(wanted).map_err(|e| e.to_string())?;
            if wanted.starts_with("http://") && subview::local_origin_of(wanted).is_none() {
                return Err("a mini-app URL is https, or http on localhost".to_string());
            }
            config.mini_app = Some(match &source {
                AppSource::Folder(folder) => folder.display().to_string(),
                _ => wanted.clone(),
            });
        }
    }
    if opening.app.is_some() || opening.mini_app.is_some() || config.port.is_some() {
        let _ = config.save(&config_path);
    }
    host.log(&format!("web {}", resolved.web_url));
    host.put(Arc::new(handlers::PendingMini::new(
        config.mini_app.clone(),
        config.mini_port,
        config
            .mini_params
            .clone()
            .unwrap_or(serde_json::Value::Null),
        config_path.clone(),
    )));

    studio::install(host);
    let installed = bridge::install(host, &resolved.web_url, &vault_account(host.custom, &paths))?;
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf));
    let locate = |command: &str| {
        exe_dir
            .as_deref()
            .and_then(|dir| sidecar::locate(&paths, dir, &sidecar::debug_env, command))
    };
    let node_sink = Arc::new(logs::Sink::new(
        paths.logs_dir().join("node.log"),
        logs::MAX_BYTES,
        logs::KEEP,
    ));
    let served_paths = paths.clone();
    let service_paths = paths.clone();
    let home = host.app().path().home_dir().ok();
    let node = locate("serve").map(|spec| {
        Arc::new(sidecar::Sidecar::start(
            spec,
            node_sink,
            {
                let weak = host.weak();
                Box::new(move |message: &str| {
                    if let Some(host) = weak.upgrade() {
                        host.log(message);
                    }
                })
            },
            Box::new(move || mcp_pipe::is_served(&served_paths)),
            Box::new(move || {
                home.as_deref()
                    .is_some_and(|home| sidecar::service_registered(home, &service_paths))
            }),
        ))
    });
    match &node {
        Some(node) => {
            let weak = host.weak();
            node.when_unconfigured(Box::new(move || {
                if let Some(host) = weak.upgrade() {
                    studio::show_start_page(&host);
                }
            }));
        }
        None => host.log("dou sidecar not found; MCP and the engine are off"),
    }
    let engine_expected = node.is_some() || mcp_pipe::is_served(&paths);
    runtime_link::install(host, resolved.web_url.clone(), engine_expected);
    let push_here = node.is_some() && paths.stage() == bridge::build_stage();
    host.put(Arc::new(fcm::TokenSlot::new(push_here)));
    host.put(Arc::new(agent::Agent::new(paths.clone(), node)));
    window::open_main(host, &resolved.web_url, &installed.init_script)
        .map_err(|e| e.to_string())?;
    host.put(Arc::new(shell_host::Running {
        paths: paths.clone(),
        source: resolved.source,
        web_url: resolved.web_url,
    }));
    let listener = shell_sock::start(&paths, Arc::new(shell_host::ShellHost::for_host(host)))
        .map_err(|e| format!("shell.sock: {e}"))?;
    host.put(Arc::new(listener));
    Ok(())
}

pub fn mark_stopped(paths: &Paths) -> std::io::Result<()> {
    let stamp = format!("{}\n", seconds_now());
    std::fs::write(paths.stopped_marker(), stamp)
}

fn seconds_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or_default()
}

pub fn shut(host: &ProfileHost) {
    if let Err(error) = mark_stopped(&host.paths) {
        host.warn(&format!("the stopped mark was not written: {error}"));
    }
    host.log("profile closed in the Studio; its engine stops");
    if let Some(logs) = host.get::<logs::Logs>() {
        logs::remove_shell(&logs);
    }
    host.close();
    stop_attached_engine(&host.paths);
}

const ENGINE_STOP_WAIT: Duration = Duration::from_secs(5);

fn stop_attached_engine(paths: &Paths) {
    if !mcp_pipe::is_served(paths) {
        return;
    }
    let _ = mcp_pipe::request_within(
        paths,
        "dou/shutdown",
        serde_json::json!({}),
        ENGINE_STOP_WAIT,
    );
    let until = std::time::Instant::now() + ENGINE_STOP_WAIT;
    while mcp_pipe::is_served(paths) && std::time::Instant::now() < until {
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::net::{UnixListener, UnixStream};

    #[test]
    fn closing_removes_the_sockets_it_owns_and_frees_the_lock() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        let lock = Lock::acquire(&paths).expect("lock");
        let shell = UnixListener::bind(paths.shell_sock()).expect("shell.sock");
        drop(UnixListener::bind(paths.mcp_sock()).expect("mcp.sock"));

        release_files(&paths, true, Some(Arc::new(lock)));

        assert!(!paths.shell_sock().exists());
        assert!(!paths.mcp_sock().exists());
        assert!(UnixStream::connect(paths.shell_sock()).is_err());
        assert!(Lock::acquire(&paths).is_ok());
        drop(shell);
    }

    #[test]
    fn a_closed_profile_carries_the_stopped_mark_the_dou_command_reads() {
        let agent = include_str!("../../../cli/src/service/agent.ts");
        assert!(agent.contains("join(profile, 'stopped')"));
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        mark_stopped(&paths).expect("mark");
        assert_eq!(paths.stopped_marker(), dir.path().join("stopped"));
        assert!(paths.stopped_marker().is_file());
    }

    #[test]
    fn closing_leaves_an_engine_socket_another_process_serves() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        let engine = UnixListener::bind(paths.mcp_sock()).expect("mcp.sock");

        release_files(&paths, false, None);

        assert!(UnixStream::connect(paths.mcp_sock()).is_ok());
        drop(engine);
    }
}
