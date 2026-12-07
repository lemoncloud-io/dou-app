use std::sync::Arc;
use std::time::Duration;

use serde_json::{Map, Value, json};
use tauri::{AppHandle, State, Webview};

use super::from_studio;
use crate::agent::Agent;
use crate::mcp_pipe::{Failure, request_within};

pub const NET_GET: &str = "dou/net/get";
pub const NET_SET: &str = "dou/net/set";
pub const LATENCY_MAX: u64 = 30_000;
pub const LOG_LINES_MAX: usize = 500;
pub const NET_TIMEOUT: Duration = Duration::from_secs(3);

pub fn net_patch(patch: &Value) -> Result<Value, String> {
    let Value::Object(fields) = patch else {
        return Err("pass offline, latencyMs or dropSocket".to_string());
    };
    let mut out = Map::new();
    for (key, value) in fields {
        match key.as_str() {
            "offline" | "dropSocket" => {
                let on = value
                    .as_bool()
                    .ok_or_else(|| format!("{key} must be true or false"))?;
                out.insert(key.clone(), Value::Bool(on));
            }
            "latencyMs" => {
                let ms = value
                    .as_u64()
                    .filter(|ms| *ms <= LATENCY_MAX)
                    .ok_or_else(|| {
                        format!("latencyMs must be a whole number from 0 to {LATENCY_MAX}")
                    })?;
                out.insert(key.clone(), json!(ms));
            }
            other => return Err(format!("unknown field {other}")),
        }
    }
    if out.is_empty() {
        return Err("pass offline, latencyMs or dropSocket".to_string());
    }
    Ok(Value::Object(out))
}

pub fn net_value(reply: Result<Value, Failure>) -> Value {
    match reply {
        Ok(state) if state["allowed"] == false => json!({ "status": "not_allowed" }),
        Ok(state) => json!({
            "status": "ok",
            "offline": state["offline"].as_bool().unwrap_or(false),
            "latencyMs": state["latencyMs"].as_u64().unwrap_or(0),
            "dropped": state["dropped"].as_u64(),
        }),
        Err(Failure::Unreachable(message)) => {
            json!({ "status": "unavailable", "message": message })
        }
        Err(Failure::Failed(message)) if message.starts_with("not_allowed") => {
            json!({ "status": "not_allowed", "message": message })
        }
        Err(Failure::Failed(message)) if message.contains("unknown method") => {
            json!({ "status": "unsupported", "message": message })
        }
        Err(Failure::Failed(message)) => json!({ "status": "failed", "message": message }),
    }
}

#[tauri::command]
pub async fn studio_engine_net(
    webview: Webview,
    agent: State<'_, Arc<Agent>>,
    patch: Option<Value>,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let call = match patch {
        Some(patch) => (NET_SET, net_patch(&patch)?),
        None => (NET_GET, json!({})),
    };
    let agent = Arc::clone(&agent);
    let reply = tauri::async_runtime::spawn_blocking(move || {
        request_within(agent.paths(), call.0, call.1, NET_TIMEOUT)
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(value) = reply.as_ref().ok().filter(|_| call.0 == NET_SET) {
        super::record("engine-net", value.clone());
    }
    Ok(net_value(reply))
}

#[tauri::command]
pub fn studio_logs(
    webview: Webview,
    app: AppHandle,
    file: String,
    lines: Option<usize>,
) -> Result<Vec<String>, String> {
    from_studio(&webview)?;
    let lines = lines.unwrap_or(200).min(LOG_LINES_MAX);
    crate::shell_sock::Host::logs_tail(&crate::shell_host::ShellHost { app }, &file, lines)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_net_patch_keeps_only_the_engine_fields() {
        assert_eq!(
            net_patch(&json!({ "offline": true, "latencyMs": 400, "dropSocket": false })),
            Ok(json!({ "offline": true, "latencyMs": 400, "dropSocket": false }))
        );
        assert_eq!(
            net_patch(&json!({ "latencyMs": 0 })),
            Ok(json!({ "latencyMs": 0 }))
        );
        for bad in [
            json!({}),
            json!(null),
            json!([true]),
            json!({ "offline": "yes" }),
            json!({ "latencyMs": 30_001 }),
            json!({ "latencyMs": -1 }),
            json!({ "latencyMs": 1.5 }),
            json!({ "speed": 1 }),
        ] {
            assert!(net_patch(&bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_engine_answer_becomes_one_status() {
        assert_eq!(
            net_value(Ok(
                json!({ "allowed": true, "offline": true, "latencyMs": 150 })
            )),
            json!({ "status": "ok", "offline": true, "latencyMs": 150, "dropped": null })
        );
        assert_eq!(
            net_value(Ok(
                json!({ "allowed": true, "offline": false, "latencyMs": 0, "dropped": 2 })
            ))["dropped"],
            2
        );
        assert_eq!(
            net_value(Ok(
                json!({ "allowed": false, "offline": false, "latencyMs": 0 })
            )),
            json!({ "status": "not_allowed" })
        );
        assert_eq!(
            net_value(Err(Failure::Failed(
                "not_allowed: network faults are off".into()
            )))["status"],
            "not_allowed"
        );
        assert_eq!(
            net_value(Err(Failure::Failed("unknown method dou/net/get".into())))["status"],
            "unsupported"
        );
        assert_eq!(
            net_value(Err(Failure::Unreachable(
                "DoU is not running for /p".into()
            ))),
            json!({ "status": "unavailable", "message": "DoU is not running for /p" })
        );
        assert_eq!(
            net_value(Err(Failure::Failed("bad reply: eof".into()))),
            json!({ "status": "failed", "message": "bad reply: eof" })
        );
    }
}
