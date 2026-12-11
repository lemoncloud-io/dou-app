use std::collections::HashSet;

use serde_json::{Map, Value, json};
use url::Url;

pub const TRANSFER_ID_MAX: usize = 128;
pub const URL_MAX: usize = 8 * 1024;
pub const HEADERS_MAX: usize = 32;
pub const HEADER_VALUE_MAX: usize = 8 * 1024;
pub const RUNNING_MAX: usize = 8;
pub const RECORDS_MAX: usize = 200;
/// The largest download the shell keeps (the page's biggest attachment is a
/// 300 MB video).
pub const DOWNLOAD_MAX: u64 = 512 * 1024 * 1024;

/// Headers the HTTP client owns. The page passes the signed target's headers
/// through as given; these are dropped, not sent and not refused.
const PLATFORM_HEADERS: &[&str] = &[
    "host",
    "content-length",
    "connection",
    "transfer-encoding",
    "upgrade",
    "proxy-authorization",
    "te",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Upload,
    Download,
}

impl Direction {
    pub fn as_str(self) -> &'static str {
        match self {
            Direction::Upload => "upload",
            Direction::Download => "download",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartRequest {
    pub transfer_id: String,
    pub direction: Direction,
    pub url: Url,
    pub headers: Vec<(String, String)>,
    /// Upload: the shell-owned file to send.
    pub file_uri: Option<String>,
    pub content_type: Option<String>,
    /// Download: the name the page asked for.
    pub name: Option<String>,
}

fn valid_transfer_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= TRANSFER_ID_MAX
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
}

fn valid_header_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "!#$%&'*+-.^_`|~".contains(c))
}

fn valid_header_value(value: &str) -> bool {
    value.len() <= HEADER_VALUE_MAX && !value.chars().any(|c| c.is_control() && c != '\t')
}

/// Checks a `StartFileTransfer` payload. Only https addresses, `PUT` for an
/// upload and `GET` for a download, and plain request headers are taken.
pub fn parse_start(data: &Value) -> Result<StartRequest, &'static str> {
    let transfer_id = data["transferId"]
        .as_str()
        .filter(|id| valid_transfer_id(id))
        .ok_or("transferId must be 1 to 128 plain characters")?;
    let direction = match (data["direction"].as_str(), data["method"].as_str()) {
        (Some("upload"), Some("PUT")) => Direction::Upload,
        (Some("download"), Some("GET")) => Direction::Download,
        _ => return Err("an upload is a PUT and a download is a GET"),
    };
    let url = data["url"]
        .as_str()
        .filter(|url| url.len() <= URL_MAX)
        .and_then(|url| Url::parse(url).ok())
        .filter(|url| url.scheme() == "https" && url.host_str().is_some())
        .filter(|url| url.username().is_empty() && url.password().is_none())
        .ok_or("an https address is required")?;
    let mut headers = Vec::new();
    match &data["headers"] {
        Value::Null => {}
        Value::Object(map) if map.len() <= HEADERS_MAX => {
            for (name, value) in map {
                let value = value.as_str().ok_or("header values must be strings")?;
                if PLATFORM_HEADERS.contains(&name.to_ascii_lowercase().as_str()) {
                    continue;
                }
                if !valid_header_name(name) || !valid_header_value(value) {
                    return Err("a header is not one the shell sends");
                }
                headers.push((name.clone(), value.to_string()));
            }
        }
        _ => return Err("headers must map at most 32 names to strings"),
    }
    let file = &data["file"];
    let (file_uri, content_type, name) = match direction {
        Direction::Upload => (
            Some(
                file["uri"]
                    .as_str()
                    .ok_or("an upload needs file.uri")?
                    .to_string(),
            ),
            file["contentType"]
                .as_str()
                .filter(|t| valid_header_value(t) && t.len() <= 255)
                .map(str::to_string),
            None,
        ),
        Direction::Download => (
            None,
            None,
            file["name"]
                .as_str()
                .filter(|name| !name.is_empty())
                .map(str::to_string),
        ),
    };
    Ok(StartRequest {
        transfer_id: transfer_id.to_string(),
        direction,
        url,
        headers,
        file_uri,
        content_type,
        name,
    })
}

/// The name a download is kept under: the page's name, else the last segment
/// of the address, else `download`.
pub fn download_name(request: &StartRequest) -> String {
    let from_url = request
        .url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .filter(|segment| !segment.is_empty())
        .map(percent_decode);
    crate::files::safe_name(
        request
            .name
            .as_deref()
            .or(from_url.as_deref())
            .unwrap_or("download"),
    )
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3])
            && let Ok(byte) = u8::from_str_radix(hex, 16)
        {
            out.push(byte);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Running,
    Responded,
    Failed,
    Cancelled,
}

impl State {
    fn as_str(self) -> &'static str {
        match self {
            State::Running => "running",
            State::Responded => "responded",
            State::Failed => "failed",
            State::Cancelled => "cancelled",
        }
    }
}

/// Why a transfer failed, in the page's `FileTransferErrorCode` words.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    Network,
    Source,
    System,
}

impl Failure {
    pub fn code(self) -> &'static str {
        match self {
            Failure::Network => "NETWORK",
            Failure::Source => "SOURCE",
            Failure::System => "SYSTEM",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Downloaded {
    pub uri: String,
    pub size: u64,
    pub content_type: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome {
    Responded {
        http_status: u16,
        file: Option<Downloaded>,
    },
    Failed(Failure, String),
    Cancelled,
}

#[derive(Debug, Clone)]
struct Record {
    transfer_id: String,
    direction: Direction,
    state: State,
    transferred: u64,
    total: u64,
    http_status: Option<u16>,
    failure: Option<(Failure, String)>,
    file: Option<Downloaded>,
    source_id: Option<String>,
}

impl Record {
    fn to_value(&self) -> Value {
        let mut state = Map::new();
        state.insert("transferId".into(), json!(self.transfer_id));
        state.insert("direction".into(), json!(self.direction.as_str()));
        state.insert("state".into(), json!(self.state.as_str()));
        state.insert("transferredBytes".into(), json!(self.transferred));
        state.insert("totalBytes".into(), json!(self.total));
        if let Some(status) = self.http_status {
            state.insert("httpStatus".into(), json!(status));
        }
        if let Some((failure, message)) = &self.failure {
            state.insert("errorCode".into(), json!(failure.code()));
            state.insert("errorMessage".into(), json!(message));
        }
        if let Some(file) = &self.file {
            let mut out = Map::new();
            out.insert("uri".into(), json!(file.uri));
            out.insert("size".into(), json!(file.size));
            if let Some(content_type) = &file.content_type {
                out.insert("contentType".into(), json!(content_type));
            }
            state.insert("file".into(), Value::Object(out));
        }
        Value::Object(state)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    Duplicate,
    Busy,
}

impl Refused {
    pub fn message(self) -> &'static str {
        match self {
            Refused::Duplicate => "A transfer with this id is already known.",
            Refused::Busy => "Too many transfers are running. Wait for one to finish.",
        }
    }
}

/// The transfers the shell runs for the page, in start order. A finished
/// transfer stays until the page acknowledges it, so a page that reloaded
/// while it ran can still read the result.
#[derive(Default)]
pub struct Registry {
    records: Vec<Record>,
}

impl Registry {
    fn find(&mut self, transfer_id: &str) -> Option<&mut Record> {
        self.records
            .iter_mut()
            .find(|record| record.transfer_id == transfer_id)
    }

    pub fn begin(
        &mut self,
        request: &StartRequest,
        total: u64,
        source_id: Option<String>,
    ) -> Result<Value, Refused> {
        if self
            .records
            .iter()
            .any(|record| record.transfer_id == request.transfer_id)
        {
            return Err(Refused::Duplicate);
        }
        let running = self
            .records
            .iter()
            .filter(|record| record.state == State::Running)
            .count();
        if running >= RUNNING_MAX {
            return Err(Refused::Busy);
        }
        if self.records.len() >= RECORDS_MAX
            && let Some(oldest) = self
                .records
                .iter()
                .position(|record| record.state != State::Running)
        {
            self.records.remove(oldest);
        }
        let record = Record {
            transfer_id: request.transfer_id.clone(),
            direction: request.direction,
            state: State::Running,
            transferred: 0,
            total,
            http_status: None,
            failure: None,
            file: None,
            source_id,
        };
        let value = record.to_value();
        self.records.push(record);
        Ok(value)
    }

    pub fn is_running(&self, transfer_id: &str) -> bool {
        self.records
            .iter()
            .any(|record| record.transfer_id == transfer_id && record.state == State::Running)
    }

    /// Records progress of a running transfer and returns its state.
    pub fn progress(&mut self, transfer_id: &str, transferred: u64, total: u64) -> Option<Value> {
        let record = self.find(transfer_id)?;
        if record.state != State::Running {
            return None;
        }
        record.transferred = transferred;
        record.total = total.max(transferred);
        Some(record.to_value())
    }

    /// Ends a running transfer. A transfer that already ended (cancelled while
    /// its last bytes moved) keeps its first ending; the late file is returned
    /// so the caller can delete it.
    pub fn finish(
        &mut self,
        transfer_id: &str,
        outcome: Outcome,
    ) -> Result<Value, Option<Downloaded>> {
        let late_file = match &outcome {
            Outcome::Responded { file, .. } => file.clone(),
            _ => None,
        };
        let Some(record) = self.find(transfer_id) else {
            return Err(late_file);
        };
        if record.state != State::Running {
            return Err(late_file);
        }
        match outcome {
            Outcome::Responded { http_status, file } => {
                record.state = State::Responded;
                record.http_status = Some(http_status);
                if let Some(file) = &file {
                    record.transferred = file.size;
                    record.total = file.size;
                } else if record.direction == Direction::Upload {
                    record.transferred = record.total;
                }
                record.file = file;
            }
            Outcome::Failed(failure, message) => {
                record.state = State::Failed;
                record.failure = Some((failure, message));
            }
            Outcome::Cancelled => record.state = State::Cancelled,
        }
        Ok(record.to_value())
    }

    /// Marks a running transfer cancelled and returns its state. A finished or
    /// unknown transfer is left alone.
    pub fn cancel(&mut self, transfer_id: &str) -> Option<Value> {
        self.finish(transfer_id, Outcome::Cancelled).ok()
    }

    pub fn list(&self) -> Vec<Value> {
        self.records.iter().map(Record::to_value).collect()
    }

    /// Forgets the finished transfers the page has read. A running transfer
    /// stays. Returns how many records are left.
    pub fn ack(&mut self, transfer_ids: &[String]) -> usize {
        let done: HashSet<&String> = transfer_ids.iter().collect();
        self.records
            .retain(|record| record.state == State::Running || !done.contains(&record.transfer_id));
        self.records.len()
    }

    /// The shell-owned files a transfer still needs: the source of a running
    /// upload and the result of a download the page has not acknowledged.
    pub fn files_in_use(&self) -> HashSet<String> {
        let mut ids = HashSet::new();
        for record in &self.records {
            if record.state == State::Running
                && let Some(id) = &record.source_id
            {
                ids.insert(id.clone());
            }
            if let Some(id) = record
                .file
                .as_ref()
                .and_then(|file| crate::files::id_of(&file.uri))
            {
                ids.insert(id);
            }
        }
        ids
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn upload(id: &str) -> Value {
        json!({
            "transferId": id,
            "direction": "upload",
            "method": "PUT",
            "url": "https://bucket.example.test/a?sig=1",
            "headers": { "Content-Type": "image/png", "x-amz-acl": "private" },
            "file": { "uri": "dou-file:0f8fad5b-d9cb-469f-a165-70867728950e", "contentType": "image/png", "contentLength": 3 },
        })
    }

    fn download(id: &str) -> Value {
        json!({
            "transferId": id,
            "direction": "download",
            "method": "GET",
            "url": "https://cdn.example.test/files/%EB%B3%B4%EA%B3%A0%EC%84%9C.pdf",
        })
    }

    #[test]
    fn a_good_upload_and_download_parse() {
        let up = parse_start(&upload("t1")).unwrap();
        assert_eq!(up.direction, Direction::Upload);
        assert_eq!(up.headers.len(), 2);
        assert_eq!(up.content_type.as_deref(), Some("image/png"));
        let down = parse_start(&download("t2")).unwrap();
        assert_eq!(down.direction, Direction::Download);
        assert_eq!(download_name(&down), "보고서.pdf");
        let named = parse_start(&json!({
            "transferId": "t3", "direction": "download", "method": "GET",
            "url": "https://cdn.example.test/", "file": { "name": "../x.txt" },
        }))
        .unwrap();
        assert_eq!(download_name(&named), "x.txt");
        let bare = parse_start(&json!({
            "transferId": "t4", "direction": "download", "method": "GET", "url": "https://cdn.example.test/",
        }))
        .unwrap();
        assert_eq!(download_name(&bare), "download");
    }

    #[test]
    fn headers_the_client_owns_are_dropped_and_the_rest_are_sent() {
        let mut data = upload("t1");
        data["headers"] = json!({
            "Content-Length": "3",
            "host": "evil.test",
            "Transfer-Encoding": "chunked",
            "Content-Type": "image/png",
        });
        let request = parse_start(&data).unwrap();
        assert_eq!(
            request.headers,
            vec![("Content-Type".to_string(), "image/png".to_string())]
        );
    }

    #[test]
    fn bad_starts_are_refused() {
        let with = |key: &str, value: Value| {
            let mut data = upload("t1");
            data[key] = value;
            parse_start(&data)
        };
        assert!(with("transferId", json!("")).is_err());
        assert!(with("transferId", json!("a/b")).is_err());
        assert!(with("transferId", json!("x".repeat(TRANSFER_ID_MAX + 1))).is_err());
        assert!(with("method", json!("GET")).is_err());
        assert!(with("direction", json!("sideways")).is_err());
        assert!(with("url", json!("http://bucket.example.test/a")).is_err());
        assert!(with("url", json!("file:///etc/passwd")).is_err());
        assert!(with("url", json!("https://user:pw@bucket.example.test/")).is_err());
        assert!(with("headers", json!({ "X-A": "a\r\nInjected: 1" })).is_err());
        assert!(with("headers", json!({ "X A": "1" })).is_err());
        assert!(with("headers", json!({ "X-A": 1 })).is_err());
        assert!(with("headers", json!([])).is_err());
        assert!(with("file", json!({})).is_err());
        let many: Map<String, Value> = (0..=HEADERS_MAX)
            .map(|i| (format!("x-{i}"), json!("1")))
            .collect();
        assert!(with("headers", Value::Object(many)).is_err());
    }

    #[test]
    fn a_transfer_runs_finishes_and_leaves_when_acknowledged() {
        let mut registry = Registry::default();
        let request = parse_start(&download("t1")).unwrap();
        let started = registry.begin(&request, 0, None).unwrap();
        assert_eq!(started["state"], "running");
        assert_eq!(registry.begin(&request, 0, None), Err(Refused::Duplicate));
        let moving = registry.progress("t1", 10, 100).unwrap();
        assert_eq!(moving["transferredBytes"], 10);
        let file = Downloaded {
            uri: "dou-file:0f8fad5b-d9cb-469f-a165-70867728950e".into(),
            size: 100,
            content_type: Some("application/pdf".into()),
        };
        let done = registry
            .finish(
                "t1",
                Outcome::Responded {
                    http_status: 200,
                    file: Some(file.clone()),
                },
            )
            .unwrap();
        assert_eq!(done["state"], "responded");
        assert_eq!(done["httpStatus"], 200);
        assert_eq!(done["file"]["size"], 100);
        assert_eq!(done["file"]["contentType"], "application/pdf");
        assert!(registry.progress("t1", 1, 1).is_none());
        assert_eq!(registry.files_in_use().len(), 1);
        assert_eq!(registry.list().len(), 1);
        assert_eq!(registry.ack(&["t1".into()]), 0);
        assert!(registry.files_in_use().is_empty());
    }

    #[test]
    fn a_cancel_wins_over_a_late_finish_and_returns_the_late_file() {
        let mut registry = Registry::default();
        let request = parse_start(&download("t1")).unwrap();
        registry.begin(&request, 0, None).unwrap();
        assert_eq!(registry.cancel("t1").unwrap()["state"], "cancelled");
        assert!(registry.cancel("t1").is_none());
        let late = Downloaded {
            uri: "dou-file:x".into(),
            size: 1,
            content_type: None,
        };
        assert_eq!(
            registry.finish(
                "t1",
                Outcome::Responded {
                    http_status: 200,
                    file: Some(late.clone())
                }
            ),
            Err(Some(late))
        );
        assert!(registry.cancel("unknown").is_none());
    }

    #[test]
    fn a_failure_carries_its_code_and_a_running_transfer_survives_an_ack() {
        let mut registry = Registry::default();
        registry
            .begin(&parse_start(&upload("t1")).unwrap(), 3, Some("src".into()))
            .unwrap();
        registry
            .begin(&parse_start(&upload("t2")).unwrap(), 3, None)
            .unwrap();
        let failed = registry
            .finish("t2", Outcome::Failed(Failure::Network, "offline".into()))
            .unwrap();
        assert_eq!(failed["errorCode"], "NETWORK");
        assert_eq!(failed["errorMessage"], "offline");
        assert!(registry.files_in_use().contains("src"));
        assert_eq!(registry.ack(&["t1".into(), "t2".into()]), 1);
        assert!(registry.is_running("t1"));
        let sent = registry
            .finish(
                "t1",
                Outcome::Responded {
                    http_status: 200,
                    file: None,
                },
            )
            .unwrap();
        assert_eq!(sent["transferredBytes"], 3);
        assert!(sent.get("file").is_none());
    }

    #[test]
    fn running_transfers_are_capped_and_old_finished_records_make_room() {
        let mut registry = Registry::default();
        for i in 0..RUNNING_MAX {
            registry
                .begin(&parse_start(&download(&format!("r{i}"))).unwrap(), 0, None)
                .unwrap();
        }
        assert_eq!(
            registry.begin(&parse_start(&download("one-more")).unwrap(), 0, None),
            Err(Refused::Busy)
        );
        for i in 0..RUNNING_MAX {
            registry
                .finish(&format!("r{i}"), Outcome::Cancelled)
                .unwrap();
        }
        for i in 0..RECORDS_MAX {
            let id = format!("d{i}");
            registry
                .begin(&parse_start(&download(&id)).unwrap(), 0, None)
                .unwrap();
            registry.finish(&id, Outcome::Cancelled).unwrap();
        }
        assert_eq!(registry.list().len(), RECORDS_MAX);
        assert_eq!(registry.list()[0]["transferId"], "d0");
    }
}
