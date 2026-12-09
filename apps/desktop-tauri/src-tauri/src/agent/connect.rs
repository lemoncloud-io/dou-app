use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Webview};

use super::Agent;
use super::commands::from_studio;
use crate::locale::{Lang, Text, current, text};
use crate::mcp_pipe::request;

pub fn engine_target(target: &str) -> Result<&'static str, String> {
    match target {
        "desktop" => Ok("claude-desktop"),
        "code" => Ok("claude-code"),
        "codex" => Ok("codex"),
        _ => Err("unknown target".to_string()),
    }
}

pub fn connectors_value(list: &Result<Value, String>) -> Value {
    let Ok(list) = list else {
        let reason = list.as_ref().err().cloned().unwrap_or_default();
        let unknown = json!({ "kind": "unreadable", "reason": reason });
        return json!({
            "launcher": { "exists": false, "command": "dou" },
            "desktop": { "path": "", "status": unknown },
            "code": { "claude": false, "status": unknown, "command": "" },
            "codex": { "status": unknown },
        });
    };
    let status = |key: &str| json!({ "kind": list[key].as_str().unwrap_or("unreadable") });
    let command = list["command"].as_str().unwrap_or_default();
    let name = list["name"].as_str().unwrap_or("dou");
    json!({
        "launcher": { "exists": true, "command": list["command"] },
        "desktop": { "path": list["desktopConfig"], "status": status("claudeDesktop") },
        "code": {
            "claude": list["claudeCode"] != "not-installed",
            "status": status("claudeCode"),
            "command": format!("claude mcp add --scope user {name} -- {command}"),
        },
        "codex": { "status": status("codex") },
    })
}

pub fn connected_text(result: &Value, lang: Lang) -> Result<String, String> {
    if result["conflict"].is_array() {
        return Err(text(lang, Text::Conflict).to_string());
    }
    let base = match result["connected"].as_str() {
        Some("claude-desktop") => text(lang, Text::RegisteredDesktop),
        Some("codex") => text(lang, Text::RegisteredCodex),
        _ => text(lang, Text::RegisteredCode),
    };
    Ok(match result["permissionsFailed"].as_str() {
        Some(reason) => format!(
            "{base} {} {reason}",
            text(lang, Text::PermissionsNotWritten)
        ),
        None => base.to_string(),
    })
}

async fn engine(agent: &Arc<Agent>, method: &'static str, params: Value) -> Result<Value, String> {
    let agent = Arc::clone(agent);
    tauri::async_runtime::spawn_blocking(move || request(agent.paths(), method, params))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn agent_connectors(
    webview: Webview,
    agent: crate::profile_host::Scoped<Agent>,
) -> Result<Value, String> {
    from_studio(&webview)?;
    Ok(connectors_value(
        &engine(&agent, "dou/register/list", json!({})).await,
    ))
}

#[tauri::command]
pub async fn agent_connect(
    webview: Webview,
    app: AppHandle,
    agent: crate::profile_host::Scoped<Agent>,
    target: String,
) -> Result<String, String> {
    from_studio(&webview)?;
    let target = engine_target(&target)?;
    let result = engine(&agent, "dou/register/add", json!({ "target": target })).await?;
    connected_text(&result, current(&app))
}

#[tauri::command]
pub async fn agent_disconnect(
    webview: Webview,
    app: AppHandle,
    agent: crate::profile_host::Scoped<Agent>,
    target: String,
) -> Result<String, String> {
    from_studio(&webview)?;
    let target = engine_target(&target)?;
    engine(&agent, "dou/register/remove", json!({ "target": target })).await?;
    let key = match target {
        "claude-desktop" => Text::RemovedDesktop,
        "codex" => Text::RemovedCodex,
        _ => Text::RemovedCode,
    };
    Ok(text(current(&app), key).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn window_targets_map_to_engine_targets() {
        assert_eq!(engine_target("desktop"), Ok("claude-desktop"));
        assert_eq!(engine_target("code"), Ok("claude-code"));
        assert!(engine_target("cursor").is_err());
    }

    #[test]
    fn the_engine_list_becomes_the_window_shape() {
        let value = connectors_value(&Ok(json!({
            "name": "dou",
            "profile": "/p",
            "claudeCode": "registered",
            "claudeDesktop": "not-installed",
            "desktopConfig": "/c.json",
            "command": "/bin/dou mcp --profile /p",
        })));
        assert_eq!(value["launcher"]["exists"], true);
        assert_eq!(value["code"]["claude"], true);
        assert_eq!(value["code"]["status"]["kind"], "registered");
        assert_eq!(value["desktop"]["status"]["kind"], "not-installed");
        assert_eq!(
            value["code"]["command"],
            "claude mcp add --scope user dou -- /bin/dou mcp --profile /p"
        );
        let second = connectors_value(&Ok(json!({
            "name": "dou-prod-2",
            "claudeCode": "not-registered",
            "command": "/bin/dou mcp --profile /h/.dou/prod-2",
        })));
        assert_eq!(
            second["code"]["command"],
            "claude mcp add --scope user dou-prod-2 -- /bin/dou mcp --profile /h/.dou/prod-2"
        );
        let down = connectors_value(&Err("no socket".into()));
        assert_eq!(down["launcher"]["exists"], false);
        assert_eq!(down["code"]["status"]["kind"], "unreadable");
    }

    #[test]
    fn a_conflict_is_an_error_and_failed_permissions_are_named() {
        assert!(connected_text(&json!({ "conflict": ["/other"] }), Lang::En).is_err());
        let message = connected_text(
            &json!({ "connected": "claude-code", "name": "dou", "permissionsFailed": "locked" }),
            Lang::Ko,
        )
        .expect("connected");
        assert!(message.contains("locked"));
        assert!(message.starts_with("Claude Code에 연결했다."));
    }

    #[test]
    fn codex_is_a_window_target_with_its_own_status_and_texts() {
        assert_eq!(engine_target("codex"), Ok("codex"));
        let value = connectors_value(&Ok(json!({
            "name": "dou",
            "claudeCode": "registered",
            "codex": "registered",
            "command": "/bin/dou mcp --profile /p",
        })));
        assert_eq!(value["codex"]["status"]["kind"], "registered");
        let older = connectors_value(&Ok(json!({ "name": "dou", "command": "/bin/dou" })));
        assert_eq!(older["codex"]["status"]["kind"], "unreadable");
        let down = connectors_value(&Err("no socket".into()));
        assert_eq!(down["codex"]["status"]["kind"], "unreadable");
        assert_eq!(
            connected_text(&json!({ "connected": "codex", "name": "dou" }), Lang::En),
            Ok("Registered with Codex. Start a new Codex session to load it.".to_string())
        );
    }
}
