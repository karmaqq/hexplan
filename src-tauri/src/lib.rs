#[tauri::command]
fn set_display_mode(window: tauri::WebviewWindow, mode: &str) -> Result<(), String> {
  let fullscreen = match mode {
    "windowed" => false,
    "fullscreen" | "borderless" => true,
    _ => return Err("Geçersiz ekran modu".into()),
  };
  window.set_fullscreen(fullscreen).map_err(|error| error.to_string())
}

#[tauri::command]
fn quit_game(window: tauri::WebviewWindow) -> Result<(), String> {
  window.close().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![set_display_mode, quit_game])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
