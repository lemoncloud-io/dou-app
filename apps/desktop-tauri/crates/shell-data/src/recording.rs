//! The rules of the voice-message recorder that need no microphone: the limit
//! a recording is held to, how one that ended is reported, what its file is
//! called and whether the recorder wrote an MPEG-4 file. They repeat the phone
//! shell's (`AudioRecorderCore.swift`), so the page gets the same answers.

/// The longest recording, and the limit applied when none (or a larger one) is asked for.
pub const MAX_DURATION_MS: u64 = 300_000;
/// Under this, `send` discards the recording as `TOO_SHORT`.
pub const MIN_SEND_MS: u64 = 1000;
pub const CONTENT_TYPE: &str = "audio/mp4";
pub const SAMPLE_RATE: f64 = 44_100.0;
pub const CHANNELS: u32 = 1;
pub const BIT_RATE: u32 = 64_000;

/// The limit applied to a recording: the request when it is a finite number in
/// (0, `MAX_DURATION_MS`], else `MAX_DURATION_MS`.
pub fn clamped_limit(requested: Option<f64>) -> u64 {
    match requested {
        Some(ms) if ms.is_finite() && ms > 0.0 && ms <= MAX_DURATION_MS as f64 => {
            (ms as u64).max(1)
        }
        _ => MAX_DURATION_MS,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopAction {
    Send,
    Cancel,
}

impl StopAction {
    pub fn parse(action: Option<&str>) -> Option<Self> {
        match action? {
            "send" => Some(StopAction::Send),
            "cancel" => Some(StopAction::Cancel),
            _ => None,
        }
    }
}

/// How a recording ended; `wire` is the page's `reason`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EndReason {
    Sent,
    MaxDuration,
    Cancelled,
    TooShort,
    Failed,
}

impl EndReason {
    pub fn wire(self) -> &'static str {
        match self {
            EndReason::Sent => "SENT",
            EndReason::MaxDuration => "MAX_DURATION",
            EndReason::Cancelled => "CANCELLED",
            EndReason::TooShort => "TOO_SHORT",
            EndReason::Failed => "INTERNAL",
        }
    }

    /// Whether the file is kept and reported. Every other end deletes it.
    pub fn keeps_file(self) -> bool {
        matches!(self, EndReason::Sent | EndReason::MaxDuration)
    }
}

/// The end `stop` reports for `action`, `elapsed_ms` after the recorder started.
pub fn end_reason(action: StopAction, elapsed_ms: u64) -> EndReason {
    match action {
        StopAction::Cancel => EndReason::Cancelled,
        StopAction::Send if elapsed_ms >= MIN_SEND_MS => EndReason::Sent,
        StopAction::Send => EndReason::TooShort,
    }
}

/// The duration reported for a kept recording: what the recorder says it
/// recorded, or the elapsed time when it says nothing, never past the limit.
pub fn duration_ms(recorded_seconds: f64, elapsed_ms: u64, limit_ms: u64) -> u64 {
    let recorded = if recorded_seconds.is_finite() && recorded_seconds > 0.0 {
        (recorded_seconds * 1000.0).round() as u64
    } else {
        0
    };
    (if recorded > 0 { recorded } else { elapsed_ms }).min(limit_ms)
}

/// `voice-yyyyMMdd-HHmmss.m4a`, from when the recording started, in UTC.
pub fn file_name(started_at_ms: u64) -> String {
    let seconds = started_at_ms / 1000;
    let days = i64::try_from(seconds / 86_400).unwrap_or(0);
    let of_day = seconds % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "voice-{year:04}{month:02}{day:02}-{:02}{:02}{:02}.m4a",
        of_day / 3600,
        of_day / 60 % 60,
        of_day % 60
    )
}

/// The calendar date of a day count since 1970-01-01 (Howard Hinnant's algorithm).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = u32::try_from(doy - (153 * mp + 2) / 5 + 1).unwrap_or(1);
    let month = u32::try_from(if mp < 10 { mp + 3 } else { mp - 9 }).unwrap_or(1);
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month, day)
}

/// Whether a finished file is MPEG-4: bytes 4 to 7 are `ftyp`.
pub fn is_mpeg4(head: &[u8]) -> bool {
    head.len() >= 8 && &head[4..8] == b"ftyp"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_limit_is_the_request_within_five_minutes() {
        assert_eq!(clamped_limit(Some(60_000.0)), 60_000);
        assert_eq!(clamped_limit(Some(0.4)), 1);
        assert_eq!(clamped_limit(Some(300_001.0)), MAX_DURATION_MS);
        assert_eq!(clamped_limit(Some(-1.0)), MAX_DURATION_MS);
        assert_eq!(clamped_limit(Some(f64::NAN)), MAX_DURATION_MS);
        assert_eq!(clamped_limit(None), MAX_DURATION_MS);
    }

    #[test]
    fn a_send_under_a_second_is_too_short_and_a_cancel_is_a_cancel() {
        assert_eq!(end_reason(StopAction::Send, 999), EndReason::TooShort);
        assert_eq!(end_reason(StopAction::Send, 1000), EndReason::Sent);
        assert_eq!(end_reason(StopAction::Cancel, 9000), EndReason::Cancelled);
        assert!(EndReason::Sent.keeps_file());
        assert!(EndReason::MaxDuration.keeps_file());
        assert!(!EndReason::TooShort.keeps_file());
        assert_eq!(EndReason::Failed.wire(), "INTERNAL");
        assert_eq!(StopAction::parse(Some("send")), Some(StopAction::Send));
        assert_eq!(StopAction::parse(Some("pause")), None);
        assert_eq!(StopAction::parse(None), None);
    }

    #[test]
    fn the_duration_prefers_the_recorder_and_never_passes_the_limit() {
        assert_eq!(duration_ms(2.3456, 9999, 300_000), 2346);
        assert_eq!(duration_ms(0.0, 1500, 300_000), 1500);
        assert_eq!(duration_ms(f64::NAN, 1500, 300_000), 1500);
        assert_eq!(duration_ms(400.0, 1500, 300_000), 300_000);
    }

    #[test]
    fn the_file_is_named_by_its_start_in_utc() {
        assert_eq!(file_name(0), "voice-19700101-000000.m4a");
        assert_eq!(file_name(1_793_629_530_000), "voice-20261102-142530.m4a");
        assert_eq!(file_name(951_782_400_000), "voice-20000229-000000.m4a");
    }

    #[test]
    fn only_a_file_with_an_ftyp_box_is_mpeg4() {
        assert!(is_mpeg4(b"\0\0\0\x20ftypM4A "));
        assert!(!is_mpeg4(b""));
        assert!(!is_mpeg4(b"\0\0\0\x20moov"));
    }
}
