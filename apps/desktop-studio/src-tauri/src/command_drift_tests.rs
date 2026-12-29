const BUILD: &str = include_str!("../build.rs");
const LIB: &str = include_str!("lib.rs");
const STUDIO_CAPABILITY: &str = include_str!("../capabilities/studio.json");
const START_CAPABILITY: &str = include_str!("../capabilities/start.json");
const STUDIO: &str = include_str!("studio/mod.rs");
const BRIDGE: &str = include_str!("bridge.rs");

fn quoted(text: &str) -> Vec<String> {
    text.split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_string)
        .collect()
}

fn built_commands() -> Vec<String> {
    let list = BUILD
        .split(".commands(&[")
        .nth(1)
        .and_then(|rest| rest.split("])").next())
        .expect("the command list in build.rs");
    quoted(list)
}

fn handler_commands() -> Vec<String> {
    let list = LIB
        .split("generate_handler![")
        .nth(1)
        .and_then(|rest| rest.split(']').next())
        .expect("generate_handler in lib.rs");
    list.split(',')
        .map(|path| {
            path.trim()
                .rsplit("::")
                .next()
                .unwrap_or_default()
                .to_string()
        })
        .filter(|name| !name.is_empty())
        .collect()
}

fn granted_to_studio() -> Vec<String> {
    granted_in(STUDIO_CAPABILITY)
}

fn granted_in(capability: &str) -> Vec<String> {
    let permissions = capability
        .split("\"permissions\"")
        .nth(1)
        .expect("permissions in the capability");
    quoted(permissions)
        .into_iter()
        .filter_map(|p| p.strip_prefix("allow-").map(|c| c.replace('-', "_")))
        .collect()
}

fn sorted(mut names: Vec<String>) -> Vec<String> {
    names.sort_unstable();
    names
}

#[test]
fn every_command_the_app_serves_is_declared_in_the_build_manifest() {
    assert_eq!(sorted(handler_commands()), sorted(built_commands()));
}

#[test]
fn every_agent_and_studio_command_is_granted_to_the_studio_webview() {
    let studio: Vec<String> = built_commands()
        .into_iter()
        .filter(|name| name.starts_with("agent_") || name.starts_with("studio_"))
        .collect();
    for state in [
        "studio_get",
        "studio_set",
        "studio_events",
        "studio_push",
        "studio_notification_settings",
        "studio_perms_set",
    ] {
        assert!(
            studio.iter().any(|name| name == state),
            "{state} is not built"
        );
    }
    assert_eq!(sorted(granted_to_studio()), sorted(studio));
    assert!(STUDIO_CAPABILITY.contains("\"webviews\": [\"studio\"]"));
    assert!(!STUDIO_CAPABILITY.contains("\"windows\""));
    assert!(!STUDIO_CAPABILITY.contains("remote"));
    assert!(!START_CAPABILITY.contains("studio"));
}

#[test]
fn the_studio_webview_cannot_reach_the_bridge() {
    assert!(
        !granted_to_studio()
            .iter()
            .any(|name| name == "bridge_request" || name.starts_with("start_"))
    );
}

#[test]
fn opening_the_notification_settings_is_not_served_to_agents() {
    for served in [
        include_str!("shell_sock.rs"),
        include_str!("shell_host.rs"),
        STUDIO,
        include_str!("bridge.rs"),
    ] {
        assert!(!served.contains("notification_settings"));
        assert!(!served.contains("settings_url"));
    }
}

#[test]
fn the_studio_view_and_the_test_push_event_carry_the_notification_setting() {
    let view = STUDIO
        .split("pub fn view(host: &ProfileHost)")
        .nth(1)
        .and_then(|rest| rest.split("\n}").next())
        .expect("view in studio/mod.rs");
    assert!(view.contains("\"osNotifications\": crate::os_notifications::current().name()"));
    let push = STUDIO
        .split("pub fn push(host: &ProfileHost")
        .nth(1)
        .and_then(|rest| rest.split("\n}").next())
        .expect("push in studio/mod.rs");
    assert_eq!(push.matches("delivery.noted(").count(), 2);
}

#[test]
fn the_ask_commands_are_gone() {
    for name in handler_commands() {
        assert!(
            !name.starts_with("agent_ask_")
                && !matches!(
                    name.as_str(),
                    "agent_send" | "agent_unread" | "agent_open_message" | "agent_open_main"
                ),
            "{name} is still served"
        );
    }
}

#[test]
fn the_start_page_commands_are_granted_to_the_dou_webview_and_nothing_else() {
    let start: Vec<String> = built_commands()
        .into_iter()
        .filter(|name| name.starts_with("start_"))
        .collect();
    assert_eq!(start.len(), 2);
    assert_eq!(sorted(granted_in(START_CAPABILITY)), sorted(start));
    assert!(START_CAPABILITY.contains("\"webviews\": [\"main:*\"]"));
    let main = crate::profile_host::ViewAddress::main(
        crate::profile_host::ProfileId::parse("prod-2").expect("id"),
    );
    let pattern = glob::Pattern::new("main:*").expect("pattern");
    assert!(pattern.matches(&main.label()));
    assert!(!pattern.matches(crate::window::STUDIO));
    assert!(!pattern.matches("subview-sub-1:prod-2"));
    assert!(!START_CAPABILITY.contains("\"windows\""));
    assert!(!START_CAPABILITY.contains("remote"));
}

#[test]
fn the_web_bridge_is_granted_to_the_dou_webview_only() {
    let start = BRIDGE
        .find("CapabilityBuilder::new(format!(\"web-bridge-{}\", host.id))")
        .expect("bridge.rs builds the web-bridge capability");
    let end = start + BRIDGE[start..].find(';').expect("the capability ends");
    let capability = &BRIDGE[start..end];
    assert!(capability.contains(".webview(host.main_label())"));
    assert!(!capability.contains(".window("));
    for permission in [
        "allow-bridge-request",
        "allow-log-event",
        "allow-back-pressed",
        "allow-pane-pointer",
        "allow-page-reply",
    ] {
        assert!(
            capability.contains(permission),
            "{permission} is not granted"
        );
    }
}

#[test]
fn page_reply_is_granted_only_to_the_dou_webview_at_its_web_origin() {
    assert!(built_commands().iter().any(|name| name == "page_reply"));
    assert!(!granted_to_studio().iter().any(|name| name == "page_reply"));
    assert!(
        !granted_in(START_CAPABILITY)
            .iter()
            .any(|name| name == "page_reply")
    );
    let granted: Vec<&str> = BRIDGE.matches("allow-page-reply").collect();
    assert_eq!(granted.len(), 1);
    let start = BRIDGE
        .find("CapabilityBuilder::new(format!(\"web-bridge-{}\", host.id))")
        .expect("bridge.rs builds the web-bridge capability");
    let end = start + BRIDGE[start..].find(';').expect("the capability ends");
    let capability = &BRIDGE[start..end];
    assert!(capability.contains("allow-page-reply"));
    assert!(capability.contains(".remote(format!(\"{origin}/*\"))"));
    assert!(capability.contains(".webview(host.main_label())"));
    let main = crate::profile_host::ViewAddress::main(
        crate::profile_host::ProfileId::parse("prod-2").expect("id"),
    );
    assert_eq!(main.label(), "main:prod-2");
}
