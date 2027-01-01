use std::collections::BTreeMap;
use std::sync::LazyLock;

use serde::{Deserialize, Serialize};

use crate::state::{Counts, Spawn};

#[derive(Clone, Serialize, Deserialize)]
pub struct RoomDef {
    pub id: u64,
    pub label: String,
    pub role: String,
    pub note: String,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Axial {
    pub q: i64,
    pub r: i64,
}

#[derive(Deserialize)]
pub struct DoorRule {
    pub kind: String,
    #[serde(default)]
    pub route: bool,
    pub item: Option<String>,
    #[serde(default)]
    pub from: Vec<u64>,
    #[serde(default)]
    pub keep: bool,
    pub needs: Option<String>,
    pub manual: Option<String>,
}

#[derive(Deserialize)]
pub struct SealSite {
    pub x: f64,
    pub z: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Data {
    pub version: u64,
    pub bag_size: usize,
    pub chest_size: usize,
    pub seal_site: SealSite,
    pub bridge_cost: Counts,
    pub dirs: Vec<Axial>,
    pub doors: String,
    pub rooms: Vec<RoomDef>,
    pub spawns: Vec<Spawn>,
    pub rules: BTreeMap<String, DoorRule>,
}

static DATA: LazyLock<Data> =
    LazyLock::new(|| serde_json::from_str(include_str!("../data.json")).expect("hex_core/data.json okunamadı"));

pub fn data() -> &'static Data {
    &DATA
}

pub fn seal_keys() -> impl Iterator<Item = &'static str> {
    data().rules.iter().filter(|(_, rule)| rule.kind == "seal").map(|(key, _)| key.as_str())
}

pub fn chest_rooms() -> impl Iterator<Item = u64> {
    data().rooms.iter().filter(|room| room.role == "chest").map(|room| room.id)
}

pub fn is_chest_room(id: u64) -> bool {
    chest_rooms().any(|room| room == id)
}
