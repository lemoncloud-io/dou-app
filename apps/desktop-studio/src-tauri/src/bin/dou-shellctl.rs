use std::path::PathBuf;

use base64::Engine as _;
use dou_studio::profile::Paths;
use dou_studio::shell_client::call;
use serde_json::{Value, json};

const USAGE: &str = "usage: dou-shellctl --profile <dir> <command>
  reload
  focus
  profile-open <folder>           (host that profile in this window and show it)
  profiles list
  profiles show <folder>          (put it in the focused pane and focus it)
  profiles split <folder>...      (1 to 4 folders, one pane each, in order)
  app-source [<folder|url|default>]
  env-file [set <file>|clear]     (VITE_ keys only; restarts this profile's engine)
  mini-app open <folder|url>
  mini-app list
  mini-app close [<viewId>]
  screenshot <out.png> [window|page]   (window: the whole window as seen; page: the DoU page only)
  logs [shell|webview|node] [lines]
  studio get
  studio set <key> <value>        (value is JSON, or text when it does not parse)
  studio events [cursor] [timeoutMs]
  studio push <title> [body] [roomId]";

pub const EVENTS_WAIT_MAX: u64 = 25_000;

fn value_of(text: &str) -> Value {
    serde_json::from_str(text).unwrap_or_else(|_| Value::String(text.to_string()))
}

fn studio_call(rest: &[String]) -> Result<(&'static str, Value), String> {
    match rest.get(1).map(String::as_str) {
        Some("get") => Ok(("studio.get", json!({}))),
        Some("set") => {
            let key = rest.get(2).ok_or("studio set needs a key and a value")?;
            let value = rest.get(3).ok_or("studio set needs a key and a value")?;
            Ok((
                "studio.set",
                json!({ "key": key, "value": value_of(value) }),
            ))
        }
        Some("events") => {
            let number = |at: usize| rest.get(at).and_then(|n| n.parse::<u64>().ok());
            Ok((
                "studio.events",
                json!({
                    "cursor": number(2).unwrap_or(0),
                    "timeoutMs": number(3).unwrap_or(0).min(EVENTS_WAIT_MAX),
                }),
            ))
        }
        Some("push") => {
            let title = rest.get(2).ok_or("studio push needs a title")?;
            Ok((
                "studio.push",
                json!({ "title": title, "body": rest.get(3), "roomId": rest.get(4) }),
            ))
        }
        _ => Err("studio takes get, set, events or push".to_string()),
    }
}

fn env_file_call(rest: &[String]) -> Result<Value, String> {
    match rest.get(1).map(String::as_str) {
        None => Ok(json!({})),
        Some("set") => {
            let file = rest.get(2).ok_or("env-file set needs a file")?;
            let file = std::fs::canonicalize(file).map_err(|e| format!("{file}: {e}"))?;
            Ok(json!({ "set": file.display().to_string() }))
        }
        Some("clear") => Ok(json!({ "clear": true })),
        _ => Err("env-file takes set <file> or clear".to_string()),
    }
}

fn folder(text: &str) -> Result<String, String> {
    std::path::absolute(text)
        .map(|dir| dir.display().to_string())
        .map_err(|e| format!("{text}: {e}"))
}

fn profiles_call(rest: &[String]) -> Result<(&'static str, Value), String> {
    match rest.get(1).map(String::as_str) {
        Some("list") => Ok(("profiles.list", json!({}))),
        Some("show") => {
            let dir = rest.get(2).ok_or("profiles show needs a folder")?;
            Ok(("profiles.show", json!({ "dir": folder(dir)? })))
        }
        Some("split") => {
            let dirs = rest[2..]
                .iter()
                .map(|dir| folder(dir))
                .collect::<Result<Vec<_>, _>>()?;
            if !(1..=dou_studio::MAX_PANES).contains(&dirs.len()) {
                return Err(format!(
                    "profiles split takes 1 to {} folders",
                    dou_studio::MAX_PANES
                ));
            }
            Ok(("profiles.split", json!({ "dirs": dirs })))
        }
        _ => Err("profiles takes list, show or split".to_string()),
    }
}

fn parse(args: &[String]) -> Result<(PathBuf, Vec<String>), String> {
    let mut profile = None;
    let mut rest = Vec::new();
    let mut at = 0;
    while at < args.len() {
        if args[at] == "--profile" {
            profile = Some(PathBuf::from(
                args.get(at + 1).ok_or("--profile needs a folder")?,
            ));
            at += 2;
        } else {
            rest.push(args[at].clone());
            at += 1;
        }
    }
    Ok((profile.ok_or("--profile is required")?, rest))
}

fn absolute(text: &str) -> String {
    if text == "default" || text.starts_with("http://") || text.starts_with("https://") {
        return text.to_string();
    }
    std::fs::canonicalize(text).map_or_else(|_| text.to_string(), |p| p.display().to_string())
}

fn run(args: &[String]) -> Result<String, String> {
    let (profile, rest) = parse(args)?;
    let paths = Paths::new(
        profile
            .canonicalize()
            .map_err(|e| format!("{}: {e}", profile.display()))?,
    );
    let command = rest
        .first()
        .map(String::as_str)
        .ok_or("a command is required")?;
    let show = |value: Value| serde_json::to_string_pretty(&value).map_err(|e| e.to_string());
    match command {
        "reload" | "focus" => show(call(&paths, command, json!({}))?),
        "profile-open" => {
            let dir = rest.get(1).ok_or("profile-open needs a folder")?;
            let dir = std::path::absolute(dir).map_err(|e| e.to_string())?;
            show(call(
                &paths,
                "profile_open",
                json!({ "dir": dir.display().to_string() }),
            )?)
        }
        "app-source" => {
            let params = match rest.get(1) {
                Some(text) => json!({ "set": absolute(text) }),
                None => json!({}),
            };
            show(call(&paths, "app_source", params)?)
        }
        "env-file" => show(call(&paths, "env_file", env_file_call(&rest)?)?),
        "mini-app" => match rest.get(1).map(String::as_str) {
            Some("open") => {
                let source = rest.get(2).ok_or("mini-app open needs a folder or a URL")?;
                show(call(
                    &paths,
                    "mini_app_open",
                    json!({ "source": absolute(source) }),
                )?)
            }
            Some("list") => show(call(&paths, "mini_app_list", json!({}))?),
            Some("close") => {
                let params = rest
                    .get(2)
                    .map_or_else(|| json!({}), |id| json!({ "viewId": id }));
                show(call(&paths, "mini_app_close", params)?)
            }
            _ => Err("mini-app takes open, list or close".to_string()),
        },
        "screenshot" => {
            let out = rest.get(1).ok_or("screenshot needs an output file")?;
            let scope = rest.get(2).map_or("window", String::as_str);
            let reply = call(&paths, "screenshot", json!({ "scope": scope }))?;
            let png = base64::engine::general_purpose::STANDARD
                .decode(reply["base64"].as_str().ok_or("no image in the reply")?)
                .map_err(|e| e.to_string())?;
            std::fs::write(out, &png).map_err(|e| format!("{out}: {e}"))?;
            Ok(format!("{out} ({} bytes)", png.len()))
        }
        "logs" => {
            let file = rest.get(1).map_or("shell", String::as_str);
            let lines = rest
                .get(2)
                .and_then(|n| n.parse::<u64>().ok())
                .unwrap_or(100);
            let reply = call(&paths, "logs_tail", json!({ "file": file, "lines": lines }))?;
            Ok(reply["lines"]
                .as_array()
                .map(|l| {
                    l.iter()
                        .filter_map(Value::as_str)
                        .collect::<Vec<_>>()
                        .join("\n")
                })
                .unwrap_or_default())
        }
        "profiles" => {
            let (method, params) = profiles_call(&rest)?;
            show(call(&paths, method, params)?)
        }
        "studio" => {
            let (method, params) = studio_call(&rest)?;
            show(call(&paths, method, params)?)
        }
        other => Err(format!("unknown command {other}")),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(text) => println!("{text}"),
        Err(error) => {
            eprintln!("{error}\n{USAGE}");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn the_profile_flag_is_taken_from_anywhere() {
        let (profile, rest) = parse(&list(&["reload", "--profile", "/p"])).expect("parse");
        assert_eq!(profile, PathBuf::from("/p"));
        assert_eq!(rest, ["reload"]);
        assert!(parse(&list(&["reload"])).is_err());
        assert!(parse(&list(&["--profile"])).is_err());
    }

    #[test]
    fn studio_commands_become_studio_methods() {
        let call = |items: &[&str]| studio_call(&list(items));
        assert_eq!(call(&["studio", "get"]), Ok(("studio.get", json!({}))));
        assert_eq!(
            call(&["studio", "set", "net.offline", "true"]),
            Ok(("studio.set", json!({ "key": "net.offline", "value": true })))
        );
        assert_eq!(
            call(&["studio", "set", "theme.token.--primary", "330 80% 60%"]),
            Ok((
                "studio.set",
                json!({ "key": "theme.token.--primary", "value": "330 80% 60%" })
            ))
        );
        assert_eq!(
            call(&["studio", "events", "4", "90000"]),
            Ok((
                "studio.events",
                json!({ "cursor": 4, "timeoutMs": EVENTS_WAIT_MAX })
            ))
        );
        assert_eq!(
            call(&["studio", "push", "Alex", "hi"]),
            Ok((
                "studio.push",
                json!({ "title": "Alex", "body": "hi", "roomId": null })
            ))
        );
        assert!(call(&["studio", "set", "net.offline"]).is_err());
        assert!(call(&["studio"]).is_err());
    }

    #[test]
    fn env_file_commands_send_an_absolute_file_or_clear() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("dev.env");
        std::fs::write(&file, "VITE_ENV=DEV\n").expect("file");
        let file = file.display().to_string();
        let call = |items: &[&str]| env_file_call(&list(items));
        assert_eq!(call(&["env-file"]), Ok(json!({})));
        let set = call(&["env-file", "set", &file]).expect("set");
        assert!(std::path::Path::new(set["set"].as_str().expect("path")).is_absolute());
        assert_eq!(call(&["env-file", "clear"]), Ok(json!({ "clear": true })));
        assert!(call(&["env-file", "set"]).is_err());
        assert!(call(&["env-file", "set", "/no/such/dev.env"]).is_err());
        assert!(call(&["env-file", "show"]).is_err());
    }

    #[test]
    fn profiles_commands_send_absolute_folders() {
        let call = |items: &[&str]| profiles_call(&list(items));
        assert_eq!(
            call(&["profiles", "list"]),
            Ok(("profiles.list", json!({})))
        );
        assert_eq!(
            call(&["profiles", "show", "/h/prod-2"]),
            Ok((
                "profiles.show",
                json!({ "dir": folder("/h/prod-2").expect("folder") })
            ))
        );
        let (method, params) = call(&["profiles", "split", "/h/a", "b"]).expect("split");
        assert_eq!(method, "profiles.split");
        assert_eq!(params["dirs"][0], folder("/h/a").expect("folder"));
        assert!(
            params["dirs"][1]
                .as_str()
                .is_some_and(|dir| std::path::Path::new(dir).is_absolute())
        );
        assert!(call(&["profiles", "split"]).is_err());
        assert!(call(&["profiles", "split", "/a", "/b", "/c", "/d", "/e"]).is_err());
        assert!(call(&["profiles", "show"]).is_err());
        assert!(call(&["profiles"]).is_err());
    }

    #[test]
    fn a_folder_is_sent_as_an_absolute_path_and_addresses_are_left_alone() {
        assert_eq!(absolute("https://x.test"), "https://x.test");
        assert_eq!(absolute("default"), "default");
        assert!(std::path::Path::new(&absolute(".")).is_absolute());
        assert_eq!(absolute("/no/such/folder"), "/no/such/folder");
    }
}
