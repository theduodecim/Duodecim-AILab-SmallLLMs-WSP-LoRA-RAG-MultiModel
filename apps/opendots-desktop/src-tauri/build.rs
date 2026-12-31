fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "inspect_setup",
        "choose_installation",
        "choose_bundled",
        "choose_node",
        "use_automatic_node",
        "save_setup",
        "start_server",
        "stop_server",
        "server_status",
        "launch_status",
        "retry_server",
        "show_settings",
        "model_profiles",
        "save_model_profile",
        "delete_model_profile",
        "probe_model_profile",
        "apply_model_profile",
        "launch_preferences",
        "save_launch_preferences",
        "desktop_preferences",
        "save_desktop_preferences",
        "set_desktop_autostart",
        "open_desktop_logs",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build OpenDots Desktop");
}
