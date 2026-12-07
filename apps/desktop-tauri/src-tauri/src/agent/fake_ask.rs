//! Development-only answers for the request tab (`DOU_AGENT_FAKE_ASK`), so
//! the screen can be checked before the attached `dou` has `dou/unread`,
//! `dou/send` and `dou/ask/*`. Release builds do not compile this file.
//!
//! - `DOU_AGENT_FAKE_ASK=1` answers every method with sample data.
//! - `DOU_AGENT_FAKE_ASK=offline` answers `dou/ask/start` with `agent_unavailable`.
//! - `DOU_AGENT_FAKE_ASK=update` answers every method as a missing one.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

const RUN_TIME: Duration = Duration::from_millis(2500);
const READ_ONLY_ROOM: &str = "room-notice";

struct Run {
    started: Instant,
    kind: String,
    target: Value,
    cancelled: bool,
}

static RUNS: Mutex<Option<HashMap<String, Run>>> = Mutex::new(None);

fn mode() -> String {
    std::env::var("DOU_AGENT_FAKE_ASK").unwrap_or_default()
}

fn unread() -> Value {
    json!({ "items": [
        { "id": "m1", "roomId": "room-dev", "roomName": "개발", "threadId": "t1", "kind": "thread",
          "from": { "id": "u1", "name": "박서준" }, "text": "이번 주 안에 dev 릴리스 가능할까요?", "at": 1_765_090_440_000_u64 },
        { "id": "m2", "roomId": "room-dm", "roomName": "이하나", "kind": "dm",
          "from": { "id": "u2", "name": "이하나" }, "text": "오후에 설치 문서 같이 볼 수 있어요?", "at": 1_765_088_100_000_u64 },
        { "id": "m3", "roomId": READ_ONLY_ROOM, "roomName": "공지", "kind": "mention",
          "from": { "id": "u3", "name": "최유진" }, "text": "@나 주간 회의 자료 공유 부탁해요", "at": 1_765_080_000_000_u64 },
    ] })
}

fn events(run: &Run) -> Vec<Value> {
    let room = run.target["roomId"].as_str().unwrap_or("room-dev");
    let thread = run.target["threadId"].clone();
    match run.kind.as_str() {
        "reply_draft" => vec![
            json!({ "seq": 1, "type": "text", "text": "짧게 답장을 써 봤어요. 고쳐서 보내세요." }),
            json!({ "seq": 2, "type": "draft", "roomId": room, "threadId": thread,
                    "text": "네, 이번 주 안에 dev 태그로 낼게요." }),
        ],
        "summary" => vec![json!({ "seq": 1, "type": "text",
            "text": "요약이에요.\n· 이번 주 dev 릴리스 여부를 묻고 있어요.\n· 답이 필요해요. [답장 초안]으로 바로 쓸 수 있어요." })],
        _ => vec![json!({ "seq": 1, "type": "text",
            "text": "안 읽은 것 3개 중 답이 필요한 건 2개예요.\n· 개발 · 배포 일정 — 이번 주 dev 릴리스 가능한지\n· 이하나 DM — 오후에 설치 문서 같이 보기\n공지 방의 회의 자료 요청은 할 일로 남겨 두세요." })],
    }
}

pub fn answer(method: &str, params: &Value) -> Result<Value, String> {
    if mode() == "update" {
        return Err(format!("update_needed: unknown method {method}"));
    }
    let mut guard = RUNS.lock().unwrap_or_else(|e| e.into_inner());
    let runs = guard.get_or_insert_with(HashMap::new);
    match method {
        "dou/unread" => Ok(unread()),
        "dou/send" if params["roomId"] == READ_ONLY_ROOM => {
            Err("not_allowed: this room is read only".to_string())
        }
        "dou/send" => Ok(json!({ "messageId": format!("fake-{}", runs.len()) })),
        "dou/ask/start" => {
            if mode() == "offline" {
                return Err("agent_unavailable: Claude Code is not installed".to_string());
            }
            if runs
                .values()
                .any(|run| !run.cancelled && run.started.elapsed() < RUN_TIME)
            {
                return Err("busy: one request at a time".to_string());
            }
            let run_id = format!("run-{}", runs.len() + 1);
            let conversation = params["conversationId"]
                .as_str()
                .map_or_else(|| format!("conv-{}", runs.len() + 1), str::to_string);
            runs.insert(
                run_id.clone(),
                Run {
                    started: Instant::now(),
                    kind: params["kind"].as_str().unwrap_or("free").to_string(),
                    target: params["target"].clone(),
                    cancelled: false,
                },
            );
            Ok(json!({ "runId": run_id, "conversationId": conversation }))
        }
        "dou/ask/state" => {
            let run = runs
                .get(params["runId"].as_str().unwrap_or_default())
                .ok_or("no_run: unknown run")?;
            let after = params["after"].as_u64().unwrap_or(0);
            if run.cancelled {
                return Ok(json!({ "status": "cancelled", "events": [] }));
            }
            if run.started.elapsed() < RUN_TIME {
                return Ok(json!({ "status": "running", "events": [] }));
            }
            let events: Vec<Value> = events(run)
                .into_iter()
                .filter(|e| e["seq"].as_u64().unwrap_or(0) > after)
                .collect();
            Ok(json!({ "status": "done", "events": events }))
        }
        "dou/ask/cancel" => {
            if let Some(run) = runs.get_mut(params["runId"].as_str().unwrap_or_default()) {
                run.cancelled = true;
            }
            Ok(json!({}))
        }
        _ => Err(format!("update_needed: unknown method {method}")),
    }
}
