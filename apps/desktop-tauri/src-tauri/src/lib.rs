mod agent;
mod agent_push;
mod app_source;
mod bridge;
#[cfg(test)]
mod command_drift_tests;
mod fcm;
mod globals;
mod guest_start;
pub mod handlers;
mod locale;
mod login_item;
mod logs;
pub mod mcp_pipe;
pub mod profile;
mod profile_host;
mod runtime_link;
pub mod shell_client;
mod shell_host;
mod shell_sock;
mod shell_ui;
pub mod sidecar;
mod snapshot;
mod start_page;
mod studio;
mod window;

use std::sync::Arc;
use std::time::Duration;

use tauri::Manager;

use crate::app_source::{AppConfig, AppSource};
use crate::profile::{Cli, Lock, LockError, Paths};
use crate::profile_host::{ProfileHost, Profiles, ViewAddress};

pub const RESTART_ENV: &str = "DOU_SHELL_RESTART";

fn updater_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry, tauri_plugin_updater::Config> {
    let builder = tauri_plugin_updater::Builder::new();
    match handlers::update_pubkey() {
        Some(key) => builder.pubkey(key),
        None => builder,
    }
    .build()
}

fn stop(message: &str) -> ! {
    eprintln!("{message}");
    std::process::exit(2)
}

fn vault_account(custom: bool, paths: &Paths) -> String {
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

fn hand_over(paths: &Paths, cli: &Cli) -> ! {
    let argv: Vec<String> = cli.deep_links.clone();
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    let outcome = loop {
        let reply = shell_client::call(
            paths,
            "second_instance",
            serde_json::json!({ "argv": argv }),
        );
        match reply {
            Err(_) if std::time::Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(200));
            }
            other => break other,
        }
    };
    match outcome {
        Ok(_) => std::process::exit(0),
        Err(error) => stop(&format!(
            "another DoU shell already runs on {}: {error}",
            paths.root().display()
        )),
    }
}

fn keeps_running(code: Option<i32>) -> bool {
    code.is_none()
}

pub fn run() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut cli = profile::parse_args(&args).unwrap_or_else(|e| stop(&e));
    cli.profile = cli.profile.as_deref().map(login_item::stable_profile);
    let custom_profile = cli.profile.is_some();
    let restarting = std::env::var_os(RESTART_ENV).is_some();
    let context = tauri::generate_context!();
    let login_label = login_item::label(&context.config().identifier, cli.profile.as_deref());

    tauri::Builder::default()
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                shell_ui::show_in_dock(webview.app_handle());
            }
            if !ViewAddress::parse(webview.label()).is_some_and(|address| address.is_main()) {
                return;
            }
            let Some(host) = profile_host::of_label(webview.app_handle(), webview.label()) else {
                return;
            };
            match payload.event() {
                tauri::webview::PageLoadEvent::Started => {
                    runtime_link::keep_on_start_page(&host, payload.url());
                    bridge::reset_ready(&host);
                    handlers::reset_for_new_host(&host);
                }
                tauri::webview::PageLoadEvent::Finished => {
                    handlers::open_pending_mini(&host, payload.url());
                }
            }
        })
        .plugin(tauri_plugin_deep_link::init())
        .plugin(shell_ui::shortcut_plugin())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(updater_plugin())
        .plugin(login_item::plugin(login_label, cli.profile.as_deref()))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            bridge::bridge_request,
            bridge::log_event,
            handlers::back::back_pressed,
            handlers::subview::sub_bridge_request,
            handlers::subview::sub_close_request,
            agent::commands::agent_state,
            agent::commands::agent_pair_start,
            agent::commands::agent_language,
            agent::commands::agent_set_language,
            agent::commands::agent_pair_cancel,
            agent::commands::agent_logout_available,
            agent::commands::agent_activity,
            agent::commands::agent_clouds,
            agent::commands::agent_sites,
            agent::commands::agent_switch_cloud,
            agent::commands::agent_switch_site,
            agent::commands::agent_open_approve_page,
            agent::commands::agent_settings_get,
            agent::commands::agent_settings_set,
            agent::commands::agent_rooms,
            agent::commands::agent_activity_delete,
            agent::commands::agent_logout,
            agent::connect::agent_connectors,
            agent::connect::agent_connect,
            agent::connect::agent_disconnect,
            studio::studio_layout,
            studio::studio_set_expanded,
            studio::studio_app_menu,
            studio::studio_profile,
            studio::studio_profile_rename,
            studio::switcher::studio_profiles,
            studio::switcher::studio_profile_select,
            start_page::start_state,
            start_page::start_retry,
            studio::commands::studio_get,
            studio::commands::studio_set,
            studio::commands::studio_events,
            studio::commands::studio_push,
            studio::commands::studio_perms_set,
            studio::engine::studio_logs
        ])
        .setup(move |app| {
            app.manage(Profiles::default());
            let root = match &cli.profile {
                Some(dir) => dir.clone(),
                None => profile::default_root(
                    &app.path().home_dir().map_err(|e| e.to_string())?,
                    bridge::build_stage(),
                ),
            };
            let paths = Paths::prepare(&root).map_err(|e| format!("profile folder: {e}"))?;
            let lock = if restarting {
                Lock::acquire_within(&paths, Duration::from_secs(10))
            } else {
                Lock::acquire(&paths)
            };
            let lock = match lock {
                Ok(lock) => lock,
                Err(LockError::Held) => hand_over(&paths, &cli),
                Err(LockError::Io(e)) => stop(&format!("profile lock: {e}")),
            };
            let handle = app.handle().clone();
            let host = app
                .state::<Profiles>()
                .insert(paths.root(), |id| {
                    Arc::new(ProfileHost::new(id, paths.clone(), custom_profile, handle))
                })
                .map_err(|_| "the profile is already open".to_string())?;
            host.put(Arc::new(lock));

            let logs = Arc::new(logs::Logs::open(&paths.logs_dir()));
            logs::install_shell(&logs);
            host.put(logs);
            host.log(&format!("shell start, profile {}", paths.root().display()));

            let config_path = paths.app_json();
            let mut config = AppConfig::load(&config_path);
            if let Some(wanted) = &cli.app {
                let source = AppSource::parse_main(wanted, "--app", "the start stops")?;
                config.app = Some(match &source {
                    AppSource::Folder(folder) => folder.display().to_string(),
                    _ => wanted.clone(),
                });
            }
            let resolved = app_source::resolve_source(
                AppSource::from_config(&config),
                &window::web_url(),
                config.port,
            )?;
            if resolved.port.is_some() && resolved.port != config.port {
                config.port = resolved.port;
            }
            if let Some(wanted) = &cli.mini_app {
                if wanted == "none" {
                    config.mini_app = None;
                    config.mini_port = None;
                } else {
                    let source = AppSource::parse(wanted).map_err(|e| e.to_string())?;
                    config.mini_app = Some(match &source {
                        AppSource::Folder(folder) => folder.display().to_string(),
                        _ => wanted.clone(),
                    });
                }
            }
            if cli.app.is_some() || cli.mini_app.is_some() || config.port.is_some() {
                let _ = config.save(&config_path);
            }
            host.log(&format!("web {}", resolved.web_url));
            host.put(Arc::new(handlers::PendingMini::new(
                config.mini_app.clone(),
                config.mini_port,
                config_path.clone(),
            )));

            studio::install(&host);
            let installed = bridge::install(
                &host,
                &resolved.web_url,
                &vault_account(custom_profile, &paths),
            )?;
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(std::path::Path::to_path_buf));
            let env = |name: &str| {
                cfg!(debug_assertions)
                    .then(|| std::env::var(name).ok())
                    .flatten()
            };
            let locate = |command: &str| {
                exe_dir
                    .as_deref()
                    .and_then(|dir| sidecar::locate(&paths, dir, &env, command))
            };
            let node_sink = Arc::new(logs::Sink::new(
                paths.logs_dir().join("node.log"),
                logs::MAX_BYTES,
                logs::KEEP,
            ));
            let served_paths = paths.clone();
            let node = locate("serve").map(|spec| {
                Arc::new(sidecar::Sidecar::start(
                    spec,
                    node_sink,
                    Box::new(move || mcp_pipe::is_served(&served_paths)),
                ))
            });
            if node.is_none() {
                host.log("dou sidecar not found; MCP and the engine are off");
            }
            let engine_expected = node.is_some() || mcp_pipe::is_served(&paths);
            runtime_link::install(&host, resolved.web_url.clone(), engine_expected);
            host.put(Arc::new(fcm::TokenSlot::new(node.is_some())));
            host.put(Arc::new(agent::Agent::new(paths.clone(), node)));
            app.manage(locale::Locale::load(paths.root().join("app-language.json")));
            app.manage(studio::Panel::default());
            handlers::listen_for_sign_in(app.handle());
            handlers::listen_for_taps(app.handle());
            window::open_main(&host, &resolved.web_url, &installed.init_script)?;
            window::install_menu(app.handle())?;
            agent_push::start(app.handle());
            app.manage(login_item::LoginItem::new(
                &paths,
                custom_profile.then(|| paths.root().to_path_buf()),
            ));
            login_item::refresh_registration(app.handle());
            shell_ui::install(app.handle())?;
            login_item::watch_first_sign_in(app.handle());
            if cfg!(debug_assertions) && std::env::var_os("DOU_OPEN_STUDIO").is_some() {
                studio::set_expanded(app.handle(), true)?;
            }

            host.put(Arc::new(shell_host::Running {
                paths: paths.clone(),
                source: resolved.source,
                web_url: resolved.web_url,
            }));
            shell_sock::start(&paths, Arc::new(shell_host::ShellHost::for_host(&host)))
                .map_err(|e| format!("shell.sock: {e}"))?;
            let links: Vec<url::Url> = cli
                .deep_links
                .iter()
                .filter_map(|link| url::Url::parse(link).ok())
                .collect();
            if !links.is_empty() {
                handlers::deliver_links(app.handle(), links);
            }
            Ok(())
        })
        .build(context)
        .expect("the Tauri application failed to build")
        .run(|app, event| match event {
            tauri::RunEvent::ExitRequested { code, api, .. } if keeps_running(code) => {
                api.prevent_exit()
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => shell_ui::show_main(app),
            #[cfg(target_os = "macos")]
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Destroyed,
                ..
            } => shell_ui::leave_dock_when_last_closes(app, &label),
            tauri::RunEvent::Exit => {
                handlers::flush_data(app);
                for host in profile_host::all(app) {
                    if let Some(agent) = host.get::<agent::Agent>() {
                        agent.shutdown();
                    }
                }
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_prod_overlay_keeps_its_data_apart_from_the_dev_app() {
        let config = |text: &str| serde_json::from_str::<serde_json::Value>(text).expect("config");
        let base = config(include_str!("../tauri.conf.json"));
        let prod = config(include_str!("../tauri.prod.conf.json"));
        assert_ne!(base["identifier"], prod["identifier"]);
        assert_ne!(base["productName"], prod["productName"]);
        assert_eq!(prod["productName"], "DoU Tauri");
        assert_eq!(base["productName"], "DoU Tauri Dev");
    }

    #[test]
    fn closing_the_last_window_keeps_running_and_an_explicit_exit_quits() {
        assert!(keeps_running(None));
        assert!(!keeps_running(Some(0)));
        assert!(!keeps_running(Some(tauri::RESTART_EXIT_CODE)));
    }
}
