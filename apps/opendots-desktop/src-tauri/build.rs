fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "inspect_setup",
        "choose_installation",
        "choose_node",
        "use_automatic_node",
        "save_setup",
        "start_server",
        "stop_server",
        "server_status",
        "launch_status",
        "retry_server",
        "show_settings",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build OpenDots Desktop");
}
