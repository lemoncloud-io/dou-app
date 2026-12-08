use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::agent::Agent;
use crate::agent::commands::{bridge_origin, current_state};

pub const EVENT: &str = "agent-state";
const TICK: Duration = Duration::from_secs(1);

pub fn changed(last: &mut Option<Value>, now: Value) -> Option<Value> {
    if last.as_ref() == Some(&now) {
        return None;
    }
    *last = Some(now.clone());
    Some(now)
}

fn studio_is_showing(app: &AppHandle) -> bool {
    crate::studio::is_expanded(app)
        && app.get_webview(crate::window::STUDIO).is_some()
        && crate::window::main_window(app).is_some_and(|window| {
            window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
        })
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut last: Option<Value> = None;
        loop {
            tokio::time::sleep(TICK).await;
            if !studio_is_showing(&app) {
                last = None;
                continue;
            }
            let Some(host) = crate::profile_host::selected(&app) else {
                continue;
            };
            let Some(agent) = host.get::<Agent>() else {
                continue;
            };
            let web_url = bridge_origin(&host);
            let Ok(value) =
                tauri::async_runtime::spawn_blocking(move || current_state(&agent, &web_url)).await
            else {
                continue;
            };
            if let Some(value) = changed(&mut last, value) {
                let _ = app.emit_to(crate::window::STUDIO, EVENT, value);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn only_a_different_state_is_pushed() {
        let mut last = None;
        assert_eq!(
            changed(&mut last, json!({ "a": 1 })),
            Some(json!({ "a": 1 }))
        );
        assert_eq!(changed(&mut last, json!({ "a": 1 })), None);
        assert_eq!(
            changed(&mut last, json!({ "a": 2 })),
            Some(json!({ "a": 2 }))
        );
    }
}
