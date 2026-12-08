use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

const LOGIN_SHELL_WAIT: Duration = Duration::from_secs(3);
const MARKER: &str = "__DOU_PATH__";

pub fn first_dirs(home: &Path) -> Vec<PathBuf> {
    vec![home.join(".local/bin"), home.join(".claude/local")]
}

pub fn known_dirs(home: &Path) -> Vec<PathBuf> {
    vec![
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
        home.join(".npm-global/bin"),
        home.join(".volta/bin"),
        home.join(".bun/bin"),
    ]
}

pub fn search_path(home: &Path, login: Option<&OsStr>, inherited: Option<&OsStr>) -> OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut add = |dir: PathBuf| {
        if !dir.as_os_str().is_empty() && !dirs.contains(&dir) {
            dirs.push(dir);
        }
    };
    first_dirs(home).into_iter().for_each(&mut add);
    login
        .into_iter()
        .flat_map(std::env::split_paths)
        .for_each(&mut add);
    known_dirs(home).into_iter().for_each(&mut add);
    inherited
        .into_iter()
        .flat_map(std::env::split_paths)
        .for_each(&mut add);
    std::env::join_paths(dirs).unwrap_or_default()
}

pub fn path_from_output(output: &str) -> Option<String> {
    output
        .lines()
        .rev()
        .find_map(|line| line.trim().strip_prefix(MARKER))
        .map(str::to_string)
        .filter(|path| !path.is_empty())
}

#[cfg(unix)]
fn login_shell_path() -> Option<OsString> {
    use std::io::Read;
    use std::process::{Command, Stdio};
    let shell = std::env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
    let mut child = Command::new(shell)
        .args(["-ilc", &format!("printf '\\n{MARKER}%s\\n' \"$PATH\"")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let deadline = Instant::now() + LOGIN_SHELL_WAIT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut output = String::new();
    child.stdout.take()?.read_to_string(&mut output).ok()?;
    path_from_output(&output).map(OsString::from)
}

#[cfg(not(unix))]
fn login_shell_path() -> Option<OsString> {
    None
}

pub fn for_children() -> &'static OsStr {
    static PATH: OnceLock<OsString> = OnceLock::new();
    PATH.get_or_init(|| {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_default();
        let inherited = std::env::var_os("PATH");
        if cfg!(windows) {
            return inherited.unwrap_or_default();
        }
        search_path(&home, login_shell_path().as_deref(), inherited.as_deref())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(path: &OsStr) -> Vec<String> {
        std::env::split_paths(path)
            .map(|dir| dir.display().to_string())
            .collect()
    }

    #[test]
    fn the_native_installer_comes_first_then_the_login_shell_then_known_dirs_then_launchd() {
        let home = Path::new("/Users/u");
        let path = search_path(
            home,
            Some(OsStr::new(
                "/Users/u/.nvm/versions/node/v22/bin:/opt/homebrew/bin:/usr/bin",
            )),
            Some(OsStr::new("/usr/bin:/bin:/usr/sbin:/sbin")),
        );
        assert_eq!(
            split(&path),
            [
                "/Users/u/.local/bin",
                "/Users/u/.claude/local",
                "/Users/u/.nvm/versions/node/v22/bin",
                "/opt/homebrew/bin",
                "/usr/bin",
                "/usr/local/bin",
                "/Users/u/.npm-global/bin",
                "/Users/u/.volta/bin",
                "/Users/u/.bun/bin",
                "/bin",
                "/usr/sbin",
                "/sbin",
            ]
        );
    }

    #[test]
    fn without_a_login_shell_the_known_dirs_still_come_before_launchd() {
        let path = search_path(Path::new("/h"), None, Some(OsStr::new("/usr/bin:/bin")));
        let dirs = split(&path);
        assert_eq!(dirs[0], "/h/.local/bin");
        assert_eq!(dirs[2], "/opt/homebrew/bin");
        assert_eq!(dirs[dirs.len() - 2..], ["/usr/bin", "/bin"]);
    }

    #[test]
    fn the_login_shell_path_is_read_past_whatever_the_profile_prints() {
        let output = "Last login: today\nwelcome\n\n__DOU_PATH__/a/bin:/usr/bin\n";
        assert_eq!(
            path_from_output(output),
            Some("/a/bin:/usr/bin".to_string())
        );
        assert_eq!(path_from_output("no marker"), None);
        assert_eq!(path_from_output("__DOU_PATH__\n"), None);
    }
}
