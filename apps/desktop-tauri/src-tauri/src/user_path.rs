use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

const LOGIN_SHELL_WAIT: Duration = Duration::from_secs(5);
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

pub fn login_shell_path(shell: &OsStr, wait: Duration) -> Result<OsString, &'static str> {
    use std::io::{BufRead, BufReader};
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    let mut child = Command::new(shell)
        .args(["-ilc", &format!("printf '\\n{MARKER}%s\\n' \"$PATH\"")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .map_err(|_| "did not start")?;
    let stdout = child.stdout.take().ok_or("did not start")?;
    let (found, receive) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { return };
            if let Some(path) = path_from_output(&line) {
                let _ = found.send(path);
                return;
            }
        }
    });
    match receive.recv_timeout(wait) {
        Ok(path) => {
            std::thread::spawn(move || child.wait());
            Ok(OsString::from(path))
        }
        Err(reason) => {
            let _ = Command::new("/bin/kill")
                .args(["-KILL", &format!("-{}", child.id())])
                .stderr(Stdio::null())
                .status();
            let _ = child.kill();
            let _ = child.wait();
            Err(match reason {
                std::sync::mpsc::RecvTimeoutError::Timeout => "timed out",
                std::sync::mpsc::RecvTimeoutError::Disconnected => "printed no PATH",
            })
        }
    }
}

pub fn for_children() -> &'static OsStr {
    static PATH: OnceLock<OsString> = OnceLock::new();
    PATH.get_or_init(|| {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_default();
        let inherited = std::env::var_os("PATH");
        let shell = std::env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
        let login = login_shell_path(&shell, LOGIN_SHELL_WAIT);
        match &login {
            Ok(_) => {
                crate::logs::shell("dou PATH: the login shell's PATH and the known install folders")
            }
            Err(reason) => crate::logs::shell_warn(&format!(
                "dou PATH: the login shell {reason}; using the known install folders"
            )),
        }
        search_path(&home, login.ok().as_deref(), inherited.as_deref())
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

    fn fake_shell(dir: &Path, body: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let path = dir.join("shell");
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).expect("write");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        path
    }

    #[test]
    fn a_background_job_holding_the_output_does_not_hold_the_read() {
        let dir = tempfile::tempdir().expect("dir");
        let shell = fake_shell(
            dir.path(),
            "echo hello\nsleep 30 &\nprintf '\\n__DOU_PATH__/x/bin\\n'",
        );
        let started = std::time::Instant::now();
        let path = login_shell_path(shell.as_os_str(), Duration::from_secs(5));
        assert_eq!(path, Ok(OsString::from("/x/bin")));
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn a_shell_that_never_prints_is_given_up_on_at_the_deadline() {
        let dir = tempfile::tempdir().expect("dir");
        let shell = fake_shell(dir.path(), "sleep 30");
        let started = std::time::Instant::now();
        let path = login_shell_path(shell.as_os_str(), Duration::from_millis(500));
        assert_eq!(path, Err("timed out"));
        assert!(started.elapsed() < Duration::from_secs(3));
        let silent = fake_shell(dir.path(), "echo nothing");
        assert_eq!(
            login_shell_path(silent.as_os_str(), Duration::from_secs(5)),
            Err("printed no PATH")
        );
    }
}
