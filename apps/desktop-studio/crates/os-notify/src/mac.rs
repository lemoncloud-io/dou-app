#![allow(unsafe_code)]

use std::path::Path;
use std::ptr::NonNull;
use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2_foundation::NSBundle;
use objc2_user_notifications::{
    UNAuthorizationStatus, UNNotificationSettings, UNUserNotificationCenter,
};

use crate::Setting;

const WAIT: Duration = Duration::from_millis(500);

pub fn setting() -> Setting {
    let bundled = std::env::current_exe().is_ok_and(|exe| in_bundle(&exe)) && has_bundle_id();
    ask(bundled, WAIT, |answer| {
        let handler = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
            let status = unsafe { settings.as_ref() }.authorizationStatus();
            let _ = answer.send(setting_of(status));
        });
        UNUserNotificationCenter::currentNotificationCenter()
            .getNotificationSettingsWithCompletionHandler(&handler);
    })
}

fn ask(bundled: bool, wait: Duration, read: impl FnOnce(mpsc::Sender<Setting>)) -> Setting {
    if !bundled {
        return Setting::Unknown;
    }
    let (sender, receiver) = mpsc::channel();
    read(sender);
    receiver.recv_timeout(wait).unwrap_or(Setting::Unknown)
}

fn setting_of(status: UNAuthorizationStatus) -> Setting {
    match status {
        UNAuthorizationStatus::Authorized | UNAuthorizationStatus::Provisional => Setting::On,
        UNAuthorizationStatus::Denied => Setting::Off,
        _ => Setting::Unknown,
    }
}

fn in_bundle(exe: &Path) -> bool {
    let Some(folder) = exe.parent() else {
        return false;
    };
    folder.ends_with("Contents/MacOS")
        && folder
            .ancestors()
            .nth(2)
            .and_then(Path::extension)
            .is_some_and(|extension| extension == "app")
}

fn has_bundle_id() -> bool {
    NSBundle::mainBundle()
        .bundleIdentifier()
        .is_some_and(|id| !id.to_string().is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_macos_status_becomes_one_of_three_settings() {
        for (status, setting) in [
            (UNAuthorizationStatus::Authorized, Setting::On),
            (UNAuthorizationStatus::Provisional, Setting::On),
            (UNAuthorizationStatus::Denied, Setting::Off),
            (UNAuthorizationStatus::NotDetermined, Setting::Unknown),
            (UNAuthorizationStatus(99), Setting::Unknown),
        ] {
            assert_eq!(setting_of(status), setting, "{status:?}");
        }
    }

    #[test]
    fn only_an_executable_in_an_app_folder_is_bundled() {
        assert!(in_bundle(Path::new(
            "/Applications/DoU Studio.app/Contents/MacOS/dou-studio"
        )));
        for exe in [
            "/w/target/debug/dou-studio",
            "/w/Contents/MacOS/dou-studio",
            "/w/DoU Studio.app/Contents/Resources/dou-studio",
            "/w/DoU Studio.app/dou-studio",
            "dou-studio",
            "/",
        ] {
            assert!(!in_bundle(Path::new(exe)), "{exe}");
        }
    }

    #[test]
    fn outside_a_bundle_the_os_is_never_asked() {
        let setting = ask(false, WAIT, |_| panic!("asked"));
        assert_eq!(setting, Setting::Unknown);
    }

    #[test]
    fn a_late_or_missing_answer_is_unknown() {
        let short = Duration::from_millis(10);
        let mut kept = None;
        assert_eq!(
            ask(true, short, |answer| kept = Some(answer)),
            Setting::Unknown
        );
        assert_eq!(ask(true, short, drop), Setting::Unknown);
        let answered = ask(true, WAIT, |answer| {
            answer.send(Setting::Off).expect("the caller waits");
        });
        assert_eq!(answered, Setting::Off);
    }
}
