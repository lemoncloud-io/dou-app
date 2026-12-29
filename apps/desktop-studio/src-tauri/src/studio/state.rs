use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{config, skin, theme};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Area {
    Screen,
    Theme,
    App,
    Checkout,
    Env,
    Notify,
    Net,
    Logs,
    Events,
    Chat,
    Shot,
    Input,
    Eval,
}

impl Area {
    pub const ALL: [Area; 13] = [
        Area::Screen,
        Area::Theme,
        Area::App,
        Area::Checkout,
        Area::Env,
        Area::Notify,
        Area::Net,
        Area::Logs,
        Area::Events,
        Area::Chat,
        Area::Shot,
        Area::Input,
        Area::Eval,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Area::Screen => "screen",
            Area::Theme => "theme",
            Area::App => "app",
            Area::Checkout => "checkout",
            Area::Env => "env",
            Area::Notify => "notify",
            Area::Net => "net",
            Area::Logs => "logs",
            Area::Events => "events",
            Area::Chat => "chat",
            Area::Shot => "shot",
            Area::Input => "input",
            Area::Eval => "eval",
        }
    }

    pub fn parse(text: &str) -> Option<Area> {
        Area::ALL.into_iter().find(|area| area.name() == text)
    }

    pub fn ready(self) -> bool {
        self != Area::Chat
    }

    pub fn agent_default(self) -> bool {
        matches!(
            self,
            Area::Screen
                | Area::Net
                | Area::Notify
                | Area::Logs
                | Area::Events
                | Area::Shot
                | Area::Theme
                | Area::App
                | Area::Checkout
                | Area::Input
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Origin {
    Person,
    Agent,
}

impl Origin {
    pub fn name(self) -> &'static str {
        match self {
            Origin::Person => "person",
            Origin::Agent => "agent",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StudioError {
    pub code: &'static str,
    pub message: String,
    pub area: Option<Area>,
}

impl StudioError {
    pub fn unknown_key(key: &str) -> Self {
        Self {
            code: "unknown_key",
            message: format!("{key} is not a Studio key"),
            area: None,
        }
    }

    pub fn bad_value(key: &str, wanted: &str) -> Self {
        Self {
            code: "bad_value",
            message: format!("{key} takes {wanted}"),
            area: None,
        }
    }

    pub fn not_allowed(area: Area) -> Self {
        let verb = if matches!(area, Area::Logs | Area::Events | Area::Shot) {
            "read"
        } else {
            "change"
        };
        Self {
            code: "not_allowed",
            message: format!("the agent may not {verb} {}", area.name()),
            area: Some(area),
        }
    }

    pub fn widen(area: Area) -> Self {
        Self {
            code: "not_allowed",
            message: format!("only a person may allow {}", area.name()),
            area: Some(area),
        }
    }

    pub fn not_ready(area: Area) -> Self {
        Self {
            code: "unavailable",
            message: format!("{} has no method yet, so it stays off", area.name()),
            area: Some(area),
        }
    }

    pub fn unavailable(message: &str) -> Self {
        Self {
            code: "unavailable",
            message: message.to_string(),
            area: None,
        }
    }

    pub fn failed(message: impl Into<String>) -> Self {
        Self {
            code: "failed",
            message: message.into(),
            area: None,
        }
    }

    pub fn to_json(&self) -> Value {
        json!({
            "code": self.code,
            "message": self.message,
            "area": self.area.map(Area::name),
        })
    }
}

impl Serialize for StudioError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.to_json().serialize(serializer)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum View {
    #[default]
    Device,
    Web,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum NotifyMode {
    #[default]
    Auto,
    Inapp,
    Os,
    Off,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum CheckoutMode {
    #[default]
    None,
    Web,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: &'static str,
    pub label: &'static str,
    pub platform: &'static str,
    pub width: u32,
    pub height: u32,
    pub safe_top: u32,
    pub safe_bottom: u32,
}

const fn device(
    id: &'static str,
    label: &'static str,
    platform: &'static str,
    size: (u32, u32),
    safe: (u32, u32),
) -> Device {
    Device {
        id,
        label,
        platform,
        width: size.0,
        height: size.1,
        safe_top: safe.0,
        safe_bottom: safe.1,
    }
}

pub const DEVICES: &[Device] = &[
    device("iphone-15", "iPhone 15", "ios", (393, 852), (59, 34)),
    device(
        "iphone-15-pro-max",
        "iPhone 15 Pro Max",
        "ios",
        (430, 932),
        (59, 34),
    ),
    device("iphone-se", "iPhone SE", "ios", (375, 667), (20, 0)),
    device("iphone-duo", "iPhone Duo", "ios", (466, 678), (0, 34)),
    device("galaxy-s23", "Galaxy S23", "android", (360, 780), (24, 0)),
    device("pixel-7", "Pixel 7", "android", (412, 915), (24, 0)),
    device("ipad-mini", "iPad mini", "ios", (744, 1133), (24, 20)),
    device("tablet", "iPad", "ios", (820, 1180), (24, 20)),
];

pub const CUSTOM_DEVICE: &str = "custom";

pub fn insets(screen: &Screen) -> [u32; 2] {
    if screen.view != View::Device || !screen.safe_area {
        return [0, 0];
    }
    DEVICES
        .iter()
        .find(|d| d.id == screen.device)
        .map_or([0, 0], |d| [d.safe_top, d.safe_bottom])
}
pub const SIZE_RANGE: (u32, u32) = (240, 3840);
pub const ZOOM_RANGE: (u32, u32) = (50, 200);
pub const LATENCY_MAX: u32 = 30_000;
pub const TOKENS_MAX: usize = 200;
pub const SAVED_MAX: usize = 20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Screen {
    pub view: View,
    pub device: String,
    pub width: u32,
    pub height: u32,
    pub web_width: u32,
    pub web_height: u32,
    pub zoom: u32,
    pub safe_area: bool,
}

impl Default for Screen {
    fn default() -> Self {
        Self {
            view: View::Device,
            device: "iphone-15".to_string(),
            width: 393,
            height: 852,
            web_width: 1280,
            web_height: 800,
            zoom: 100,
            safe_area: true,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Net {
    pub offline: bool,
    pub latency_ms: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Notify {
    pub mode: NotifyMode,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Checkout {
    pub mode: CheckoutMode,
    pub sandbox: bool,
}

pub type Tokens = BTreeMap<String, String>;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Theme {
    pub preset: String,
    pub tokens: Tokens,
    pub saved: BTreeMap<String, Tokens>,
    pub skin: String,
    pub skins: BTreeMap<String, skin::Skin>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Perms(pub BTreeMap<Area, bool>);

impl Default for Perms {
    fn default() -> Self {
        Perms(
            Area::ALL
                .into_iter()
                .map(|area| (area, area.agent_default()))
                .collect(),
        )
    }
}

impl Perms {
    pub fn allows(&self, area: Area) -> bool {
        area.ready()
            && self
                .0
                .get(&area)
                .copied()
                .unwrap_or_else(|| area.agent_default())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct State {
    pub rev: u64,
    pub screen: Screen,
    pub net: Net,
    pub notify: Notify,
    pub checkout: Checkout,
    pub theme: Theme,
    pub perms: Perms,
}

impl State {
    pub fn for_new_launch(mut self) -> State {
        self.net = Net::default();
        self.notify = Notify::default();
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ctx {
    pub sandbox_allowed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Effect {
    Screen,
    Live,
    Reload,
    Config { key: String, raw: Option<String> },
    Source(String),
    Perms,
}

pub const BATCH_KEY: &str = "batch";
pub const BATCH_MAX: usize = 64;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Plan {
    pub screen: bool,
    pub live: bool,
    pub reload: bool,
    pub configs: Vec<(String, Option<String>)>,
    pub sources: Vec<String>,
}

pub fn plan(effects: Vec<Effect>) -> Plan {
    let mut plan = Plan::default();
    for effect in effects {
        match effect {
            Effect::Perms => {}
            Effect::Screen => plan.screen = true,
            Effect::Live => plan.live = true,
            Effect::Reload => plan.reload = true,
            Effect::Config { key, raw } => {
                plan.reload = true;
                plan.configs.push((key, raw));
            }
            Effect::Source(text) => plan.sources.push(text),
        }
    }
    if plan.reload {
        plan.live = false;
    }
    plan
}

pub fn batch_entries(value: &Value) -> Result<Entries, StudioError> {
    let wanted = "a list of { key, value }, at most 64";
    let list = value
        .as_array()
        .filter(|list| !list.is_empty() && list.len() <= BATCH_MAX)
        .ok_or_else(|| StudioError::bad_value(BATCH_KEY, wanted))?;
    list.iter()
        .map(|entry| match entry["key"].as_str() {
            Some(key) if canonical(key) != BATCH_KEY => Ok((
                key.to_string(),
                entry.get("value").cloned().unwrap_or(Value::Null),
            )),
            _ => Err(StudioError::bad_value(BATCH_KEY, wanted)),
        })
        .collect()
}

pub type Entries = Vec<(String, Value)>;

pub fn set_many(
    state: &State,
    key: &str,
    value: &Value,
    origin: Origin,
    ctx: Ctx,
) -> Result<(State, Entries, Vec<Effect>), StudioError> {
    let entries = if canonical(key) == BATCH_KEY {
        batch_entries(value)?
    } else {
        vec![(key.to_string(), value.clone())]
    };
    let mut next = state.clone();
    let mut effects = Vec::with_capacity(entries.len());
    for (key, value) in &entries {
        let (stepped, effect) = set(&next, key, value, origin, ctx)?;
        next = stepped;
        effects.push(effect);
    }
    next.rev = state.rev + 1;
    Ok((next, entries, effects))
}

pub fn canonical(key: &str) -> &str {
    match key {
        "device" => "screen.device",
        "zoom" => "screen.zoom",
        other => other,
    }
}

pub fn area_of(key: &str) -> Option<Area> {
    let head = key.split('.').next()?;
    match head {
        "perms" => None,
        other => Area::parse(other),
    }
}

fn want_bool(key: &str, value: &Value) -> Result<bool, StudioError> {
    value
        .as_bool()
        .ok_or_else(|| StudioError::bad_value(key, "true or false"))
}

fn want_u32(key: &str, value: &Value, range: (u32, u32)) -> Result<u32, StudioError> {
    value
        .as_u64()
        .and_then(|n| u32::try_from(n).ok())
        .filter(|n| (range.0..=range.1).contains(n))
        .ok_or_else(|| {
            StudioError::bad_value(
                key,
                &format!("a whole number from {} to {}", range.0, range.1),
            )
        })
}

fn want_str<'a>(key: &str, value: &'a Value, wanted: &str) -> Result<&'a str, StudioError> {
    value
        .as_str()
        .ok_or_else(|| StudioError::bad_value(key, wanted))
}

fn want_enum<T: serde::de::DeserializeOwned>(
    key: &str,
    value: &Value,
    names: &str,
) -> Result<T, StudioError> {
    serde_json::from_value(value.clone()).map_err(|_| StudioError::bad_value(key, names))
}

pub fn preset_name_ok(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 32
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !theme::BUILT_IN.contains(&name)
}

fn set_device(screen: &mut Screen, key: &str, value: &Value) -> Result<(), StudioError> {
    let wanted = "a device id or { width, height }";
    match value {
        Value::String(id) => {
            let found = DEVICES
                .iter()
                .find(|d| d.id == id)
                .ok_or_else(|| StudioError::bad_value(key, wanted))?;
            screen.device = found.id.to_string();
            screen.width = found.width;
            screen.height = found.height;
        }
        Value::Object(size) => {
            let width = want_u32(key, size.get("width").unwrap_or(&Value::Null), SIZE_RANGE)?;
            let height = want_u32(key, size.get("height").unwrap_or(&Value::Null), SIZE_RANGE)?;
            screen.device = CUSTOM_DEVICE.to_string();
            screen.width = width;
            screen.height = height;
        }
        _ => return Err(StudioError::bad_value(key, wanted)),
    }
    Ok(())
}

fn set_theme(theme_state: &mut Theme, key: &str, value: &Value) -> Result<(), StudioError> {
    match key {
        "theme.preset" => {
            let name = want_str(key, value, "a preset name")?;
            let name = if name == "none" { "" } else { name };
            if !name.is_empty()
                && !theme::BUILT_IN.contains(&name)
                && !theme_state.saved.contains_key(name)
            {
                return Err(StudioError::bad_value(
                    key,
                    "none, light, dark or a saved preset",
                ));
            }
            theme_state.preset = name.to_string();
        }
        "theme.tokens" => {
            let tokens = match value {
                Value::Null => Tokens::new(),
                Value::Object(map) => {
                    let mut tokens = Tokens::new();
                    for (name, raw) in map {
                        let raw = raw
                            .as_str()
                            .ok_or_else(|| StudioError::bad_value(key, "token values as text"))?;
                        tokens.insert(theme::check(name, raw)?.0, raw.trim().to_string());
                    }
                    tokens
                }
                _ => return Err(StudioError::bad_value(key, "an object of tokens or null")),
            };
            if tokens.len() > TOKENS_MAX {
                return Err(StudioError::bad_value(key, "at most 200 tokens"));
            }
            theme_state.tokens = tokens;
        }
        "theme.reset" => {
            theme_state.preset.clear();
            theme_state.tokens.clear();
        }
        "theme.skin" => {
            let name = want_str(key, value, "a skin name")?;
            let name = if name == "none" { "" } else { name };
            if !name.is_empty() && !theme_state.skins.contains_key(name) {
                return Err(StudioError::bad_value(key, "none or a saved skin"));
            }
            theme_state.skin = name.to_string();
        }
        "theme.skin.import" => {
            let read = skin::read(key, value)?;
            if !theme_state.skins.contains_key(&read.name)
                && theme_state.skins.len() >= skin::SAVED_MAX
            {
                return Err(StudioError::bad_value(key, "at most 20 saved skins"));
            }
            theme_state.skin = read.name.clone();
            theme_state.skins.insert(read.name.clone(), read);
        }
        "theme.skin.remove" => {
            let name = want_str(key, value, "a saved skin name")?;
            if theme_state.skins.remove(name).is_none() {
                return Err(StudioError::bad_value(key, "a saved skin name"));
            }
            if theme_state.skin == name {
                theme_state.skin.clear();
            }
        }
        "theme.save" => {
            let name = want_str(key, value, "a preset name")?;
            if !preset_name_ok(name) {
                return Err(StudioError::bad_value(
                    key,
                    "a name of a-z, 0-9 and - other than light or dark",
                ));
            }
            if !theme_state.saved.contains_key(name) && theme_state.saved.len() >= SAVED_MAX {
                return Err(StudioError::bad_value(key, "at most 20 saved presets"));
            }
            let effective = theme::effective(theme_state);
            theme_state.saved.insert(name.to_string(), effective);
            theme_state.preset = name.to_string();
            theme_state.tokens.clear();
        }
        "theme.remove" => {
            let name = want_str(key, value, "a saved preset name")?;
            if theme_state.saved.remove(name).is_none() {
                return Err(StudioError::bad_value(key, "a saved preset name"));
            }
            if theme_state.preset == name {
                theme_state.preset.clear();
            }
        }
        _ => {
            let Some(name) = key.strip_prefix("theme.token.") else {
                return Err(StudioError::unknown_key(key));
            };
            match value {
                Value::Null => {
                    theme_state.tokens.remove(name);
                }
                Value::String(raw) => {
                    let (name, raw) = theme::check(name, raw)?;
                    if !theme_state.tokens.contains_key(&name)
                        && theme_state.tokens.len() >= TOKENS_MAX
                    {
                        return Err(StudioError::bad_value(key, "at most 200 tokens"));
                    }
                    theme_state.tokens.insert(name, raw);
                }
                _ => return Err(StudioError::bad_value(key, "a token value or null")),
            }
        }
    }
    Ok(())
}

pub fn set(
    state: &State,
    key: &str,
    value: &Value,
    origin: Origin,
    ctx: Ctx,
) -> Result<(State, Effect), StudioError> {
    let key = canonical(key);
    if let Some(name) = key.strip_prefix("perms.") {
        let area = Area::parse(name).ok_or_else(|| StudioError::unknown_key(key))?;
        let allowed = want_bool(key, value)?;
        return set_perm(state, area, allowed, origin).map(|next| (next, Effect::Perms));
    }
    let area = area_of(key).ok_or_else(|| StudioError::unknown_key(key))?;
    if origin == Origin::Agent && !state.perms.allows(area) {
        return Err(StudioError::not_allowed(area));
    }
    let mut next = state.clone();
    let effect = match key {
        "screen.view" => {
            next.screen.view = want_enum(key, value, "device or web")?;
            Effect::Screen
        }
        "screen.device" => {
            set_device(&mut next.screen, key, value)?;
            Effect::Screen
        }
        "screen.webWidth" => {
            next.screen.web_width = want_u32(key, value, SIZE_RANGE)?;
            Effect::Screen
        }
        "screen.webHeight" => {
            next.screen.web_height = want_u32(key, value, SIZE_RANGE)?;
            Effect::Screen
        }
        "screen.webSize" => {
            let wanted = "{ width, height }, each 240-3840";
            let size = |name: &str| {
                want_u32(key, &value[name], SIZE_RANGE)
                    .map_err(|_| StudioError::bad_value(key, wanted))
            };
            if !value.is_object() {
                return Err(StudioError::bad_value(key, wanted));
            }
            next.screen.web_width = size("width")?;
            next.screen.web_height = size("height")?;
            Effect::Screen
        }
        "screen.zoom" => {
            next.screen.zoom = want_u32(key, value, ZOOM_RANGE)?;
            Effect::Screen
        }
        "screen.safeArea" => {
            next.screen.safe_area = want_bool(key, value)?;
            Effect::Screen
        }
        "net.offline" => {
            next.net.offline = want_bool(key, value)?;
            Effect::Live
        }
        "net.latencyMs" => {
            next.net.latency_ms = want_u32(key, value, (0, LATENCY_MAX))?;
            Effect::Live
        }
        "notify.mode" => {
            next.notify.mode = want_enum(key, value, "auto, inapp, os or off")?;
            Effect::Screen
        }
        "checkout.mode" => {
            next.checkout.mode = want_enum(key, value, "none or web")?;
            Effect::Reload
        }
        "checkout.sandbox" => {
            let on = want_bool(key, value)?;
            if on && !ctx.sandbox_allowed {
                return Err(StudioError::unavailable(
                    "the checkout sandbox is only for dev builds",
                ));
            }
            next.checkout.sandbox = on;
            Effect::Config {
                key: "checkout.sandbox".to_string(),
                raw: Some(on.to_string()),
            }
        }
        "env.source" => Effect::Source(
            want_str(key, value, "prod, dev, a URL, a folder or default")?.to_string(),
        ),
        _ if key.starts_with("theme.") => {
            set_theme(&mut next.theme, key, value)?;
            Effect::Live
        }
        _ if key.starts_with("app.") => {
            let config_key = &key["app.".len()..];
            let raw = config::encode(config_key, value)?;
            Effect::Config {
                key: config_key.to_string(),
                raw,
            }
        }
        _ => return Err(StudioError::unknown_key(key)),
    };
    next.rev = state.rev + 1;
    Ok((next, effect))
}

pub fn set_perm(
    state: &State,
    area: Area,
    allowed: bool,
    origin: Origin,
) -> Result<State, StudioError> {
    if allowed && !area.ready() {
        return Err(StudioError::not_ready(area));
    }
    if origin == Origin::Agent && allowed && !state.perms.allows(area) {
        return Err(StudioError::widen(area));
    }
    let mut next = state.clone();
    next.perms.0.insert(area, allowed);
    next.rev = state.rev + 1;
    Ok(next)
}

pub fn check_agent(state: &State, area: Area) -> Result<(), StudioError> {
    if state.perms.allows(area) {
        Ok(())
    } else {
        Err(StudioError::not_allowed(area))
    }
}

pub const KEYS: &[(&str, &str)] = &[
    ("screen.view", "device | web"),
    (
        "screen.device",
        "device id, or { width, height } for custom",
    ),
    ("screen.webWidth", "240-3840"),
    ("screen.webHeight", "240-3840"),
    ("screen.webSize", "{ width, height }, each 240-3840"),
    ("screen.zoom", "50-200 (percent)"),
    ("screen.safeArea", "boolean"),
    ("net.offline", "boolean"),
    ("net.latencyMs", "0-30000"),
    ("notify.mode", "auto | inapp | os | off"),
    ("checkout.mode", "none | web"),
    ("checkout.sandbox", "boolean, dev builds only"),
    ("theme.preset", "none | light | dark | saved name"),
    ("theme.token.<--name>", "CSS value, null removes"),
    ("theme.tokens", "{ --name: value } or null"),
    ("theme.reset", "any"),
    ("theme.save", "preset name"),
    ("theme.remove", "saved preset name"),
    ("theme.skin", "none | saved skin name"),
    (
        "theme.skin.import",
        "the contents of a .dou-skin.json file; saves and shows it",
    ),
    ("theme.skin.remove", "saved skin name"),
    ("app.<config key>", "the key's type, null clears"),
    ("env.source", "prod | dev | URL | folder | default"),
    (
        "perms.<area>",
        "boolean; chat stays off until it has a method",
    ),
    (
        "panel.expanded",
        "boolean; opens or closes the Studio panel, not in a batch",
    ),
    (
        "batch",
        "[{ key, value }], applied together with one reload",
    ),
];

#[cfg(test)]
mod tests {
    use super::*;

    const DEV: Ctx = Ctx {
        sandbox_allowed: true,
    };
    const PROD: Ctx = Ctx {
        sandbox_allowed: false,
    };

    fn person(state: &State, key: &str, value: Value) -> Result<(State, Effect), StudioError> {
        set(state, key, &value, Origin::Person, DEV)
    }

    fn agent(state: &State, key: &str, value: Value) -> Result<(State, Effect), StudioError> {
        set(state, key, &value, Origin::Agent, DEV)
    }

    #[test]
    fn a_change_moves_the_revision_and_names_its_effect() {
        let state = State::default();
        let (next, effect) = person(&state, "net.offline", json!(true)).expect("set");
        assert!(next.net.offline);
        assert_eq!(next.rev, 1);
        assert_eq!(effect, Effect::Live);
        let (next, effect) = person(&next, "net.latencyMs", json!(800)).expect("set");
        assert_eq!(next.net.latency_ms, 800);
        assert_eq!(next.rev, 2);
        assert_eq!(effect, Effect::Live);
        let (next, effect) = person(&next, "checkout.mode", json!("web")).expect("set");
        assert_eq!(next.checkout.mode, CheckoutMode::Web);
        assert_eq!(effect, Effect::Reload);
        let (next, effect) = person(&next, "notify.mode", json!("inapp")).expect("set");
        assert_eq!(next.notify.mode, NotifyMode::Inapp);
        assert_eq!(effect, Effect::Screen);
    }

    #[test]
    fn a_device_takes_its_preset_size_or_a_custom_one() {
        let state = State::default();
        let (next, effect) = person(&state, "device", json!("iphone-se")).expect("alias");
        assert_eq!(effect, Effect::Screen);
        assert_eq!(
            (
                next.screen.device.as_str(),
                next.screen.width,
                next.screen.height
            ),
            ("iphone-se", 375, 667)
        );
        let (next, _) = person(
            &next,
            "screen.device",
            json!({ "width": 500, "height": 900 }),
        )
        .expect("custom");
        assert_eq!(
            (
                next.screen.device.as_str(),
                next.screen.width,
                next.screen.height
            ),
            ("custom", 500, 900)
        );
        for bad in [
            json!("nokia"),
            json!(3),
            json!({ "width": 10, "height": 900 }),
        ] {
            let error = person(&next, "screen.device", bad).expect_err("bad device");
            assert_eq!(error.code, "bad_value");
        }
        let (next, _) = person(&next, "screen.view", json!("web")).expect("view");
        assert_eq!(next.screen.view, View::Web);
        let (next, _) = person(&next, "zoom", json!(110)).expect("zoom");
        assert_eq!(next.screen.zoom, 110);
        assert_eq!(
            person(&next, "screen.zoom", json!(500))
                .expect_err("zoom")
                .code,
            "bad_value"
        );
    }

    #[test]
    fn unknown_keys_and_bad_values_are_typed_errors() {
        let state = State::default();
        for key in ["nope", "screen.nope", "net", "perms.nope", "theme.nope", ""] {
            assert_eq!(
                person(&state, key, json!(true)).expect_err(key).code,
                "unknown_key",
                "{key}"
            );
        }
        for (key, value) in [
            ("net.offline", json!("yes")),
            ("net.latencyMs", json!(-1)),
            ("net.latencyMs", json!(30_001)),
            ("notify.mode", json!("loud")),
            ("checkout.mode", json!("card")),
            ("screen.view", json!(1)),
            ("perms.theme", json!("on")),
        ] {
            assert_eq!(
                person(&state, key, value).expect_err(key).code,
                "bad_value",
                "{key}"
            );
        }
    }

    #[test]
    fn the_agent_defaults_allow_all_but_the_source_scripts_and_chat() {
        let perms = Perms::default();
        for area in [
            Area::Screen,
            Area::Net,
            Area::Notify,
            Area::Logs,
            Area::Events,
            Area::Shot,
            Area::Theme,
            Area::App,
            Area::Checkout,
            Area::Input,
        ] {
            assert!(perms.allows(area), "{area:?}");
        }
        for area in [Area::Env, Area::Eval, Area::Chat] {
            assert!(!perms.allows(area), "{area:?}");
        }
    }

    #[test]
    fn the_agent_is_refused_outside_its_areas_with_the_area_named() {
        let mut state = State::default();
        for area in [Area::Theme, Area::App, Area::Checkout] {
            state = set_perm(&state, area, false, Origin::Person).expect("off");
        }
        assert!(agent(&state, "net.offline", json!(true)).is_ok());
        for (key, area) in [
            ("theme.token.--primary", Area::Theme),
            ("app.ui.theme", Area::App),
            ("checkout.mode", Area::Checkout),
            ("env.source", Area::Env),
        ] {
            let error = agent(&state, key, json!("web")).expect_err(key);
            assert_eq!(error.code, "not_allowed");
            assert_eq!(error.area, Some(area));
        }
    }

    #[test]
    fn a_refused_read_says_read() {
        assert!(
            StudioError::not_allowed(Area::Shot)
                .message
                .contains("may not read shot")
        );
        assert!(
            StudioError::not_allowed(Area::Logs)
                .message
                .contains("may not read logs")
        );
        assert!(
            StudioError::not_allowed(Area::Net)
                .message
                .contains("may not change net")
        );
    }

    #[test]
    fn the_agent_may_narrow_but_never_widen_the_table() {
        let state = State::default();
        let (theme_off, _) = person(&state, "perms.theme", json!(false)).expect("person");
        for (from, key, area) in [
            (&state, "perms.env", Area::Env),
            (&theme_off, "perms.theme", Area::Theme),
        ] {
            let error = agent(from, key, json!(true)).expect_err("widen");
            assert_eq!(error.code, "not_allowed");
            assert_eq!(error.area, Some(area));
        }
        let (narrowed, effect) = agent(&state, "perms.net", json!(false)).expect("narrow");
        assert_eq!(effect, Effect::Perms);
        assert!(!narrowed.perms.allows(Area::Net));
        assert_eq!(
            agent(&narrowed, "net.offline", json!(true))
                .expect_err("now refused")
                .area,
            Some(Area::Net)
        );
        assert!(agent(&narrowed, "perms.net", json!(true)).is_err());
        assert!(agent(&state, "perms.net", json!(true)).is_ok());
        let (widened, _) = person(&theme_off, "perms.theme", json!(true)).expect("person");
        assert!(widened.perms.allows(Area::Theme));
        assert!(agent(&widened, "theme.token.--primary", json!("330 80% 60%")).is_ok());
        assert!(set_perm(&state, Area::Chat, true, Origin::Agent).is_err());
    }

    #[test]
    fn the_sandbox_is_refused_outside_dev_builds() {
        let state = State::default();
        let error = set(
            &state,
            "checkout.sandbox",
            &json!(true),
            Origin::Person,
            PROD,
        )
        .expect_err("prod");
        assert_eq!(error.code, "unavailable");
        assert!(
            set(
                &state,
                "checkout.sandbox",
                &json!(false),
                Origin::Person,
                PROD
            )
            .is_ok()
        );
        let (next, effect) = person(&state, "checkout.sandbox", json!(true)).expect("dev");
        assert!(next.checkout.sandbox);
        assert_eq!(
            effect,
            Effect::Config {
                key: "checkout.sandbox".into(),
                raw: Some("true".into())
            }
        );
    }

    #[test]
    fn app_keys_become_config_writes_and_the_source_a_relaunch() {
        let state = State::default();
        let (next, effect) = person(&state, "app.ui.theme", json!("dark")).expect("theme");
        assert_eq!(next.rev, 1);
        assert_eq!(
            effect,
            Effect::Config {
                key: "ui.theme".into(),
                raw: Some("\"dark\"".into())
            }
        );
        let (_, effect) = person(&state, "app.ui.theme", Value::Null).expect("clear");
        assert_eq!(
            effect,
            Effect::Config {
                key: "ui.theme".into(),
                raw: None
            }
        );
        assert_eq!(
            person(&state, "app.feature.x", json!(true))
                .expect_err("not shell")
                .code,
            "unknown_key"
        );
        let (_, effect) = person(&state, "env.source", json!("default")).expect("source");
        assert_eq!(effect, Effect::Source("default".into()));
    }

    #[test]
    fn theme_keys_edit_tokens_presets_and_saved_themes() {
        let state = State::default();
        let (next, effect) =
            person(&state, "theme.token.--primary", json!("330 80% 60%")).expect("token");
        assert_eq!(effect, Effect::Live);
        assert_eq!(next.theme.tokens["--primary"], "330 80% 60%");
        let (next, _) = person(&next, "theme.preset", json!("dark")).expect("preset");
        assert_eq!(next.theme.preset, "dark");
        let (saved, _) = person(&next, "theme.save", json!("pink")).expect("save");
        assert_eq!(saved.theme.preset, "pink");
        assert!(saved.theme.tokens.is_empty());
        assert_eq!(saved.theme.saved["pink"]["--primary"], "330 80% 60%");
        assert!(saved.theme.saved["pink"].len() > 10);
        assert!(person(&saved, "theme.save", json!("dark")).is_err());
        assert!(person(&saved, "theme.save", json!("Bad Name")).is_err());
        let (removed, _) = person(&saved, "theme.remove", json!("pink")).expect("remove");
        assert!(removed.theme.saved.is_empty());
        assert_eq!(removed.theme.preset, "");
        assert!(person(&removed, "theme.preset", json!("pink")).is_err());
        let (cleared, _) = person(&next, "theme.reset", json!(true)).expect("reset");
        assert_eq!(cleared.theme, Theme::default());
        let (whole, _) = person(
            &state,
            "theme.tokens",
            json!({ "--radius": "0.25rem", "--background": "0 0% 100%" }),
        )
        .expect("tokens");
        assert_eq!(whole.theme.tokens.len(), 2);
        let (gone, _) = person(&whole, "theme.token.--radius", Value::Null).expect("remove");
        assert_eq!(gone.theme.tokens.len(), 1);
        for bad in [
            json!({ "--x": "red; }" }),
            json!({ "color": "red" }),
            json!({ "--x": 3 }),
            json!([1]),
        ] {
            assert!(person(&state, "theme.tokens", bad).is_err());
        }
    }

    #[test]
    fn skin_keys_import_choose_and_remove_a_skin() {
        let state = State::default();
        let file = json!({
            "format": "dou-skin", "version": 1, "name": "blackbean",
            "dark": { "background": "265 18% 9%" }
        });
        let (kept, effect) = agent(&state, "theme.skin.import", file.clone()).expect("import");
        assert_eq!(effect, Effect::Live);
        assert_eq!(kept.theme.skin, "blackbean");
        assert_eq!(
            kept.theme.skins["blackbean"].dark["background"],
            "265 18% 9%"
        );
        let (off, _) = person(&kept, "theme.skin", json!("none")).expect("off");
        assert_eq!(off.theme.skin, "");
        assert_eq!(off.theme.skins.len(), 1);
        assert!(person(&off, "theme.skin", json!("other")).is_err());
        let mut changed = file.clone();
        changed["dark"]["background"] = json!("0 0% 0%");
        let (replaced, _) = person(&off, "theme.skin.import", changed).expect("replace");
        assert_eq!(replaced.theme.skins.len(), 1);
        assert_eq!(
            replaced.theme.skins["blackbean"].dark["background"],
            "0 0% 0%"
        );
        let (reset, _) = person(&replaced, "theme.reset", json!(true)).expect("reset");
        assert_eq!(reset.theme.skin, "blackbean");
        let (gone, _) = person(&reset, "theme.skin.remove", json!("blackbean")).expect("remove");
        assert_eq!(gone.theme, Theme::default());
        assert!(person(&gone, "theme.skin.remove", json!("blackbean")).is_err());
        let (off, _) = person(&state, "perms.theme", json!(false)).expect("person");
        assert!(agent(&off, "theme.skin.import", file).is_err());
    }

    #[test]
    fn a_profile_keeps_at_most_twenty_skins() {
        let file = |name: String| {
            json!({
                "format": "dou-skin", "version": 1, "name": name,
                "light": { "brand": "0 0% 0%" }
            })
        };
        let mut state = State::default();
        for index in 0..skin::SAVED_MAX {
            state = person(&state, "theme.skin.import", file(format!("s{index}")))
                .expect("import")
                .0;
        }
        assert!(person(&state, "theme.skin.import", file("more".into())).is_err());
        assert!(person(&state, "theme.skin.import", file("s1".into())).is_ok());
    }

    #[test]
    fn a_saved_state_reads_back_and_missing_fields_take_defaults() {
        let (state, _) = person(&State::default(), "net.offline", json!(true)).expect("set");
        let (state, _) = person(&state, "perms.env", json!(true)).expect("perm");
        let text = serde_json::to_string(&state).expect("json");
        let back: State = serde_json::from_str(&text).expect("parse");
        assert_eq!(back, state);
        let partial: State =
            serde_json::from_str(r#"{ "net": { "offline": true }, "perms": { "chat": true } }"#)
                .expect("partial");
        assert!(partial.net.offline);
        assert_eq!(partial.screen, Screen::default());
        assert!(!partial.perms.allows(Area::Chat));
        assert!(partial.perms.allows(Area::Screen));
        assert!(partial.perms.allows(Area::Theme));
        assert!(!partial.perms.allows(Area::Env));
    }

    #[test]
    fn a_stored_off_stays_off_where_the_default_is_on() {
        let stored: State = serde_json::from_str(
            r#"{ "perms": { "theme": false, "app": false, "checkout": false, "input": false } }"#,
        )
        .expect("stored");
        for area in [Area::Theme, Area::App, Area::Checkout, Area::Input] {
            assert!(area.agent_default(), "{area:?}");
            assert!(!stored.perms.allows(area), "{area:?}");
            assert!(set_perm(&stored, area, true, Origin::Agent).is_err());
        }
    }

    #[test]
    fn insets_come_only_from_a_known_device_with_the_safe_area_on() {
        let phone = Screen::default();
        assert_eq!(insets(&phone), [59, 34]);
        let web = Screen {
            view: View::Web,
            ..phone.clone()
        };
        assert_eq!(insets(&web), [0, 0]);
        let off = Screen {
            safe_area: false,
            ..phone.clone()
        };
        assert_eq!(insets(&off), [0, 0]);
        let (custom, _) = person(
            &State::default(),
            "screen.device",
            json!({ "width": 500, "height": 900 }),
        )
        .expect("custom");
        assert_eq!(custom.screen.device, CUSTOM_DEVICE);
        assert_eq!(insets(&custom.screen), [0, 0]);
    }

    #[test]
    fn the_web_size_takes_one_key_or_two() {
        let state = State::default();
        let (tall, effect) = person(&state, "screen.webHeight", json!(1024)).expect("height");
        assert_eq!(effect, Effect::Screen);
        assert_eq!(tall.screen.web_height, 1024);
        assert!(person(&state, "screen.webHeight", json!(100)).is_err());
        assert!(KEYS.iter().any(|(key, _)| *key == "screen.webHeight"));
        let (both, _) = person(
            &state,
            "screen.webSize",
            json!({ "width": 768, "height": 1024 }),
        )
        .expect("size");
        assert_eq!((both.screen.web_width, both.screen.web_height), (768, 1024));
        assert_eq!(both.rev, 1);
        for bad in [
            json!({ "width": 768 }),
            json!({ "width": 10, "height": 1024 }),
            json!([768, 1024]),
        ] {
            assert_eq!(
                person(&state, "screen.webSize", bad).expect_err("bad").code,
                "bad_value"
            );
        }
    }

    #[test]
    fn chat_stays_off_for_everyone_until_it_has_a_method() {
        let state = State::default();
        for origin in [Origin::Person, Origin::Agent] {
            let error = set_perm(&state, Area::Chat, true, origin).expect_err("chat");
            assert_eq!(error.code, "unavailable");
            assert_eq!(error.area, Some(Area::Chat));
        }
        assert!(set_perm(&state, Area::Chat, false, Origin::Person).is_ok());
        let mut stored = Perms::default();
        stored.0.insert(Area::Chat, true);
        assert!(!stored.allows(Area::Chat));
    }

    #[test]
    fn a_batch_applies_every_key_or_none_with_one_reload() {
        let state = State::default();
        let batch = json!([
            { "key": "app.ui.theme", "value": null },
            { "key": "app.ui.language", "value": null },
            { "key": "net.offline", "value": true },
        ]);
        let (next, entries, effects) =
            set_many(&state, BATCH_KEY, &batch, Origin::Person, DEV).expect("batch");
        assert_eq!(next.rev, 1);
        assert!(next.net.offline);
        assert_eq!(entries.len(), 3);
        let planned = plan(effects);
        assert!(planned.reload);
        assert!(!planned.live);
        assert_eq!(planned.configs.len(), 2);

        let refused = json!([
            { "key": "net.offline", "value": true },
            { "key": "theme.preset", "value": "dark" },
        ]);
        let theme_off = set_perm(&state, Area::Theme, false, Origin::Person).expect("off");
        assert_eq!(
            set_many(&theme_off, BATCH_KEY, &refused, Origin::Agent, DEV)
                .expect_err("theme is off")
                .area,
            Some(Area::Theme)
        );
        for bad in [
            json!([]),
            json!({ "key": "net.offline" }),
            json!([{ "key": "batch", "value": [] }]),
            json!([{ "value": 1 }]),
        ] {
            assert!(set_many(&state, BATCH_KEY, &bad, Origin::Person, DEV).is_err());
        }
        let (_, single, effects) =
            set_many(&state, "net.latencyMs", &json!(150), Origin::Person, DEV).expect("one");
        assert_eq!(single, vec![("net.latencyMs".to_string(), json!(150))]);
        assert_eq!(
            plan(effects),
            Plan {
                live: true,
                ..Plan::default()
            }
        );
    }
}
