use serde_json::{Value, json};
use tauri::{State, Webview};

use crate::agent::commands::qr_svg;
use crate::mcp_pipe::request;
use crate::profile::Paths;
use crate::runtime_link::is_sign_in_page;

pub struct SignIn {
    pub paths: Paths,
}

pub fn from_sign_in_page(label: &str, url: Option<&url::Url>) -> Result<(), String> {
    if label == "main" && url.is_some_and(is_sign_in_page) {
        Ok(())
    } else {
        Err("only the DoU window's sign-in page may call this".to_string())
    }
}

pub fn pairing_view(pair: &Result<Value, String>, signed_in: bool) -> Value {
    let Ok(pair) = pair else {
        return json!({ "kind": "engine-off" });
    };
    match pair["phase"].as_str() {
        Some("done") if !signed_in => json!({ "kind": "idle" }),
        Some("starting") => json!({ "kind": "starting" }),
        Some("waiting") => {
            let code = pair["code"].as_str().unwrap_or_default();
            json!({
                "kind": "waiting",
                "code": code,
                "expiredAt": pair["expiredAt"],
                "qr": qr_svg(code),
            })
        }
        Some("applying") => json!({ "kind": "applying" }),
        Some("done") => json!({ "kind": "done" }),
        Some("failed") => json!({ "kind": "failed", "message": pair["message"] }),
        _ => json!({ "kind": "idle" }),
    }
}

fn guard(webview: &Webview) -> Result<(), String> {
    let url = webview.url().ok();
    from_sign_in_page(webview.label(), url.as_ref())
}

async fn engine(paths: Paths, method: &'static str) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || request(&paths, method, json!({})))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sign_in_state(webview: Webview, sign_in: State<'_, SignIn>) -> Result<Value, String> {
    guard(&webview)?;
    let pair = engine(sign_in.paths.clone(), "dou/pair/state").await;
    let signed_in = pair.as_ref().is_ok_and(|p| p["phase"] == "done")
        && engine(sign_in.paths.clone(), "dou/status")
            .await
            .is_ok_and(|status| status["signedIn"] == true);
    Ok(pairing_view(&pair, signed_in))
}

#[tauri::command]
pub async fn sign_in_start(webview: Webview, sign_in: State<'_, SignIn>) -> Result<(), String> {
    guard(&webview)?;
    engine(sign_in.paths.clone(), "dou/pair/start")
        .await
        .map(|_| ())
}

#[tauri::command]
pub async fn sign_in_cancel(webview: Webview, sign_in: State<'_, SignIn>) -> Result<(), String> {
    guard(&webview)?;
    engine(sign_in.paths.clone(), "dou/pair/cancel")
        .await
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_pairing_phases_become_what_the_page_reads() {
        let waiting = pairing_view(
            &Ok(
                json!({ "phase": "waiting", "code": "AB12CD34", "expiredAt": 9, "pairingId": "p" }),
            ),
            false,
        );
        assert_eq!(waiting["kind"], "waiting");
        assert_eq!(waiting["code"], "AB12CD34");
        assert_eq!(waiting["expiredAt"], 9);
        assert_eq!(waiting["qr"], json!(qr_svg("AB12CD34")));
        assert!(
            waiting["qr"]
                .as_str()
                .is_some_and(|svg| svg.contains("<svg"))
        );
        assert!(waiting.get("pairingId").is_none());
        assert_eq!(
            pairing_view(
                &Ok(json!({ "phase": "failed", "message": "denied" })),
                false
            ),
            json!({ "kind": "failed", "message": "denied" })
        );
        assert_eq!(
            pairing_view(&Ok(json!({ "phase": "done" })), true)["kind"],
            "done"
        );
        assert_eq!(pairing_view(&Ok(json!({})), false)["kind"], "idle");
        assert_eq!(
            pairing_view(&Err("no socket".into()), false)["kind"],
            "engine-off"
        );
    }

    #[test]
    fn a_pairing_that_ended_before_a_sign_out_offers_sign_in_again() {
        assert_eq!(
            pairing_view(&Ok(json!({ "phase": "done" })), false)["kind"],
            "idle"
        );
    }

    #[test]
    fn only_the_main_window_on_its_local_sign_in_page_may_call() {
        let page = crate::runtime_link::sign_in_url().expect("url");
        assert!(from_sign_in_page("main", Some(&page)).is_ok());
        assert!(from_sign_in_page("agent", Some(&page)).is_err());
        let web = url::Url::parse("https://dou.chatic.io/sign-in.html").expect("url");
        assert!(from_sign_in_page("main", Some(&web)).is_err());
        assert!(from_sign_in_page("main", None).is_err());
    }
}
