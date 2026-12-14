use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use bridge_host::BridgeHost;
use serde_json::{Value, json};
use shell_data::files::uri_of;
use shell_data::recording::{
    BIT_RATE, CONTENT_TYPE, EndReason, SAMPLE_RATE, StopAction, clamped_limit, duration_ms,
    end_reason, file_name, is_mpeg4,
};

use super::data::{ShellData, now_ms};
use super::{Context, fail, off_thread, ok};
use crate::bridge::push_event;
use crate::profile_host::ProfileHost;

const HEAD_BYTES: usize = 8;

fn head_is_mpeg4(path: &std::path::Path) -> bool {
    use std::io::Read as _;
    let mut head = [0u8; HEAD_BYTES];
    std::fs::File::open(path)
        .and_then(|mut file| file.read_exact(&mut head))
        .is_ok_and(|()| is_mpeg4(&head))
}

struct Active {
    recorder: media::Recorder,
    id: String,
    name: String,
    started_ms: u64,
    limit_ms: u64,
    generation: u64,
}

/// The one recording the shell may hold, and the files it writes into.
pub struct Recordings {
    data: Arc<ShellData>,
    active: Mutex<Option<Active>>,
    generation: AtomicU64,
}

impl Recordings {
    pub fn new(data: Arc<ShellData>) -> Self {
        Self {
            data,
            active: Mutex::new(None),
            generation: AtomicU64::new(0),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Option<Active>> {
        self.active.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Stops a recording and answers how it ended. A kept recording must be an
    /// MPEG-4 file the store resolves; anything else is deleted.
    fn finish(&self, active: Active, reason: EndReason) -> Value {
        let elapsed = now_ms().saturating_sub(active.started_ms);
        let seconds = active.recorder.stop();
        let kept = reason
            .keeps_file()
            .then(|| self.data.files.locate(&active.id))
            .flatten()
            .filter(|file| head_is_mpeg4(&file.path));
        match (reason.keeps_file(), kept) {
            (true, Some(file)) => json!({
                "reason": reason.wire(),
                "file": {
                    "kind": "file",
                    "uri": uri_of(&file.id),
                    "name": active.name,
                    "contentType": CONTENT_TYPE,
                    "size": file.size,
                },
                "durationMs": duration_ms(seconds, elapsed, active.limit_ms),
            }),
            (keeps, _) => {
                let _ = self.data.files.remove(&active.id);
                let reason = if keeps { EndReason::Failed } else { reason };
                json!({ "reason": reason.wire() })
            }
        }
    }
}

fn start(recordings: &Recordings, message: &Value) -> Value {
    let refuse = |code: &str, text: &str| fail("OnAudioRecordingStarted", code, text);
    if recordings.lock().is_some() {
        return refuse("BUSY", "A recording is already running.");
    }
    match media::ask_microphone() {
        media::Permission::Granted => {}
        media::Permission::Unavailable => {
            return refuse("INTERNAL", "This computer has no microphone.");
        }
        _ => return refuse("PERMISSION_DENIED", "microphone permission is not granted"),
    }
    let limit_ms = clamped_limit(message["data"]["maxDurationMs"].as_f64());
    let mut active = recordings.lock();
    if active.is_some() {
        return refuse("BUSY", "A recording is already running.");
    }
    let started_ms = now_ms();
    let name = file_name(started_ms);
    let (id, path) = match recordings.data.files.reserve(&name) {
        Ok(reserved) => reserved,
        Err(error) => return refuse("INTERNAL", &error.to_string()),
    };
    let recorder = match media::Recorder::start(&path, SAMPLE_RATE, BIT_RATE) {
        Ok(recorder) => recorder,
        Err(error) => {
            let _ = recordings.data.files.remove(&id);
            return refuse("INTERNAL", &error);
        }
    };
    let generation = recordings.generation.fetch_add(1, Ordering::Relaxed) + 1;
    *active = Some(Active {
        recorder,
        id,
        name,
        started_ms,
        limit_ms,
        generation,
    });
    ok(
        "OnAudioRecordingStarted",
        json!({ "startedAt": started_ms, "maxDurationMs": limit_ms }),
    )
}

fn stop(recordings: &Recordings, message: &Value) -> Value {
    let Some(action) = StopAction::parse(message["data"]["action"].as_str()) else {
        return fail(
            "OnAudioRecordingEnded",
            "INVALID",
            "action must be send or cancel",
        );
    };
    let Some(active) = recordings.lock().take() else {
        return fail(
            "OnAudioRecordingEnded",
            "NOT_RECORDING",
            "Nothing is recording.",
        );
    };
    let reason = end_reason(action, now_ms().saturating_sub(active.started_ms));
    ok("OnAudioRecordingEnded", recordings.finish(active, reason))
}

/// Ends the recording at its limit, unless it already ended, and tells the page.
fn end_at_limit(profile: &std::sync::Weak<ProfileHost>, recordings: &Recordings, generation: u64) {
    let ended = {
        let mut active = recordings.lock();
        match active.as_ref() {
            Some(current) if current.generation == generation => active.take(),
            _ => None,
        }
    };
    if let Some(active) = ended {
        let data = recordings.finish(active, EndReason::MaxDuration);
        if let Some(host) = profile.upgrade() {
            push_event(&host, "OnAudioRecordingEnded", data);
        }
    }
}

fn watch_limit(profile: std::sync::Weak<ProfileHost>, recordings: Arc<Recordings>) {
    let Some((generation, limit_ms)) = recordings
        .lock()
        .as_ref()
        .map(|active| (active.generation, active.limit_ms))
    else {
        return;
    };
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(limit_ms)).await;
        let _ = tauri::async_runtime::spawn_blocking(move || {
            end_at_limit(&profile, &recordings, generation)
        })
        .await;
    });
}

pub fn permission_status(permission: media::Permission) -> &'static str {
    match permission {
        media::Permission::Granted => "GRANTED",
        media::Permission::NotAsked => "DENIED",
        media::Permission::Denied => "BLOCKED",
        media::Permission::Unavailable => "UNAVAILABLE",
    }
}

/// Only the microphone is asked of the OS; every other permission is one the
/// desktop shell does not use, so it is unavailable.
fn request_permission(_: &(), message: &Value) -> Value {
    let Some(permission) = message["data"]["permission"].as_str() else {
        return fail("OnRequestPermission", "INVALID", "permission is required.");
    };
    let status = match permission {
        "MICROPHONE" => permission_status(media::ask_microphone()),
        "CONTACTS" | "NOTIFICATIONS" | "CAMERA" | "PHOTO_LIBRARY" => "UNAVAILABLE",
        _ => return fail("OnRequestPermission", "INVALID", "Unknown permission."),
    };
    ok(
        "OnRequestPermission",
        json!({ "permission": permission, "status": status }),
    )
}

pub fn register(host: &mut BridgeHost, context: &Context, data: &Arc<ShellData>) {
    host.register(
        "RequestPermission",
        off_thread(&Arc::new(()), request_permission),
    );
    if !media::SUPPORTED {
        return;
    }
    let recordings = Arc::new(Recordings::new(Arc::clone(data)));
    let profile = context.host.clone();
    let shared = Arc::clone(&recordings);
    host.register(
        "StartAudioRecording",
        Arc::new(move |message| {
            let (profile, recordings) = (profile.clone(), Arc::clone(&shared));
            Box::pin(async move {
                let worker = Arc::clone(&recordings);
                let reply = tauri::async_runtime::spawn_blocking(move || start(&worker, &message))
                    .await
                    .map_err(|e| {
                        bridge_host::HandlerError::new("INTERNAL_ERROR", &e.to_string())
                    })?;
                if reply["success"] == true {
                    watch_limit(profile, recordings);
                }
                Ok(Some(reply))
            })
        }),
    );
    host.register("StopAudioRecording", off_thread(&recordings, stop));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundle_declares_why_and_may_use_the_microphone() {
        assert!(
            include_str!("../../Info.plist").contains("<key>NSMicrophoneUsageDescription</key>")
        );
        assert!(
            include_str!("../../Entitlements.plist")
                .contains("<key>com.apple.security.device.audio-input</key>")
        );
    }

    #[test]
    fn a_denied_microphone_is_blocked_and_a_missing_one_unavailable() {
        assert_eq!(permission_status(media::Permission::Granted), "GRANTED");
        assert_eq!(permission_status(media::Permission::Denied), "BLOCKED");
        assert_eq!(permission_status(media::Permission::NotAsked), "DENIED");
        assert_eq!(
            permission_status(media::Permission::Unavailable),
            "UNAVAILABLE"
        );
    }

    #[test]
    fn only_the_microphone_is_asked_and_others_are_unavailable() {
        let reply = request_permission(&(), &json!({ "data": { "permission": "CAMERA" } }));
        assert_eq!(reply["data"]["status"], "UNAVAILABLE");
        assert_eq!(reply["data"]["permission"], "CAMERA");
        let bad = request_permission(&(), &json!({ "data": { "permission": "GPS" } }));
        assert_eq!(bad["error"]["code"], "INVALID");
    }

    #[test]
    fn stop_without_a_recording_or_a_valid_action_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let data = Arc::new(ShellData::open(dir.path(), "0.0.0".into()));
        let recordings = Recordings::new(data);
        let none = stop(&recordings, &json!({ "data": { "action": "send" } }));
        assert_eq!(none["error"]["code"], "NOT_RECORDING");
        let bad = stop(&recordings, &json!({ "data": { "action": "pause" } }));
        assert_eq!(bad["error"]["code"], "INVALID");
    }
}
