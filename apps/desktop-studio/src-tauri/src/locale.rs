use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Value, json};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Ko,
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Choice {
    Auto,
    Fixed(Lang),
}

impl Choice {
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "auto" => Some(Self::Auto),
            "ko" => Some(Self::Fixed(Lang::Ko)),
            "en" => Some(Self::Fixed(Lang::En)),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Fixed(Lang::Ko) => "ko",
            Self::Fixed(Lang::En) => "en",
        }
    }

    pub fn resolve(self, system: Option<&str>) -> Lang {
        match self {
            Self::Fixed(lang) => lang,
            Self::Auto => {
                if system.is_some_and(|tag| tag.to_ascii_lowercase().starts_with("ko")) {
                    Lang::Ko
                } else {
                    Lang::En
                }
            }
        }
    }
}

impl Lang {
    pub fn name(self) -> &'static str {
        match self {
            Self::Ko => "ko",
            Self::En => "en",
        }
    }
}

pub struct Locale {
    file: PathBuf,
    choice: Mutex<Choice>,
}

fn read_choice(file: &Path) -> Choice {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value["language"].as_str().and_then(Choice::parse))
        .unwrap_or(Choice::Auto)
}

impl Locale {
    pub fn load(file: PathBuf) -> Self {
        let choice = read_choice(&file);
        Self {
            file,
            choice: Mutex::new(choice),
        }
    }

    pub fn choice(&self) -> Choice {
        *self.choice.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn lang(&self) -> Lang {
        self.choice().resolve(sys_locale::get_locale().as_deref())
    }

    pub fn set(&self, choice: Choice) -> Result<(), String> {
        let text = json!({ "language": choice.name() }).to_string();
        std::fs::write(&self.file, text).map_err(|e| e.to_string())?;
        *self.choice.lock().unwrap_or_else(|p| p.into_inner()) = choice;
        Ok(())
    }
}

pub fn current(app: &tauri::AppHandle) -> Lang {
    use tauri::Manager;
    app.try_state::<Locale>()
        .map_or(Lang::En, |locale| locale.lang())
}

#[derive(Debug, Clone, Copy)]
pub enum Text {
    SignedIn,
    SignedInShared,
    Guest,
    GuestShared,
    Starting,
    Stopped,
    SignedOut,
    OpenDou,
    ShowStudio,
    OpenAtLogin,
    Quit,
    StudioMenu,
    WideningTitle,
    Allow,
    Cancel,
    NotWidened,
    RegisteredDesktop,
    RegisteredCode,
    RegisteredCodex,
    PermissionsNotWritten,
    Conflict,
    RemovedDesktop,
    RemovedCode,
    RemovedCodex,
    DefaultProfile,
    ProfileNumbered,
    NewProfile,
    ThisWindowProfile,
    ProfileRunning,
    RenameProfile,
    OpenInNewWindow,
    RenameTab,
    PutLeft,
    PutRight,
    CloseProfile,
    DeleteProfile,
    WindowPlacement,
    PlaceLeft,
    PlaceRight,
    PlaceFull,
    PlaceCenter,
}

pub fn text(lang: Lang, key: Text) -> &'static str {
    use Text::*;
    match (lang, key) {
        (Lang::Ko, SignedIn) => "로그인됨",
        (Lang::Ko, SignedInShared) => "로그인됨 · dou 명령과 함께 씀",
        (Lang::Ko, Guest) => "게스트로 쓰는 중",
        (Lang::Ko, GuestShared) => "게스트로 쓰는 중 · dou 명령과 함께 씀",
        (Lang::Ko, Starting) => "켜는 중…",
        (Lang::Ko, Stopped) => "DoU 중지됨 — Studio 확인",
        (Lang::Ko, SignedOut) => "로그인 전 — Studio에서 로그인",
        (Lang::Ko, OpenDou) => "DoU 열기",
        (Lang::Ko, ShowStudio) => "Studio 보기",
        (Lang::Ko, OpenAtLogin) => "로그인할 때 열기",
        (Lang::Ko, Quit) => "DoU 끝내기",
        (Lang::Ko, StudioMenu) => "Studio",
        (Lang::Ko, WideningTitle) => "권한 확대",
        (Lang::Ko, Allow) => "허용",
        (Lang::Ko, Cancel) => "취소",
        (Lang::Ko, NotWidened) => "권한 확대를 허용하지 않아 저장하지 않았다.",
        (Lang::Ko, RegisteredDesktop) => {
            "Claude 데스크톱에 연결했다. Claude 데스크톱을 다시 시작하면 표시된다."
        }
        (Lang::Ko, RegisteredCode) => "Claude Code에 연결했다.",
        (Lang::Ko, RegisteredCodex) => "Codex에 연결했다. 새 Codex 세션에서 보인다.",
        (Lang::Ko, PermissionsNotWritten) => "Claude Code 허용 규칙을 쓰지 못했다:",
        (Lang::Ko, Conflict) => "다른 DoU가 이미 연결되어 있다. 먼저 그 연결을 해제해야 한다.",
        (Lang::Ko, RemovedDesktop) => "Claude 데스크톱에서 연결을 해제했다.",
        (Lang::Ko, RemovedCode) => "Claude Code에서 연결을 해제했다.",
        (Lang::Ko, RemovedCodex) => "Codex에서 연결을 해제했다.",
        (Lang::Ko, DefaultProfile) => "기본 프로필",
        (Lang::Ko, ProfileNumbered) => "프로필",
        (Lang::Ko, NewProfile) => "새 프로필로 열기",
        (Lang::Ko, ThisWindowProfile) => "이 창",
        (Lang::Ko, ProfileRunning) => "실행 중",
        (Lang::Ko, RenameProfile) => "이 창의 프로필 이름 바꾸기…",
        (Lang::Ko, OpenInNewWindow) => "새 창에서 열기",
        (Lang::Ko, RenameTab) => "이름 바꾸기…",
        (Lang::Ko, PutLeft) => "왼쪽 패널에 놓기",
        (Lang::Ko, PutRight) => "오른쪽 패널에 놓기",
        (Lang::Ko, CloseProfile) => "닫기",
        (Lang::Ko, DeleteProfile) => "삭제…",
        (Lang::Ko, WindowPlacement) => "창 배치",
        (Lang::Ko, PlaceLeft) => "화면 왼쪽 절반",
        (Lang::Ko, PlaceRight) => "화면 오른쪽 절반",
        (Lang::Ko, PlaceFull) => "화면 전체",
        (Lang::Ko, PlaceCenter) => "가운데",
        (Lang::En, SignedIn) => "Signed in",
        (Lang::En, SignedInShared) => "Signed in · shared with the dou command",
        (Lang::En, Guest) => "Using DoU as a guest",
        (Lang::En, GuestShared) => "Using DoU as a guest · shared with the dou command",
        (Lang::En, Starting) => "Starting…",
        (Lang::En, Stopped) => "DoU stopped — see Studio",
        (Lang::En, SignedOut) => "Not signed in — open Studio",
        (Lang::En, OpenDou) => "Open DoU",
        (Lang::En, ShowStudio) => "Show Studio",
        (Lang::En, OpenAtLogin) => "Open at Login",
        (Lang::En, Quit) => "Quit DoU",
        (Lang::En, StudioMenu) => "Studio",
        (Lang::En, WideningTitle) => "Allow more access?",
        (Lang::En, Allow) => "Allow",
        (Lang::En, Cancel) => "Cancel",
        (Lang::En, NotWidened) => "Not saved: the wider access was not allowed.",
        (Lang::En, RegisteredDesktop) => {
            "Registered with Claude Desktop. Restart Claude Desktop to load it."
        }
        (Lang::En, RegisteredCode) => "Registered with Claude Code.",
        (Lang::En, RegisteredCodex) => {
            "Registered with Codex. Start a new Codex session to load it."
        }
        (Lang::En, PermissionsNotWritten) => "The Claude Code permission rules were not written:",
        (Lang::En, Conflict) => "Another DoU is already registered there. Remove it first.",
        (Lang::En, RemovedDesktop) => "Removed from Claude Desktop.",
        (Lang::En, RemovedCode) => "Removed from Claude Code.",
        (Lang::En, RemovedCodex) => "Removed from Codex.",
        (Lang::En, DefaultProfile) => "Default profile",
        (Lang::En, ProfileNumbered) => "Profile",
        (Lang::En, NewProfile) => "Open a New Profile",
        (Lang::En, ThisWindowProfile) => "This window",
        (Lang::En, ProfileRunning) => "running",
        (Lang::En, RenameProfile) => "Rename This Window's Profile…",
        (Lang::En, OpenInNewWindow) => "Open in a New Window",
        (Lang::En, RenameTab) => "Rename…",
        (Lang::En, PutLeft) => "Put in the Left Pane",
        (Lang::En, PutRight) => "Put in the Right Pane",
        (Lang::En, CloseProfile) => "Close",
        (Lang::En, DeleteProfile) => "Delete…",
        (Lang::En, WindowPlacement) => "Window Placement",
        (Lang::En, PlaceLeft) => "Left Half of the Screen",
        (Lang::En, PlaceRight) => "Right Half of the Screen",
        (Lang::En, PlaceFull) => "Whole Screen",
        (Lang::En, PlaceCenter) => "Center",
    }
}

pub fn access_name(lang: Lang, tier: &str) -> &'static str {
    match (lang, tier) {
        (Lang::Ko, "read") => "읽기만",
        (Lang::Ko, "write") => "올리기까지",
        (Lang::Ko, "full") => "모두",
        (Lang::Ko, _) => "끔",
        (Lang::En, "read") => "read only",
        (Lang::En, "write") => "read and post",
        (Lang::En, "full") => "everything",
        (Lang::En, _) => "off",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_follows_the_system_and_a_fixed_choice_wins() {
        assert_eq!(Choice::Auto.resolve(Some("ko-KR")), Lang::Ko);
        assert_eq!(Choice::Auto.resolve(Some("en-US")), Lang::En);
        assert_eq!(Choice::Auto.resolve(None), Lang::En);
        assert_eq!(Choice::Fixed(Lang::En).resolve(Some("ko-KR")), Lang::En);
        assert_eq!(Choice::parse("ko"), Some(Choice::Fixed(Lang::Ko)));
        assert_eq!(Choice::parse("jp"), None);
    }

    #[test]
    fn the_choice_is_saved_and_read_back() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("language.json");
        assert_eq!(Locale::load(file.clone()).choice(), Choice::Auto);
        Locale::load(file.clone())
            .set(Choice::Fixed(Lang::Ko))
            .expect("save");
        assert_eq!(Locale::load(file).choice(), Choice::Fixed(Lang::Ko));
    }

    #[test]
    fn every_text_has_both_languages() {
        for key in [
            Text::SignedIn,
            Text::Guest,
            Text::Quit,
            Text::WideningTitle,
            Text::Conflict,
            Text::ShowStudio,
            Text::RenameTab,
            Text::PutLeft,
            Text::PutRight,
            Text::CloseProfile,
            Text::DeleteProfile,
            Text::WindowPlacement,
            Text::PlaceLeft,
            Text::PlaceRight,
            Text::PlaceFull,
            Text::PlaceCenter,
        ] {
            assert_ne!(text(Lang::Ko, key), text(Lang::En, key));
        }
        assert_eq!(access_name(Lang::Ko, "write"), "올리기까지");
    }
}
