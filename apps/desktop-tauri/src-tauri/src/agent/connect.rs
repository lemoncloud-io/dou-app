use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{State, Webview};

use super::Agent;
use super::commands::from_agent_window;
use crate::mcp_pipe::request;

pub fn engine_target(target: &str) -> Result<&'static str, String> {
    match target {
        "desktop" => Ok("claude-desktop"),
        "code" => Ok("claude-code"),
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
    })
}

pub fn connected_text(result: &Value) -> Result<String, String> {
    if let Some(conflict) = result["conflict"].as_array() {
        let profiles: Vec<&str> = conflict.iter().filter_map(Value::as_str).collect();
        return Err(format!(
            "Another DoU is already registered there ({}). Remove it first.",
            profiles.join(", ")
        ));
    }
    let base = match result["connected"].as_str() {
        Some("claude-desktop") => {
            "Registered with Claude Desktop. Restart Claude Desktop to load it."
        }
        _ => "Registered with Claude Code.",
    };
    Ok(match result["permissionsFailed"].as_str() {
        Some(reason) => format!("{base} The permission rules were not written: {reason}"),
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
    agent: State<'_, Arc<Agent>>,
) -> Result<Value, String> {
    from_agent_window(&webview)?;
    Ok(connectors_value(
        &engine(&agent, "dou/register/list", json!({})).await,
    ))
}

#[tauri::command]
pub async fn agent_connect(
    webview: Webview,
    agent: State<'_, Arc<Agent>>,
    target: String,
) -> Result<String, String> {
    from_agent_window(&webview)?;
    let target = engine_target(&target)?;
    let result = engine(&agent, "dou/register/add", json!({ "target": target })).await?;
    connected_text(&result)
}

#[tauri::command]
pub async fn agent_disconnect(
    webview: Webview,
    agent: State<'_, Arc<Agent>>,
    target: String,
) -> Result<String, String> {
    from_agent_window(&webview)?;
    let target = engine_target(&target)?;
    engine(&agent, "dou/register/remove", json!({ "target": target })).await?;
    Ok(match target {
        "claude-desktop" => "Removed from Claude Desktop.",
        _ => "Removed from Claude Code.",
    }
    .to_string())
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
        let down = connectors_value(&Err("no socket".into()));
        assert_eq!(down["launcher"]["exists"], false);
        assert_eq!(down["code"]["status"]["kind"], "unreadable");
    }

    #[test]
    fn a_conflict_is_an_error_and_failed_permissions_are_named() {
        assert!(connected_text(&json!({ "conflict": ["/other"] })).is_err());
        let text = connected_text(
            &json!({ "connected": "claude-code", "name": "dou", "permissionsFailed": "locked" }),
        )
        .expect("connected");
        assert!(text.contains("locked"));
    }
}
