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
mod os_notifications;
pub mod profile;
mod profile_host;
pub use profile_host::MAX_PANES;
mod profile_open;
mod profile_source;
mod runtime_link;
pub mod shell_client;
mod shell_host;
mod shell_sock;
mod shell_ui;
pub mod sidecar;
mod snapshot;
mod start_page;
mod studio;
#[cfg(unix)]
mod user_path;
mod window;

use std::time::Duration;

use tauri::Manager;

use crate::profile::{Cli, Paths};
use crate::profile_host::{ProfileHost, Profiles, ViewAddress};

pub const RESTART_ENV: &str = "DOU_SHELL_RESTART";
pub const OWN_PROCESS_ENV: &str = "DOU_SHELL_OWN_PROCESS";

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

fn hand_over(paths: &Paths, cli: &Cli) -> ! {
    let reply = shell_client::call_until(
        paths,
        "second_instance",
        serde_json::json!({ "argv": cli.deep_links }),
        std::time::Instant::now() + Duration::from_secs(10),
    );
    match reply {
        Ok(_) => std::process::exit(0),
        Err(error) => stop(&format!(
            "another DoU shell already runs on {}: {error}",
            paths.root().display()
        )),
    }
}

fn joins_a_running_shell(
    restarting: bool,
    own_process: bool,
    cli: &Cli,
    one_profile: bool,
) -> bool {
    !restarting && !own_process && cli.app.is_none() && cli.mini_app.is_none() && !one_profile
}

fn join_request(root: &std::path::Path, cli: &Cli) -> Option<serde_json::Value> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let profile = match (&cli.profile, cli.deep_links.is_empty()) {
        (None, false) => serde_json::Value::Null,
        _ => serde_json::Value::from(root.to_str()?),
    };
    Some(serde_json::json!({
        "argv": cli.deep_links,
        "profile": profile,
        "exe": exe.to_str()?,
    }))
}

fn join(peers: &[std::path::PathBuf], root: &std::path::Path, cli: &Cli) {
    let Some(request) = join_request(root, cli) else {
        return;
    };
    for peer in peers {
        let deadline = std::time::Instant::now() + Duration::from_secs(1);
        let reply = loop {
            let reply = shell_client::call_within(
                &Paths::new(peer),
                "second_instance",
                request.clone(),
                Duration::from_secs(10),
            );
            match reply {
                Err(error) if error.contains("231") && std::time::Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(100));
                }
                other => break other,
            }
        };
        match reply {
            Ok(_) => std::process::exit(0),
            Err(error) if error.starts_with("cannot ") => {}
            Err(error) => eprintln!(
                "the DoU shell of {} did not take {}: {error}",
                peer.display(),
                root.display()
            ),
        }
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
            agent::deploy::agent_mini_app,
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
            studio::switcher::studio_split_set,
            studio::switcher::studio_window_place,
            studio::switcher::studio_pane_menu,
            studio::manage::studio_profiles_all,
            studio::manage::studio_profile_close,
            studio::manage::studio_profile_delete,
            studio::manage::studio_profile_create,
            studio::manage::studio_profile_show,
            studio::manage::studio_profile_menu,
            studio::switcher::pane_pointer,
            studio::input::page_reply,
            start_page::start_state,
            start_page::start_retry,
            studio::commands::studio_get,
            studio::commands::studio_set,
            studio::commands::studio_events,
            studio::commands::studio_push,
            studio::commands::studio_notification_settings,
            studio::commands::studio_perms_set,
            studio::commands::studio_skin_export,
            studio::engine::studio_logs,
            studio::mini_app::studio_mini_app,
            studio::mini_app::studio_mini_app_open,
            studio::mini_app::studio_mini_app_close,
            studio::mini_app::studio_mini_app_log
        ])
        .setup(move |app| {
            app.manage(Profiles::default());
            #[cfg(unix)]
            std::thread::spawn(|| {
                user_path::for_children();
            });
            let default_root = profile::default_root(
                &app.path().home_dir().map_err(|e| e.to_string())?,
                bridge::build_stage(),
            );
            let root = cli.profile.clone().unwrap_or_else(|| default_root.clone());
            let own_process = std::env::var_os(OWN_PROCESS_ENV).is_some();
            let explicit_default = custom_profile && studio::profiles::same(&root, &default_root);
            if joins_a_running_shell(
                restarting,
                own_process || explicit_default,
                &cli,
                studio::profiles::hosts_one_profile(),
            ) && !studio::profiles::running(&root)
            {
                join(&studio::profiles::others(&default_root, &root), &root, &cli);
            }
            app.manage(locale::Locale::load(root.join("app-language.json")));
            app.manage(studio::Panel::default());
            let host = match ProfileHost::open(
                app.handle(),
                profile_open::Opening {
                    root,
                    custom: custom_profile,
                    restarting,
                    app: cli.app.clone(),
                    mini_app: cli.mini_app.clone(),
                },
            ) {
                Ok(host) => host,
                Err(profile_open::OpenError::Held(paths)) => hand_over(&paths, &cli),
                Err(error) => stop(&error.to_string()),
            };
            handlers::listen_for_sign_in(app.handle());
            handlers::listen_for_taps(app.handle());
            window::install_menu(app.handle())?;
            agent_push::start(app.handle());
            app.manage(login_item::LoginItem::new(
                &host.paths,
                custom_profile.then(|| host.paths.root().to_path_buf()),
            ));
            login_item::refresh_registration(app.handle());
            shell_ui::install(app.handle())?;
            login_item::watch_first_sign_in(app.handle());
            if cfg!(debug_assertions) && std::env::var_os("DOU_OPEN_STUDIO").is_some() {
                studio::set_expanded(app.handle(), true)?;
            }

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
                    host.log("shell exit");
                    host.close();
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
        assert_eq!(prod["productName"], "DoU Studio");
        assert_eq!(base["productName"], "DoU Studio Dev");
    }

    #[test]
    fn only_a_plain_launch_joins_a_running_shell() {
        let plain = Cli::default();
        assert!(joins_a_running_shell(false, false, &plain, false));
        assert!(!joins_a_running_shell(true, false, &plain, false));
        assert!(!joins_a_running_shell(false, true, &plain, false));
        assert!(!joins_a_running_shell(false, false, &plain, true));
        let with_app = Cli {
            app: Some("https://example.test".into()),
            ..Cli::default()
        };
        assert!(!joins_a_running_shell(false, false, &with_app, false));
        let with_mini = Cli {
            mini_app: Some("none".into()),
            ..Cli::default()
        };
        assert!(!joins_a_running_shell(false, false, &with_mini, false));
    }

    #[test]
    fn closing_the_last_window_keeps_running_and_an_explicit_exit_quits() {
        assert!(keeps_running(None));
        assert!(!keeps_running(Some(0)));
        assert!(!keeps_running(Some(tauri::RESTART_EXIT_CODE)));
    }
}
