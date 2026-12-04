use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// The scheme of the identifiers the page gets for shell-owned files. The
/// page treats them as opaque and hands them back; a path never leaves the shell.
pub const URI_PREFIX: &str = "dou-file:";
pub const NAME_MAX: usize = 120;
const FALLBACK_NAME: &str = "file";

/// Keeps the last path component of a name the page or a server gave, without
/// control characters, separators or leading and trailing dots and spaces.
pub fn safe_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let cleaned: String = last
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, ':' | '<' | '>' | '"' | '|' | '?' | '*'))
        .collect();
    let trimmed = cleaned.trim_matches(|c: char| c == '.' || c.is_whitespace());
    let mut out = String::new();
    for c in trimmed.chars() {
        if out.len() + c.len_utf8() > NAME_MAX {
            break;
        }
        out.push(c);
    }
    if out.is_empty() {
        FALLBACK_NAME.to_string()
    } else {
        out
    }
}

/// The id inside a `dou-file:` uri, when it is exactly a lower-case uuid.
pub fn id_of(uri: &str) -> Option<String> {
    let id = uri.strip_prefix(URI_PREFIX)?;
    let parsed = uuid::Uuid::parse_str(id).ok()?;
    let canonical = parsed.hyphenated().to_string();
    (canonical == id).then_some(canonical)
}

pub fn uri_of(id: &str) -> String {
    format!("{URI_PREFIX}{id}")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Located {
    pub id: String,
    pub path: PathBuf,
    pub name: String,
    pub size: u64,
}

/// Files the shell owns: one folder per id, holding one file with its name.
pub struct FileStore {
    root: PathBuf,
}

impl FileStore {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Makes the folder for a new file and returns its id and the path to write.
    pub fn reserve(&self, name: &str) -> io::Result<(String, PathBuf)> {
        let id = uuid::Uuid::new_v4().hyphenated().to_string();
        let dir = self.root.join(&id);
        fs::create_dir_all(&dir)?;
        Ok((id, dir.join(safe_name(name))))
    }

    pub fn write(&self, name: &str, bytes: &[u8]) -> io::Result<Located> {
        let (id, path) = self.reserve(name)?;
        if let Err(error) = fs::write(&path, bytes) {
            let _ = self.remove(&id);
            return Err(error);
        }
        self.locate(&id)
            .ok_or_else(|| io::Error::other("the written file is gone"))
    }

    /// Finds the file behind an id. A folder with anything but one regular
    /// file (a link, a folder, nothing) does not count.
    pub fn locate(&self, id: &str) -> Option<Located> {
        id_of(&uri_of(id))?;
        let dir = self.root.join(id);
        let mut found = None;
        for entry in fs::read_dir(&dir).ok()? {
            let entry = entry.ok()?;
            let meta = fs::symlink_metadata(entry.path()).ok()?;
            if !meta.is_file() || found.is_some() {
                return None;
            }
            found = Some(Located {
                id: id.to_string(),
                path: entry.path(),
                name: entry.file_name().to_string_lossy().into_owned(),
                size: meta.len(),
            });
        }
        found
    }

    pub fn resolve(&self, uri: &str) -> Option<Located> {
        self.locate(&id_of(uri)?)
    }

    pub fn remove(&self, id: &str) -> io::Result<()> {
        if id_of(&uri_of(id)).is_none() {
            return Ok(());
        }
        match fs::remove_dir_all(self.root.join(id)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }

    /// Removes every file except the ids in `keep`. Returns how many folders
    /// were removed and how many could not be.
    pub fn clear(&self, keep: &HashSet<String>) -> (usize, usize) {
        let Ok(entries) = fs::read_dir(&self.root) else {
            return (0, 0);
        };
        let (mut removed, mut failed) = (0, 0);
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if keep.contains(&name) {
                continue;
            }
            let path = entry.path();
            let gone = match fs::symlink_metadata(&path) {
                Ok(meta) if meta.is_dir() => fs::remove_dir_all(&path),
                Ok(_) => fs::remove_file(&path),
                Err(error) => Err(error),
            };
            if gone.is_ok() {
                removed += 1
            } else {
                failed += 1
            }
        }
        (removed, failed)
    }

    /// How many files the store holds and their bytes.
    pub fn usage(&self) -> (usize, u64) {
        let Ok(entries) = fs::read_dir(&self.root) else {
            return (0, 0);
        };
        entries
            .flatten()
            .filter_map(|entry| self.locate(&entry.file_name().to_string_lossy()))
            .fold((0, 0), |(count, bytes), file| {
                (count + 1, bytes + file.size)
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (tempfile::TempDir, FileStore) {
        let dir = tempfile::tempdir().unwrap();
        let store = FileStore::new(dir.path().join("files"));
        (dir, store)
    }

    #[test]
    fn names_keep_only_the_last_component_without_risky_characters() {
        assert_eq!(safe_name("photo.jpg"), "photo.jpg");
        assert_eq!(safe_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_name("C:\\Users\\me\\a.txt"), "a.txt");
        assert_eq!(safe_name("..."), "file");
        assert_eq!(safe_name(""), "file");
        assert_eq!(safe_name(" .hidden. "), "hidden");
        assert_eq!(safe_name("a\u{0}b\nc?.pdf"), "abc.pdf");
        assert_eq!(safe_name("보고서.pdf"), "보고서.pdf");
        let long = safe_name(&"가".repeat(200));
        assert!(long.len() <= NAME_MAX);
        assert!(long.chars().all(|c| c == '가'));
    }

    #[test]
    fn only_a_canonical_uuid_uri_is_an_id() {
        let id = "0f8fad5b-d9cb-469f-a165-70867728950e";
        assert_eq!(id_of(&uri_of(id)).as_deref(), Some(id));
        assert_eq!(id_of(&format!("dou-file:{}", id.to_uppercase())), None);
        assert_eq!(id_of("dou-file:../x"), None);
        assert_eq!(id_of(&format!("file://{id}")), None);
        assert_eq!(id_of("dou-file:0f8fad5bd9cb469fa16570867728950e"), None);
    }

    #[test]
    fn a_written_file_resolves_by_its_uri_and_a_removed_one_does_not() {
        let (_dir, store) = store();
        let file = store.write("../a b.png", b"hello").unwrap();
        assert_eq!(file.name, "a b.png");
        assert_eq!(file.size, 5);
        let uri = uri_of(&file.id);
        assert_eq!(store.resolve(&uri), Some(file.clone()));
        assert!(file.path.starts_with(store.root()));
        store.remove(&file.id).unwrap();
        assert_eq!(store.resolve(&uri), None);
        assert_eq!(store.resolve("dou-file:nonsense"), None);
    }

    #[test]
    fn a_folder_that_holds_something_odd_does_not_resolve() {
        let (_dir, store) = store();
        let file = store.write("a.txt", b"1").unwrap();
        fs::write(store.root().join(&file.id).join("b.txt"), b"2").unwrap();
        assert_eq!(store.locate(&file.id), None);
        let (id, _path) = store.reserve("empty").unwrap();
        assert_eq!(store.locate(&id), None);
    }

    #[test]
    fn clear_keeps_the_listed_ids_and_usage_counts_what_is_left() {
        let (_dir, store) = store();
        let a = store.write("a", b"12").unwrap();
        let b = store.write("b", b"345").unwrap();
        fs::write(store.root().join("stray"), b"x").unwrap();
        assert_eq!(store.usage(), (2, 5));
        let keep: HashSet<String> = [a.id.clone()].into();
        assert_eq!(store.clear(&keep), (2, 0));
        assert_eq!(store.usage(), (1, 2));
        assert!(store.locate(&b.id).is_none());
    }

    #[test]
    fn a_missing_root_is_empty() {
        let (_dir, store) = store();
        assert_eq!(store.usage(), (0, 0));
        assert_eq!(store.clear(&HashSet::new()), (0, 0));
    }
}
