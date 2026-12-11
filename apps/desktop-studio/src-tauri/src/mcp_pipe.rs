use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::profile::Paths;

const RETRY_EVERY: Duration = Duration::from_millis(250);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
pub const NOT_RUNNING_WAIT: Duration = Duration::from_secs(3);

pub struct Link {
    pub reader: Box<dyn Read + Send>,
    pub writer: Box<dyn Write + Send>,
    pub finish_sending: Box<dyn FnOnce() + Send>,
}

#[cfg(unix)]
fn connect(paths: &Paths, timeout: Option<Duration>) -> io::Result<Link> {
    use std::os::unix::net::UnixStream;
    let stream = UnixStream::connect(paths.mcp_sock())?;
    stream.set_read_timeout(timeout)?;
    let reader = stream.try_clone()?;
    let closer = stream.try_clone()?;
    Ok(Link {
        reader: Box::new(reader),
        writer: Box::new(stream),
        finish_sending: Box::new(move || {
            let _ = closer.shutdown(std::net::Shutdown::Write);
        }),
    })
}

#[cfg(windows)]
fn connect(paths: &Paths, _timeout: Option<Duration>) -> io::Result<Link> {
    let name = std::fs::read_to_string(paths.mcp_pipe())?;
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(name.trim())?;
    let reader = file.try_clone()?;
    Ok(Link {
        reader: Box::new(reader),
        writer: Box::new(file),
        finish_sending: Box::new(|| {}),
    })
}

pub fn is_served(paths: &Paths) -> bool {
    connect(paths, Some(Duration::from_millis(500))).is_ok()
}

#[cfg(unix)]
pub fn endpoint_file(paths: &Paths) -> PathBuf {
    paths.mcp_sock()
}

#[cfg(windows)]
pub fn endpoint_file(paths: &Paths) -> PathBuf {
    paths.mcp_pipe()
}

pub fn wait_for(present: bool, wait: Duration) -> Duration {
    if present {
        wait
    } else {
        wait.min(NOT_RUNNING_WAIT)
    }
}

pub fn not_running(paths: &Paths) -> String {
    format!(
        "DoU is not running for {}. Open the DoU app or run: dou start",
        paths.root().display()
    )
}

fn connect_for_bridge(paths: &Paths, wait: Duration) -> Result<Link, String> {
    let started = Instant::now();
    let first = wait_for(endpoint_file(paths).exists(), wait);
    match connect_waiting(paths, first, None) {
        Ok(link) => Ok(link),
        Err(_) if !endpoint_file(paths).exists() => Err(not_running(paths)),
        Err(error) if first == wait => Err(error),
        Err(_) => connect_waiting(paths, wait.saturating_sub(started.elapsed()), None),
    }
}

pub fn connect_waiting(
    paths: &Paths,
    wait: Duration,
    timeout: Option<Duration>,
) -> Result<Link, String> {
    let deadline = Instant::now() + wait;
    loop {
        match connect(paths, timeout) {
            Ok(link) => return Ok(link),
            Err(error) if Instant::now() >= deadline => {
                return Err(format!(
                    "cannot reach the DoU MCP server of {}: {error}. Open the DoU app or run: dou start.",
                    paths.root().display()
                ));
            }
            Err(_) => std::thread::sleep(RETRY_EVERY),
        }
    }
}

pub fn pump(reader: &mut impl Read, writer: &mut impl Write) -> io::Result<u64> {
    let mut buffer = [0u8; 8192];
    let mut total = 0u64;
    loop {
        let read = match reader.read(&mut buffer) {
            Ok(0) => return Ok(total),
            Ok(read) => read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        };
        writer.write_all(&buffer[..read])?;
        writer.flush()?;
        total += read as u64;
    }
}

pub fn bridge(
    paths: &Paths,
    wait: Duration,
    input: impl Read + Send + 'static,
    mut output: impl Write,
) -> Result<(), String> {
    let Link {
        mut reader,
        mut writer,
        finish_sending,
    } = connect_for_bridge(paths, wait)?;
    std::thread::spawn(move || {
        let mut input = input;
        let _ = pump(&mut input, &mut writer);
        finish_sending();
    });
    pump(&mut reader, &mut output).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Failure {
    Unreachable(String),
    Failed(String),
}

impl Failure {
    pub fn into_message(self) -> String {
        match self {
            Failure::Unreachable(message) | Failure::Failed(message) => message,
        }
    }
}

pub fn request(paths: &Paths, method: &str, params: Value) -> Result<Value, String> {
    request_within(paths, method, params, REQUEST_TIMEOUT).map_err(Failure::into_message)
}

pub fn request_within(
    paths: &Paths,
    method: &str,
    params: Value,
    timeout: Duration,
) -> Result<Value, Failure> {
    let Link {
        reader, mut writer, ..
    } = connect_waiting(paths, Duration::ZERO, Some(timeout)).map_err(Failure::Unreachable)?;
    let failed = |e: io::Error| Failure::Failed(e.to_string());
    let mut line =
        json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params }).to_string();
    line.push('\n');
    writer.write_all(line.as_bytes()).map_err(failed)?;
    writer.flush().map_err(failed)?;
    let mut reply = String::new();
    BufReader::new(reader)
        .read_line(&mut reply)
        .map_err(failed)?;
    let value: Value = serde_json::from_str(reply.trim())
        .map_err(|e| Failure::Failed(format!("bad reply: {e}")))?;
    if let Some(error) = value.get("error") {
        return Err(Failure::Failed(error_text(error)));
    }
    Ok(value["result"].clone())
}

/// The error text of a JSON-RPC reply. An engine method that names its
/// refusal in `error.data.code` (`not_allowed`, `busy`, …) keeps the code in
/// front, so the Studio Agent tab can tell the person what to do.
pub fn error_text(error: &Value) -> String {
    let message = error["message"].as_str().unwrap_or("MCP error");
    match error["data"]["code"].as_str() {
        Some(code) if !message.starts_with(code) => format!("{code}: {message}"),
        _ => message.to_string(),
    }
}

pub fn call_tool(paths: &Paths, name: &str, arguments: Value) -> Result<Value, String> {
    let result = request(
        paths,
        "tools/call",
        json!({ "name": name, "arguments": arguments }),
    )?;
    let text = result["content"][0]["text"].as_str().unwrap_or("null");
    let body: Value = serde_json::from_str(text).map_err(|e| format!("bad tool reply: {e}"))?;
    if result["isError"] == true {
        return Err(body["message"].as_str().unwrap_or("tool error").to_string());
    }
    Ok(body)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::io::Cursor;
    use std::os::unix::net::UnixListener;

    fn serve_once(paths: &Paths, answer: &'static str) -> std::thread::JoinHandle<String> {
        let listener = UnixListener::bind(paths.mcp_sock()).expect("bind");
        std::thread::spawn(move || {
            let (stream, _) = listener.accept().expect("accept");
            let mut reader = BufReader::new(stream.try_clone().expect("clone"));
            let mut line = String::new();
            reader.read_line(&mut line).expect("read");
            let mut stream = stream;
            stream.write_all(answer.as_bytes()).expect("write");
            line
        })
    }

    fn profile() -> (tempfile::TempDir, Paths) {
        let dir = tempfile::tempdir().expect("temp dir");
        let paths = Paths::new(dir.path());
        (dir, paths)
    }

    struct Shared(std::sync::Arc<std::sync::Mutex<Vec<u8>>>);

    impl Write for Shared {
        fn write(&mut self, data: &[u8]) -> io::Result<usize> {
            self.0.lock().expect("lock").extend_from_slice(data);
            Ok(data.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    #[test]
    fn the_bridge_copies_bytes_both_ways_and_ends_with_the_server() {
        let (_dir, paths) = profile();
        let server = serve_once(&paths, "{\"id\":1}\n");
        let out = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        bridge(
            &paths,
            Duration::from_secs(2),
            Cursor::new(b"{\"method\":\"ping\"}\n".to_vec()),
            Shared(out.clone()),
        )
        .expect("bridge");
        assert_eq!(server.join().expect("server"), "{\"method\":\"ping\"}\n");
        assert_eq!(out.lock().expect("lock").as_slice(), b"{\"id\":1}\n");
    }

    #[test]
    fn an_engine_refusal_keeps_its_code_in_front() {
        assert_eq!(
            error_text(
                &json!({ "code": -32000, "message": "room r1 is read only", "data": { "code": "not_allowed" } })
            ),
            "not_allowed: room r1 is read only"
        );
        assert_eq!(
            error_text(
                &json!({ "code": -32000, "message": "busy: one request at a time", "data": { "code": "busy" } })
            ),
            "busy: one request at a time"
        );
        assert_eq!(
            error_text(&json!({ "code": -32601, "message": "unknown method dou/unread" })),
            "unknown method dou/unread"
        );
    }

    #[test]
    fn a_missing_socket_waits_briefly_and_a_present_one_keeps_the_full_wait() {
        let full = Duration::from_secs(15);
        assert_eq!(wait_for(false, full), Duration::from_secs(3));
        assert_eq!(wait_for(true, full), full);
        assert_eq!(
            wait_for(false, Duration::from_secs(1)),
            Duration::from_secs(1)
        );
    }

    #[test]
    fn the_not_running_message_names_the_profile_and_the_fix() {
        let paths = Paths::new("/Users/x/.dou/prod");
        assert_eq!(
            not_running(&paths),
            "DoU is not running for /Users/x/.dou/prod. Open the DoU app or run: dou start"
        );
    }

    #[test]
    fn a_missing_socket_is_reported_as_not_running_after_the_short_wait() {
        let (_dir, paths) = profile();
        let started = Instant::now();
        let error = bridge(
            &paths,
            Duration::from_secs(15),
            Cursor::new(Vec::new()),
            Vec::new(),
        )
        .expect_err("no server");
        assert_eq!(error, not_running(&paths));
        assert!(started.elapsed() < Duration::from_secs(10));
    }

    #[test]
    fn a_socket_that_does_not_answer_is_reported_in_one_line_after_the_wait() {
        let (_dir, paths) = profile();
        drop(UnixListener::bind(paths.mcp_sock()).expect("bind"));
        let error = bridge(
            &paths,
            Duration::from_millis(300),
            Cursor::new(Vec::new()),
            Vec::new(),
        )
        .expect_err("no server");
        assert!(error.contains("cannot reach the DoU MCP server"), "{error}");
        assert!(!error.contains('\n'));
    }

    #[test]
    fn a_request_returns_the_result_and_a_tool_call_unwraps_the_text() {
        let (_dir, paths) = profile();
        let server = serve_once(
            &paths,
            "{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"signedIn\":true}}\n",
        );
        let result = request(&paths, "dou/status", json!({})).expect("request");
        assert_eq!(result["signedIn"], true);
        assert!(server.join().expect("server").contains("dou/status"));
    }

    #[test]
    fn a_tool_error_becomes_an_error_with_its_message() {
        let (_dir, paths) = profile();
        let reply = "{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"isError\":true,\"content\":[{\"type\":\"text\",\"text\":\"{\\\"code\\\":\\\"tier_off\\\",\\\"message\\\":\\\"Agent access is off.\\\"}\"}]}}\n";
        let server = serve_once(&paths, reply);
        let error = call_tool(&paths, "rooms_list", json!({})).expect_err("tier off");
        assert_eq!(error, "Agent access is off.");
        server.join().expect("server");
    }

    #[test]
    fn a_profile_is_served_only_while_something_listens_on_its_socket() {
        let (_dir, paths) = profile();
        assert!(!is_served(&paths));
        let listener = UnixListener::bind(paths.mcp_sock()).expect("bind");
        assert!(is_served(&paths));
        drop(listener);
        assert!(!is_served(&paths));
    }
}
