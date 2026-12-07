fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "bridge_request",
        "log_event",
        "back_pressed",
        "sub_bridge_request",
        "sub_close_request",
        "agent_state",
        "agent_pair_start",
        "agent_language",
        "agent_set_language",
        "agent_pair_cancel",
        "agent_logout_available",
        "agent_activity",
        "agent_open_main",
        "agent_clouds",
        "agent_sites",
        "agent_switch_cloud",
        "agent_switch_site",
        "agent_open_message",
        "agent_open_approve_page",
        "agent_settings_get",
        "agent_settings_set",
        "agent_rooms",
        "agent_unread",
        "agent_send",
        "agent_ask_start",
        "agent_ask_state",
        "agent_ask_cancel",
        "agent_ask_list",
        "agent_ask_get",
        "agent_ask_update",
        "agent_ask_delete",
        "agent_activity_delete",
        "agent_logout",
        "agent_connectors",
        "agent_connect",
        "agent_disconnect",
        "start_state",
        "start_retry",
        "studio_get",
        "studio_set",
        "studio_events",
        "studio_push",
        "studio_perms_set",
    ]);
    let mut attributes = tauri_build::Attributes::new().app_manifest(manifest);
    if embeds_manifest_in_every_exe() {
        attributes = attributes
            .windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest());
        let file =
            std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").expect("manifest dir"))
                .join("windows-app-manifest.xml");
        println!("cargo:rerun-if-changed=windows-app-manifest.xml");
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", file.display());
    }
    tauri_build::try_build(attributes).expect("the Tauri build failed");
}

fn embeds_manifest_in_every_exe() -> bool {
    std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
}
