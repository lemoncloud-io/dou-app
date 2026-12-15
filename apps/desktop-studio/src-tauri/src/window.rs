use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::webview::{PageLoadEvent, WebviewBuilder};
use tauri::window::WindowBuilder;
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Webview, WebviewUrl, Window, WindowEvent,
};
use url::Url;

use crate::profile::Paths;
use crate::profile_host::ProfileHost;
use crate::studio;

pub const WINDOW: &str = "main";
pub const STUDIO: &str = "studio";

pub fn main_window(app: &AppHandle) -> Option<Window> {
    app.get_window(WINDOW)
}

pub fn main_webview(app: &AppHandle) -> Option<Webview> {
    crate::profile_host::focused(app)?.main_webview()
}

pub fn reveal(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = main_window(app) else {
        return Ok(());
    };
    window.unminimize()?;
    window.show()?;
    window.set_focus()
}

#[cfg(target_os = "macos")]
fn isolate_storage(
    builder: WebviewBuilder<tauri::Wry>,
    paths: &Paths,
) -> WebviewBuilder<tauri::Wry> {
    builder.data_store_identifier(paths.store_identifier())
}

#[cfg(not(target_os = "macos"))]
fn isolate_storage(
    builder: WebviewBuilder<tauri::Wry>,
    paths: &Paths,
) -> WebviewBuilder<tauri::Wry> {
    builder.data_directory(paths.webview_dir())
}

pub const DEV_WEB_URL: &str = "https://dou-dev.chatic.io";
pub const PROD_WEB_URL: &str = "https://dou.chatic.io";

pub fn web_url() -> String {
    if let Some(url) = option_env!("DOU_WEB_URL") {
        return url.to_string();
    }
    if cfg!(debug_assertions) {
        DEV_WEB_URL
    } else {
        PROD_WEB_URL
    }
    .to_string()
}

pub fn web_url_for(stage: &str) -> String {
    if stage == crate::bridge::build_stage() {
        web_url()
    } else if stage == "prod" {
        PROD_WEB_URL.to_string()
    } else {
        DEV_WEB_URL.to_string()
    }
}

static STARTED: OnceLock<Instant> = OnceLock::new();

pub struct MainView {
    web: String,
    init_script: String,
}

const PROBE_TIMEOUT: Duration = Duration::from_secs(3);
const LOAD_DEADLINE: Duration = Duration::from_secs(15);

pub fn offline_path(web: &str) -> String {
    let query = Url::parse_with_params("http://x/", &[("to", web)])
        .map(|u| u.query().unwrap_or_default().to_string())
        .unwrap_or_default();
    format!("offline.html?{query}")
}

pub fn offline_url(web: &str) -> Option<Url> {
    let base = if cfg!(windows) {
        "http://tauri.localhost/"
    } else {
        "tauri://localhost/"
    };
    Url::parse(base).ok()?.join(&offline_path(web)).ok()
}

pub fn probe_target(web: &str) -> Option<(String, u16)> {
    let url = Url::parse(web).ok()?;
    Some((url.host_str()?.to_string(), url.port_or_known_default()?))
}

#[derive(Default)]
pub struct Watchdog {
    state: Mutex<(u64, bool)>,
}

impl Watchdog {
    pub fn arm(&self) -> u64 {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        state.0 += 1;
        state.1 = false;
        state.0
    }

    pub fn finish(&self) {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).1 = true;
    }

    pub fn should_fall_back(&self, armed: u64) -> bool {
        let state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        state.0 == armed && !state.1
    }

    pub fn unfinished(&self) -> bool {
        !self.state.lock().unwrap_or_else(|e| e.into_inner()).1
    }
}

fn show_offline(host: &ProfileHost, web: &str) {
    if host.get::<MainView>().is_none_or(|main| main.web != web) {
        return;
    }
    #[cfg(debug_assertions)]
    eprintln!("the web is unreachable; showing the offline page");
    if let (Some(view), Some(url)) = (host.main_webview(), offline_url(web)) {
        let _ = view.navigate(url);
    }
}

async fn reachable(host: String, port: u16) -> bool {
    matches!(
        tokio::time::timeout(PROBE_TIMEOUT, tokio::net::TcpStream::connect((host, port))).await,
        Ok(Ok(_))
    )
}

pub fn recreate_main(app: &AppHandle) -> tauri::Result<()> {
    for host in crate::profile_host::all(app) {
        if host.main_webview().is_some() {
            continue;
        }
        crate::bridge::reset_ready(&host);
        if let Some(main) = host.get::<MainView>() {
            open_main(&host, &main.web, &main.init_script)?;
        }
    }
    Ok(())
}

fn build_window(app: &AppHandle) -> tauri::Result<Window> {
    let expanded = studio::is_expanded(app);
    let (min_width, min_height) = studio::min_size(expanded);
    let builder = WindowBuilder::new(app, WINDOW)
        .title("DoU")
        .inner_size(studio::window_width(expanded), studio::START_HEIGHT)
        .min_inner_size(min_width, min_height);
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    let window = builder.build()?;
    studio::resize_for(&window, expanded)?;
    let watched = window.clone();
    window.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }
        ) {
            studio::apply(&watched);
        }
    });
    let layout = studio::current_layout(&window, expanded);
    window.add_child(
        WebviewBuilder::new(STUDIO, WebviewUrl::App("studio/index.html".into()))
            .disable_drag_drop_handler(),
        LogicalPosition::new(layout.studio.x, layout.studio.y),
        LogicalSize::new(layout.studio.width, layout.studio.height),
    )?;
    Ok(window)
}

pub fn remember_main(host: &ProfileHost, web: &str, init_script: &str) {
    host.put(Arc::new(MainView {
        web: web.to_string(),
        init_script: init_script.to_string(),
    }));
}

pub fn open_main(host: &Arc<ProfileHost>, web: &str, init_script: &str) -> tauri::Result<()> {
    let app = host.app();
    let _ = STARTED.set(Instant::now());
    remember_main(host, web, init_script);
    let address: Url = web
        .parse()
        .map_err(|_| tauri::Error::InvalidUrl(url::ParseError::RelativeUrlWithoutBase))?;
    if host.main_webview().is_some() {
        return Ok(());
    }
    let window = match main_window(app) {
        Some(window) => window,
        None => build_window(app)?,
    };
    let origin = address.origin();
    let watchdog = Arc::new(Watchdog::default());
    let hook_watchdog = Arc::clone(&watchdog);
    let hook_web = web.to_string();
    let hook_host = host.weak();
    let mut builder = WebviewBuilder::new(host.main_label(), WebviewUrl::External(address))
        .initialization_script(init_script)
        .disable_drag_drop_handler()
        .on_page_load(move |webview, payload| {
            if payload.url().origin() != origin {
                return;
            }
            let Some(host) = hook_host.upgrade() else {
                return;
            };
            crate::studio::on_page_load(&host, &webview, &payload);
            match payload.event() {
                PageLoadEvent::Started => {
                    let armed = hook_watchdog.arm();
                    let watchdog = Arc::clone(&hook_watchdog);
                    let host = Arc::downgrade(&host);
                    let web = hook_web.clone();
                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(LOAD_DEADLINE).await;
                        if watchdog.should_fall_back(armed)
                            && let Some(host) = host.upgrade()
                        {
                            show_offline(&host, &web);
                        }
                    });
                }
                PageLoadEvent::Finished => {
                    hook_watchdog.finish();
                    #[cfg(debug_assertions)]
                    if let Some(started) = STARTED.get() {
                        eprintln!(
                            "main page loaded {} ms after launch",
                            started.elapsed().as_millis()
                        );
                    }
                }
            }
        });
    if host.custom {
        builder = isolate_storage(builder, &host.paths);
    }
    let rect = studio::pane_of(&window, host).map_or(
        studio::Rect {
            x: 0.0,
            y: studio::TITLE_BAR,
            width: 1.0,
            height: 1.0,
        },
        |pane| pane.main,
    );
    window.add_child(
        builder,
        LogicalPosition::new(rect.x, rect.y),
        LogicalSize::new(rect.width, rect.height),
    )?;
    studio::apply(&window);

    if let Some((target, port)) = probe_target(web) {
        let host = host.weak();
        let web = web.to_string();
        tauri::async_runtime::spawn(async move {
            if !reachable(target, port).await
                && watchdog.unfinished()
                && let Some(host) = host.upgrade()
            {
                show_offline(&host, &web);
            }
        });
    }
    Ok(())
}

pub const STUDIO_MENU_ID: &str = "toggle-studio";
pub const PLACE_PREFIX: &str = "studio-window:";

pub fn set_menu(app: &AppHandle) -> tauri::Result<()> {
    use crate::locale::{Text, current, text};
    let lang = current(app);
    let menu = Menu::default(app)?;
    let toggle = MenuItem::with_id(
        app,
        STUDIO_MENU_ID,
        text(lang, Text::ShowStudio),
        true,
        Some("CmdOrCtrl+Shift+A"),
    )?;
    let places = studio::panel::Place::ALL
        .into_iter()
        .map(|place| {
            let (label, keys) = match place {
                studio::panel::Place::Left => (Text::PlaceLeft, "Ctrl+Alt+ArrowLeft"),
                studio::panel::Place::Right => (Text::PlaceRight, "Ctrl+Alt+ArrowRight"),
                studio::panel::Place::Full => (Text::PlaceFull, "Ctrl+Alt+ArrowUp"),
                studio::panel::Place::Center => (Text::PlaceCenter, "Ctrl+Alt+C"),
            };
            MenuItem::with_id(
                app,
                format!("{PLACE_PREFIX}{}", place.name()),
                text(lang, label),
                true,
                Some(keys),
            )
        })
        .collect::<tauri::Result<Vec<_>>>()?;
    let place_items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = places
        .iter()
        .map(|item| item as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect();
    let placement =
        Submenu::with_items(app, text(lang, Text::WindowPlacement), true, &place_items)?;
    menu.append(&Submenu::with_items(
        app,
        text(lang, Text::StudioMenu),
        true,
        &[
            &toggle,
            &tauri::menu::PredefinedMenuItem::separator(app)?,
            &placement,
        ],
    )?)?;
    app.set_menu(menu)?;
    Ok(())
}

pub fn install_menu(app: &AppHandle) -> tauri::Result<()> {
    set_menu(app)?;
    app.on_menu_event(|app, event| {
        let id = event.id().as_ref();
        if id == STUDIO_MENU_ID {
            studio::toggle(app);
        } else if id == studio::profiles::NEW_ID
            || id == studio::profiles::RENAME_ID
            || id.starts_with(studio::profiles::ID_PREFIX)
            || id.starts_with(studio::profiles::WINDOW_PREFIX)
        {
            studio::profiles::on_menu(app, id);
        } else if id.starts_with(studio::manage::TAB_PREFIX) {
            studio::manage::on_menu(app, id);
        } else if id.starts_with(studio::switcher::PANE_PREFIX) {
            studio::switcher::on_pane_menu(app, id);
        } else if let Some(place) = id
            .strip_prefix(PLACE_PREFIX)
            .and_then(studio::panel::Place::parse)
            && let Err(error) = studio::switcher::place(app, place, None)
        {
            crate::logs::shell_warn(&format!("the window could not be placed: {error}"));
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_offline_page_carries_the_web_url_encoded() {
        assert_eq!(
            offline_path("https://dou-dev.chatic.io"),
            "offline.html?to=https%3A%2F%2Fdou-dev.chatic.io"
        );
        let url = offline_url("https://x.test/").expect("url");
        assert!(
            url.as_str()
                .ends_with("/offline.html?to=https%3A%2F%2Fx.test%2F")
        );
    }

    #[test]
    fn the_probe_targets_the_host_and_the_scheme_port() {
        assert_eq!(
            probe_target("https://dou.chatic.io/a"),
            Some(("dou.chatic.io".to_string(), 443))
        );
        assert_eq!(
            probe_target("http://localhost:5004"),
            Some(("localhost".to_string(), 5004))
        );
        assert_eq!(probe_target("not a url"), None);
    }

    #[test]
    fn a_load_that_finished_or_was_superseded_does_not_fall_back() {
        let watchdog = Watchdog::default();
        let first = watchdog.arm();
        assert!(watchdog.unfinished());
        assert!(watchdog.should_fall_back(first));
        let second = watchdog.arm();
        assert!(!watchdog.should_fall_back(first));
        assert!(watchdog.should_fall_back(second));
        watchdog.finish();
        assert!(!watchdog.should_fall_back(second));
        assert!(!watchdog.unfinished());
    }
}
