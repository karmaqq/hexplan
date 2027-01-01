fn main() {
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
    tauri_build::AppManifest::new().commands(&["set_display_mode", "center_cursor", "quit_game", "core_bootstrap", "core_route"]),
  )).expect("failed to build Tauri configuration");
}
