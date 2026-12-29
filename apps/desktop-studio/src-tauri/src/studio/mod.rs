pub mod commands;
pub mod config;
pub mod engine;
pub mod env_file;
pub mod events;
pub mod input;
pub mod kind;
pub mod local_server;
pub mod manage;
pub mod mini_app;
pub mod page;
pub mod panel;
pub mod profiles;
pub mod skin;
pub mod stage_switch;
pub mod state;
pub mod switcher;
pub mod theme;

pub use panel::*;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Map, Value, json};
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{AppHandle, Emitter, Webview};

use crate::handlers::data::ShellData;
use crate::profile_host::ProfileHost;
use events::{Events, Page};
use state::{Area, Ctx, NotifyMode, Origin, Plan, State, StudioError};

pub const FILE: &str = "studio.json";
pub const CHANGED_EVENT: &str = "studio-changed";

pub struct Studio {
    path: PathBuf,
    config_path: PathBuf,
    state: Mutex<State>,
    launch: String,
    generation: AtomicU64,
    insets_sent: Mutex<[u32; 2]>,
    pub events: Events,
}

static INSETS_SHOWN: AtomicBool = AtomicBool::new(false);

fn shown_insets(state: &State) -> [u32; 2] {
    if INSETS_SHOWN.load(Ordering::SeqCst) {
        state::insets(&state.screen)
    } else {
        [0, 0]
    }
}

pub fn sandbox_allowed() -> bool {
    cfg!(debug_assertions) || crate::bridge::build_stage() == "dev"
}

fn ctx() -> Ctx {
    Ctx {
        sandbox_allowed: sandbox_allowed(),
    }
}

fn write_atomic(path: &Path, text: &str) -> std::io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, path)
}

impl Studio {
    pub fn open(path: PathBuf, config_path: PathBuf) -> Self {
        let state = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<State>(&text).ok())
            .map(State::for_new_launch)
            .unwrap_or_default();
        Self {
            path,
            config_path,
            state: Mutex::new(state),
            launch: uuid::Uuid::new_v4().simple().to_string(),
            generation: AtomicU64::new(0),
            insets_sent: Mutex::new([0, 0]),
            events: Events::default(),
        }
    }

    pub fn mirror(&self, bag: Map<String, Value>) -> page::Mirror {
        let rev = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        let state = self.snapshot();
        let mut mirror = page::mirror(&state, &self.launch, rev, bag);
        mirror.safe = shown_insets(&state);
        self.sent_insets(mirror.safe);
        mirror
    }

    pub fn startup_mirror(&self) -> page::Mirror {
        let state = self.snapshot();
        let mut mirror = page::mirror(&state, &self.launch, 0, self.startup_bag());
        mirror.safe = shown_insets(&state);
        self.sent_insets(mirror.safe);
        mirror
    }

    fn sent_insets(&self, safe: [u32; 2]) {
        *self.insets_sent.lock().unwrap_or_else(|e| e.into_inner()) = safe;
    }

    pub fn snapshot(&self) -> State {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn write(&self, next: &State) -> Result<(), StudioError> {
        let text =
            serde_json::to_string_pretty(next).map_err(|e| StudioError::failed(e.to_string()))?;
        write_atomic(&self.path, &text)
            .map_err(|e| StudioError::failed(format!("studio.json: {e}")))
    }

    pub fn set(
        &self,
        key: &str,
        value: &Value,
        origin: Origin,
        ctx: Ctx,
    ) -> Result<(State, Plan), StudioError> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let (next, entries, effects) = match state::set_many(&guard, key, value, origin, ctx) {
            Ok(outcome) => outcome,
            Err(error) => {
                drop(guard);
                self.events.push(
                    "error",
                    json!({ "key": key, "origin": origin.name(), "error": error.to_json() }),
                );
                return Err(error);
            }
        };
        self.write(&next)?;
        *guard = next.clone();
        drop(guard);
        for (key, value) in &entries {
            self.events.push(
                "changed",
                json!({ "key": state::canonical(key), "value": value, "origin": origin.name() }),
            );
        }
        Ok((next, state::plan(effects)))
    }

    pub fn set_perm(
        &self,
        area: Area,
        allowed: bool,
        origin: Origin,
    ) -> Result<State, StudioError> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let next = state::set_perm(&guard, area, allowed, origin)?;
        self.write(&next)?;
        *guard = next.clone();
        drop(guard);
        self.events.push(
            "changed",
            json!({ "key": format!("perms.{}", area.name()), "value": allowed, "origin": origin.name() }),
        );
        Ok(next)
    }

    fn startup_bag(&self) -> Map<String, Value> {
        let stored = std::fs::read_to_string(&self.config_path)
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .unwrap_or(Value::Null);
        config::bag(|key| stored.get(key).cloned())
    }
}

fn studio(host: &ProfileHost) -> Option<Arc<Studio>> {
    host.get::<Studio>()
}

pub fn install(host: &ProfileHost) {
    let paths = &host.paths;
    host.put(Arc::new(Studio::open(
        paths.root().join(FILE),
        crate::handlers::data::data_dir(paths.root()).join("config.json"),
    )));
}

pub fn screen_of(host: &ProfileHost) -> state::Screen {
    studio(host).map_or_else(state::Screen::default, |s| s.snapshot().screen)
}

pub fn show_insets(app: &AppHandle, expanded: bool) {
    INSETS_SHOWN.store(expanded, Ordering::SeqCst);
    for host in panel::shown(app).hosts {
        let Some(studio) = studio(&host) else {
            continue;
        };
        if *studio.insets_sent.lock().unwrap_or_else(|e| e.into_inner())
            != shown_insets(&studio.snapshot())
        {
            let _ = eval_on_target(&host, page::live(&current_mirror(&host, &studio)));
        }
    }
}

pub fn target(host: &ProfileHost) -> Option<Webview> {
    host.main_webview()
}

fn shell_data(host: &ProfileHost) -> Option<Arc<ShellData>> {
    host.get::<ShellData>()
}

fn read_config(host: &ProfileHost) -> impl Fn(&str) -> Option<Value> + use<> {
    let data = shell_data(host);
    move |key: &str| data.as_ref().and_then(|d| d.config.get(key).ok().flatten())
}

fn current_mirror(host: &ProfileHost, studio: &Studio) -> page::Mirror {
    studio.mirror(config::bag(read_config(host)))
}

pub fn config_written(host: &ProfileHost) {
    if let Some(studio) = studio(host) {
        let mirror = current_mirror(host, &studio);
        if let Some(webview) = target(host) {
            let _ = webview.eval(page::store_only(&mirror));
        }
    }
}

pub fn notify_mode(host: &ProfileHost) -> NotifyMode {
    studio(host).map_or(NotifyMode::Auto, |s| s.snapshot().notify.mode)
}

pub fn record(host: &ProfileHost, kind: &str, data: Value) {
    if let Some(studio) = studio(host) {
        studio.events.push(kind, data);
    }
}

pub fn globals_patch(studio: Option<&Studio>) -> Value {
    let mode = studio
        .map(|s| s.snapshot().checkout.mode)
        .unwrap_or_default();
    json!({ "checkout": page::checkout_list(mode) })
}

pub fn bootstrap_script(studio: Option<&Studio>) -> String {
    let mirror = match studio {
        Some(studio) => studio.startup_mirror(),
        None => page::mirror(&State::default(), "", 0, Map::new()),
    };
    page::bootstrap(&mirror, sandbox_allowed())
}

pub fn on_page_load(host: &ProfileHost, webview: &Webview, payload: &PageLoadPayload<'_>) {
    let Some(studio) = studio(host) else {
        return;
    };
    if payload.event() != PageLoadEvent::Finished {
        return;
    }
    let mirror = current_mirror(host, &studio);
    let _ = webview.eval(page::live(&mirror));
    studio.events.push(
        "page",
        json!({ "event": "finished", "path": payload.url().path() }),
    );
}

pub fn view(host: &ProfileHost) -> Value {
    let Some(studio) = studio(host) else {
        return Value::Null;
    };
    let app = host.app();
    let state = studio.snapshot();
    let source = crate::shell_sock::Host::app_source(&crate::shell_host::ShellHost::of(host));
    json!({
        "state": state,
        "app": config::app_view(read_config(host)),
        "source": source,
        "envFile": env_file::view(&host.paths),
        "server": server_view(host, &source),
        "engine": engine_view(host),
        "devices": state::DEVICES,
        "osNotifications": crate::os_notifications::current().name(),
        "sandboxAllowed": sandbox_allowed(),
        "panel": { "expanded": panel::is_expanded(app) },
        "tokens": {
            "light": theme::preset(&state.theme, "light"),
            "dark": theme::preset(&state.theme, "dark"),
            "effective": theme::effective(&state.theme),
        },
        "cursor": studio.events.latest(),
        "keys": state::KEYS
            .iter()
            .map(|(key, takes)| json!({ "key": key, "takes": takes }))
            .collect::<Vec<_>>(),
    })
}

pub fn engine_status(host: &ProfileHost) -> Option<crate::sidecar::Status> {
    host.get::<crate::agent::Agent>()
        .and_then(|agent| agent.sidecar().map(|sidecar| sidecar.status()))
}

pub fn engine_view(host: &ProfileHost) -> Value {
    use crate::sidecar::Status;
    match engine_status(host) {
        None => json!({ "status": "off" }),
        Some(Status::Starting) => json!({ "status": "starting" }),
        Some(Status::Running) => json!({ "status": "running" }),
        Some(Status::Attached) => json!({ "status": "attached" }),
        Some(Status::Stopped) => json!({ "status": "stopped" }),
        Some(Status::Failed(message)) => failure_view(&message),
    }
}

pub fn failure_view(message: &str) -> Value {
    match crate::sidecar::failure_reason(message) {
        Some(reason) => json!({ "status": "failed", "reason": reason }),
        None => json!({ "status": "failed", "message": message }),
    }
}

pub fn show_start_page(host: &ProfileHost) {
    let (Some(view), Some(start)) = (host.main_webview(), crate::runtime_link::start_url()) else {
        return;
    };
    if !view
        .url()
        .is_ok_and(|url| crate::runtime_link::is_start_page(&url))
    {
        let _ = view.navigate(start);
    }
}

fn restart_engine(host: &ProfileHost) -> &'static str {
    let Some(sidecar) = host
        .get::<crate::agent::Agent>()
        .and_then(|agent| agent.sidecar().cloned())
    else {
        return "off";
    };
    let Some(spec) = crate::sidecar::serve_spec(&host.paths) else {
        return "off";
    };
    let attached = sidecar.status() == crate::sidecar::Status::Attached;
    sidecar.restart(spec);
    if attached { "attached" } else { "restarting" }
}

const ENGINE_MOVE_WAIT: Duration = Duration::from_secs(10);

fn emit_when_engine_moves(host: &ProfileHost) {
    let Some(host) = crate::profile_host::find(host.app(), &host.id) else {
        return;
    };
    let weak = host.weak();
    let before = engine_view(&host);
    std::thread::spawn(move || {
        let until = std::time::Instant::now() + ENGINE_MOVE_WAIT;
        while std::time::Instant::now() < until {
            std::thread::sleep(Duration::from_millis(200));
            let Some(host) = weak.upgrade() else {
                return;
            };
            let now = engine_view(&host);
            if now != before && now["status"] != "starting" {
                emit_changed(&host);
                return;
            }
        }
    });
}

pub fn apply_env_file(
    host: &ProfileHost,
    action: env_file::Action,
    origin: Origin,
) -> Result<Value, StudioError> {
    let folder = host.paths.root().display().to_string();
    let (outcome, keys) = match action {
        env_file::Action::Set(path) => {
            let keys = env_file::set(&host.paths, Path::new(&path))
                .map_err(|message| StudioError::bad_value(env_file::KEY, &message))?;
            host.log(&format!(
                "env file set for the profile {folder}; restarting its engine"
            ));
            ("set", keys)
        }
        env_file::Action::Clear => {
            env_file::clear(&host.paths).map_err(StudioError::failed)?;
            host.log(&format!(
                "env file cleared for the profile {folder}; restarting its engine"
            ));
            ("cleared", Vec::new())
        }
    };
    let engine = restart_engine(host);
    emit_when_engine_moves(host);
    record(
        host,
        "changed",
        json!({ "key": env_file::KEY, "value": outcome, "origin": origin.name() }),
    );
    emit_changed(host);
    Ok(json!({
        "key": env_file::KEY,
        "envFile": outcome,
        "keys": keys,
        "engine": engine,
        "state": env_file::view(&host.paths),
    }))
}

fn set_env_file(host: &ProfileHost, value: &Value, origin: Origin) -> Result<Value, StudioError> {
    if origin == Origin::Agent {
        return Err(StudioError::unavailable(
            "the env file is set from the Studio panel or the env_file call of shell.sock",
        ));
    }
    let action =
        env_file::action(value).map_err(|wanted| StudioError::bad_value(env_file::KEY, &wanted))?;
    apply_env_file(host, action, origin)
}

pub fn env_file_sock(host: &ProfileHost, params: &Value) -> Result<Value, StudioError> {
    agent_may_with_studio(host, Area::Env)?;
    match env_file::socket_action(params)
        .map_err(|wanted| StudioError::bad_value("env_file", &wanted))?
    {
        None => Ok(env_file::view(&host.paths)),
        Some(action) => apply_env_file(host, action, Origin::Agent),
    }
}

pub fn server_view(host: &ProfileHost, source: &Value) -> Value {
    let local = (local_server::engine_server(&host.paths) == "local").then(local_server::probe);
    local_server::view(&host.paths, source, local)
}

fn current_source(host: &ProfileHost) -> Value {
    crate::shell_sock::Host::app_source(&crate::shell_host::ShellHost::of(host))
}

fn show_web(host: &ProfileHost, text: &str) -> Value {
    match crate::shell_sock::Host::set_app_source(&crate::shell_host::ShellHost::of(host), text) {
        Ok(outcome) => outcome,
        Err(message) => json!({ "switched": false, "error": message }),
    }
}

fn local_profile(host: &ProfileHost) -> Result<PathBuf, String> {
    let app = host.app();
    let home = tauri::Manager::path(app)
        .home_dir()
        .map_err(|_| "no home folder".to_string())?;
    let stage_root = crate::profile::default_root(&home, host.paths.stage());
    let hosted: Vec<PathBuf> = crate::profile_host::all(app)
        .into_iter()
        .map(|other| other.paths.root().to_path_buf())
        .collect();
    let entries: Vec<PathBuf> = profiles::list_with(&stage_root, &hosted)
        .into_iter()
        .map(|entry| entry.root)
        .collect();
    if let Some(root) = local_server::pick_local(&entries, &hosted) {
        return Ok(root);
    }
    let name = local_server::profile_name(crate::locale::current(app));
    let root = profiles::create_named(&stage_root, Some(name))?;
    local_server::apply(&crate::profile::Paths::new(&root)).inspect_err(|_| {
        if profiles::is_new_folder(&root) {
            let _ = std::fs::remove_dir_all(&root);
        }
    })?;
    Ok(root)
}

fn open_local(host: &ProfileHost, web: String) {
    let Some(host) = crate::profile_host::find(host.app(), &host.id) else {
        return;
    };
    let weak = host.weak();
    std::thread::spawn(move || {
        let Some(host) = weak.upgrade() else {
            return;
        };
        let app = host.app().clone();
        let root = match local_profile(&host) {
            Ok(root) => root,
            Err(message) => {
                host.log(&format!(
                    "the local server profile was not opened: {message}"
                ));
                record(
                    &host,
                    "error",
                    json!({ "key": local_server::KEY, "origin": "person", "error": { "code": "failed", "message": message } }),
                );
                emit_changed(&host);
                return;
            }
        };
        drop(host);
        let first_web = web.clone();
        let opened = crate::shell_host::on_main(&app, move |app| {
            let hosted = crate::profile_host::all(app)
                .into_iter()
                .any(|other| profiles::same(other.paths.root(), &root));
            let other = if hosted {
                profiles::host_for(app, &root)?
            } else {
                profiles::open_new_with_source(app, &root, &first_web)?
            };
            profiles::show(&other);
            crate::shell_ui::panes_changed(app);
            Ok(other)
        });
        match opened {
            Ok(other) => {
                if local_server::screen_server(&current_source(&other)) != Some("local") {
                    show_web(&other, &web);
                }
                other.log(&format!(
                    "the window shows the local server profile {}",
                    other.paths.root().display()
                ));
                emit_changed(&other);
            }
            Err(message) => crate::logs::shell_warn(&format!(
                "the local server profile was not shown: {message}"
            )),
        }
    });
}

fn set_server(host: &ProfileHost, value: &Value, origin: Origin) -> Result<Value, StudioError> {
    if origin == Origin::Agent {
        return Err(StudioError::unavailable(
            "the server is picked in the Studio panel; studio_get reads it",
        ));
    }
    let wanted = local_server::wanted(value)
        .map_err(|wanted| StudioError::bad_value(local_server::KEY, &wanted))?;
    let here = local_server::engine_server(&host.paths);
    let result = match wanted {
        local_server::Wanted::Local { web } => {
            let web = web.unwrap_or_else(|| local_server::LOCAL_WEB.to_string());
            if here == "local" {
                let screen = (local_server::screen_server(&current_source(host)) != Some("local"))
                    .then(|| show_web(host, &web));
                json!({ "key": local_server::KEY, "server": "local", "screen": screen })
            } else {
                open_local(host, web);
                json!({ "key": local_server::KEY, "server": "local", "opening": true })
            }
        }
        local_server::Wanted::Stage(stage) if stage == here => {
            let screen = (local_server::screen_server(&current_source(host)) != Some(stage))
                .then(|| show_web(host, "default"));
            json!({ "key": local_server::KEY, "server": stage, "screen": screen })
        }
        local_server::Wanted::Stage(stage) => {
            let switched = stage_switch::open_stage(host, stage)?;
            json!({ "key": local_server::KEY, "server": stage, "switched": switched })
        }
    };
    record(
        host,
        "changed",
        json!({ "key": local_server::KEY, "value": result["server"], "origin": origin.name() }),
    );
    emit_changed(host);
    Ok(result)
}

fn emit_changed(host: &ProfileHost) {
    if host.is_focused() {
        let _ = host
            .app()
            .emit_to(crate::window::STUDIO, CHANGED_EVENT, view(host));
    }
}

fn eval_on_target(host: &ProfileHost, script: String) -> Result<(), StudioError> {
    let webview = target(host).ok_or_else(|| StudioError::unavailable("the DoU view is gone"))?;
    webview
        .eval(script)
        .map_err(|e| StudioError::failed(e.to_string()))
}

fn apply_plan(host: &ProfileHost, studio: &Studio, plan: Plan) -> Result<Value, StudioError> {
    let mut outcome = json!({});
    if plan.screen
        && let Some(window) = crate::window::main_window(host.app())
    {
        panel::apply(&window);
    }
    if !plan.configs.is_empty() {
        let data = shell_data(host)
            .ok_or_else(|| StudioError::unavailable("the shell data is not open"))?;
        for (key, raw) in plan.configs {
            let written = match raw {
                Some(raw) => data.config.set(&key, Value::String(raw)),
                None => data.config.remove(&key),
            };
            written.map_err(|e| StudioError::failed(e.message()))?;
        }
    }
    for text in plan.sources {
        outcome =
            crate::shell_sock::Host::set_app_source(&crate::shell_host::ShellHost::of(host), &text)
                .map_err(StudioError::failed)?;
    }
    if plan.reload {
        eval_on_target(host, page::live_then_reload(&current_mirror(host, studio)))?;
        match outcome.as_object_mut() {
            Some(fields) => {
                fields.insert("reloaded".to_string(), Value::Bool(true));
            }
            None => outcome = json!({ "reloaded": true }),
        }
    } else if plan.live {
        let _ = eval_on_target(host, page::live(&current_mirror(host, studio)));
    }
    Ok(outcome)
}

pub const PANEL_KEY: &str = "panel.expanded";

pub fn panel_value(value: &Value) -> Result<bool, StudioError> {
    value
        .as_bool()
        .ok_or_else(|| StudioError::bad_value(PANEL_KEY, "true or false"))
}

pub fn batches_panel(key: &str, value: &Value) -> bool {
    key == "batch"
        && value
            .as_array()
            .is_some_and(|entries| entries.iter().any(|entry| entry["key"] == PANEL_KEY))
}

fn set_panel(
    host: &ProfileHost,
    studio: &Studio,
    value: &Value,
    origin: Origin,
) -> Result<Value, StudioError> {
    if origin == Origin::Agent {
        state::check_agent(&studio.snapshot(), Area::Screen)?;
    }
    let expanded = panel_value(value)?;
    panel::set_expanded(host.app(), expanded).map_err(|e| StudioError::failed(e.to_string()))?;
    studio.events.push(
        "changed",
        json!({ "key": PANEL_KEY, "value": expanded, "origin": origin.name() }),
    );
    emit_changed(host);
    Ok(
        json!({ "key": PANEL_KEY, "rev": studio.snapshot().rev, "applied": { "expanded": expanded } }),
    )
}

fn set_alone(
    host: &ProfileHost,
    studio: &Studio,
    key: &str,
    value: &Value,
    origin: Origin,
) -> Result<Value, StudioError> {
    let result = if key == PANEL_KEY {
        set_panel(host, studio, value, origin)
    } else {
        Err(StudioError::bad_value(
            "batch",
            "keys other than panel.expanded, which is set alone",
        ))
    };
    result.inspect_err(|error| {
        studio.events.push(
            "error",
            json!({ "key": key, "origin": origin.name(), "error": error.to_json() }),
        );
    })
}

fn ready(host: &ProfileHost) -> Result<Arc<Studio>, StudioError> {
    studio(host).ok_or_else(|| StudioError::unavailable("the Studio is not ready"))
}

pub fn set(
    host: &ProfileHost,
    key: &str,
    value: &Value,
    origin: Origin,
) -> Result<Value, StudioError> {
    if key == env_file::KEY {
        return set_env_file(host, value, origin);
    }
    if key == stage_switch::KEY {
        return stage_switch::set(host, value, origin);
    }
    if key == local_server::KEY {
        return set_server(host, value, origin);
    }
    let studio = ready(host)?;
    if key == PANEL_KEY || batches_panel(key, value) {
        return set_alone(host, &studio, key, value, origin);
    }
    let (state, plan) = studio.set(key, value, origin, ctx())?;
    let applied = apply_plan(host, &studio, plan);
    if let Err(error) = &applied {
        studio.events.push(
            "error",
            json!({ "key": key, "origin": origin.name(), "error": error.to_json() }),
        );
    }
    emit_changed(host);
    let applied = applied?;
    Ok(json!({ "key": state::canonical(key), "rev": state.rev, "applied": applied }))
}

pub fn set_perm(
    host: &ProfileHost,
    area: Area,
    allowed: bool,
    origin: Origin,
) -> Result<Value, StudioError> {
    let state = ready(host)?.set_perm(area, allowed, origin)?;
    emit_changed(host);
    Ok(json!({ "perms": state.perms, "rev": state.rev }))
}

pub fn events_after(host: &ProfileHost, cursor: u64, timeout_ms: u64) -> Result<Page, StudioError> {
    Ok(ready(host)?
        .events
        .after(cursor, Duration::from_millis(timeout_ms)))
}

pub fn agent_may(host: &ProfileHost, area: Area) -> Result<(), StudioError> {
    match studio(host) {
        Some(studio) => state::check_agent(&studio.snapshot(), area),
        None => Ok(()),
    }
}

pub fn agent_may_with_studio(host: &ProfileHost, area: Area) -> Result<(), StudioError> {
    match studio(host) {
        Some(studio) => state::check_agent(&studio.snapshot(), area),
        None => Err(StudioError::not_allowed(area)),
    }
}

pub const ROOM_MAX: usize = 128;

fn plain_id(params: &Value, name: &str) -> Result<Option<String>, StudioError> {
    match &params[name] {
        Value::Null => Ok(None),
        Value::String(id)
            if !id.is_empty()
                && id.len() <= ROOM_MAX
                && id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':')) =>
        {
            Ok(Some(id.clone()))
        }
        _ => Err(StudioError::bad_value(
            &format!("studio.push {name}"),
            "an id of letters, digits and - _ . :",
        )),
    }
}

pub fn push_of(params: &Value) -> Result<crate::fcm::Push, StudioError> {
    let title = params["title"].as_str().unwrap_or_default().trim();
    if title.is_empty() {
        return Err(StudioError::bad_value("studio.push", "a title"));
    }
    let room = plain_id(params, "roomId")?;
    let deeplink = room.map(|id| format!("chatic://channel?channelId={id}"));
    let mut data = Map::new();
    if let Some(link) = &deeplink {
        data.insert("link".to_string(), Value::String(link.clone()));
    }
    for (param, key) in [("cid", "cid"), ("sid", "sid")] {
        if let Some(id) = plain_id(params, param)? {
            data.insert(key.to_string(), Value::String(id));
        }
    }
    Ok(crate::fcm::Push {
        title: crate::fcm::clip(title, crate::fcm::TITLE_MAX),
        body: crate::fcm::clip(
            params["body"].as_str().unwrap_or_default().trim(),
            crate::fcm::BODY_MAX,
        ),
        deeplink,
        data,
    })
}

pub fn test_prefix(lang: crate::locale::Lang) -> &'static str {
    match lang {
        crate::locale::Lang::Ko => "[테스트] ",
        crate::locale::Lang::En => "[Test] ",
    }
}

pub fn marked_as_test(mut push: crate::fcm::Push, lang: crate::locale::Lang) -> crate::fcm::Push {
    push.title = crate::fcm::clip(
        &format!("{}{}", test_prefix(lang), push.title),
        crate::fcm::TITLE_MAX,
    );
    push.data.insert("test".to_string(), Value::Bool(true));
    push
}

pub fn push(host: &ProfileHost, params: &Value, origin: Origin) -> Result<Value, StudioError> {
    if origin == Origin::Agent {
        agent_may(host, Area::Notify)?;
    }
    let push = marked_as_test(push_of(params)?, crate::locale::current(host.app()));
    let title = push.title.clone();
    let delivery = crate::shell_host::deliver_push(host, push, true);
    record(
        host,
        "push",
        delivery.noted(
            json!({ "test": true, "title": title, "route": delivery.route, "origin": origin.name() }),
        ),
    );
    Ok(delivery.noted(json!({ "delivered": delivery.route })))
}

pub fn handle_sock(host: &ProfileHost, method: &str, params: &Value) -> Result<Value, StudioError> {
    match method {
        "studio.get" => Ok(view(host)),
        "studio.set" => {
            let key = params["key"]
                .as_str()
                .ok_or_else(|| StudioError::bad_value("studio.set", "{ key, value }"))?;
            let value = params.get("value").cloned().unwrap_or(Value::Null);
            set(host, key, &value, Origin::Agent)
        }
        "studio.events" => {
            agent_may(host, Area::Events)?;
            let page = events_after(
                host,
                params["cursor"].as_u64().unwrap_or(0),
                params["timeoutMs"].as_u64().unwrap_or(0),
            )?;
            serde_json::to_value(page).map_err(|e| StudioError::failed(e.to_string()))
        }
        "studio.push" => push(host, params, Origin::Agent),
        "env_file" => env_file_sock(host, params),
        other => Err(StudioError::unknown_key(other)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failure_with_a_reason_shows_the_reason_and_not_the_engine_output() {
        let line = "/Users/me/x: This build has no dev preset. Use --env-file.";
        let view = failure_view(&format!("{}: {line}", crate::sidecar::NO_SERVER));
        assert_eq!(view, json!({ "status": "failed", "reason": "no_server" }));
        assert!(!view.to_string().contains("/Users"));
        assert_eq!(
            failure_view("dou keeps stopping; see logs/node.log"),
            json!({ "status": "failed", "message": "dou keeps stopping; see logs/node.log" })
        );
    }

    fn opened() -> (tempfile::TempDir, Studio) {
        let dir = tempfile::tempdir().expect("dir");
        let studio = Studio::open(dir.path().join(FILE), dir.path().join("config.json"));
        (dir, studio)
    }

    const DEV: Ctx = Ctx {
        sandbox_allowed: true,
    };

    #[test]
    fn the_state_survives_a_restart_in_studio_json() {
        let (dir, studio) = opened();
        studio
            .set("net.offline", &json!(true), Origin::Person, DEV)
            .expect("set");
        studio
            .set("notify.mode", &json!("off"), Origin::Agent, DEV)
            .expect("set");
        studio
            .set(
                "theme.token.--primary",
                &json!("330 80% 60%"),
                Origin::Person,
                DEV,
            )
            .expect("set");
        studio
            .set_perm(Area::Env, true, Origin::Person)
            .expect("perm");
        let again = Studio::open(dir.path().join(FILE), dir.path().join("config.json"));
        let back = again.snapshot();
        assert_eq!(back.rev, 4);
        assert!(back.perms.allows(Area::Env));
        assert_eq!(back.theme, studio.snapshot().theme);
        assert!(
            !back.net.offline,
            "the network starts online on every launch"
        );
        assert_eq!(back.notify.mode, NotifyMode::Auto);
    }

    #[test]
    fn a_broken_file_starts_from_the_defaults() {
        let dir = tempfile::tempdir().expect("dir");
        std::fs::write(dir.path().join(FILE), "{ nope").expect("write");
        let studio = Studio::open(dir.path().join(FILE), dir.path().join("config.json"));
        assert_eq!(studio.snapshot(), State::default());
    }

    #[test]
    fn every_change_and_refusal_is_an_event() {
        let (_dir, studio) = opened();
        studio
            .set("net.offline", &json!(true), Origin::Agent, DEV)
            .expect("set");
        let refused = studio
            .set("env.source", &json!("dev"), Origin::Agent, DEV)
            .expect_err("refused");
        assert_eq!(refused.code, "not_allowed");
        assert!(studio.set_perm(Area::Env, true, Origin::Agent).is_err());
        let page = studio.events.after(0, Duration::ZERO);
        assert_eq!(page.events.len(), 2);
        assert_eq!(page.events[0].kind, "changed");
        assert_eq!(page.events[0].data["key"], "net.offline");
        assert_eq!(page.events[0].data["origin"], "agent");
        assert_eq!(page.events[1].kind, "error");
        assert_eq!(page.events[1].data["error"]["area"], "env");
        assert!(!studio.snapshot().perms.allows(Area::Env));
    }

    #[test]
    fn the_panel_key_takes_a_boolean_and_is_listed() {
        assert!(panel_value(&json!(true)).expect("true"));
        assert!(!panel_value(&json!(false)).expect("false"));
        assert_eq!(
            panel_value(&json!("yes")).expect_err("text").to_json()["code"],
            "bad_value"
        );
        assert!(state::KEYS.iter().any(|(key, _)| *key == PANEL_KEY));
        assert!(batches_panel(
            "batch",
            &json!([{ "key": "screen.zoom", "value": 90 }, { "key": PANEL_KEY, "value": true }])
        ));
        assert!(!batches_panel(
            "batch",
            &json!([{ "key": "screen.zoom", "value": 90 }])
        ));
        assert!(!batches_panel(PANEL_KEY, &json!(true)));
    }

    #[test]
    fn a_mirror_records_the_insets_it_carries() {
        let (_dir, studio) = opened();
        *studio.insets_sent.lock().expect("lock") = [u32::MAX, u32::MAX];
        let mirror = studio.mirror(Map::new());
        assert_eq!(*studio.insets_sent.lock().expect("lock"), mirror.safe);
        *studio.insets_sent.lock().expect("lock") = [u32::MAX, u32::MAX];
        let first = studio.startup_mirror();
        assert_eq!(*studio.insets_sent.lock().expect("lock"), first.safe);
    }

    #[test]
    fn a_batch_is_one_write_with_an_event_per_key() {
        let (dir, studio) = opened();
        let (state, plan) = studio
            .set(
                state::BATCH_KEY,
                &json!([
                    { "key": "net.latencyMs", "value": 400 },
                    { "key": "screen.zoom", "value": 75 },
                ]),
                Origin::Person,
                DEV,
            )
            .expect("batch");
        assert_eq!(state.rev, 1);
        assert!(plan.screen && plan.live && !plan.reload);
        let page = studio.events.after(0, Duration::ZERO);
        let keys: Vec<_> = page.events.iter().map(|e| e.data["key"].clone()).collect();
        assert_eq!(keys, vec![json!("net.latencyMs"), json!("screen.zoom")]);
        let again = Studio::open(dir.path().join(FILE), dir.path().join("config.json"));
        assert_eq!(again.snapshot().screen.zoom, 75);
    }

    #[test]
    fn a_refused_change_leaves_the_file_alone() {
        let (dir, studio) = opened();
        assert!(
            studio
                .set("net.latencyMs", &json!("slow"), Origin::Person, DEV)
                .is_err()
        );
        assert!(!dir.path().join(FILE).exists());
    }

    #[test]
    fn the_startup_bag_reads_only_shell_keys_from_config_json() {
        let (dir, studio) = opened();
        std::fs::write(
            dir.path().join("config.json"),
            r#"{ "ui.theme": "\"dark\"", "api": "\"x\"" }"#,
        )
        .expect("write");
        let bag = studio.startup_bag();
        assert_eq!(Value::Object(bag), json!({ "ui.theme": "\"dark\"" }));
    }

    #[test]
    fn a_test_push_needs_a_title_and_a_plain_room_id() {
        let push =
            push_of(&json!({ "title": " Alex ", "body": "hi", "roomId": "c1" })).expect("push");
        assert_eq!(push.title, "Alex");
        assert_eq!(push.body, "hi");
        assert_eq!(
            push.deeplink.as_deref(),
            Some("chatic://channel?channelId=c1")
        );
        assert_eq!(
            crate::fcm::tap_path(&push.data, push.deeplink.as_deref()).as_deref(),
            Some("/channel?channelId=c1")
        );
        let plain = push_of(&json!({ "title": "A" })).expect("no room");
        assert!(plain.deeplink.is_none());
        assert!(plain.data.is_empty());
        for bad in [
            json!({}),
            json!({ "title": "  " }),
            json!({ "title": "A", "roomId": "a/b" }),
            json!({ "title": "A", "roomId": 3 }),
            json!({ "title": "A", "roomId": "" }),
        ] {
            assert_eq!(push_of(&bad).expect_err("bad").code, "bad_value");
        }
    }

    #[test]
    fn each_mirror_of_a_launch_is_newer_and_the_startup_one_is_oldest() {
        let (_dir, studio) = opened();
        let first = studio.startup_mirror();
        let a = studio.mirror(Map::new());
        let b = studio.mirror(Map::new());
        assert_eq!(first.rev, 0);
        assert!(a.rev > first.rev && b.rev > a.rev);
        assert_eq!(a.launch, first.launch);
        let (_other, next_launch) = opened();
        assert_ne!(next_launch.startup_mirror().launch, first.launch);
    }

    #[test]
    fn a_test_push_carries_the_cloud_and_site() {
        let push = push_of(&json!({ "title": "A", "roomId": "c1", "cid": "k1", "sid": "s1" }))
            .expect("push");
        assert_eq!(push.data["cid"], "k1");
        assert_eq!(push.data["sid"], "s1");
        assert_eq!(
            crate::fcm::tap_path(&push.data, push.deeplink.as_deref()).as_deref(),
            Some("/channel?channelId=c1&cid=k1&sid=s1")
        );
        assert!(push_of(&json!({ "title": "A", "cid": "a b" })).is_err());
    }

    #[test]
    fn a_test_push_says_so_in_the_title_and_the_event_data() {
        let push = push_of(&json!({ "title": "DoU", "body": "Your code is 1234", "roomId": "c1" }))
            .expect("push");
        let en = marked_as_test(push.clone(), crate::locale::Lang::En);
        assert_eq!(en.title, "[Test] DoU");
        assert_eq!(en.body, "Your code is 1234");
        assert_eq!(en.data["test"], true);
        let ko = marked_as_test(push, crate::locale::Lang::Ko);
        assert_eq!(ko.title, "[테스트] DoU");
        let event = crate::fcm::in_app_event(&ko);
        assert_eq!(event["notification"]["title"], "[테스트] DoU");
        assert_eq!(event["notification"]["data"]["test"], true);
        assert_eq!(
            crate::fcm::tap_path(&ko.data, ko.deeplink.as_deref()).as_deref(),
            Some("/channel?channelId=c1")
        );
        let long = push_of(&json!({ "title": "x".repeat(crate::fcm::TITLE_MAX) })).expect("long");
        let clipped = marked_as_test(long, crate::locale::Lang::En);
        assert!(clipped.title.starts_with("[Test] "));
        assert_eq!(clipped.title.chars().count(), crate::fcm::TITLE_MAX);
    }

    #[test]
    fn the_globals_patch_follows_the_checkout_mode() {
        assert_eq!(
            page::checkout_list(state::CheckoutMode::None),
            Vec::<&str>::new()
        );
        assert_eq!(page::checkout_list(state::CheckoutMode::Web), ["web"]);
        assert_eq!(globals_patch(None)["checkout"], json!([]));
    }
}
