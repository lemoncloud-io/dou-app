//! What the DoU window needs from the OS media framework: the microphone
//! permission, a microphone recorder that writes AAC in MPEG-4, and a JPEG of
//! one frame of a video file. Only macOS has them; elsewhere every call says
//! the platform does not offer it, and the shell does not offer the requests.

use std::path::Path;

#[cfg(target_os = "macos")]
mod mac;

/// The OS permission to use the microphone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Permission {
    Granted,
    NotAsked,
    Denied,
    Unavailable,
}

/// Whether this build can record and read video frames at all.
pub const SUPPORTED: bool = cfg!(target_os = "macos");

pub fn microphone() -> Permission {
    #[cfg(target_os = "macos")]
    return mac::microphone();
    #[cfg(not(target_os = "macos"))]
    Permission::Unavailable
}

/// Asks the OS for the microphone when it was never asked, and waits for the
/// answer. Returns the permission after that.
pub fn ask_microphone() -> Permission {
    #[cfg(target_os = "macos")]
    return mac::ask_microphone();
    #[cfg(not(target_os = "macos"))]
    Permission::Unavailable
}

/// A recording in progress. Dropping it stops the recorder.
pub struct Recorder {
    #[cfg(target_os = "macos")]
    inner: mac::Recording,
}

impl Recorder {
    /// Starts recording mono AAC at `sample_rate` and `bit_rate` into `path`.
    pub fn start(path: &Path, sample_rate: f64, bit_rate: u32) -> Result<Self, String> {
        #[cfg(target_os = "macos")]
        return mac::Recording::start(path, sample_rate, bit_rate).map(|inner| Self { inner });
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (path, sample_rate, bit_rate);
            Err("recording is not offered on this platform".to_string())
        }
    }

    /// Stops and returns the seconds of audio recorded.
    pub fn stop(self) -> f64 {
        #[cfg(target_os = "macos")]
        return self.inner.stop();
        #[cfg(not(target_os = "macos"))]
        0.0
    }
}

/// One video frame as JPEG.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub jpeg: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// The frame at `at_ms` of the video file at `path` (the first frame when the
/// video is shorter), turned upright, its longer edge at most `max_edge`
/// pixels when given, as JPEG.
pub fn frame(path: &Path, at_ms: u64, max_edge: Option<u32>) -> Result<Frame, String> {
    #[cfg(target_os = "macos")]
    return mac::frame(path, at_ms, max_edge);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (path, at_ms, max_edge);
        Err("video frames are not offered on this platform".to_string())
    }
}

pub fn is_jpeg(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xff, 0xd8, 0xff])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_jpeg_starts_with_its_marker() {
        assert!(is_jpeg(&[0xff, 0xd8, 0xff, 0xe0]));
        assert!(!is_jpeg(b"\x89PNG"));
    }

    #[test]
    fn a_file_that_is_not_a_video_has_no_frame() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.mp4");
        std::fs::write(&path, b"not a video").unwrap();
        assert!(frame(&path, 0, Some(100)).is_err());
    }
}
