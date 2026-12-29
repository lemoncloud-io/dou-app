use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::state::StudioError;

pub const FORMAT: &str = "dou-skin";
pub const VERSION: u32 = 1;
pub const NAME_MAX: usize = 32;
pub const LABEL_MAX: usize = 40;
pub const RADIUS_MAX: u8 = 20;
pub const BYTES_MAX: usize = 64 * 1024;
pub const SAVED_MAX: usize = 20;
const RESERVED: &[&str] = &["light", "dark", "none"];
const FIELDS: &[&str] = &[
    "format", "version", "name", "label", "radius", "light", "dark",
];

pub const KNOBS: &[&str] = &[
    "background",
    "card",
    "foreground",
    "brand",
    "brand-glyph",
    "primary",
    "bubble-mine",
    "bubble-other",
    "link",
    "destructive",
    "warning",
    "notice",
    "mention",
    "toast",
    "media-tile",
    "glyph-photos",
    "glyph-camera",
    "glyph-files",
];

pub type Palette = BTreeMap<String, String>;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Skin {
    pub format: String,
    pub version: u32,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub radius: Option<u8>,
    #[serde(skip_serializing_if = "Palette::is_empty")]
    pub light: Palette,
    #[serde(skip_serializing_if = "Palette::is_empty")]
    pub dark: Palette,
}

pub fn name_ok(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= NAME_MAX
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !RESERVED.contains(&name)
}

fn part_ok(part: &str, max: f64) -> bool {
    let (whole, fraction) = part.split_once('.').unwrap_or((part, "0"));
    (1..=3).contains(&whole.len())
        && !fraction.is_empty()
        && [whole, fraction]
            .iter()
            .all(|digits| digits.chars().all(|c| c.is_ascii_digit()))
        && part.parse::<f64>().is_ok_and(|n| n <= max)
}

pub fn color_ok(value: &str) -> bool {
    let parts: Vec<&str> = value.split(' ').collect();
    let [hue, saturation, lightness] = parts[..] else {
        return false;
    };
    let percent = |part: &str| part.strip_suffix('%').is_some_and(|n| part_ok(n, 100.0));
    part_ok(hue, 360.0) && percent(saturation) && percent(lightness)
}

fn refuse(key: &str, wanted: &str) -> StudioError {
    StudioError::bad_value(key, wanted)
}

fn check_palette(key: &str, mode: &str, value: Option<&Value>) -> Result<(), StudioError> {
    let Some(value) = value else { return Ok(()) };
    let Some(colors) = value.as_object() else {
        return Err(refuse(key, &format!("{mode} as an object of colours")));
    };
    for (knob, color) in colors {
        if !KNOBS.contains(&knob.as_str()) {
            return Err(refuse(
                key,
                &format!("only theme colours in {mode}, not {knob:?}"),
            ));
        }
        if !color.as_str().is_some_and(color_ok) {
            return Err(refuse(
                key,
                &format!("{mode}.{knob} as \"H S% L%\", such as \"265 18% 9%\""),
            ));
        }
    }
    Ok(())
}

pub fn read(key: &str, value: &Value) -> Result<Skin, StudioError> {
    let Some(file) = value.as_object() else {
        return Err(refuse(key, "the contents of a .dou-skin.json file"));
    };
    if value.to_string().len() > BYTES_MAX {
        return Err(refuse(key, "a skin of at most 64 KiB"));
    }
    if file.get("format").and_then(Value::as_str) != Some(FORMAT) {
        return Err(refuse(key, "a skin file with \"format\": \"dou-skin\""));
    }
    if file.get("version").and_then(Value::as_u64) != Some(u64::from(VERSION)) {
        return Err(refuse(key, "a skin file of version 1"));
    }
    if let Some(field) = file.keys().find(|field| !FIELDS.contains(&field.as_str())) {
        return Err(refuse(
            key,
            &format!("a skin file without the unknown field {field:?}"),
        ));
    }
    if !file
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(name_ok)
    {
        return Err(refuse(
            key,
            "a name of a-z, 0-9 and -, up to 32 characters, other than light, dark or none",
        ));
    }
    if let Some(label) = file.get("label")
        && !label
            .as_str()
            .is_some_and(|text| text.chars().count() <= LABEL_MAX)
    {
        return Err(refuse(key, "a label of at most 40 characters"));
    }
    if let Some(radius) = file.get("radius")
        && !radius
            .as_u64()
            .is_some_and(|px| px <= u64::from(RADIUS_MAX))
    {
        return Err(refuse(
            key,
            "a radius that is a whole number of pixels from 0 to 20",
        ));
    }
    check_palette(key, "light", file.get("light"))?;
    check_palette(key, "dark", file.get("dark"))?;
    let skin: Skin = serde_json::from_value(value.clone())
        .map_err(|_| refuse(key, "the contents of a .dou-skin.json file"))?;
    if skin.radius.is_none() && skin.light.is_empty() && skin.dark.is_empty() {
        return Err(refuse(key, "a skin with at least one colour or a radius"));
    }
    Ok(skin)
}

pub fn file_name(skin: &Skin) -> String {
    format!("{}.dou-skin.json", skin.name)
}

pub fn file_text(skin: &Skin) -> Result<String, StudioError> {
    serde_json::to_string_pretty(skin)
        .map(|text| text + "\n")
        .map_err(|e| StudioError::failed(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const BUILD_THEME: &str = include_str!("../../../../web/src/app/ui/theme/buildTheme.ts");

    const SKIN_TS: &str = include_str!("../../../../web/src/app/ui/theme/skin.ts");

    fn file() -> Value {
        json!({
            "format": "dou-skin",
            "version": 1,
            "name": "blackbean",
            "label": "검은콩",
            "radius": 18,
            "light": { "background": "268 30% 98%" },
            "dark": { "background": "265 18% 9%", "brand": "268 34% 40%" }
        })
    }

    fn with(field: &str, value: Value) -> Value {
        let mut next = file();
        next[field] = value;
        next
    }

    #[test]
    fn the_knobs_are_the_ones_the_web_builds_a_theme_from() {
        let list = BUILD_THEME
            .split_once("THEME_KNOBS = [")
            .and_then(|(_, rest)| rest.split_once(']'))
            .expect("the knob list")
            .0;
        let web: Vec<&str> = list
            .split(',')
            .map(|name| name.trim().trim_matches('\''))
            .filter(|name| !name.is_empty())
            .collect();
        assert_eq!(web, KNOBS);
    }

    #[test]
    fn an_exported_skin_reads_back_the_same() {
        let skin = read("theme.skin.import", &file()).expect("skin");
        let text = file_text(&skin).expect("text");
        let back: Value = serde_json::from_str(&text).expect("json");
        assert_eq!(back, file());
        assert_eq!(read("theme.skin.import", &back).expect("again"), skin);
        assert_eq!(file_name(&skin), "blackbean.dou-skin.json");
    }

    #[test]
    fn a_file_that_is_not_a_plain_skin_is_refused() {
        for bad in [
            json!(null),
            json!("text"),
            with("format", json!("css")),
            with("version", json!(2)),
            with("css", json!("body{}")),
            with("name", json!("dark")),
            with("name", json!("../up")),
            with("label", json!("x".repeat(41))),
            with("radius", json!(21)),
            with("radius", json!(-1)),
            with("radius", json!(7.5)),
            with("radius", json!("8px")),
            with("light", json!([])),
            with("light", json!({ "border": "0 0% 0%" })),
            with("light", json!({ "brand": 3 })),
            json!({ "format": "dou-skin", "version": 1, "name": "a", "light": {} }),
        ] {
            assert!(read("k", &bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_corner_alone_makes_a_skin_and_stops_where_the_web_stops() {
        for radius in [0, RADIUS_MAX] {
            let bare = json!({ "format": "dou-skin", "version": 1, "name": "a", "radius": radius });
            assert_eq!(read("k", &bare).expect("skin").radius, Some(radius));
        }
        assert!(SKIN_TS.contains(&format!("RADIUS_MAX = {RADIUS_MAX};")));
    }

    #[test]
    fn a_colour_is_three_plain_numbers() {
        for good in ["0 0% 0%", "360 100% 100%", "215.5 90% 56.25%"] {
            assert!(color_ok(good), "{good}");
        }
        for bad in [
            "",
            "#ff0000",
            "red",
            "361 0% 0%",
            "0 101% 0%",
            "0 0 0",
            "0  0% 0%",
            "-1 0% 0%",
            "1e2 0% 0%",
            "1. 0% 0%",
            "0 0% 0%;}body{display:none",
            "0 0% 0% / 0.5",
        ] {
            assert!(!color_ok(bad), "{bad:?}");
        }
    }
}
