#![allow(unsafe_code)]

use std::path::Path;
use std::ptr::NonNull;
use std::sync::{Arc, OnceLock, mpsc};
use std::time::Duration;

use block2::{DynBlock, RcBlock};
use objc2::rc::Retained;
use objc2::runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{AnyThread, define_class, msg_send};
use objc2_foundation::{NSBundle, NSDictionary, NSError, NSString, NSUUID};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification,
    UNNotificationContent, UNNotificationDefaultActionIdentifier,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSettings, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};

use crate::{Info, Note, Refusal, Setting};

const WAIT: Duration = Duration::from_millis(500);

const NOT_ALLOWED: (&str, isize) = ("UNErrorDomain", 1);

type Done = dyn Fn(Result<(), Refusal>) + Send + Sync;

static TAPPED: OnceLock<Box<dyn Fn(Info) + Send + Sync>> = OnceLock::new();

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "DouNotificationTaps"]
    struct Taps;

    unsafe impl NSObjectProtocol for Taps {}

    unsafe impl UNUserNotificationCenterDelegate for Taps {
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(
            &self,
            _center: &UNUserNotificationCenter,
            _notification: &UNNotification,
            done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            done.call((
                UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List,
            ));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            done: &DynBlock<dyn Fn()>,
        ) {
            if is_tap(&response.actionIdentifier())
                && let Some(tapped) = TAPPED.get()
            {
                tapped(info_of(&response.notification().request().content()));
            }
            done.call(());
        }
    }
);

pub fn available() -> bool {
    std::env::current_exe().is_ok_and(|exe| in_bundle(&exe)) && has_bundle_id()
}

pub fn on_tap(handler: impl Fn(Info) + Send + Sync + 'static) {
    if TAPPED.set(Box::new(handler)).is_err() {
        return;
    }
    let taps: Retained<Taps> = unsafe { msg_send![Taps::alloc(), init] };
    UNUserNotificationCenter::currentNotificationCenter()
        .setDelegate(Some(ProtocolObject::from_ref(&*taps)));
    std::mem::forget(taps);
}

pub fn show(note: Note, done: impl Fn(Result<(), Refusal>) + Send + Sync + 'static) {
    let done: Arc<Done> = Arc::new(done);
    let handler = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        let status = unsafe { settings.as_ref() }.authorizationStatus();
        match step_for(status) {
            Step::Ask => ask_then_send(note.clone(), done.clone()),
            Step::Refuse => done(Err(Refusal::NotAllowed)),
            Step::Send => send(&note, done.clone()),
        }
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&handler);
}

#[derive(Debug, PartialEq, Eq)]
enum Step {
    Ask,
    Refuse,
    Send,
}

fn step_for(status: UNAuthorizationStatus) -> Step {
    match status {
        UNAuthorizationStatus::NotDetermined => Step::Ask,
        UNAuthorizationStatus::Denied => Step::Refuse,
        _ => Step::Send,
    }
}

fn ask_then_send(note: Note, done: Arc<Done>) {
    let answered = RcBlock::new(move |granted: Bool, error: *mut NSError| {
        if granted.as_bool() {
            send(&note, done.clone());
        } else {
            let error = unsafe { error.as_ref() };
            done(Err(error.map_or(Refusal::NotAllowed, refusal_of)));
        }
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert
                | UNAuthorizationOptions::Badge
                | UNAuthorizationOptions::Sound,
            &answered,
        );
}

fn send(note: &Note, done: Arc<Done>) {
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &NSUUID::new().UUIDString(),
        &content_of(note),
        None,
    );
    let taken = RcBlock::new(move |error: *mut NSError| {
        done(unsafe { error.as_ref() }.map_or(Ok(()), |error| Err(refusal_of(error))));
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .addNotificationRequest_withCompletionHandler(&request, Some(&taken));
}

fn content_of(note: &Note) -> Retained<UNMutableNotificationContent> {
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(&note.title));
    content.setBody(&NSString::from_str(&note.body));
    let (keys, values): (Vec<_>, Vec<_>) = note
        .info
        .iter()
        .map(|(key, value)| (NSString::from_str(key), NSString::from_str(value)))
        .unzip();
    let keys: Vec<&NSString> = keys.iter().map(|key| &**key).collect();
    let info = NSDictionary::from_retained_objects(&keys, &values);
    unsafe { content.setUserInfo(info.cast_unchecked()) };
    content
}

fn info_of(content: &UNNotificationContent) -> Info {
    let info = content.userInfo();
    info.allKeys()
        .into_iter()
        .filter_map(|key| {
            let value = info.objectForKey(&key)?.downcast::<NSString>().ok()?;
            let key = key.downcast::<NSString>().ok()?;
            Some((key.to_string(), value.to_string()))
        })
        .collect()
}

fn is_tap(action: &NSString) -> bool {
    action == unsafe { UNNotificationDefaultActionIdentifier }
}

fn refusal_of(error: &NSError) -> Refusal {
    let (domain, code) = (error.domain().to_string(), error.code());
    if (domain.as_str(), code) == NOT_ALLOWED {
        Refusal::NotAllowed
    } else {
        Refusal::Failed(format!("{domain} {code}"))
    }
}

pub fn setting() -> Setting {
    ask(available(), WAIT, |answer| {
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

    #[test]
    fn only_a_mac_that_never_chose_is_asked_and_one_that_said_no_is_left_alone() {
        for (status, step) in [
            (UNAuthorizationStatus::NotDetermined, Step::Ask),
            (UNAuthorizationStatus::Denied, Step::Refuse),
            (UNAuthorizationStatus::Authorized, Step::Send),
            (UNAuthorizationStatus::Provisional, Step::Send),
            (UNAuthorizationStatus(99), Step::Send),
        ] {
            assert_eq!(step_for(status), step, "{status:?}");
        }
    }

    #[test]
    fn a_notification_carries_its_text_and_gives_its_info_back() {
        let info = Info::from([
            ("path".to_string(), "/channel/1?cid=a".to_string()),
            ("profile".to_string(), "prod-2".to_string()),
        ]);
        let content = content_of(&Note {
            title: "홍길동 · 업무".into(),
            body: "hello".into(),
            info: info.clone(),
        });
        assert_eq!(content.title().to_string(), "홍길동 · 업무");
        assert_eq!(content.body().to_string(), "hello");
        assert_eq!(info_of(&content), info);
    }

    #[test]
    fn only_the_default_action_is_a_tap() {
        assert!(is_tap(unsafe { UNNotificationDefaultActionIdentifier }));
        assert!(!is_tap(&NSString::from_str("snooze")));
    }

    #[test]
    fn a_refusal_tells_a_person_s_choice_from_a_failure() {
        let error = |domain: &str, code| NSError::new(code, &NSString::from_str(domain));
        assert_eq!(refusal_of(&error("UNErrorDomain", 1)), Refusal::NotAllowed);
        assert_eq!(
            refusal_of(&error("UNErrorDomain", 100)),
            Refusal::Failed("UNErrorDomain 100".into())
        );
        assert_eq!(
            refusal_of(&error("NSCocoaErrorDomain", 1)),
            Refusal::Failed("NSCocoaErrorDomain 1".into())
        );
    }
}
