use std::path::PathBuf;
use std::sync::{Arc, Weak};

use serde_json::{Value, json};
use tauri::AppHandle;

use crate::app_source::{AppConfig, AppSource};
use crate::fcm::{Push, Route, TokenSlot};
use crate::logs;
use crate::os_notifications::OsNotifications;
use crate::profile::{Paths, is_deep_link};
use crate::profile_host::ProfileHost;
use crate::shell_sock::Host;
use crate::studio::state::NotifyMode;

pub struct Running {
    pub paths: Paths,
    pub source: AppSource,
    pub web_url: String,
}

pub struct ShellHost {
    pub app: AppHandle,
    pub host: Weak<ProfileHost>,
}

impl ShellHost {
    pub fn of(host: &ProfileHost) -> Self {
        Self {
            app: host.app().clone(),
            host: crate::profile_host::find(host.app(), &host.id)
                .map(|found| Arc::downgrade(&found))
                .unwrap_or_default(),
        }
    }

    pub fn for_host(host: &Arc<ProfileHost>) -> Self {
        Self {
            app: host.app().clone(),
            host: host.weak(),
        }
    }

    fn profile(&self) -> Result<Arc<ProfileHost>, String> {
        self.host
            .upgrade()
            .ok_or_else(|| "this profile is closed".to_string())
    }

    fn log(&self, message: &str) {
        match self.host.upgrade() {
            Some(host) => host.log(message),
            None => logs::shell(message),
        }
    }

    fn warn(&self, message: &str) {
        match self.host.upgrade() {
            Some(host) => host.warn(message),
            None => logs::shell_warn(message),
        }
    }

    fn source_refused(&self, reason: String) -> String {
        self.warn(&format!(
            "the app source was not changed; keeping the running source: {reason}"
        ));
        reason
    }
}

fn running(shell: &ShellHost) -> Result<Arc<Running>, String> {
    shell
        .host
        .upgrade()
        .and_then(|host| host.get::<Running>())
        .ok_or_else(|| "the shell is not ready".to_string())
}

impl Host for ShellHost {
    fn reload(&self) -> Result<(), String> {
        let view = self
            .profile()?
            .main_webview()
            .ok_or("the main window is gone")?;
        view.eval("location.reload()").map_err(|e| e.to_string())
    }

    fn app_source(&self) -> Value {
        match running(self) {
            Ok(r) => json!({
                "source": r.source.describe(),
                "kind": match r.source {
                    AppSource::Default => "default",
                    AppSource::Url(_) => "url",
                    AppSource::Folder(_) => "folder",
                },
                "url": r.web_url,
                "stage": r.paths.stage(),
                "build": crate::bridge::build_stage(),
                "defaultUrl": crate::window::web_url_for(r.paths.stage()),
                "folderAllowed": cfg!(debug_assertions),
            }),
            Err(_) => Value::Null,
        }
    }

    fn set_app_source(&self, text: &str) -> Result<Value, String> {
        let host = self.profile().map_err(|e| self.source_refused(e))?;
        running(self).map_err(|e| self.source_refused(e))?;
        let wanted = crate::app_source::deployed_web(text.trim());
        let wanted = wanted.as_str();
        let (source, saved) = if wanted.is_empty() || wanted == "default" {
            (AppSource::Default, None)
        } else {
            (
                AppSource::parse_main(wanted, "shell.sock", "keeping the running source", |l| {
                    self.warn(l)
                })?,
                Some(wanted.to_string()),
            )
        };
        let path = host.paths.app_json();
        let mut config = AppConfig::load(&path);
        config.app = match &source {
            AppSource::Folder(folder) => Some(folder.display().to_string()),
            _ => saved.clone(),
        };
        config
            .save(&path)
            .map_err(|e| self.source_refused(format!("app.json could not be saved: {e}")))?;
        let switching = host.clone();
        let resolved = on_main(&self.app, move |_| {
            crate::profile_source::switch(&switching, source)
        })
        .map_err(|e| {
            self.warn(&format!(
                "app.json now holds the new app source, but the page did not switch to it: {e}"
            ));
            e
        })?;
        Ok(
            json!({ "switched": true, "source": resolved.source.describe(), "url": resolved.web_url }),
        )
    }

    fn screenshot(&self, scope: &str) -> Result<Vec<u8>, String> {
        crate::snapshot::png(&*self.profile()?, scope)
    }

    fn logs_tail(&self, file: &str, lines: usize) -> Result<Vec<String>, String> {
        let dir: PathBuf = running(self)?.paths.logs_dir();
        logs::tail(&dir, file, lines)
    }

    fn mini_app_open(&self, source: &str) -> Result<Value, String> {
        let (entry, _) = crate::handlers::open_host_source(&*self.profile()?, source, None)?;
        Ok(crate::handlers::entry_json(&entry))
    }

    fn mini_app_list(&self) -> Value {
        let views = self
            .host
            .upgrade()
            .map(|host| crate::handlers::list_views(&host))
            .unwrap_or_default();
        json!({ "views": views })
    }

    fn mini_app_close(&self, view_id: Option<&str>) -> Result<Value, String> {
        let host = self.profile()?;
        let current = crate::handlers::list_views(&host)
            .first()
            .and_then(|view| view["viewId"].as_str().map(str::to_string));
        let target = view_id.map(str::to_string).or(current);
        crate::handlers::close_by_host(&host, target.as_deref())
            .map(|()| json!({ "closed": true, "viewId": target }))
            .map_err(|refusal| refusal.message().to_string())
    }

    fn focus(&self) {
        match self.host.upgrade() {
            Some(host) => crate::shell_ui::show_profile(&host),
            None => crate::shell_ui::show_main(&self.app),
        }
    }

    fn profile_open(&self, dir: &str, source: Option<&str>) -> Result<Value, String> {
        let root = std::path::PathBuf::from(dir);
        if !root.is_absolute() {
            return Err("the folder must be an absolute path".to_string());
        }
        if let Some(source) = source {
            if !crate::studio::profiles::is_new_folder(&root) {
                return Err("a source on open is taken only for a new profile folder (one that holds no more than stage and profile.json); set the source of a used profile with app_source on its own shell.sock".to_string());
            }
            let wanted = crate::app_source::deployed_web(source.trim());
            let opened = wanted.clone();
            on_main(&self.app, move |app| {
                crate::studio::profiles::open_new_with_source(app, &root, &opened).map(|_| ())
            })?;
            return Ok(json!({ "opening": dir, "source": wanted }));
        }
        let app = self.app.clone();
        let id = crate::studio::profiles::id_for(&root);
        self.app
            .run_on_main_thread(move || crate::studio::profiles::on_menu(&app, &id))
            .map_err(|e| e.to_string())?;
        Ok(json!({ "opening": dir }))
    }

    fn second_instance(&self, argv: Vec<String>, profile: Option<&str>) {
        let links: Vec<url::Url> = argv
            .iter()
            .filter(|arg| is_deep_link(arg))
            .filter_map(|arg| url::Url::parse(arg).ok())
            .collect();
        let target = profile.map(PathBuf::from).filter(|dir| {
            !self
                .host
                .upgrade()
                .is_some_and(|host| crate::studio::profiles::same(host.paths.root(), dir))
        });
        let Some(dir) = target else {
            self.focus();
            self.log(&format!("second instance with {} link(s)", links.len()));
            if !links.is_empty() {
                crate::handlers::deliver_links(&self.app, links);
            }
            return;
        };
        self.log(&format!(
            "second instance for profile {} with {} link(s)",
            dir.display(),
            links.len()
        ));
        let app = self.app.clone();
        let id = crate::studio::profiles::id_for(&dir);
        let _ = self.app.run_on_main_thread(move || {
            crate::studio::profiles::on_menu(&app, &id);
            if !links.is_empty() {
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || {
                    crate::handlers::deliver_links(&handle, links);
                });
            }
        });
    }

    fn sign_in_link(&self, url: &str) -> bool {
        let Ok(host) = self.profile() else {
            return false;
        };
        let claimed = crate::handlers::take_offered_sign_in(&host, url);
        self.log(&format!(
            "sign-in link offered by another profile: {}",
            if claimed { "taken" } else { "not ours" }
        ));
        claimed
    }

    fn push_token(&self, token: Option<String>) {
        self.log(&match &token {
            Some(token) => format!("push token from the sidecar ({} chars)", token.len()),
            None => "push is off in the sidecar".to_string(),
        });
        let Some(host) = self.host.upgrade() else {
            return;
        };
        let Some(slot) = host.get::<TokenSlot>() else {
            return;
        };
        if let Some(fresh) = slot.set(token) {
            crate::bridge::push_event(&host, "OnFetchFcmToken", json!({ "token": fresh }));
        }
    }

    fn push_message(&self, push: Push) {
        let Some(host) = self.host.upgrade() else {
            return;
        };
        let delivery = deliver_push(&host, push, false);
        crate::studio::record(&host, "push", delivery.received());
    }

    fn permit(&self, area: &str) -> Result<(), String> {
        let area = crate::studio::state::Area::parse(area).ok_or("unknown area")?;
        crate::studio::agent_may(&*self.profile()?, area)
            .map_err(|e| format!("{}: {}", e.code, e.message))
    }

    fn studio(&self, method: &str, params: &Value) -> Result<Value, Value> {
        let host = self.profile().map_err(|message| {
            crate::studio::state::StudioError::unavailable(&message).to_json()
        })?;
        crate::studio::handle_sock(&host, method, params).map_err(|e| e.to_json())
    }

    fn profiles_list(&self) -> Value {
        crate::studio::switcher::listing(&self.app)
    }

    fn page(&self, method: &str, params: &Value) -> Result<Value, Value> {
        let host = self.profile().map_err(|message| {
            crate::studio::state::StudioError::unavailable(&message).to_json()
        })?;
        crate::studio::input::request(&host, method, params).map_err(|e| e.to_json())
    }

    fn profiles_show(&self, dir: &str, rev: Option<u64>) -> Result<Value, String> {
        let root = PathBuf::from(dir);
        on_main(&self.app, move |app| {
            crate::studio::switcher::check_rev(app, rev)?;
            let host =
                crate::studio::profiles::host_for(app, &root).inspect_err(|_| settle(app))?;
            crate::studio::profiles::show(&host);
            crate::shell_ui::panes_changed(app);
            Ok(crate::studio::switcher::panes(app))
        })
    }

    fn profiles_close(&self, dir: &str) -> Result<Value, String> {
        crate::studio::manage::close(&self.app, std::path::Path::new(dir))
    }

    fn profiles_split(&self, request: crate::shell_sock::SplitRequest) -> Result<Value, String> {
        on_main(&self.app, move |app| {
            crate::studio::switcher::check_rev(app, request.rev)?;
            let ids = request
                .dirs
                .iter()
                .flatten()
                .map(|dir| {
                    crate::studio::profiles::host_for(app, std::path::Path::new(dir))
                        .map(|host| host.id.clone())
                })
                .collect::<Result<Vec<_>, String>>()
                .inspect_err(|_| settle(app))?;
            let listing = crate::studio::switcher::arrange(app, ids, &request)?;
            crate::shell_ui::panes_changed(app);
            Ok(listing)
        })
    }

    fn window_place(
        &self,
        place: crate::studio::panel::Place,
        rev: Option<u64>,
    ) -> Result<Value, String> {
        on_main(&self.app, move |app| {
            crate::studio::switcher::place(app, place, rev)
        })
    }
}

fn settle(app: &AppHandle) {
    if let Some(window) = crate::window::main_window(app) {
        if let Err(error) = crate::window::recreate_main(app) {
            logs::shell_warn(&format!(
                "a profile's DoU view could not be added again: {error}"
            ));
        }
        crate::studio::apply(&window);
    }
    crate::shell_ui::panes_changed(app);
}

const MAIN_THREAD_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

pub(crate) fn on_main<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let (sender, receiver) = std::sync::mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = sender.send(work(&handle));
    })
    .map_err(|e| e.to_string())?;
    receiver
        .recv_timeout(MAIN_THREAD_WAIT)
        .map_err(|error| match error {
            std::sync::mpsc::RecvTimeoutError::Timeout => {
                "the window did not answer in time; the change may still apply".to_string()
            }
            std::sync::mpsc::RecvTimeoutError::Disconnected => {
                "the window dropped the change before it ran".to_string()
            }
        })?
}

fn focus_route(app: &AppHandle) -> Route {
    match crate::window::main_window(app) {
        Some(window) => crate::fcm::route(
            window.is_visible().unwrap_or(false),
            window.is_focused().unwrap_or(false),
            window.is_minimized().unwrap_or(true),
        ),
        None => Route::Os,
    }
}

pub struct Delivery {
    pub route: &'static str,
    os_notifications: Option<OsNotifications>,
}

impl Delivery {
    fn without_os(route: &'static str) -> Self {
        Self {
            route,
            os_notifications: None,
        }
    }

    fn os(setting: OsNotifications) -> Self {
        Self {
            route: "os",
            os_notifications: Some(setting),
        }
    }

    fn received(&self) -> Value {
        self.noted(json!({ "test": false, "route": self.route }))
    }

    pub fn noted(&self, mut answer: Value) -> Value {
        if let (Some(setting), Some(fields)) = (self.os_notifications, answer.as_object_mut()) {
            fields.insert("osNotifications".to_string(), json!(setting.name()));
        }
        answer
    }
}

fn os_push_log(presented: bool, setting: OsNotifications) -> Option<&'static str> {
    match (presented, setting) {
        (false, _) => Some("a push was not shown: no title or the OS refused it"),
        (true, OsNotifications::Off) => {
            Some("a push went to the OS, but macOS notifications are off for this app")
        }
        (true, _) => None,
    }
}

pub fn deliver_push(host: &ProfileHost, push: Push, test: bool) -> Delivery {
    if !test {
        crate::handlers::record_push_mark(host, &crate::fcm::context_of(&push.data));
    }
    let route = match crate::studio::notify_mode(host) {
        NotifyMode::Auto => focus_route(host.app()),
        NotifyMode::Inapp => Route::InApp,
        NotifyMode::Os => Route::Os,
        NotifyMode::Off => {
            host.log("a push was kept to the log: notifications are off in the Studio");
            return Delivery::without_os("off");
        }
    };
    let route = crate::fcm::for_profile(route, host.is_shown());
    crate::studio::switcher::count_hidden(host);
    match route {
        Route::InApp => {
            crate::bridge::push_event(
                host,
                "OnReceiveNotification",
                crate::fcm::in_app_event(&push),
            );
            Delivery::without_os("inapp")
        }
        Route::Os => {
            let path = crate::fcm::tap_path(&push.data, push.deeplink.as_deref());
            let presented = crate::handlers::present_notification(
                host,
                &push.title,
                &push.body,
                path.as_deref(),
            );
            let setting = crate::os_notifications::current();
            if let Some(line) = os_push_log(presented, setting) {
                host.log(line);
            }
            Delivery::os(setting)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_push_sent_to_the_os_carries_the_setting() {
        for (setting, name) in [
            (OsNotifications::On, "on"),
            (OsNotifications::Off, "off"),
            (OsNotifications::Unknown, "unknown"),
        ] {
            let delivery = Delivery::os(setting);
            assert_eq!(
                delivery.noted(json!({ "delivered": delivery.route })),
                json!({ "delivered": "os", "osNotifications": name })
            );
        }
        for route in ["inapp", "off"] {
            let delivery = Delivery::without_os(route);
            assert_eq!(
                delivery.noted(json!({ "delivered": delivery.route })),
                json!({ "delivered": route })
            );
        }
    }

    #[test]
    fn the_event_of_a_real_push_carries_the_setting_and_no_text() {
        assert_eq!(
            Delivery::os(OsNotifications::Off).received(),
            json!({ "test": false, "route": "os", "osNotifications": "off" })
        );
        assert_eq!(
            Delivery::without_os("inapp").received(),
            json!({ "test": false, "route": "inapp" })
        );
    }

    #[test]
    fn a_push_the_os_took_is_logged_only_while_notifications_are_off() {
        assert!(os_push_log(true, OsNotifications::Off).is_some_and(|l| l.contains("are off")));
        assert_eq!(os_push_log(true, OsNotifications::On), None);
        assert_eq!(os_push_log(true, OsNotifications::Unknown), None);
        assert!(os_push_log(false, OsNotifications::Off).is_some_and(|l| l.contains("not shown")));
    }
}
