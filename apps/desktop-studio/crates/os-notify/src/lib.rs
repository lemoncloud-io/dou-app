use std::collections::BTreeMap;

#[cfg(target_os = "macos")]
mod mac;

pub type Info = BTreeMap<String, String>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Setting {
    On,
    Off,
    Unknown,
}

impl Setting {
    pub fn name(self) -> &'static str {
        match self {
            Self::On => "on",
            Self::Off => "off",
            Self::Unknown => "unknown",
        }
    }
}

pub fn setting() -> Setting {
    #[cfg(target_os = "macos")]
    return mac::setting();
    #[cfg(not(target_os = "macos"))]
    Setting::Unknown
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Note {
    pub title: String,
    pub body: String,
    pub info: Info,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    NotAllowed,
    Failed(String),
}

pub fn available() -> bool {
    #[cfg(target_os = "macos")]
    return mac::available();
    #[cfg(not(target_os = "macos"))]
    false
}

pub fn show(note: Note, done: impl Fn(Result<(), Refusal>) + Send + Sync + 'static) {
    if !available() {
        return done(Err(Refusal::Failed("not in an app bundle".to_string())));
    }
    #[cfg(target_os = "macos")]
    mac::show(note, done);
    #[cfg(not(target_os = "macos"))]
    drop(note);
}

pub fn on_tap(handler: impl Fn(Info) + Send + Sync + 'static) {
    if !available() {
        return;
    }
    #[cfg(target_os = "macos")]
    mac::on_tap(handler);
    #[cfg(not(target_os = "macos"))]
    drop(handler);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_three_settings_have_their_names() {
        let names = [Setting::On, Setting::Off, Setting::Unknown].map(Setting::name);
        assert_eq!(names, ["on", "off", "unknown"]);
    }

    #[test]
    fn a_run_outside_an_app_bundle_answers_unknown_and_lives() {
        assert_eq!(setting(), Setting::Unknown);
    }

    #[test]
    fn a_run_outside_an_app_bundle_shows_nothing_and_says_so() {
        let (sender, receiver) = std::sync::mpsc::channel();
        let note = Note {
            title: "Alex".into(),
            body: "hello".into(),
            info: Info::new(),
        };
        show(note, move |shown| {
            sender.send(shown).expect("the test waits")
        });
        assert!(matches!(receiver.try_recv(), Ok(Err(Refusal::Failed(_)))));
        assert!(!available());
        on_tap(|_| panic!("tapped"));
    }
}
