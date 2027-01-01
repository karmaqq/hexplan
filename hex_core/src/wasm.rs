use serde_json::{Value, json};

fn input<'a>(pointer: *const u8, length: usize) -> &'a str {
    if length == 0 {
        return "";
    }
    let bytes = unsafe { std::slice::from_raw_parts(pointer, length) };
    std::str::from_utf8(bytes).unwrap_or("\u{fffd}")
}

fn output(result: Result<Value, String>) -> u64 {
    let reply = match result {
        Ok(value) => json!({ "ok": value }),
        Err(error) => json!({ "error": error }),
    };
    let bytes = reply.to_string().into_bytes().into_boxed_slice();
    let length = bytes.len() as u64;
    let pointer = Box::into_raw(bytes) as *mut u8 as usize as u64;
    (pointer << 32) | length
}

#[unsafe(no_mangle)]
pub extern "C" fn core_alloc(length: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; length].into_boxed_slice()) as *mut u8
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn core_free(pointer: *mut u8, length: usize) {
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(pointer, length)) });
}

#[unsafe(no_mangle)]
pub extern "C" fn core_bootstrap(raw: *const u8, length: usize) -> u64 {
    output(crate::bootstrap(input(raw, length)))
}

#[unsafe(no_mangle)]
pub extern "C" fn core_inventory(raw: *const u8, length: usize) -> u64 {
    output(crate::inventory(input(raw, length)))
}

#[unsafe(no_mangle)]
pub extern "C" fn core_rooms(raw: *const u8, length: usize) -> u64 {
    output(crate::rooms(input(raw, length)).map(Value::from))
}

#[unsafe(no_mangle)]
pub extern "C" fn core_route(raw: *const u8, length: usize, room: u32, active: u32, armed: u32, bag_full: u32) -> u64 {
    let result = crate::route(input(raw, length), room.into(), active != 0, armed != 0, bag_full != 0);
    output(result.map(Value::from))
}
