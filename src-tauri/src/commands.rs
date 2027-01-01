#[tauri::command]
pub async fn core_bootstrap(raw: String) -> Result<serde_json::Value, String> {
    hex_core::bootstrap(&raw)
}

#[tauri::command]
pub async fn core_route(raw: String, room: u64, active: bool, armed: bool, bag_full: bool) -> Result<Option<u64>, String> {
    hex_core::route(&raw, room, active, armed, bag_full)
}
