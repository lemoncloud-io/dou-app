use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::profile::Paths;

pub const KEY: &str = "env.server";
pub const ENTRY: &str = "http://127.0.0.1:18000";
pub const LOCAL_WEB: &str = "http://localhost:5023";
pub const MARKER: &str = "# DoU Studio local server";
pub const PROBE_WAIT: Duration = Duration::from_millis(400);
const BACKUP: &str = "dou.env.before-local";
const PROBE_MAX_BYTES: u64 = 256 * 1024;

pub const BUNDLE: &str =
    "# DoU Studio local server: written by DoU Studio, removed when another server is picked
VITE_ENV=LOCAL
VITE_PROJECT=CHATIC
VITE_REGION=ap-northeast-2
VITE_HOST=http://localhost:5023
VITE_WEBVIEW_BASE_URL=http://localhost:5023
VITE_DOU_ENDPOINT=http://127.0.0.1:18000/relay/backend
VITE_WS_ENDPOINT=ws://127.0.0.1:18000/relay/sockets
VITE_OAUTH_ENDPOINT=http://127.0.0.1:18000/none/oauth
VITE_SOCIAL_OAUTH_ENDPOINT=http://127.0.0.1:18000/none/social
VITE_BACKEND_ENDPOINT=http://127.0.0.1:18000/none/backend
VITE_IAP_ENDPOINT=http://127.0.0.1:18000/none/iap
VITE_ARCHIVE_ENDPOINT=
";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Wanted {
    Stage(&'static str),
    Local { replace: bool, web: Option<String> },
}

const WANTED: &str = "prod, dev or local, or { server, replace, web }";

fn server_name(name: &str) -> Option<&'static str> {
    match name.trim() {
        "prod" => Some("prod"),
        "dev" => Some("dev"),
        "local" => Some("local"),
        _ => None,
    }
}

pub fn wanted(value: &Value) -> Result<Wanted, String> {
    let (name, replace, web) = match value {
        Value::String(name) => (name.as_str(), false, None),
        Value::Object(fields) => (
            fields.get("server").and_then(Value::as_str).unwrap_or(""),
            fields
                .get("replace")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            fields
                .get("web")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|web| !web.is_empty())
                .map(str::to_string),
        ),
        _ => return Err(WANTED.to_string()),
    };
    match server_name(name).ok_or_else(|| WANTED.to_string())? {
        "local" => {
            if let Some(web) = &web
                && !crate::app_source::is_loopback_web(web)
            {
                return Err("a web on localhost for the local server".to_string());
            }
            Ok(Wanted::Local { replace, web })
        }
        stage => Ok(Wanted::Stage(stage)),
    }
}

pub fn backup(paths: &Paths) -> PathBuf {
    paths.root().join(BACKUP)
}

pub fn applied(paths: &Paths) -> bool {
    std::fs::read_to_string(paths.dou_env())
        .is_ok_and(|text| text.lines().next().is_some_and(|l| l.starts_with(MARKER)))
}

pub fn person_file(paths: &Paths) -> bool {
    backup(paths).is_file() || (paths.dou_env().is_file() && !applied(paths))
}

pub fn engine_server(paths: &Paths) -> &'static str {
    if applied(paths) {
        "local"
    } else if paths.stage() == "prod" {
        "prod"
    } else {
        "dev"
    }
}

pub const NEEDS_REPLACE: &str =
    "replace: true to put the local server addresses over the env file this profile has";

#[derive(Debug, PartialEq, Eq)]
pub enum Applied {
    Fresh,
    KeptPersonFile,
    Refreshed,
}

pub fn apply(paths: &Paths, replace: bool) -> Result<Applied, String> {
    let env = paths.dou_env();
    let outcome = if applied(paths) {
        Applied::Refreshed
    } else if env.is_file() {
        if !replace {
            return Err(NEEDS_REPLACE.to_string());
        }
        std::fs::rename(&env, backup(paths))
            .map_err(|e| format!("the env file was not set aside: {}", e.kind()))?;
        Applied::KeptPersonFile
    } else {
        Applied::Fresh
    };
    if let Err(error) = super::env_file::write_private(&env, BUNDLE) {
        if outcome == Applied::KeptPersonFile {
            let _ = std::fs::rename(backup(paths), &env);
        }
        return Err(format!(
            "the local server env was not written: {}",
            error.kind()
        ));
    }
    Ok(outcome)
}

#[derive(Debug, PartialEq, Eq)]
pub enum Reverted {
    NotApplied,
    Restored,
    Removed,
}

pub fn revert(paths: &Paths) -> Result<Reverted, String> {
    if !applied(paths) {
        return Ok(Reverted::NotApplied);
    }
    let kept = backup(paths);
    if kept.is_file() {
        std::fs::rename(&kept, paths.dou_env())
            .map_err(|e| format!("the env file was not put back: {}", e.kind()))?;
        return Ok(Reverted::Restored);
    }
    std::fs::remove_file(paths.dou_env())
        .map_err(|e| format!("the local server env was not removed: {}", e.kind()))?;
    Ok(Reverted::Removed)
}

#[derive(Debug, PartialEq, Eq)]
pub enum Cleared {
    Reverted(Reverted),
    File(bool),
}

pub fn clear_env(paths: &Paths) -> Result<Cleared, String> {
    if applied(paths) {
        return revert(paths).map(Cleared::Reverted);
    }
    forget_backup(paths);
    super::env_file::clear(paths).map(Cleared::File)
}

pub fn forget_backup(paths: &Paths) {
    let _ = std::fs::remove_file(backup(paths));
}

fn origin_of(url: &str) -> Option<String> {
    url::Url::parse(url)
        .ok()
        .map(|url| url.origin().ascii_serialization())
}

pub fn screen_server(source: &Value) -> Option<&'static str> {
    if source["kind"] == "folder" {
        return Some("local");
    }
    let url = source["url"].as_str()?;
    let origin = origin_of(url)?;
    if Some(&origin) == origin_of(crate::window::PROD_WEB_URL).as_ref() {
        Some("prod")
    } else if Some(&origin) == origin_of(crate::window::DEV_WEB_URL).as_ref() {
        Some("dev")
    } else if crate::app_source::is_loopback_web(url) {
        Some("local")
    } else {
        None
    }
}

pub fn mismatch(engine: &str, screen: Option<&str>) -> bool {
    screen.is_some_and(|screen| screen != engine)
}

pub fn view(paths: &Paths, source: &Value, local: Option<Value>) -> Value {
    let engine = engine_server(paths);
    let screen = screen_server(source);
    let mismatched = mismatch(engine, screen);
    json!({
        "selected": engine,
        "screen": screen,
        "mismatch": mismatched,
        "align": if mismatched { Some(engine) } else { None },
        "personFile": person_file(paths),
        "entry": ENTRY,
        "localWeb": LOCAL_WEB,
        "local": local,
    })
}

fn left(until: Instant) -> std::io::Result<Duration> {
    until
        .checked_duration_since(Instant::now())
        .filter(|left| !left.is_zero())
        .ok_or_else(|| std::io::ErrorKind::TimedOut.into())
}

fn get_root(addr: &SocketAddr, wait: Duration) -> std::io::Result<String> {
    let until = Instant::now() + wait;
    let mut stream = TcpStream::connect_timeout(addr, wait)?;
    stream.set_write_timeout(Some(left(until)?))?;
    stream.write_all(
        format!("GET / HTTP/1.0\r\nHost: {addr}\r\nConnection: close\r\n\r\n").as_bytes(),
    )?;
    let mut bytes = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        stream.set_read_timeout(Some(left(until)?))?;
        let read = stream.read(&mut chunk)?;
        if read == 0 {
            break;
        }
        bytes.extend_from_slice(&chunk[..read]);
        if bytes.len() as u64 > PROBE_MAX_BYTES {
            return Err(std::io::ErrorKind::InvalidData.into());
        }
    }
    let text = String::from_utf8_lossy(&bytes);
    let (head, body) = text
        .split_once("\r\n\r\n")
        .ok_or(std::io::ErrorKind::InvalidData)?;
    let ok = head
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .is_some_and(|code| code.starts_with('2'));
    if !ok {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    Ok(body.to_string())
}

pub fn probe_at(addr: &SocketAddr, wait: Duration) -> Value {
    match get_root(addr, wait) {
        Ok(body) => {
            let routes = serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|reply| reply["routes"].as_array().map(Vec::len));
            json!({ "status": "on", "routes": routes })
        }
        Err(_) => json!({ "status": "off" }),
    }
}

pub fn probe() -> Value {
    let addr = SocketAddr::from(([127, 0, 0, 1], 18000));
    probe_at(&addr, PROBE_WAIT)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths() -> (tempfile::TempDir, Paths) {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        (dir, paths)
    }

    fn preset_keys() -> Vec<String> {
        let source = include_str!("../../../../cli/scripts/bundle-options.cjs");
        let start = source.find("const PRESET_KEYS = [").expect("PRESET_KEYS");
        let list = &source[start..];
        let list = &list[..list.find("];").expect("end")];
        list.split('\'')
            .filter(|part| part.starts_with("VITE_"))
            .map(str::to_string)
            .collect()
    }

    #[test]
    fn the_bundle_covers_every_address_the_engine_build_carries_and_only_loopback() {
        let keys = super::super::env_file::keys_of(BUNDLE).expect("bundle parses");
        let baked = preset_keys();
        assert!(baked.len() >= 12, "{baked:?}");
        for key in &baked {
            assert!(
                keys.contains(key),
                "{key} is baked into the engine but not in the bundle"
            );
        }
        for line in BUNDLE.lines().filter(|l| !l.starts_with('#')) {
            let (_, value) = line.split_once('=').expect("KEY=VALUE");
            if value.contains("://") {
                assert!(
                    value.starts_with("http://127.0.0.1:18000/")
                        || value.starts_with("ws://127.0.0.1:18000/")
                        || value.starts_with(LOCAL_WEB),
                    "{line}"
                );
            }
        }
        assert!(BUNDLE.starts_with(MARKER));
    }

    #[test]
    fn a_server_is_a_name_or_an_object_and_the_local_web_must_be_loopback() {
        assert_eq!(wanted(&json!("dev")), Ok(Wanted::Stage("dev")));
        assert_eq!(
            wanted(&json!("local")),
            Ok(Wanted::Local {
                replace: false,
                web: None
            })
        );
        assert_eq!(
            wanted(&json!({ "server": "local", "replace": true, "web": "http://localhost:5003" })),
            Ok(Wanted::Local {
                replace: true,
                web: Some("http://localhost:5003".to_string())
            })
        );
        assert!(wanted(&json!({ "server": "local", "web": "https://dou.chatic.io" })).is_err());
        assert!(wanted(&json!("staging")).is_err());
        assert!(wanted(&json!(null)).is_err());
    }

    #[test]
    fn the_local_env_goes_on_and_off_a_profile_with_no_env_file() {
        let (_dir, paths) = paths();
        let stage = engine_server(&paths);
        assert_eq!(stage, paths.stage());
        assert_eq!(apply(&paths, false), Ok(Applied::Fresh));
        assert!(applied(&paths));
        assert_eq!(engine_server(&paths), "local");
        assert!(!person_file(&paths));
        assert_eq!(apply(&paths, false), Ok(Applied::Refreshed));
        assert_eq!(revert(&paths), Ok(Reverted::Removed));
        assert!(!paths.dou_env().exists());
        assert_eq!(engine_server(&paths), stage);
        assert_eq!(revert(&paths), Ok(Reverted::NotApplied));
    }

    #[test]
    fn a_person_env_file_is_not_overwritten_without_replace_and_comes_back() {
        let (_dir, paths) = paths();
        std::fs::write(paths.dou_env(), "VITE_DOU_ENDPOINT=https://mine.test\n").expect("mine");
        assert!(person_file(&paths));
        assert_eq!(apply(&paths, false), Err(NEEDS_REPLACE.to_string()));
        assert_eq!(
            std::fs::read_to_string(paths.dou_env()).expect("kept"),
            "VITE_DOU_ENDPOINT=https://mine.test\n"
        );
        assert_eq!(apply(&paths, true), Ok(Applied::KeptPersonFile));
        assert!(applied(&paths));
        assert!(person_file(&paths));
        assert_eq!(revert(&paths), Ok(Reverted::Restored));
        assert_eq!(
            std::fs::read_to_string(paths.dou_env()).expect("back"),
            "VITE_DOU_ENDPOINT=https://mine.test\n"
        );
        assert!(!backup(&paths).exists());
    }

    #[test]
    fn a_newly_picked_env_file_drops_the_kept_one() {
        let (_dir, paths) = paths();
        std::fs::write(paths.dou_env(), "VITE_ENV=DEV\n").expect("mine");
        apply(&paths, true).expect("apply");
        std::fs::write(paths.dou_env(), "VITE_ENV=PROD\n").expect("picked");
        forget_backup(&paths);
        assert!(!applied(&paths));
        assert_eq!(revert(&paths), Ok(Reverted::NotApplied));
        assert!(!backup(&paths).exists());
    }

    #[test]
    fn clearing_while_the_local_server_is_on_puts_the_person_file_back() {
        let (_dir, paths) = paths();
        std::fs::write(paths.dou_env(), "VITE_ENV=DEV\n").expect("mine");
        apply(&paths, true).expect("apply");
        assert_eq!(clear_env(&paths), Ok(Cleared::Reverted(Reverted::Restored)));
        assert_eq!(
            std::fs::read_to_string(paths.dou_env()).expect("back"),
            "VITE_ENV=DEV\n"
        );
        assert_eq!(clear_env(&paths), Ok(Cleared::File(true)));
        assert!(!paths.dou_env().exists());
        assert_eq!(clear_env(&paths), Ok(Cleared::File(false)));
    }

    #[test]
    fn a_refused_apply_leaves_the_person_file_in_place() {
        let (dir, paths) = paths();
        std::fs::write(paths.dou_env(), "VITE_ENV=DEV\n").expect("mine");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let readonly = std::fs::Permissions::from_mode(0o500);
            std::fs::set_permissions(dir.path(), readonly).expect("readonly");
            let outcome = apply(&paths, true);
            std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o700))
                .expect("writable");
            assert!(outcome.is_err());
            assert_eq!(
                std::fs::read_to_string(paths.dou_env()).expect("kept"),
                "VITE_ENV=DEV\n"
            );
            assert!(!applied(&paths));
        }
    }

    #[test]
    fn a_listener_that_never_answers_is_off_within_the_wait() {
        let silent = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = silent.local_addr().expect("addr");
        let started = Instant::now();
        assert_eq!(probe_at(&addr, Duration::from_millis(300))["status"], "off");
        assert!(started.elapsed() < Duration::from_millis(900));
        drop(silent);
    }

    fn source(kind: &str, url: &str) -> Value {
        json!({ "kind": kind, "url": url })
    }

    #[test]
    fn nine_pairs_of_server_and_screen() {
        let screens = [
            ("prod", source("default", "https://dou.chatic.io/")),
            ("dev", source("url", "https://dou-dev.chatic.io")),
            ("local", source("url", "http://localhost:5023/")),
        ];
        for engine in ["prod", "dev", "local"] {
            for (screen, shown) in &screens {
                let read = screen_server(shown);
                assert_eq!(read, Some(*screen));
                assert_eq!(
                    mismatch(engine, read),
                    engine != *screen,
                    "{engine} {screen}"
                );
            }
        }
        assert_eq!(screen_server(&source("folder", "")), Some("local"));
        assert_eq!(screen_server(&source("url", "https://x.test")), None);
        assert!(!mismatch("local", None));
    }

    #[test]
    fn after_a_restart_the_default_web_against_a_local_engine_is_a_mismatch() {
        let (_dir, paths) = paths();
        apply(&paths, false).expect("apply");
        let restarted = source("default", "https://dou.chatic.io");
        let shown = view(&paths, &restarted, None);
        assert_eq!(shown["selected"], "local");
        assert_eq!(shown["screen"], "prod");
        assert_eq!(shown["mismatch"], true);
        assert_eq!(shown["align"], "local");
        let aligned = view(&paths, &source("url", LOCAL_WEB), None);
        assert_eq!(aligned["mismatch"], false);
        assert_eq!(aligned["align"], Value::Null);
    }

    #[test]
    fn the_entry_is_off_when_nothing_answers_and_on_with_its_routes() {
        let closed = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = closed.local_addr().expect("addr");
        drop(closed);
        assert_eq!(probe_at(&addr, PROBE_WAIT)["status"], "off");

        let server = tiny_http::Server::http("127.0.0.1:0").expect("server");
        let addr = server.server_addr().to_ip().expect("ip");
        let answer = std::thread::spawn(move || {
            let request = server.recv().expect("request");
            assert_eq!(request.url(), "/");
            request
                .respond(tiny_http::Response::from_string(
                    r#"{"routes":[{"prefix":"/relay/backend"},{"prefix":"/relay/sockets"}]}"#,
                ))
                .expect("respond");
        });
        let shown = probe_at(&addr, Duration::from_secs(2));
        answer.join().expect("join");
        assert_eq!(shown, json!({ "status": "on", "routes": 2 }));
    }

    #[test]
    fn an_error_answer_reads_as_off() {
        let server = tiny_http::Server::http("127.0.0.1:0").expect("server");
        let addr = server.server_addr().to_ip().expect("ip");
        let answer = std::thread::spawn(move || {
            let request = server.recv().expect("request");
            request
                .respond(tiny_http::Response::from_string("no").with_status_code(404))
                .expect("respond");
        });
        assert_eq!(probe_at(&addr, Duration::from_secs(2))["status"], "off");
        answer.join().expect("join");
    }
}
