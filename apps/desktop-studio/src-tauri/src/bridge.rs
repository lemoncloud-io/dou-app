use std::path::Path;
use std::sync::Arc;

use bridge_host::{BRIDGE_VERSION, BridgeHost, Config};
use tauri::ipc::CapabilityBuilder;
use tauri::{Manager, Webview};
use url::Url;

use crate::globals::{ShellInfo, init_script, language_subtag};
use crate::profile::Paths;
use crate::profile_host::{ProfileHost, Scoped};

pub struct Bridge {
    host: Arc<BridgeHost>,
    pub(crate) origin: String,
    limits: crate::handlers::limits::Limits,
}

impl Bridge {
    /// Lets a command other than `bridge_request` through the same guards:
    /// the caller is the DoU window's page, and the kind is within its rate.
    pub(crate) fn admit(&self, webview: &Webview, kind: &str) -> Result<(), String> {
        let url = webview.url().map_err(|e| e.to_string())?;
        caller_is_web(&url, &self.origin)?;
        self.limits
            .admit(kind, 0)
            .map_err(|refusal| refusal.message().to_string())
    }

    pub(crate) fn admit_web(&self, webview: &Webview) -> Result<(), String> {
        let url = webview.url().map_err(|e| e.to_string())?;
        caller_is_web(&url, &self.origin)
    }
}

pub fn origin_of(address: &str) -> Option<String> {
    let parsed = Url::parse(address).ok()?;
    if matches!(parsed.host(), Some(url::Host::Ipv6(_))) {
        return None;
    }
    if parsed.scheme() != "https" && !is_loopback(&parsed) {
        return None;
    }
    Some(parsed.origin().ascii_serialization())
}

pub fn is_loopback(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
}

const ENGINE_DEVICE_ID_KEY: &str = "chatic-device-id";

fn engine_device_id(node_dir: &Path) -> Option<String> {
    let text = std::fs::read_to_string(node_dir.join("plain.json")).ok()?;
    let stored: serde_json::Value = serde_json::from_str(&text).ok()?;
    let id = stored.get(ENGINE_DEVICE_ID_KEY)?.as_str()?.trim();
    (!id.is_empty()).then(|| id.to_string())
}

pub fn profile_device_id(paths: &Paths) -> String {
    let path = paths.device_id();
    match engine_device_id(&paths.node_dir()) {
        Some(id) => {
            if std::fs::read_to_string(&path)
                .map(|t| t.trim() != id)
                .unwrap_or(true)
            {
                let _ = std::fs::write(&path, &id);
            }
            id
        }
        None => device_id(&path),
    }
}

pub(crate) fn device_id(path: &Path) -> String {
    if let Ok(text) = std::fs::read_to_string(path) {
        let text = text.trim();
        if !text.is_empty() {
            return text.to_string();
        }
    }
    let id = uuid::Uuid::new_v4().to_string();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(path, &id);
    id
}

pub fn push_event(host: &ProfileHost, event_type: &str, data: serde_json::Value) {
    if let Some(bridge) = host.get::<Bridge>() {
        bridge.host.push_event(event_type, data);
    }
}

pub fn push_failure(host: &ProfileHost, event_type: &str, code: &str, message: &str) {
    if let Some(bridge) = host.get::<Bridge>() {
        bridge.host.push_failure(event_type, code, message);
    }
}

pub fn reset_ready(host: &ProfileHost) {
    if let Some(bridge) = host.get::<Bridge>() {
        bridge.host.reset_ready();
    }
}

pub fn origin(host: &ProfileHost) -> Option<String> {
    host.get::<Bridge>().map(|bridge| bridge.origin.clone())
}

fn push_to_web(host: &ProfileHost, origin: &str, message: &str) {
    let Some(window) = host.main_webview() else {
        return;
    };
    let literal = serde_json::Value::String(message.to_string());
    let guard = serde_json::Value::String(origin.to_string());
    let script = format!(
        "if (location.origin === {guard}) window.dispatchEvent(new MessageEvent('message', {{ data: {literal} }}));"
    );
    let _ = window.eval(script);
}

pub struct Installed {
    pub init_script: String,
}

pub fn legacy_key_service(identifier: &str) -> Option<&'static str> {
    match identifier {
        "io.chatic.dou.studio" => Some("io.chatic.desktop.tauri.prod"),
        "io.chatic.dou.studio.dev" => Some("io.chatic.desktop.tauri"),
        _ => None,
    }
}

pub fn build_stage() -> &'static str {
    option_env!("DOU_STAGE").unwrap_or(if cfg!(debug_assertions) {
        "dev"
    } else {
        "prod"
    })
}

pub fn web_stage<'a>(shell_stage: &'a str, origin: &str, default_web: &str) -> &'a str {
    if origin_of(default_web).as_deref() == Some(origin) {
        shell_stage
    } else {
        "dev"
    }
}

pub fn install(
    host: &Arc<ProfileHost>,
    web_url: &str,
    key_account: &str,
) -> Result<Installed, String> {
    let app = host.app();
    let paths = &host.paths;
    let stage = paths.stage().to_string();

    let sender = host.weak();
    let mut bridge = BridgeHost::new(Config {
        version: BRIDGE_VERSION.to_string(),
        send_to_web: Arc::new(move |message| {
            if let Some(host) = sender.upgrade()
                && let Some(origin) = origin(&host)
            {
                push_to_web(&host, &origin, &message);
            }
        }),
        sub_webview_open_scope: Some("reviewed".to_string()),
        sub_webview_context: None,
        max_message_length: None,
    });

    let keys: Box<dyn vault::KeySource> =
        if cfg!(debug_assertions) && std::env::var_os("DOU_VAULT_KEY_FILE").is_some() {
            Box::new(vault::FileKeys::new(paths.vault_key()))
        } else {
            Box::new(
                vault::KeyringKeys::new(&app.config().identifier, key_account)
                    .adopting(legacy_key_service(&app.config().identifier)),
            )
        };
    let vault = Arc::new(vault::Vault::open(
        paths.secrets_for(&app.config().identifier, build_stage()),
        keys,
    ));
    crate::handlers::register_all(
        &mut bridge,
        &crate::handlers::Context {
            app: app.clone(),
            host: host.weak(),
            vault,
            stage,
            data_dir: crate::handlers::data::data_dir(paths.root()),
            app_version: app.package_info().version.to_string(),
        },
    );
    retarget_with(host, web_url, Arc::new(bridge))
}

pub fn retarget(host: &Arc<ProfileHost>, web_url: &str) -> Result<Installed, String> {
    let bridge = host
        .get::<Bridge>()
        .ok_or_else(|| "the bridge is not installed".to_string())?;
    retarget_with(host, web_url, bridge.host.clone())
}

fn retarget_with(
    host: &Arc<ProfileHost>,
    web_url: &str,
    bridge: Arc<BridgeHost>,
) -> Result<Installed, String> {
    let app = host.app();
    let origin =
        origin_of(web_url).ok_or_else(|| format!("not a usable web address: {web_url}"))?;
    let stage = host.paths.stage();
    let paths = &host.paths;
    let info = ShellInfo {
        device_id: profile_device_id(paths),
        stage: web_stage(stage, &origin, &crate::window::web_url_for(stage)).to_string(),
        version: app.package_info().version.to_string(),
        language: language_subtag(sys_locale::get_locale().as_deref()),
        model: std::env::consts::OS.to_string(),
    };
    let studio = host.get::<crate::studio::Studio>();
    let script = format!(
        "{}\n{}\n{}",
        init_script(&info, &origin, studio.as_deref()),
        crate::handlers::back::input_script(&origin),
        crate::studio::switcher::pane_script(&origin)
    );

    app.add_capability(
        CapabilityBuilder::new(format!("web-bridge-{}", host.id))
            .remote(format!("{origin}/*"))
            .webview(host.main_label())
            .permission("allow-bridge-request")
            .permission("allow-log-event")
            .permission("allow-back-pressed")
            .permission("allow-pane-pointer")
            .permission("allow-page-reply"),
    )
    .map_err(|e| e.to_string())?;

    host.put(Arc::new(crate::studio::input::PageReplies::default()));
    host.put(Arc::new(Bridge {
        host: bridge,
        origin,
        limits: crate::handlers::limits::Limits::default(),
    }));
    Ok(Installed {
        init_script: script,
    })
}

#[tauri::command]
pub async fn bridge_request(
    webview: Webview,
    bridge: Scoped<Bridge>,
    message: String,
) -> Result<(), String> {
    let url = webview.url().map_err(|e| e.to_string())?;
    caller_is_web(&url, &bridge.origin)?;
    let request = (message.len() <= crate::handlers::limits::LARGEST_MESSAGE)
        .then(|| serde_json::from_str::<serde_json::Value>(&message).ok())
        .flatten();
    let kind = request
        .as_ref()
        .and_then(|request| request["type"].as_str())
        .unwrap_or_default();
    if let Err(refusal) = bridge.limits.admit(kind, message.len()) {
        let reply = crate::handlers::limits::refusal_reply(refusal, request.as_ref());
        if let Some(host) = crate::profile_host::of_webview(&webview) {
            push_to_web(&host, &bridge.origin, &reply);
        }
        return Ok(());
    }
    #[cfg(debug_assertions)]
    if let Some(host) = crate::profile_host::of_webview(&webview) {
        host.log(&format!("bridge <- {}", request_type_of(&message)));
    }
    bridge.host.handle_message(&message).await;
    Ok(())
}

fn caller_is_web(url: &Url, origin: &str) -> Result<(), String> {
    if url.origin().ascii_serialization() == origin {
        Ok(())
    } else {
        Err("the caller is not the web".to_string())
    }
}

#[tauri::command]
pub fn log_event(
    webview: Webview,
    bridge: Scoped<Bridge>,
    logs: Scoped<crate::logs::Logs>,
    level: String,
    message: String,
) -> Result<(), String> {
    let url = webview.url().map_err(|e| e.to_string())?;
    caller_is_web(&url, &bridge.origin)?;
    logs.webview_event(&level, &message);
    Ok(())
}

#[cfg(debug_assertions)]
fn request_type_of(message: &str) -> String {
    serde_json::from_str::<serde_json::Value>(message)
        .ok()
        .and_then(|v| v.get("type").and_then(|t| t.as_str().map(str::to_string)))
        .unwrap_or_else(|| "?".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_web_gets_the_device_id_the_engine_signed_in_with() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        std::fs::write(paths.device_id(), "shell-id").expect("write");
        std::fs::create_dir_all(paths.node_dir()).expect("node dir");
        std::fs::write(
            paths.node_dir().join("plain.json"),
            r#"{ "chatic-device-id": "engine-id", "chatic-delegator-id": "x" }"#,
        )
        .expect("write");
        assert_eq!(profile_device_id(&paths), "engine-id");
        assert_eq!(
            std::fs::read_to_string(paths.device_id()).expect("read"),
            "engine-id"
        );
    }

    #[test]
    fn a_new_profile_keeps_one_id_for_the_engine_to_adopt() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        let id = profile_device_id(&paths);
        assert_eq!(id.len(), 36);
        assert_eq!(
            std::fs::read_to_string(paths.device_id()).expect("read"),
            id
        );
        assert_eq!(profile_device_id(&paths), id);
    }

    #[test]
    fn the_origin_is_scheme_host_and_port_without_a_path() {
        assert_eq!(
            origin_of("https://dou-dev.chatic.io/some/path?q=1").as_deref(),
            Some("https://dou-dev.chatic.io")
        );
        assert_eq!(
            origin_of("https://example.test:8443/").as_deref(),
            Some("https://example.test:8443")
        );
    }

    fn caller(url: &str) -> Result<(), String> {
        caller_is_web(&Url::parse(url).expect("url"), "https://dou.chatic.io")
    }

    #[test]
    fn the_web_origin_may_call_the_bridge() {
        assert!(caller("https://dou.chatic.io/room/1?x=1").is_ok());
    }

    #[test]
    fn any_other_origin_is_refused() {
        for url in [
            "https://evil.test/",
            "https://dou.chatic.io.evil.test/",
            "https://dou.chatic.io@evil.test/",
            "http://dou.chatic.io/",
            "https://dou.chatic.io:8443/",
            "http://localhost:5004/",
            "tauri://localhost/",
            "http://tauri.localhost/index.html",
            "about:blank",
        ] {
            assert_eq!(
                caller(url),
                Err("the caller is not the web".to_string()),
                "{url}"
            );
        }
    }

    fn connect_sources(key: &str) -> Vec<String> {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        let csp = conf["app"]["security"][key].as_str().expect(key);
        let directive = csp
            .split(';')
            .map(str::trim)
            .find(|part| part.starts_with("connect-src"))
            .expect("connect-src");
        directive
            .split_whitespace()
            .skip(1)
            .map(str::to_string)
            .collect()
    }

    #[test]
    fn each_stage_adopts_the_vault_key_of_its_dou_tauri_build() {
        let identifier = |text: &str| {
            serde_json::from_str::<serde_json::Value>(text).expect("config")["identifier"]
                .as_str()
                .expect("identifier")
                .to_string()
        };
        let dev = identifier(include_str!("../tauri.conf.json"));
        let prod = identifier(include_str!("../tauri.prod.conf.json"));
        assert_eq!(
            super::legacy_key_service(&dev),
            Some("io.chatic.desktop.tauri")
        );
        assert_eq!(
            super::legacy_key_service(&prod),
            Some("io.chatic.desktop.tauri.prod")
        );
        assert_eq!(super::legacy_key_service("io.chatic.other"), None);
    }

    #[test]
    fn the_csp_connects_only_to_the_ipc_and_the_two_web_origins() {
        let release = connect_sources("csp");
        for source in &release {
            assert_ne!(source, "https:");
            assert!(!source.contains("localhost:*"), "{source}");
            assert_ne!(source, "*");
        }
        for web in ["https://dou.chatic.io", "https://dou-dev.chatic.io"] {
            assert!(release.iter().any(|s| s == web), "{web}");
        }
        let dev = connect_sources("devCsp");
        assert!(dev.iter().any(|s| s == "http://localhost:*"));
        assert!(!dev.iter().any(|s| s == "https:"));
    }

    #[test]
    fn only_the_default_web_is_told_the_shell_stage() {
        let prod = "https://dou.chatic.io";
        assert_eq!(web_stage("prod", "https://dou.chatic.io", prod), "prod");
        assert_eq!(web_stage("prod", "https://dou-dev.chatic.io", prod), "dev");
        assert_eq!(web_stage("prod", "http://localhost:5003", prod), "dev");
        assert_eq!(web_stage("prod", "http://127.0.0.1:5017", prod), "dev");
        let dev = "https://dou-dev.chatic.io";
        assert_eq!(web_stage("dev", "https://dou-dev.chatic.io", dev), "dev");
        assert_eq!(web_stage("dev", "http://localhost:5003", dev), "dev");
    }

    #[test]
    fn every_accepted_web_origin_makes_a_capability_pattern() {
        for address in [
            "https://dou.chatic.io/",
            "https://dou-dev.chatic.io/",
            "http://localhost:5003/",
            "http://127.0.0.1:5017/",
        ] {
            let origin = origin_of(address).expect(address);
            let pattern = format!("{origin}/*");
            assert!(
                pattern
                    .parse::<tauri::utils::acl::RemoteUrlPattern>()
                    .is_ok(),
                "{pattern}"
            );
        }
    }

    #[test]
    fn plain_http_is_refused_except_for_localhost() {
        assert_eq!(origin_of("http://dou-dev.chatic.io"), None);
        assert_eq!(
            origin_of("http://localhost:5004/").as_deref(),
            Some("http://localhost:5004")
        );
        assert_eq!(
            origin_of("http://127.0.0.1:5017/").as_deref(),
            Some("http://127.0.0.1:5017")
        );
        assert_eq!(origin_of("http://[::1]:5017/"), None);
        assert_eq!(origin_of("https://[::1]:5017/"), None);
        assert_eq!(origin_of("https://[2001:db8::1]/"), None);
        assert_eq!(origin_of("http://127.0.0.2:5017/"), None);
        assert_eq!(origin_of("http://localhost.evil.test/"), None);
        assert_eq!(origin_of("not a url"), None);
    }
}
