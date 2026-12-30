mod hex_core;

#[tauri::command]
fn center_cursor(window: tauri::WebviewWindow) -> Result<(), String> {
  let move_cursor = || -> tauri::Result<()> {
    if window.is_focused()? && !window.is_minimized()? {
      let size = window.inner_size()?;
      window.set_cursor_position(tauri::PhysicalPosition::new(size.width as f64 / 2.0, size.height as f64 / 2.0))?;
    }
    Ok(())
  };
  move_cursor().map_err(|error| error.to_string())
}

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
    .invoke_handler(tauri::generate_handler![
      set_display_mode,
      center_cursor,
      quit_game,
      hex_core::core_bootstrap,
      hex_core::core_route
    ])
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
