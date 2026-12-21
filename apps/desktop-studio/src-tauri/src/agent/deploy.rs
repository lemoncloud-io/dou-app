use std::sync::Arc;

use serde_json::Value;
use tauri::Webview;

use super::Agent;
use super::commands::{blocking, engine_error, from_studio};
use crate::mcp_pipe::request;
use crate::profile_host::Scoped;

type Shared = Scoped<Agent>;

pub const MINI_APP_METHODS: [&str; 7] = [
    "dou/mini-app/grants",
    "dou/mini-app/grant/use",
    "dou/mini-app/pack",
    "dou/mini-app/deploy",
    "dou/mini-app/deploy/status",
    "dou/mini-app/deploys",
    "dou/mini-app/agent-deploy",
];

pub fn mini_app_request(method: &str, params: Value) -> Result<(String, Value), String> {
    if !MINI_APP_METHODS.contains(&method) {
        return Err(format!("bad_params: {method} is not a mini-app method"));
    }
    match params {
        Value::Null => Ok((method.to_string(), Value::Object(Default::default()))),
        Value::Object(_) => Ok((method.to_string(), params)),
        _ => Err("bad_params: params must be an object".to_string()),
    }
}

#[tauri::command]
pub async fn agent_mini_app(
    webview: Webview,
    agent: Shared,
    method: String,
    params: Option<Value>,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let (method, params) = mini_app_request(&method, params.unwrap_or(Value::Null))?;
    let agent = Arc::clone(&agent);
    blocking(move || request(agent.paths(), &method, params).map_err(engine_error)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_the_mini_app_methods_pass() {
        for method in MINI_APP_METHODS {
            assert!(method.starts_with("dou/mini-app/"));
            assert!(mini_app_request(method, json!({})).is_ok());
        }
        for method in ["dou/settings/set", "tools/call", "dou/mini-app/other", ""] {
            let error = mini_app_request(method, json!({})).expect_err(method);
            assert!(error.starts_with("bad_params"), "{error}");
        }
    }

    #[test]
    fn params_are_an_object_and_none_becomes_empty() {
        assert_eq!(
            mini_app_request("dou/mini-app/deploys", Value::Null).expect("null"),
            ("dou/mini-app/deploys".to_string(), json!({}))
        );
        assert!(mini_app_request("dou/mini-app/pack", json!(["x"])).is_err());
        assert!(mini_app_request("dou/mini-app/pack", json!("x")).is_err());
    }

    #[test]
    fn the_studio_methods_are_the_engine_methods() {
        let engine = include_str!("../../../../cli/src/mcp/deployTools.ts");
        let grants = include_str!("../../../../cli/src/mcp/cloudGrantTools.ts");
        for method in MINI_APP_METHODS {
            let quoted = format!("'{method}'");
            assert!(
                engine.contains(&quoted) || grants.contains(&quoted),
                "{method} is not an engine method"
            );
        }
    }
}
