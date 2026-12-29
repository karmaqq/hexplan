#[tauri::command]
fn set_display_mode(window: tauri::WebviewWindow, mode: &str) -> Result<(), String> {
  let set = || -> tauri::Result<()> {
    match mode {
      "fullscreen" => {
        window.set_decorations(true)?;
        window.set_fullscreen(true)
      }
      "borderless" => {
        window.set_fullscreen(false)?;
        window.unmaximize()?;
        window.set_decorations(false)?;
        if let Some(monitor) = window.current_monitor()? {
          window.set_position(*monitor.position())?;
          window.set_size(*monitor.size())?;
        } else {
          window.maximize()?;
        }
        Ok(())
      }
      _ => {
        window.set_fullscreen(false)?;
        window.unmaximize()?;
        window.set_decorations(true)?;
        window.set_size(tauri::LogicalSize::new(800.0, 600.0))?;
        window.center()
      }
    }
  };
  if !matches!(mode, "windowed" | "fullscreen" | "borderless") {
    return Err("Geçersiz ekran modu".into());
  }
  set().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![set_display_mode])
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
