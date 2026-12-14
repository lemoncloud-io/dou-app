use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use bridge_host::BridgeHost;
use serde_json::{Value, json};
use tauri::Webview;

use super::{Context, fail, sync};
use crate::bridge::{Bridge, push_event};
use crate::profile_host::Scoped;

/// Whether the page has a step to go back, as it last said with `SetCanGoBack`.
#[derive(Default)]
pub struct CanGoBack(AtomicBool);

/// The page reports whether a back press is its to spend. With
/// `includesHistory` it counts its own history; without it the shell would add
/// the webview's history, which the DoU window does not keep apart, so the
/// page's word is taken either way.
pub fn set_can_go_back(state: &CanGoBack, message: &Value) -> Value {
    let Some(can_go_back) = message["data"]["canGoBack"].as_bool() else {
        return fail("OnSetCanGoBack", "INVALID", "canGoBack must be a boolean.");
    };
    state.0.store(can_go_back, Ordering::Relaxed);
    json!({ "type": "OnSetCanGoBack", "success": true, "data": {} })
}

/// Whether a back input goes to the page as `OnBackPressed`. On the phone a
/// back the page does not take leaves the app; the desktop window stays.
pub fn sends_back(state: &CanGoBack) -> bool {
    state.0.load(Ordering::Relaxed)
}

/// The keys and buttons that mean "back" in the DoU window: Esc, Cmd+[ (Ctrl+[
/// off macOS) and the mouse back button. Esc is left to the page while a
/// dialog, menu or list is open (it closes that itself), while typing in a
/// field, and while an input method is composing.
pub fn input_script(origin: &str) -> String {
    let origin = Value::String(origin.to_string());
    format!(
        "(() => {{\n\
         if (location.origin !== {origin}) return;\n\
         const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;\n\
         if (!invoke) return;\n\
         const back = () => invoke('back_pressed').catch(() => {{}});\n\
         const open = '[data-state=\"open\"][role=\"dialog\"], [data-state=\"open\"][role=\"alertdialog\"], [data-state=\"open\"][role=\"menu\"], [data-state=\"open\"][role=\"listbox\"]';\n\
         const typing = t => t instanceof Element && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));\n\
         const mac = /Mac/.test(navigator.platform);\n\
         window.addEventListener('keydown', e => {{\n\
         if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.shiftKey) return;\n\
         if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey) {{\n\
         if (typing(e.target) || document.querySelector(open)) return;\n\
         back();\n\
         }} else if (e.key === '[' && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) {{\n\
         e.preventDefault();\n\
         back();\n\
         }}\n\
         }});\n\
         window.addEventListener('mousedown', e => {{ if (e.button === 3) e.preventDefault(); }});\n\
         window.addEventListener('mouseup', e => {{ if (e.button === 3) {{ e.preventDefault(); back(); }} }});\n\
         }})();"
    )
}

/// The page's back input. Only the DoU window's page may send it.
#[tauri::command]
pub fn back_pressed(
    webview: Webview,
    bridge: Scoped<Bridge>,
    state: Scoped<CanGoBack>,
) -> Result<(), String> {
    bridge.admit(&webview, "BackPressed")?;
    if sends_back(&state)
        && let Some(host) = crate::profile_host::of_webview(&webview)
    {
        push_event(&host, "OnBackPressed", json!({}));
    }
    Ok(())
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    let state = Arc::new(CanGoBack::default());
    if let Some(profile) = context.host.upgrade() {
        profile.put(Arc::clone(&state));
    }
    host.register(
        "SetCanGoBack",
        sync(move |message| set_can_go_back(&state, &message)),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn back_goes_to_the_page_only_while_it_says_it_can_go_back() {
        let state = CanGoBack::default();
        assert!(!sends_back(&state));
        let reply = set_can_go_back(
            &state,
            &json!({ "data": { "canGoBack": true, "includesHistory": true } }),
        );
        assert_eq!(reply["success"], true);
        assert!(sends_back(&state));
        set_can_go_back(&state, &json!({ "data": { "canGoBack": false } }));
        assert!(!sends_back(&state));
    }

    #[test]
    fn a_report_without_a_boolean_is_invalid_and_changes_nothing() {
        let state = CanGoBack::default();
        set_can_go_back(&state, &json!({ "data": { "canGoBack": true } }));
        let reply = set_can_go_back(&state, &json!({ "data": { "canGoBack": "yes" } }));
        assert_eq!(reply["error"]["code"], "INVALID");
        assert!(sends_back(&state));
    }

    #[test]
    fn the_input_script_runs_only_on_the_web_origin_and_calls_one_command() {
        let script = input_script("https://dou-dev.chatic.io");
        assert!(script.contains("location.origin !== \"https://dou-dev.chatic.io\""));
        assert!(script.contains("invoke('back_pressed')"));
        assert!(script.contains("e.button === 3"));
        assert!(script.contains("isComposing"));
        let hostile = input_script("https://a\"; alert(1); \"");
        assert!(hostile.contains("\\\"; alert(1); \\\""));
    }
}
