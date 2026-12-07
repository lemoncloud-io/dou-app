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
        "agent_activity",
        "agent_open_main",
        "agent_clouds",
        "agent_choose_cloud",
        "agent_open_approve_page",
        "agent_settings_get",
        "agent_settings_set",
        "agent_rooms",
        "agent_unread",
        "agent_send",
        "agent_ask_start",
        "agent_ask_state",
        "agent_ask_cancel",
        "agent_connectors",
        "agent_connect",
        "agent_disconnect",
        "start_state",
        "start_retry",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("the Tauri build failed");
}
