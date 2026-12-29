#[cfg(target_os = "macos")]
mod mac;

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
}
