mod data;
mod grid;
mod route;
mod state;
#[cfg(test)]
mod tests;
#[cfg(target_arch = "wasm32")]
mod wasm;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use data::data;
use grid::{WorldLayout, reachable, world_layout};
use route::{Quarantine, goal, next_room};
use state::{State, fresh, load_state, recovery_rooms};

#[derive(Serialize)]
struct Bootstrap {
    layout: WorldLayout,
    initial: State,
    migrated: Option<State>,
}

#[derive(Deserialize)]
struct RoomQuery {
    from: u64,
    flags: Vec<String>,
    #[serde(default)]
    visited: Vec<u64>,
    death: Option<u64>,
}

pub fn bootstrap(raw: &str) -> Result<Value, String> {
    let migrated = if raw.is_empty() { None } else { load_state(raw).ok() };
    let boot = Bootstrap { layout: world_layout(), initial: fresh(), migrated };
    serde_json::to_value(boot).map_err(|error| error.to_string())
}

pub fn inventory(raw: &str) -> Result<Value, String> {
    let request = serde_json::from_str(raw).map_err(|error| error.to_string())?;
    serde_json::to_value(state::inventory_action(request)).map_err(|error| error.to_string())
}

pub fn rooms(raw: &str) -> Result<Vec<u64>, String> {
    let query: RoomQuery = serde_json::from_str(raw).map_err(|error| error.to_string())?;
    Ok(match query.death {
        Some(death) => recovery_rooms(&query.visited, &query.flags, death),
        None => reachable(query.from, &query.flags),
    })
}

pub fn route(raw: &str, room: u64, active: bool, armed: bool, bag_full: bool) -> Result<Option<u64>, String> {
    let s: State = serde_json::from_str(raw).map_err(|error| error.to_string())?;
    let q = Quarantine { active, armed };
    let stride = data().rooms.len() as u64 + 1;
    Ok(goal(&s, q, room, bag_full).map(|target| target * stride + next_room(&s, q, room, target).map_or(0, |next| next + 1)))
}
