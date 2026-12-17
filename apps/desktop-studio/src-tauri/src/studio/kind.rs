use std::path::Path;

use serde_json::Value;

pub const FILE: &str = "profile.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProfileKind {
    DouWeb,
    MiniApp,
}

pub const DOU_WEB_TABS: [&str; 9] = [
    "screen", "theme", "app", "env", "notify", "net", "logs", "agent", "profiles",
];

pub const MINI_APP_TABS: [&str; 9] = [
    "mini-app",
    "permissions",
    "keys",
    "deploy",
    "register",
    "screen",
    "logs",
    "agent",
    "profiles",
];

impl ProfileKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::DouWeb => "dou-web",
            Self::MiniApp => "mini-app",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "dou-web" => Some(Self::DouWeb),
            "mini-app" => Some(Self::MiniApp),
            _ => None,
        }
    }

    pub fn of_fields(fields: &Value) -> Self {
        fields["kind"]
            .as_str()
            .and_then(Self::parse)
            .unwrap_or(Self::DouWeb)
    }

    pub fn tabs(self) -> &'static [&'static str] {
        match self {
            Self::DouWeb => &DOU_WEB_TABS,
            Self::MiniApp => &MINI_APP_TABS,
        }
    }
}

pub fn read(root: &Path) -> ProfileKind {
    std::fs::read_to_string(root.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .map(|fields| ProfileKind::of_fields(&fields))
        .unwrap_or(ProfileKind::DouWeb)
}

struct Known(ProfileKind);

/// A running profile's kind. The kind never changes, so the first read is kept on the host.
pub fn of(host: &crate::profile_host::ProfileHost) -> ProfileKind {
    if let Some(known) = host.get::<Known>() {
        return known.0;
    }
    let kind = read(host.paths.root());
    host.put(std::sync::Arc::new(Known(kind)));
    kind
}

pub fn is_mini_app(host: &crate::profile_host::ProfileHost) -> bool {
    of(host) == ProfileKind::MiniApp
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("../../../../cli/src/profile/profile-folders.json");

    #[test]
    fn the_kind_rules_match_the_dou_command() {
        let fixture: Value = serde_json::from_str(FIXTURE).expect("fixture");
        for case in fixture["kinds"].as_array().expect("kinds") {
            let dir = tempfile::tempdir().expect("dir");
            if let Some(file) = case["file"].as_str() {
                std::fs::write(dir.path().join(FILE), file).expect("write");
            }
            assert_eq!(
                read(dir.path()).as_str(),
                case["kind"].as_str().expect("kind"),
                "{case}"
            );
        }
    }

    #[test]
    fn a_mini_app_profile_shows_the_mini_app_tabs_in_their_order() {
        assert_eq!(
            ProfileKind::MiniApp.tabs(),
            [
                "mini-app",
                "permissions",
                "keys",
                "deploy",
                "register",
                "screen",
                "logs",
                "agent",
                "profiles"
            ]
        );
        for hidden in ["theme", "app", "notify", "env", "net"] {
            assert!(!ProfileKind::MiniApp.tabs().contains(&hidden), "{hidden}");
        }
    }

    #[test]
    fn a_dou_web_profile_keeps_the_tabs_it_had() {
        assert_eq!(
            ProfileKind::DouWeb.tabs(),
            [
                "screen", "theme", "app", "env", "notify", "net", "logs", "agent", "profiles"
            ]
        );
        for tab in ["mini-app", "permissions", "keys", "deploy", "register"] {
            assert!(!ProfileKind::DouWeb.tabs().contains(&tab), "{tab}");
        }
    }

    #[test]
    fn every_kind_names_itself_back() {
        for kind in [ProfileKind::DouWeb, ProfileKind::MiniApp] {
            assert_eq!(ProfileKind::parse(kind.as_str()), Some(kind));
        }
        assert_eq!(ProfileKind::parse("Mini-App"), None);
    }
}
