//! Development-only answers for the request tab (`DOU_AGENT_FAKE_ASK`), so
//! the screen can be checked before the attached `dou` has `dou/unread`,
//! `dou/send` and `dou/ask/*`. Release builds do not compile this file.
//!
//! - `DOU_AGENT_FAKE_ASK=1` answers every method with sample data.
//! - `DOU_AGENT_FAKE_ASK=offline` answers `dou/ask/start` with `agent_unavailable`.
//! - `DOU_AGENT_FAKE_ASK=update` answers every method as a missing one.
//! - `DOU_AGENT_FAKE_ASK=older` acts as an engine without the history methods: history, places and
//!   logout are missing, so the "update dou" lines show.
//! - `DOU_AGENT_FAKE_ASK=empty` starts with no history.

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

struct Places {
    cloud: String,
    site: String,
    history: Vec<Value>,
    activity: Vec<Value>,
}

static PLACES: Mutex<Option<Places>> = Mutex::new(None);

const HISTORY_METHODS: [&str; 10] = [
    "dou/activity/delete",
    "dou/ask/list",
    "dou/ask/get",
    "dou/ask/update",
    "dou/ask/delete",
    "dou/clouds",
    "dou/sites",
    "dou/cloud/switch",
    "dou/site/switch",
    "dou/session/logout",
];

const HOUR: u64 = 3_600_000;

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn sample_history() -> Vec<Value> {
    if mode() == "empty" {
        return Vec::new();
    }
    let at = now();
    let item = |id: &str, title: &str, kind: &str, ago: u64, drafts: u64| {
        json!({ "conversationId": id, "title": title, "kind": kind, "scope": { "rooms": ["room-dev"] },
                "updatedAt": at.saturating_sub(ago), "drafts": drafts })
    };
    vec![
        item("conv-a", "개발 방 안 읽은 것 요약", "summary", HOUR / 2, 1),
        item("conv-b", "배포 공지 초안", "new_draft", 2 * HOUR, 0),
        item("conv-c", "이번 주 결정과 할 일", "todo", 3 * HOUR, 0),
        item("conv-d", "자리 비운 동안 놓친 것", "catch_up", 26 * HOUR, 0),
        item("conv-e", "배포 일정 얘기 찾기", "search", 30 * HOUR, 0),
        item("conv-f", "이하나 DM 답장", "reply_draft", 33 * HOUR, 0),
        item(
            "conv-g",
            "디자인 방에 시안 의견 묻기",
            "mention_ask",
            100 * HOUR,
            0,
        ),
        item("conv-h", "고객사 방 주간 정리", "summary", 130 * HOUR, 0),
    ]
}

fn sources() -> Value {
    let at = now();
    json!({ "type": "sources", "items": [
        { "roomId": "room-dev", "messageId": "m1", "chatNo": 41, "from": { "id": "u1", "name": "박서준" }, "at": at - 13 * HOUR },
        { "roomId": "room-dev", "messageId": "m4", "from": { "id": "u4", "name": "이준" }, "at": at - HOUR },
    ] })
}

fn sample_activity() -> Vec<Value> {
    let at = now();
    let entry = |id: &str, kind: &str, tool: &str, room: Option<&str>, ago: u64| json!({ "id": id, "at": at.saturating_sub(ago), "kind": kind, "tool": tool, "room": room, "ok": true });
    vec![
        entry("act-1", "read", "messages_read", Some("room-dev"), HOUR / 3),
        entry("act-2", "read", "unread_digest", None, HOUR / 2),
        entry("act-3", "post", "message_send", Some("room-dev"), HOUR),
        entry("act-4", "read", "rooms_list", None, 2 * HOUR),
    ]
}

fn places(guard: &mut Option<Places>) -> &mut Places {
    guard.get_or_insert_with(|| Places {
        cloud: "cloud-haha".to_string(),
        site: "site-dev".to_string(),
        history: sample_history(),
        activity: sample_activity(),
    })
}

fn stage_two(method: &str, params: &Value, busy: bool) -> Result<Value, String> {
    let mut guard = PLACES.lock().unwrap_or_else(|e| e.into_inner());
    let places = places(&mut guard);
    match method {
        "dou/ask/list" => Ok(json!({ "items": places.history })),
        "dou/ask/get" => {
            let id = params["conversationId"].as_str().unwrap_or_default();
            let item = places
                .history
                .iter()
                .find(|item| item["conversationId"] == id)
                .ok_or("not_found: no such conversation")?;
            let kind = item["kind"].as_str().unwrap_or("free");
            let mut events = vec![json!({ "seq": 1, "type": "text",
                "text": "오늘 배포를 22시로 미루자는 의견이 나왔고 아직 정하지 않았어요. 이준 님이 시안 v3를 올리며 금요일까지 의견을 부탁했어요.\n\n내 할 일 — 22시 배포 공지 · QA 체크리스트 v2 검토(금) · 시안 v3 의견(금)" })];
            let mut source = sources();
            source["seq"] = json!(2);
            events.push(source);
            if item["drafts"].as_u64().unwrap_or(0) > 0 {
                events.push(
                    json!({ "seq": 3, "type": "draft", "roomId": "room-dev", "threadId": "t1",
                    "text": "네 22시로 미뤄요. QA v2 기준으로 21시까지 확인하고 공지 올릴게요." }),
                );
            }
            Ok(json!({ "conversation": {
                "conversationId": id, "title": item["title"], "kind": kind, "scope": item["scope"],
                "turns": [{ "prompt": "개발 방 안 읽은 것 요약하고, 내가 할 일이랑 답할 것만 골라 줘",
                            "chips": { "kind": kind, "rooms": ["room-dev"] }, "events": events, "at": item["updatedAt"] }],
            } }))
        }
        "dou/ask/update" => {
            let id = params["conversationId"].as_str().unwrap_or_default();
            for item in &mut places.history {
                if item["conversationId"] == id {
                    item["title"] = params["title"].clone();
                }
            }
            Ok(json!({}))
        }
        "dou/ask/delete" if busy => Err("busy: a request is running".to_string()),
        "dou/ask/delete" => {
            let before = places.history.len();
            if params["all"] == true {
                places.history.clear();
            } else {
                let id = params["conversationId"].as_str().unwrap_or_default();
                places.history.retain(|item| item["conversationId"] != id);
            }
            Ok(json!({ "deleted": before - places.history.len() }))
        }
        "dou/activity/delete" => {
            let before = places.activity.len();
            if params["all"] == true {
                places.activity.clear();
            } else {
                let ids: Vec<&Value> = params["ids"]
                    .as_array()
                    .map(|v| v.iter().collect())
                    .unwrap_or_default();
                places.activity.retain(|entry| !ids.contains(&&entry["id"]));
            }
            Ok(json!({ "deleted": before - places.activity.len() }))
        }
        "dou/clouds" => Ok(json!({ "active": places.cloud, "clouds": [
            { "cloudId": "cloud-haha", "name": "하하 클라우드", "kind": "cloud" },
            { "cloudId": "relay", "name": null, "kind": "relay" },
            { "cloudId": "cloud-lemon", "name": "레몬클라우드", "kind": "cloud" },
        ] })),
        "dou/sites" => {
            let sites = match places.cloud.as_str() {
                "cloud-haha" => json!([
                    { "siteId": "site-dev", "name": "개발팀" },
                    { "siteId": "site-design", "name": "디자인" },
                    { "siteId": "site-client", "name": "고객사 A" },
                ]),
                "cloud-lemon" => json!([
                    { "siteId": "site-lemon", "name": "본사" },
                    { "siteId": "site-lab", "name": "연구소" },
                ]),
                _ => json!([{ "siteId": "site-me", "name": "개인" }]),
            };
            Ok(
                json!({ "cloudId": places.cloud, "active": places.site, "selected": places.site, "sites": sites }),
            )
        }
        "dou/cloud/switch" | "dou/site/switch" if busy => {
            Err("busy: a request is running".to_string())
        }
        "dou/cloud/switch" => {
            places.cloud = params["cloudId"].as_str().unwrap_or_default().to_string();
            places.site = match places.cloud.as_str() {
                "cloud-haha" => "site-dev",
                "cloud-lemon" => "site-lemon",
                _ => "site-me",
            }
            .to_string();
            Ok(json!({ "cloudId": places.cloud }))
        }
        "dou/site/switch" => {
            places.site = params["siteId"].as_str().unwrap_or_default().to_string();
            Ok(json!({ "siteId": places.site }))
        }
        "dou/session/logout" => {
            let count = places.history.len();
            let activity = places.activity.len();
            if params["dryRun"] != true {
                places.history.clear();
                places.activity.clear();
            }
            Ok(
                json!({ "history": count, "transcripts": count, "activity": activity, "routines": 0,
                       "done": params["dryRun"] != true }),
            )
        }
        _ => Err(format!("update_needed: unknown method {method}")),
    }
}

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
    let mut source = sources();
    source["seq"] = json!(2);
    match run.kind.as_str() {
        "new_draft" | "mention_ask" | "react" => vec![
            json!({ "seq": 1, "type": "text", "text": "초안을 써 봤어요. 고쳐서 보내세요." }),
            json!({ "seq": 2, "type": "draft", "roomId": room, "text": "오늘 22시에 배포해요. 21시까지 QA v2로 확인해 주세요." }),
        ],
        "reply_draft" => vec![
            json!({ "seq": 1, "type": "text", "text": "짧게 답장을 써 봤어요. 고쳐서 보내세요." }),
            json!({ "seq": 2, "type": "draft", "roomId": room, "threadId": thread,
                    "text": "네, 이번 주 안에 dev 태그로 낼게요." }),
        ],
        "summary" | "catch_up" | "todo" | "search" => vec![
            json!({ "seq": 1, "type": "text",
                "text": "요약이에요.\n· 이번 주 dev 릴리스 여부를 묻고 있어요.\n· 답이 필요해요. [답장 초안]으로 바로 쓸 수 있어요." }),
            source,
        ],
        _ => vec![json!({ "seq": 1, "type": "text",
            "text": "안 읽은 것 3개 중 답이 필요한 건 2개예요.\n· 개발 · 배포 일정 — 이번 주 dev 릴리스 가능한지\n· 이하나 DM — 오후에 설치 문서 같이 보기\n공지 방의 회의 자료 요청은 할 일로 남겨 두세요." })],
    }
}

/// A signed-in engine for the rest of the window: status, rooms, settings, activity.
fn engine_basics(method: &str) -> Option<Value> {
    let places = PLACES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .map(|p| (p.cloud.clone(), p.site.clone()));
    let (cloud, site) =
        places.unwrap_or_else(|| ("cloud-haha".to_string(), "site-dev".to_string()));
    match method {
        "dou/status" => Some(json!({
            "signedIn": true, "userId": "u-me", "userName": "김두유",
            "cloudName": if cloud == "cloud-lemon" { "레몬클라우드" } else { "하하 클라우드" },
            "activeServer": { "kind": "cloud", "cloudId": cloud, "siteId": site },
            "capabilities": { "shell": true },
        })),
        "dou/pair/state" => Some(json!({ "phase": "idle" })),
        "tools/rooms_list" => Some(json!({ "list": [
            { "id": "room-dev", "title": "개발" },
            { "id": "room-design", "title": "디자인" },
            { "id": "room-client", "title": "고객사" },
            { "id": READ_ONLY_ROOM, "title": "공지" },
        ] })),
        "dou/settings/get" => Some(json!({ "settings": {
            "tier": "write", "allowRooms": ["room-dev", "room-design", "room-client", READ_ONLY_ROOM],
            "writeRooms": ["room-dev"], "rateLimit": { "perMinute": 5, "perHour": 60 },
        } })),

        _ => None,
    }
}

/// The activity list; an engine from before deleting gives its entries no `id`.
fn activity() -> Value {
    let mut guard = PLACES.lock().unwrap_or_else(|e| e.into_inner());
    let mut entries = places(&mut guard).activity.clone();
    if matches!(mode().as_str(), "older" | "update") {
        for entry in &mut entries {
            if let Some(map) = entry.as_object_mut() {
                map.remove("id");
            }
        }
    }
    json!({ "entries": entries })
}

pub fn answer(method: &str, params: &Value) -> Result<Value, String> {
    if let Some(value) = engine_basics(method) {
        return Ok(value);
    }
    if method == "dou/activity" {
        return Ok(activity());
    }
    if mode() == "update" {
        return Err(format!("update_needed: unknown method {method}"));
    }
    if HISTORY_METHODS.contains(&method) && mode() == "older" {
        return Err(format!("update_needed: unknown method {method}"));
    }
    let mut guard = RUNS.lock().unwrap_or_else(|e| e.into_inner());
    let runs = guard.get_or_insert_with(HashMap::new);
    let busy = runs
        .values()
        .any(|run| !run.cancelled && run.started.elapsed() < RUN_TIME);
    if HISTORY_METHODS.contains(&method) {
        drop(guard);
        return stage_two(method, params, busy);
    }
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
            if busy {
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
