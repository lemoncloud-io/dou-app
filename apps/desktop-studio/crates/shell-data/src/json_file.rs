use std::fs;
use std::io::{self, Write};
use std::path::Path;

use serde_json::Value;

/// Reads a JSON file. A missing or unreadable file reads as `None`, so a
/// damaged record never stops the shell from starting anew.
pub fn read_json(path: &Path) -> Option<Value> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

/// Writes a JSON file through a temporary file and a rename, so a crash
/// leaves either the old or the new content.
pub fn write_json(path: &Path, value: &Value) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut temp = path.as_os_str().to_owned();
    temp.push(".tmp");
    let temp = Path::new(&temp);
    {
        let mut file = fs::File::create(temp)?;
        file.write_all(value.to_string().as_bytes())?;
        file.sync_all()?;
    }
    fs::rename(temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_written_value_reads_back_and_a_bad_file_reads_as_none() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("deep").join("a.json");
        assert_eq!(read_json(&path), None);
        write_json(&path, &json!({ "a": 1 })).unwrap();
        assert_eq!(read_json(&path), Some(json!({ "a": 1 })));
        fs::write(&path, "{ not json").unwrap();
        assert_eq!(read_json(&path), None);
    }
}
