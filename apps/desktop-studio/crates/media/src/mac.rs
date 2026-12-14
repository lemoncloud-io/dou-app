#![allow(unsafe_code)]

use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::AllocAnyThread;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool};
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImageCompressionFactor};
use objc2_av_foundation::{
    AVAssetImageGenerator, AVAuthorizationStatus, AVCaptureDevice, AVMediaTypeAudio, AVURLAsset,
};
use objc2_avf_audio::{
    AVAudioRecorder, AVEncoderBitRateKey, AVFormatIDKey, AVNumberOfChannelsKey, AVSampleRateKey,
};
use objc2_core_foundation::CGSize;
use objc2_core_graphics::CGImage;
use objc2_core_media::CMTime;
use objc2_foundation::{NSDictionary, NSNumber, NSString, NSURL};

use crate::{Frame, Permission};

/// `kAudioFormatMPEG4AAC`, the four characters `aac `.
const MPEG4_AAC: u32 = u32::from_be_bytes(*b"aac ");
/// How long a person may take to answer the OS microphone question.
const ASK_WAIT: Duration = Duration::from_secs(5 * 60);
const JPEG_QUALITY: f64 = 0.8;

pub fn microphone() -> Permission {
    let Some(audio) = (unsafe { AVMediaTypeAudio }) else {
        return Permission::Unavailable;
    };
    if unsafe { AVCaptureDevice::defaultDeviceWithMediaType(audio) }.is_none() {
        return Permission::Unavailable;
    }
    match unsafe { AVCaptureDevice::authorizationStatusForMediaType(audio) } {
        AVAuthorizationStatus::Authorized => Permission::Granted,
        AVAuthorizationStatus::NotDetermined => Permission::NotAsked,
        _ => Permission::Denied,
    }
}

pub fn ask_microphone() -> Permission {
    let now = microphone();
    if now != Permission::NotAsked {
        return now;
    }
    let Some(audio) = (unsafe { AVMediaTypeAudio }) else {
        return Permission::Unavailable;
    };
    let (tx, rx) = mpsc::channel::<bool>();
    let handler = RcBlock::new(move |granted: Bool| {
        let _ = tx.send(granted.as_bool());
    });
    unsafe { AVCaptureDevice::requestAccessForMediaType_completionHandler(audio, &handler) };
    match rx.recv_timeout(ASK_WAIT) {
        Ok(true) => Permission::Granted,
        Ok(false) => Permission::Denied,
        Err(_) => microphone(),
    }
}

fn file_url(path: &Path) -> Retained<NSURL> {
    NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()))
}

/// The recorder object. AVAudioRecorder may be driven from any thread; the
/// shell keeps it behind a lock, so one thread uses it at a time.
pub struct Recording(Retained<AVAudioRecorder>);

// SAFETY: AVAudioRecorder is not bound to the thread that made it, and every
// use goes through `&self` or `self` under the shell's lock.
unsafe impl Send for Recording {}

impl Recording {
    pub fn start(path: &Path, sample_rate: f64, bit_rate: u32) -> Result<Self, String> {
        let key = |key: Option<&'static NSString>| key.ok_or("the recorder settings are missing");
        let keys: [&NSString; 4] = unsafe {
            [
                key(AVFormatIDKey)?,
                key(AVSampleRateKey)?,
                key(AVNumberOfChannelsKey)?,
                key(AVEncoderBitRateKey)?,
            ]
        };
        let values: [Retained<AnyObject>; 4] = [
            NSNumber::new_u32(MPEG4_AAC).into(),
            NSNumber::new_f64(sample_rate).into(),
            NSNumber::new_u32(1).into(),
            NSNumber::new_u32(bit_rate).into(),
        ];
        let settings = NSDictionary::from_retained_objects(&keys, &values);
        let recorder = unsafe {
            AVAudioRecorder::initWithURL_settings_error(
                AVAudioRecorder::alloc(),
                &file_url(path),
                &settings,
            )
        }
        .map_err(|error| error.localizedDescription().to_string())?;
        if !unsafe { recorder.prepareToRecord() } || !unsafe { recorder.record() } {
            return Err("the recorder did not start".to_string());
        }
        Ok(Self(recorder))
    }

    pub fn stop(self) -> f64 {
        let seconds = unsafe { self.0.currentTime() };
        unsafe { self.0.stop() };
        seconds
    }
}

impl Drop for Recording {
    fn drop(&mut self) {
        if unsafe { self.0.isRecording() } {
            unsafe { self.0.stop() };
        }
    }
}

fn image_at(generator: &AVAssetImageGenerator, seconds: f64) -> Result<Retained<CGImage>, String> {
    let time = unsafe { CMTime::with_seconds(seconds, 600) };
    #[allow(deprecated)]
    unsafe { generator.copyCGImageAtTime_actualTime_error(time, std::ptr::null_mut()) }
        .map_err(|error| error.localizedDescription().to_string())
}

pub fn frame(path: &Path, at_ms: u64, max_edge: Option<u32>) -> Result<Frame, String> {
    let asset = unsafe { AVURLAsset::URLAssetWithURL_options(&file_url(path), None) };
    let generator = unsafe { AVAssetImageGenerator::assetImageGeneratorWithAsset(&asset) };
    unsafe { generator.setAppliesPreferredTrackTransform(true) };
    if let Some(edge) = max_edge {
        let edge = f64::from(edge);
        unsafe { generator.setMaximumSize(CGSize::new(edge, edge)) };
    }
    let image =
        image_at(&generator, at_ms as f64 / 1000.0).or_else(|_| image_at(&generator, 0.0))?;
    let width = CGImage::width(Some(&image));
    let height = CGImage::height(Some(&image));
    let rep = NSBitmapImageRep::initWithCGImage(NSBitmapImageRep::alloc(), &image);
    let quality: Retained<AnyObject> = NSNumber::new_f64(JPEG_QUALITY).into();
    let properties =
        NSDictionary::from_retained_objects(&[unsafe { NSImageCompressionFactor }], &[quality]);
    let data =
        unsafe { rep.representationUsingType_properties(NSBitmapImageFileType::JPEG, &properties) }
            .ok_or("the frame cannot be encoded")?;
    Ok(Frame {
        jpeg: data.to_vec(),
        width: u32::try_from(width).unwrap_or(0),
        height: u32::try_from(height).unwrap_or(0),
    })
}
