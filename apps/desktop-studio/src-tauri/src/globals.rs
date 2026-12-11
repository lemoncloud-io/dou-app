use serde_json::{Value, json};

/// What the shell declares to the page. Version 2 adds `media`: the page
/// picks attachments with its own file input (`browser`) instead of asking
/// the shell (`PickAttachments`, `ReadAttachment`). Declarations a later
/// version adds (`files`, the shell domains) stay unset, so the page keeps
/// treating the shell as it did.
pub static CAPABILITIES: std::sync::LazyLock<Value> =
    std::sync::LazyLock::new(|| json!({ "version": 2, "checkout": [], "media": "browser" }));

pub fn capabilities(patch: &Value) -> Value {
    let mut capabilities = CAPABILITIES.clone();
    if let (Some(target), Some(patch)) = (capabilities.as_object_mut(), patch.as_object()) {
        for (key, value) in patch {
            target.insert(key.clone(), value.clone());
        }
    }
    capabilities
}

pub struct ShellInfo {
    pub device_id: String,
    pub stage: String,
    pub version: String,
    pub language: String,
    pub model: String,
}

pub fn build_number(raw: Option<&str>) -> String {
    raw.map(str::trim)
        .filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit()))
        .unwrap_or("1")
        .to_string()
}

pub const RUNTIME_CONTRACTS: &[u32] = &[1];

pub fn runtime_offer() -> Value {
    json!({ "sessionOwner": "native", "contracts": RUNTIME_CONTRACTS, "held": true })
}

pub fn info_value(info: &ShellInfo, studio: Option<&crate::studio::Studio>) -> Value {
    json!({
        "CHATIC_APP_PLATFORM": "desktop",
        "CHATIC_APP_APPLICATION": "chatic-desktop-tauri",
        "CHATIC_APP_STAGE": info.stage,
        "CHATIC_APP_DEVICE_ID": info.device_id,
        "CHATIC_APP_DEVICE_MODEL": info.model,
        "CHATIC_APP_CURRENT_VERSION": info.version,
        "CHATIC_APP_BUILD_NUMBER": build_number(option_env!("DOU_BUILD_NUMBER")),
        "CHATIC_APP_CURRENT_LANGUAGE": info.language,
        "CHATIC_APP_INSTALLATION_ID": info.device_id,
        "CHATIC_APP_LATEST_VERSION": info.version,
        "CHATIC_APP_SHOULD_UPDATE": "false",
        "CHATIC_APP_STORAGE_MEDIA": ["nativeSecure"],
        "CHATIC_APP_CAPABILITIES": capabilities(&crate::studio::globals_patch(studio)),
        "CHATIC_APP_RUNTIME": runtime_offer(),
    })
}

const LOG_HOOKS: &str = "const send = (level, parts) => { try { const message = parts.map(p => { try { return typeof p === 'string' ? p : (p instanceof Error ? (p.stack || String(p)) : JSON.stringify(p)); } catch { return String(p); } }).join(' '); invoke('log_event', { level, message }).catch(() => {}); } catch {} };\n\
for (const level of ['log', 'info', 'warn', 'error', 'debug']) { const original = console[level].bind(console); console[level] = (...parts) => { original(...parts); send(level, parts); }; }\n\
window.addEventListener('error', e => send('uncaught', [e.message + ' at ' + e.filename + ':' + e.lineno + ':' + e.colno]));\n\
window.addEventListener('unhandledrejection', e => { const reason = String(e.reason); if (reason.startsWith('notification.is_permission_granted not allowed') || reason === 'Command plugin:notification|is_permission_granted not allowed by ACL') { e.preventDefault(); return; } send('uncaught', ['unhandled rejection: ', e.reason]); });";

pub fn init_script(
    info: &ShellInfo,
    origin: &str,
    studio: Option<&crate::studio::Studio>,
) -> String {
    let info = info_value(info, studio);
    let origin = Value::String(origin.to_string());
    let studio = crate::studio::bootstrap_script(studio);
    format!(
        "(() => {{\n\
         if (location.origin !== {origin}) return;\n\
         Object.assign(window, {info});\n\
         {studio}\n\
         const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;\n\
         if (!invoke) return;\n\
         const handler = Object.freeze({{\n\
         postMessage: message => {{\n\
         if (typeof message === 'string') invoke('bridge_request', {{ message }}).catch(() => {{}});\n\
         }},\n\
         }});\n\
         Object.defineProperty(window, 'ChaticMessageHandler', {{ value: handler }});\n\
         {LOG_HOOKS}\n\
         }})();"
    )
}

pub fn language_subtag(locale: Option<&str>) -> String {
    locale
        .and_then(|l| l.split(['-', '_']).next())
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase)
        .unwrap_or_else(|| "en".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info() -> ShellInfo {
        ShellInfo {
            device_id: "dev-1".into(),
            stage: "dev".into(),
            version: "0.0.1".into(),
            language: "ko".into(),
            model: "macos".into(),
        }
    }

    #[test]
    fn the_globals_carry_the_keys_the_web_reads() {
        let value = info_value(&info(), None);
        assert_eq!(value["CHATIC_APP_PLATFORM"], "desktop");
        assert_eq!(value["CHATIC_APP_DEVICE_ID"], "dev-1");
        assert_eq!(value["CHATIC_APP_INSTALLATION_ID"], "dev-1");
        assert_eq!(value["CHATIC_APP_CAPABILITIES"]["checkout"], json!([]));
        assert_eq!(value["CHATIC_APP_CAPABILITIES"]["version"], 2);
        assert_eq!(value["CHATIC_APP_CAPABILITIES"]["media"], "browser");
        assert!(value["CHATIC_APP_CAPABILITIES"].get("files").is_none());
        assert_eq!(value["CHATIC_APP_STORAGE_MEDIA"], json!(["nativeSecure"]));
    }

    #[test]
    fn the_studio_patch_sets_the_checkout_list_and_keeps_the_rest() {
        let caps = capabilities(&json!({ "checkout": ["web"] }));
        assert_eq!(caps["checkout"], json!(["web"]));
        assert_eq!(caps["media"], "browser");
        assert_eq!(caps["version"], 2);
        assert_eq!(capabilities(&Value::Null)["checkout"], json!([]));
    }

    #[test]
    fn the_studio_bootstrap_runs_inside_the_origin_guard_after_the_globals() {
        let script = init_script(&info(), "https://dou-dev.chatic.io", None);
        let guard = script.find("location.origin !==").expect("guard");
        let globals = script.find("Object.assign(window").expect("globals");
        let studio = script.find("window.__douStudio.apply(m)").expect("studio");
        assert!(guard < globals && globals < studio);
        assert!(studio < script.find("ChaticMessageHandler").expect("handler"));
    }

    #[test]
    fn the_shell_offers_the_engine_session_to_the_page() {
        let value = info_value(&info(), None);
        assert_eq!(
            value["CHATIC_APP_RUNTIME"],
            json!({ "sessionOwner": "native", "contracts": [1], "held": true })
        );
    }

    #[test]
    fn the_build_number_is_digits_from_the_build_or_one() {
        assert_eq!(build_number(Some(" 42 ")), "42");
        assert_eq!(build_number(Some("4.2")), "1");
        assert_eq!(build_number(Some("")), "1");
        assert_eq!(build_number(None), "1");
    }

    #[test]
    fn an_update_is_never_forced_at_launch() {
        assert_eq!(
            info_value(&info(), None)["CHATIC_APP_SHOULD_UPDATE"],
            "false"
        );
    }

    #[test]
    fn the_script_runs_only_on_the_web_origin_and_exposes_one_handler() {
        let script = init_script(&info(), "https://dou-dev.chatic.io", None);
        assert!(script.contains("location.origin !== \"https://dou-dev.chatic.io\""));
        assert!(script.contains("ChaticMessageHandler"));
        assert!(script.contains("bridge_request"));
        assert!(script.contains("log_event"));
        assert!(script.contains("unhandledrejection"));
        assert!(!script.contains("\\n"));
    }

    #[test]
    fn the_notification_plugin_probe_refused_by_the_acl_is_not_logged() {
        let script = init_script(&info(), "https://dou-dev.chatic.io", None);
        assert!(script.contains("startsWith('notification.is_permission_granted not allowed')"));
        assert!(script.contains(
            "reason === 'Command plugin:notification|is_permission_granted not allowed by ACL'"
        ));
        assert!(script.contains("e.preventDefault()"));
    }

    #[test]
    fn an_origin_cannot_break_out_of_the_script_string() {
        let script = init_script(&info(), "https://a\"; alert(1); \"", None);
        assert!(script.contains("\\\"; alert(1); \\\""));
    }

    #[test]
    fn the_language_is_the_bare_lower_case_subtag() {
        assert_eq!(language_subtag(Some("ko-KR")), "ko");
        assert_eq!(language_subtag(Some("pt_BR")), "pt");
        assert_eq!(language_subtag(None), "en");
        assert_eq!(language_subtag(Some("")), "en");
    }
}
