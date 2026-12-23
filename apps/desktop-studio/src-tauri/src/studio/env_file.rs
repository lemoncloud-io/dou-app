use std::io::Write;
use std::path::Path;

use serde_json::{Value, json};

use crate::profile::Paths;

pub const KEY: &str = "env.file";
pub const MAX_BYTES: u64 = 64 * 1024;
pub const PREFIX: &str = "VITE_";

#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    TooLarge,
    NotText,
    Empty,
    BadLine(usize),
    NotVite(Vec<String>),
}

impl Refusal {
    pub fn message(&self) -> String {
        match self {
            Self::TooLarge => format!("a file of at most {} KiB", MAX_BYTES / 1024),
            Self::NotText => "a UTF-8 text file".to_string(),
            Self::Empty => format!("a file with at least one {PREFIX}* KEY=VALUE line"),
            Self::BadLine(line) => format!("KEY=VALUE lines; line {line} is not one"),
            Self::NotVite(keys) => {
                format!("only {PREFIX}* keys; the file also has {}", keys.join(", "))
            }
        }
    }
}

fn valid_key(key: &str) -> bool {
    let mut chars = key.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

pub fn keys_of(text: &str) -> Result<Vec<String>, Refusal> {
    let mut keys = Vec::new();
    let mut foreign = Vec::new();
    for (at, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let key = line
            .split_once('=')
            .map(|(key, _)| key.trim())
            .filter(|key| valid_key(key))
            .ok_or(Refusal::BadLine(at + 1))?;
        if !key.starts_with(PREFIX) {
            if !foreign.iter().any(|k| k == key) {
                foreign.push(key.to_string());
            }
            continue;
        }
        if !keys.iter().any(|k| k == key) {
            keys.push(key.to_string());
        }
    }
    if !foreign.is_empty() {
        return Err(Refusal::NotVite(foreign));
    }
    if keys.is_empty() {
        return Err(Refusal::Empty);
    }
    Ok(keys)
}

pub fn read(source: &Path) -> Result<String, String> {
    let size = std::fs::metadata(source)
        .map_err(|e| format!("a file it can read ({})", e.kind()))?
        .len();
    if size > MAX_BYTES {
        return Err(Refusal::TooLarge.message());
    }
    let bytes = std::fs::read(source).map_err(|e| format!("a file it can read ({})", e.kind()))?;
    String::from_utf8(bytes).map_err(|_| Refusal::NotText.message())
}

pub(super) fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    let dir = path.parent().ok_or(std::io::ErrorKind::NotFound)?;
    let temp = dir.join(format!(
        ".dou.env.{}.{}.tmp",
        std::process::id(),
        uuid::Uuid::new_v4().simple()
    ));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let written = options.open(&temp).and_then(|mut file| {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            file.set_permissions(std::fs::Permissions::from_mode(0o600))?;
        }
        file.write_all(text.as_bytes())?;
        file.sync_all()
    });
    let renamed = written.and_then(|()| std::fs::rename(&temp, path));
    if renamed.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    renamed
}

pub fn set(paths: &Paths, source: &Path) -> Result<Vec<String>, String> {
    let text = read(source)?;
    let keys = keys_of(&text).map_err(|refusal| refusal.message())?;
    write_private(&paths.dou_env(), &text)
        .map_err(|e| format!("the env file was not written: {}", e.kind()))?;
    Ok(keys)
}

pub fn clear(paths: &Paths) -> Result<bool, String> {
    match std::fs::remove_file(paths.dou_env()) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("the env file was not removed: {}", e.kind())),
    }
}

pub fn present(paths: &Paths) -> bool {
    paths.dou_env().is_file()
}

pub fn origin(paths: &Paths) -> &'static str {
    if super::local_server::applied(paths) {
        "local"
    } else if present(paths) {
        "file"
    } else {
        "build"
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Action {
    Set(String),
    Clear,
}

pub fn action(value: &Value) -> Result<Action, String> {
    match value {
        Value::Null => Ok(Action::Clear),
        Value::Object(fields) => match fields.get("path").and_then(Value::as_str) {
            Some(path) if Path::new(path).is_absolute() => Ok(Action::Set(path.to_string())),
            _ => Err("{ path } with an absolute file path, or null to clear".to_string()),
        },
        _ => Err("{ path } with an absolute file path, or null to clear".to_string()),
    }
}

pub fn socket_action(params: &Value) -> Result<Option<Action>, String> {
    match (params.get("set"), params.get("clear")) {
        (Some(Value::String(path)), None) if Path::new(path).is_absolute() => {
            Ok(Some(Action::Set(path.clone())))
        }
        (None, Some(Value::Bool(true))) => Ok(Some(Action::Clear)),
        (None | Some(Value::Null), None | Some(Value::Null)) => Ok(None),
        _ => Err("pass set with an absolute file path, or clear: true".to_string()),
    }
}

pub fn view(paths: &Paths) -> Value {
    json!({
        "stage": paths.stage(),
        "present": present(paths),
        "origin": origin(paths),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths() -> (tempfile::TempDir, Paths) {
        let dir = tempfile::tempdir().expect("dir");
        let paths = Paths::new(dir.path());
        (dir, paths)
    }

    #[test]
    fn only_vite_keys_are_taken_and_a_refusal_names_keys_but_no_values() {
        assert_eq!(
            keys_of("# dev\n\nVITE_ENV=DEV\nexport VITE_DOU_ENDPOINT=\"https://x.test\"\n"),
            Ok(vec![
                "VITE_ENV".to_string(),
                "VITE_DOU_ENDPOINT".to_string()
            ])
        );
        let refused = keys_of("VITE_ENV=DEV\nAWS_SECRET=hunter2\nAWS_SECRET=again\n")
            .expect_err("foreign key");
        assert_eq!(refused, Refusal::NotVite(vec!["AWS_SECRET".to_string()]));
        assert!(refused.message().contains("AWS_SECRET"));
        assert!(!refused.message().contains("hunter2"));
        let bad = keys_of("VITE_ENV=DEV\nhunter2\n").expect_err("bad line");
        assert_eq!(bad, Refusal::BadLine(2));
        assert!(!bad.message().contains("hunter2"));
        assert_eq!(keys_of("9X=1"), Err(Refusal::BadLine(1)));
        assert_eq!(keys_of("# only a comment\n"), Err(Refusal::Empty));
    }

    #[test]
    fn the_file_is_written_whole_and_private_then_cleared() {
        let (dir, paths) = paths();
        let source = dir.path().join("picked.env");
        std::fs::write(&source, "VITE_ENV=DEV\nVITE_DOU_ENDPOINT=https://x.test\n")
            .expect("source");
        assert_eq!(origin(&paths), "build");
        let keys = set(&paths, &source).expect("set");
        assert_eq!(keys, ["VITE_ENV", "VITE_DOU_ENDPOINT"]);
        assert_eq!(
            std::fs::read_to_string(paths.dou_env()).expect("written"),
            "VITE_ENV=DEV\nVITE_DOU_ENDPOINT=https://x.test\n"
        );
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(paths.dou_env())
                .expect("meta")
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        let leftovers = std::fs::read_dir(dir.path())
            .expect("dir")
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name().to_string_lossy().ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
        assert_eq!(origin(&paths), "file");
        assert_eq!(clear(&paths), Ok(true));
        assert_eq!(clear(&paths), Ok(false));
        assert_eq!(origin(&paths), "build");
    }

    #[test]
    fn a_refused_file_leaves_the_one_in_place() {
        let (dir, paths) = paths();
        std::fs::write(paths.dou_env(), "VITE_ENV=DEV\n").expect("existing");
        let source = dir.path().join("picked.env");
        std::fs::write(&source, "SECRET=1\n").expect("source");
        assert!(set(&paths, &source).is_err());
        assert_eq!(
            std::fs::read_to_string(paths.dou_env()).expect("kept"),
            "VITE_ENV=DEV\n"
        );
        let large = dir.path().join("large.env");
        std::fs::write(&large, "#".repeat(MAX_BYTES as usize + 1)).expect("large");
        assert!(set(&paths, &large).expect_err("large").contains("KiB"));
        std::fs::write(&source, [0xff, 0xfe]).expect("binary");
        assert!(set(&paths, &source).expect_err("binary").contains("UTF-8"));
    }

    #[test]
    fn set_takes_an_absolute_path_or_null_and_the_socket_takes_set_or_clear() {
        let file = std::env::temp_dir().join("dev.env");
        let file = file.to_string_lossy().into_owned();
        assert_eq!(action(&Value::Null), Ok(Action::Clear));
        assert_eq!(
            action(&json!({ "path": file })),
            Ok(Action::Set(file.clone()))
        );
        assert!(action(&json!({ "path": "dev.env" })).is_err());
        assert!(action(&json!(file)).is_err());
        assert_eq!(socket_action(&json!({})), Ok(None));
        assert_eq!(socket_action(&Value::Null), Ok(None));
        assert_eq!(
            socket_action(&json!({ "set": file })),
            Ok(Some(Action::Set(file.clone())))
        );
        assert_eq!(
            socket_action(&json!({ "clear": true })),
            Ok(Some(Action::Clear))
        );
        assert!(socket_action(&json!({ "set": "dev.env" })).is_err());
        assert!(socket_action(&json!({ "set": "/a", "clear": true })).is_err());
    }
}
