use std::io::{BufRead, BufReader, Write};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::profile::Paths;

struct Unreached {
    refused: bool,
    message: String,
}

impl From<String> for Unreached {
    fn from(message: String) -> Self {
        Self {
            refused: false,
            message,
        }
    }
}

#[cfg(unix)]
fn connect(paths: &Paths, wait: Duration) -> Result<impl std::io::Read + Write, Unreached> {
    let stream =
        std::os::unix::net::UnixStream::connect(paths.shell_sock()).map_err(|e| Unreached {
            refused: e.kind() == std::io::ErrorKind::ConnectionRefused,
            message: format!("cannot reach {}: {e}", paths.shell_sock().display()),
        })?;
    let wait = Some(wait);
    stream.set_read_timeout(wait).map_err(|e| e.to_string())?;
    stream.set_write_timeout(wait).map_err(|e| e.to_string())?;
    Ok(stream)
}

#[cfg(windows)]
fn connect(paths: &Paths, _wait: Duration) -> Result<impl std::io::Read + Write, Unreached> {
    let name = std::fs::read_to_string(paths.shell_pipe())
        .map_err(|e| format!("cannot read {}: {e}", paths.shell_pipe().display()))?;
    Ok(std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(name.trim())
        .map_err(|e| format!("cannot reach the shell pipe: {e}"))?)
}

pub fn call(paths: &Paths, method: &str, params: Value) -> Result<Value, String> {
    call_within(paths, method, params, Duration::from_secs(30))
}

pub fn call_within(
    paths: &Paths,
    method: &str,
    params: Value,
    wait: Duration,
) -> Result<Value, String> {
    exchange(connect(paths, wait).map_err(|e| e.message)?, method, params)
}

pub fn call_until(
    paths: &Paths,
    method: &str,
    params: Value,
    deadline: Instant,
) -> Result<Value, String> {
    loop {
        let wait = deadline
            .saturating_duration_since(Instant::now())
            .max(Duration::from_millis(100));
        match connect(paths, wait) {
            Ok(stream) => return exchange(stream, method, params),
            Err(error) if !error.refused && Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(200))
            }
            Err(error) => return Err(error.message),
        }
    }
}

fn exchange(
    mut stream: impl std::io::Read + Write,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let request = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
    let mut line = request.to_string();
    line.push('\n');
    stream
        .write_all(line.as_bytes())
        .map_err(|e| e.to_string())?;
    stream.flush().map_err(|e| e.to_string())?;
    let mut reply = String::new();
    BufReader::new(stream)
        .read_line(&mut reply)
        .map_err(|e| e.to_string())?;
    let value: Value = serde_json::from_str(reply.trim()).map_err(|e| format!("bad reply: {e}"))?;
    if let Some(error) = value.get("error") {
        return Err(error["message"]
            .as_str()
            .unwrap_or("shell error")
            .to_string());
    }
    Ok(value["result"].clone())
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::net::UnixListener;

    fn answer(listener: UnixListener, reply: &'static str) {
        let (stream, _) = listener.accept().expect("accept");
        let mut line = String::new();
        BufReader::new(&stream).read_line(&mut line).expect("read");
        (&stream).write_all(reply.as_bytes()).expect("write");
    }

    #[test]
    fn a_call_waits_for_a_socket_that_appears_before_the_deadline() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        let sock = paths.shell_sock();
        let server = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            answer(
                UnixListener::bind(sock).expect("bind"),
                "{\"result\":{\"ok\":true}}\n",
            );
        });
        let reply = call_until(
            &paths,
            "focus",
            json!({}),
            Instant::now() + Duration::from_secs(5),
        );
        server.join().expect("server");
        assert_eq!(reply, Ok(json!({ "ok": true })));
    }

    #[test]
    fn a_call_gives_up_at_the_deadline_and_never_retries_an_error_reply() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        let started = Instant::now();
        let missing = call_until(
            &paths,
            "focus",
            json!({}),
            started + Duration::from_millis(500),
        );
        assert!(missing.is_err());
        assert!(started.elapsed() < Duration::from_secs(2));

        let listener = UnixListener::bind(paths.shell_sock()).expect("bind");
        let server = std::thread::spawn(move || {
            answer(
                listener,
                "{\"error\":{\"code\":-32602,\"message\":\"bad\"}}\n",
            );
        });
        let refused = call_until(
            &paths,
            "focus",
            json!({}),
            Instant::now() + Duration::from_secs(5),
        );
        server.join().expect("server");
        assert_eq!(refused, Err("bad".to_string()));
    }

    #[test]
    fn a_socket_nobody_listens_on_is_not_running_and_is_not_waited_on() {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        drop(UnixListener::bind(paths.shell_sock()).expect("bind"));
        assert!(paths.shell_sock().exists());
        let started = Instant::now();
        let reply = call_until(
            &paths,
            "second_instance",
            json!({}),
            started + Duration::from_secs(10),
        );
        let error = reply.expect_err("refused");
        assert!(error.starts_with("cannot "), "{error}");
        assert!(started.elapsed() < Duration::from_secs(1));
        assert!(!crate::studio::profiles::running(dir.path()));
    }
}
