use std::sync::LazyLock;

use super::state::{StudioError, Theme, Tokens};

pub const BUILT_IN: &[&str] = &["light", "dark"];
pub const NAME_MAX: usize = 64;
pub const VALUE_MAX: usize = 200;
const FUNCTIONS: &[&str] = &[
    "hsl", "hsla", "rgb", "rgba", "var", "calc", "min", "max", "clamp", "oklch", "oklab",
];

const BASE_LIGHT: &str = include_str!("../../../../../libs/design-system/tokens/src/light.css");
const BASE_DARK: &str = include_str!("../../../../../libs/design-system/tokens/src/dark.css");
const MOBILE_LIGHT: &str =
    include_str!("../../../../../libs/design-system/tokens/mobile/src/light.css");
const MOBILE_DARK: &str =
    include_str!("../../../../../libs/design-system/tokens/mobile/src/dark.css");

static LIGHT: LazyLock<Tokens> =
    LazyLock::new(|| layered(&[(BASE_LIGHT, ":root"), (MOBILE_LIGHT, ":root")]));
static DARK: LazyLock<Tokens> =
    LazyLock::new(|| layered(&[(BASE_DARK, ".dark"), (MOBILE_DARK, ".dark")]));

pub fn name_ok(name: &str) -> bool {
    name.len() > 2
        && name.len() <= NAME_MAX
        && name.starts_with("--")
        && name[2..]
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn functions_ok(value: &str) -> bool {
    let mut word = String::new();
    for c in value.chars() {
        if c.is_ascii_alphanumeric() || c == '-' {
            word.push(c.to_ascii_lowercase());
        } else {
            if c == '(' && !FUNCTIONS.contains(&word.as_str()) {
                return false;
            }
            word.clear();
        }
    }
    true
}

pub fn value_ok(value: &str) -> bool {
    let value = value.trim();
    !value.is_empty()
        && value.len() <= VALUE_MAX
        && value.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(
                    c,
                    ' ' | '#' | '%' | '.' | ',' | '(' | ')' | '-' | '+' | '*' | '_'
                )
                || c == '/'
        })
        && !value.contains("/*")
        && functions_ok(value)
}

pub fn check(name: &str, value: &str) -> Result<(String, String), StudioError> {
    if !name_ok(name) {
        return Err(StudioError::bad_value(
            &format!("theme.token.{name}"),
            "a custom property name like --primary",
        ));
    }
    if !value_ok(value) {
        return Err(StudioError::bad_value(
            &format!("theme.token.{name}"),
            "a plain CSS value (no ; { } < > quotes or url())",
        ));
    }
    Ok((name.to_string(), value.trim().to_string()))
}

fn strip_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let mut rest = css;
    while let Some(start) = rest.find("/*") {
        out.push_str(&rest[..start]);
        rest = match rest[start + 2..].find("*/") {
            Some(end) => &rest[start + 2 + end + 2..],
            None => "",
        };
    }
    out.push_str(rest);
    out
}

pub fn parse_block(css: &str, selector: &str) -> Tokens {
    let css = strip_comments(css);
    let mut tokens = Tokens::new();
    let mut rest = css.as_str();
    while let Some(open) = rest.find('{') {
        let head = rest[..open].trim();
        let Some(close) = rest[open..].find('}') else {
            break;
        };
        let body = &rest[open + 1..open + close];
        if head.rsplit(['}', ';']).next().map(str::trim) == Some(selector) {
            for declaration in body.split(';') {
                if let Some((name, value)) = declaration.split_once(':') {
                    let (name, value) = (name.trim(), value.trim());
                    if name_ok(name) && value_ok(value) {
                        tokens.insert(name.to_string(), value.to_string());
                    }
                }
            }
        }
        rest = &rest[open + close + 1..];
    }
    tokens
}

fn layered(layers: &[(&str, &str)]) -> Tokens {
    let mut tokens = Tokens::new();
    for (css, selector) in layers {
        tokens.extend(parse_block(css, selector));
    }
    tokens
}

pub fn preset(theme: &Theme, name: &str) -> Tokens {
    match name {
        "light" => LIGHT.clone(),
        "dark" => DARK.clone(),
        "" => Tokens::new(),
        saved => theme.saved.get(saved).cloned().unwrap_or_default(),
    }
}

pub fn effective(theme: &Theme) -> Tokens {
    let mut tokens = preset(theme, &theme.preset);
    tokens.extend(theme.tokens.clone());
    tokens
}

pub fn css(tokens: &Tokens) -> String {
    let body: String = tokens
        .iter()
        .filter(|(name, value)| name_ok(name) && value_ok(value))
        .map(|(name, value)| format!("{name}:{};", value.trim()))
        .collect();
    if body.is_empty() {
        String::new()
    } else {
        format!(":root:root{{{body}}}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tokens(pairs: &[(&str, &str)]) -> Tokens {
        pairs
            .iter()
            .map(|(n, v)| (n.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn tokens_become_one_root_rule() {
        assert_eq!(
            css(&tokens(&[
                ("--primary", "330 80% 60%"),
                ("--radius", "0.25rem")
            ])),
            ":root:root{--primary:330 80% 60%;--radius:0.25rem;}"
        );
        assert_eq!(css(&Tokens::new()), "");
    }

    #[test]
    fn names_must_be_lower_case_custom_properties() {
        for good in ["--primary", "--main-accent", "--a1"] {
            assert!(name_ok(good), "{good}");
        }
        for bad in [
            "primary",
            "--",
            "--Primary",
            "--a;b",
            "--a b",
            "--a}",
            "-x",
            &format!("--{}", "a".repeat(NAME_MAX)),
        ] {
            assert!(!name_ok(bad), "{bad}");
        }
    }

    #[test]
    fn values_cannot_break_out_of_the_rule_or_load_anything() {
        for good in [
            "330 80% 60%",
            "#ff00aa",
            "0.75rem",
            "hsl(330 80% 60% / 0.5)",
            "calc(1rem + 2px)",
            "var(--primary)",
        ] {
            assert!(value_ok(good), "{good}");
        }
        for bad in [
            "red; } body { display:none",
            "red}",
            "{",
            "<script>",
            "url(https://x.test/a.png)",
            "URL(x)",
            "expression(alert(1))",
            "image-set(x)",
            "\"quoted\"",
            "'q'",
            "a\\62 c",
            "red /* x */",
            "@import x",
            "red !important",
            "line\nbreak",
            "",
            "  ",
        ] {
            assert!(!value_ok(bad), "{bad:?}");
        }
        assert!(check("--x", "url(a)").is_err());
        assert!(check("x", "red").is_err());
        assert_eq!(
            check("--x", " red ").expect("ok"),
            ("--x".to_string(), "red".to_string())
        );
    }

    #[test]
    fn a_hostile_token_map_never_reaches_the_stylesheet() {
        let sheet = css(&tokens(&[
            ("--ok", "1px"),
            ("--bad", "red;}*{display:none"),
            ("--x</style>", "1px"),
        ]));
        assert_eq!(sheet, ":root:root{--ok:1px;}");
    }

    #[test]
    fn the_presets_come_from_the_design_tokens() {
        let light = preset(&Theme::default(), "light");
        let dark = preset(&Theme::default(), "dark");
        assert!(light.len() > 40, "{}", light.len());
        assert!(dark.len() > 40, "{}", dark.len());
        assert_eq!(light["--app-width"], "600px");
        assert_ne!(light["--background"], dark["--background"]);
        assert!(light.iter().all(|(n, v)| name_ok(n) && value_ok(v)));
    }

    #[test]
    fn a_block_is_read_only_for_its_selector() {
        let css = ":root { --a: 1px; /* note */ --b: 2px; } :root[data-x] { --a: 9px; } .dark { --a: 3px; }";
        assert_eq!(
            parse_block(css, ":root"),
            tokens(&[("--a", "1px"), ("--b", "2px")])
        );
        assert_eq!(parse_block(css, ".dark"), tokens(&[("--a", "3px")]));
    }

    #[test]
    fn tokens_override_the_preset() {
        let theme = Theme {
            preset: "light".into(),
            tokens: tokens(&[("--background", "330 80% 60%")]),
            ..Theme::default()
        };
        let all = effective(&theme);
        assert_eq!(all["--background"], "330 80% 60%");
        assert_eq!(all["--app-width"], "600px");
    }
}
