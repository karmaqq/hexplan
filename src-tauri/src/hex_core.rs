use std::ffi::{c_char, c_int, CStr};

unsafe extern "C" {
    fn blood_thread_enter() -> c_int;
    fn blood_thread_leave();
    fn blood_last_trap_code() -> c_int;
    fn blood_last_trap_msg() -> *const c_char;
    fn hex_core_bootstrap(raw_ptr: *const u8, raw_len: usize, out_ptr: *mut u8, out_len: usize) -> u64;
    fn hex_core_route(raw_ptr: *const u8, raw_len: usize, room: u64, active: u32, armed: u32, bag_full: u32) -> i64;
}

struct ThreadGuard;

impl ThreadGuard {
    fn enter() -> Result<Self, String> {
        let code = unsafe { blood_thread_enter() };
        if code != 0 {
            return Err(format!("Blood thread init failed: {code}"));
        }
        Ok(Self)
    }
}

impl Drop for ThreadGuard {
    fn drop(&mut self) {
        unsafe { blood_thread_leave() }
    }
}

fn trap_check() -> Result<(), String> {
    let code = unsafe { blood_last_trap_code() };
    if code != 0 {
        let msg = unsafe { blood_last_trap_msg() };
        let text = if msg.is_null() {
            "unknown trap".to_string()
        } else {
            unsafe { CStr::from_ptr(msg) }.to_string_lossy().into_owned()
        };
        return Err(format!("Blood trap {code}: {text}"));
    }
    Ok(())
}

fn bootstrap(raw: &str) -> Result<serde_json::Value, String> {
    let _guard = ThreadGuard::enter()?;
    let call = |out: &mut [u8]| -> Result<usize, String> {
        let len = unsafe { hex_core_bootstrap(raw.as_ptr(), raw.len(), out.as_mut_ptr(), out.len()) };
        trap_check()?;
        usize::try_from(len).map_err(|e| e.to_string())
    };
    let mut out = vec![0; 16 * 1024];
    let needed = call(&mut out)?;
    if needed == 0 {
        return Err("Blood could not initialize the world".to_owned());
    }
    if needed > out.len() {
        out.try_reserve_exact(needed - out.len()).map_err(|e| e.to_string())?;
        out.resize(needed, 0);
        if call(&mut out)? != needed {
            return Err("Blood changed the response size between calls".to_owned());
        }
    }
    serde_json::from_slice(&out[..needed]).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn core_bootstrap(raw: String) -> Result<serde_json::Value, String> {
    bootstrap(&raw)
}

#[tauri::command]
pub async fn core_route(raw: String, room: u64, active: bool, armed: bool, bag_full: bool) -> Result<Option<u64>, String> {
    route(&raw, room, active, armed, bag_full)
}

fn route(raw: &str, room: u64, active: bool, armed: bool, bag_full: bool) -> Result<Option<u64>, String> {
    let _guard = ThreadGuard::enter()?;
    let next = unsafe {
        hex_core_route(raw.as_ptr(), raw.len(), room, active.into(), armed.into(), bag_full.into())
    };
    trap_check()?;
    match next {
        -1 => Ok(None),
        0..=1405 => Ok(Some(next as u64)),
        _ => Err(format!("Blood returned an invalid route result: {next}")),
    }
}

#[cfg(test)]
mod tests {
    use super::{bootstrap, route};

    #[test]
    fn native_core_loads_legacy_saves_and_large_output() {
        let raw = serde_json::json!({
            "version": 4,
            "room": 24,
            "openLocks": ["ray30"],
            "lessons": ["Işık Çekirdeği".repeat(1500)],
        });
        let boot = bootstrap(&raw.to_string()).unwrap();
        let save = &boot["migrated"];
        assert_eq!(save["version"], 5);
        assert_eq!(save["room"], 24);
        assert_eq!(save["lessons"], raw["lessons"]);
        assert_eq!(save["openLocks"], serde_json::json!(["ray30", "exposed", "pres", "golge"]));
        assert_eq!(save["slots"], serde_json::json!([null, null]));
        assert_eq!(save["chest"], serde_json::json!(["nails", null, null, null]));
    }

    #[test]
    fn native_route_points_out_of_the_current_room() {
        let mut save = bootstrap("").unwrap()["initial"].take();
        assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), Some(0));
        save["hasUv"] = serde_json::json!(true);
        assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), Some(38 + 2));
        save["openLocks"] = serde_json::json!(["final"]);
        assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), None);
    }

    #[test]
    fn native_world_layout_contains_all_rooms() {
        let boot = bootstrap("{").unwrap();
        assert!(boot["migrated"].is_null());
        assert_eq!(boot["initial"]["version"], 5);
        let layout = &boot["layout"];
        assert_eq!(layout["rooms"].as_array().unwrap().len(), 37);
        assert_eq!(layout["rooms"][19]["label"], "Açık Tavan");
        assert_eq!(layout["neighbors"][0], serde_json::json!([6, 1, 2, 3, 4, 5]));
        assert_eq!(layout["edges"][0][0], "drift");
    }
}
