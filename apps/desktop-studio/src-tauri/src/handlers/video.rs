use std::sync::Arc;
use std::time::Duration;

use base64::Engine as _;
use bridge_host::{BridgeHost, HandlerError};
use serde_json::{Value, json};
use shell_data::files::uri_of;
use url::Url;

use super::data::ShellData;
use super::{fail, off_thread, ok};

/// The head of a video read for a frame, as the web reads it in a browser: an
/// MPEG-4 file whose index comes first has its first frames in it.
pub const FRAME_BYTES: usize = 2 * 1024 * 1024;
pub const FRAME_AT_MAX_MS: u64 = 60 * 60 * 1000;
pub const FRAME_EDGE_MAX: u32 = 2048;
pub const POSTER_EDGE: u32 = 640;
const URL_MAX: usize = 4096;
const FETCH_WAIT: Duration = Duration::from_secs(20);

#[derive(Debug, PartialEq)]
pub struct FrameRequest {
    pub url: Url,
    pub at_ms: u64,
    pub max_edge: u32,
}

/// A frame request: an https address, a time within an hour and an edge
/// between 1 and 2048 pixels.
pub fn parse_frame(message: &Value) -> Option<FrameRequest> {
    let data = &message["data"];
    let url = data["url"]
        .as_str()
        .filter(|url| url.len() <= URL_MAX)
        .and_then(|url| Url::parse(url).ok())
        .filter(|url| url.scheme() == "https")?;
    let at_ms = data["atMs"]
        .as_f64()
        .filter(|ms| ms.is_finite() && *ms >= 0.0)? as u64;
    let max_edge = data["maxEdge"]
        .as_f64()
        .filter(|edge| edge.is_finite() && *edge >= 1.0)? as u32;
    Some(FrameRequest {
        url,
        at_ms: at_ms.min(FRAME_AT_MAX_MS),
        max_edge: max_edge.min(FRAME_EDGE_MAX),
    })
}

async fn fetch_head(url: &Url) -> Result<Vec<u8>, String> {
    let client = super::files::client().ok_or("no HTTP client")?;
    let mut response = client
        .get(url.clone())
        .header(
            reqwest::header::RANGE,
            format!("bytes=0-{}", FRAME_BYTES - 1),
        )
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("the video answered {}", response.status()));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        let room = FRAME_BYTES - body.len();
        body.extend_from_slice(&chunk[..chunk.len().min(room)]);
        if body.len() >= FRAME_BYTES {
            break;
        }
    }
    Ok(body)
}

fn frame_of_head(data: &ShellData, head: &[u8], request: &FrameRequest) -> Value {
    let file = match data.files.write("frame.mp4", head) {
        Ok(file) => file,
        Err(error) => return fail("OnReadVideoFrame", "UNREADABLE", &error.to_string()),
    };
    let frame = media::frame(&file.path, request.at_ms, Some(request.max_edge));
    let _ = data.files.remove(&file.id);
    match frame {
        Ok(frame) => ok(
            "OnReadVideoFrame",
            json!({
                "base64": base64::engine::general_purpose::STANDARD.encode(&frame.jpeg),
                "contentType": "image/jpeg",
                "width": frame.width,
                "height": frame.height,
            }),
        ),
        Err(error) => fail("OnReadVideoFrame", "UNREADABLE", &error),
    }
}

async fn read_video_frame(data: Arc<ShellData>, message: Value) -> Value {
    let Some(request) = parse_frame(&message) else {
        return fail(
            "OnReadVideoFrame",
            "INVALID",
            "url must be https; atMs and maxEdge must be positive numbers.",
        );
    };
    let head = match tokio::time::timeout(FETCH_WAIT, fetch_head(&request.url)).await {
        Ok(Ok(head)) => head,
        Ok(Err(error)) => return fail("OnReadVideoFrame", "UNREADABLE", &error),
        Err(_) => return fail("OnReadVideoFrame", "UNREADABLE", "The video took too long."),
    };
    tauri::async_runtime::spawn_blocking(move || frame_of_head(&data, &head, &request))
        .await
        .unwrap_or_else(|e| fail("OnReadVideoFrame", "UNREADABLE", &e.to_string()))
}

/// The desktop sends a video as it is: only an MPEG-4 file passes, with a
/// poster made from its first frame. Nothing is converted.
fn prepare_video(data: &ShellData, message: &Value) -> Value {
    let Some(file) = message["data"]["uri"]
        .as_str()
        .and_then(|uri| data.files.resolve(uri))
    else {
        return fail("OnPrepareVideo", "SOURCE", "The uri names no shell file.");
    };
    let lower = file.name.to_ascii_lowercase();
    if !(lower.ends_with(".mp4") || lower.ends_with(".m4v")) {
        return fail(
            "OnPrepareVideo",
            "UNSUPPORTED",
            "Only MPEG-4 video is sent from the desktop.",
        );
    }
    let full = match media::frame(&file.path, 0, None) {
        Ok(frame) => frame,
        Err(error) => return fail("OnPrepareVideo", "UNSUPPORTED", &error),
    };
    let poster = media::frame(&file.path, 0, Some(POSTER_EDGE))
        .ok()
        .and_then(|frame| {
            let written = data.files.write("poster.jpg", &frame.jpeg).ok()?;
            Some(json!({
                "uri": uri_of(&written.id),
                "base64": base64::engine::general_purpose::STANDARD.encode(&frame.jpeg),
                "contentType": "image/jpeg",
                "size": written.size,
                "width": frame.width,
                "height": frame.height,
            }))
        });
    ok(
        "OnPrepareVideo",
        json!({
            "file": {
                "uri": uri_of(&file.id),
                "name": file.name,
                "contentType": "video/mp4",
                "size": file.size,
                "width": full.width,
                "height": full.height,
            },
            "poster": poster,
        }),
    )
}

pub fn register(host: &mut BridgeHost, data: &Arc<ShellData>) {
    if !media::SUPPORTED {
        return;
    }
    host.register("PrepareVideo", off_thread(data, prepare_video));
    let shared = Arc::clone(data);
    host.register(
        "ReadVideoFrame",
        Arc::new(move |message| {
            let data = Arc::clone(&shared);
            Box::pin(async move {
                tauri::async_runtime::spawn(read_video_frame(data, message))
                    .await
                    .map(Some)
                    .map_err(|e| HandlerError::new("INTERNAL_ERROR", &e.to_string()))
            })
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_frame_request_needs_https_and_is_held_to_its_bounds() {
        let parsed = parse_frame(&json!({
            "data": { "url": "https://cdn.test/v.mp4", "atMs": 500, "maxEdge": 400 }
        }))
        .unwrap();
        assert_eq!(parsed.at_ms, 500);
        assert_eq!(parsed.max_edge, 400);
        let big = parse_frame(&json!({
            "data": { "url": "https://cdn.test/v.mp4", "atMs": 1e12, "maxEdge": 99999 }
        }))
        .unwrap();
        assert_eq!(big.at_ms, FRAME_AT_MAX_MS);
        assert_eq!(big.max_edge, FRAME_EDGE_MAX);
        for data in [
            json!({ "url": "http://cdn.test/v.mp4", "atMs": 0, "maxEdge": 1 }),
            json!({ "url": "file:///etc/passwd", "atMs": 0, "maxEdge": 1 }),
            json!({ "url": "https://cdn.test/v.mp4", "atMs": -1, "maxEdge": 1 }),
            json!({ "url": "https://cdn.test/v.mp4", "atMs": 0, "maxEdge": 0 }),
            json!({ "atMs": 0, "maxEdge": 1 }),
        ] {
            assert_eq!(parse_frame(&json!({ "data": data })), None, "{data}");
        }
    }

    #[test]
    fn prepare_takes_only_a_shell_mp4() {
        let dir = tempfile::tempdir().unwrap();
        let data = ShellData::open(dir.path(), "0.0.0".into());
        let missing = prepare_video(&data, &json!({ "data": { "uri": "dou-file:x" } }));
        assert_eq!(missing["error"]["code"], "SOURCE");
        let mov = data.files.write("clip.mov", b"x").unwrap();
        let reply = prepare_video(&data, &json!({ "data": { "uri": uri_of(&mov.id) } }));
        assert_eq!(reply["error"]["code"], "UNSUPPORTED");
        let broken = data.files.write("clip.mp4", b"not a video").unwrap();
        let reply = prepare_video(&data, &json!({ "data": { "uri": uri_of(&broken.id) } }));
        assert_eq!(reply["error"]["code"], "UNSUPPORTED");
    }
}
