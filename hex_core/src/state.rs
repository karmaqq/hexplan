use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::data::{data, is_chest_room, seal_keys};
use crate::grid::reachable;

type Slot = Option<String>;

#[derive(Clone, Serialize, Deserialize)]
pub struct Spawn {
    pub item: String,
    pub room: u64,
    pub x: f64,
    pub z: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub needs: Option<String>,
}

impl Spawn {
    fn at(item: &str, room: u64, x: f64, z: f64) -> Self {
        Spawn { item: item.to_owned(), room, x, z, y: None, needs: None }
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Counts {
    pub wood: u64,
    pub nails: u64,
    pub rope: u64,
}

impl Counts {
    pub fn of(&self, item: &str) -> u64 {
        match item {
            "wood" => self.wood,
            "rope" => self.rope,
            "nails" => self.nails,
            _ => 0,
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub version: u64,
    pub room: u64,
    pub visited: Vec<u64>,
    pub slots: Vec<Slot>,
    pub selected: i64,
    pub pickups: Vec<Spawn>,
    pub chest: Vec<Slot>,
    pub counts: Counts,
    pub crafted: bool,
    pub headset_taken: bool,
    pub headset_on: bool,
    pub has_boots: bool,
    pub has_uv: bool,
    pub lamp_out: bool,
    pub sound_solved: bool,
    pub listen_solved: bool,
    pub drift_solved: bool,
    pub drift_nodes: Vec<bool>,
    pub listen_step: u64,
    pub listen_done: Vec<bool>,
    pub hatch_open: bool,
    pub digits: Vec<u64>,
    pub code_solved: bool,
    pub open_locks: Vec<String>,
    pub journal_read: bool,
    pub fuse_in: bool,
    pub lessons: Vec<String>,
    pub intro_done: bool,
    pub bench_seen: bool,
}

fn holds(slots: &[Slot], item: &str) -> bool {
    slots.iter().any(|slot| slot.as_deref() == Some(item))
}

impl State {
    pub fn has_flag(&self, flag: &str) -> bool {
        self.open_locks.iter().any(|f| f == flag)
    }

    pub fn has_item(&self, item: &str) -> bool {
        holds(&self.slots, item)
    }

    pub fn stored(&self, item: &str) -> bool {
        holds(&self.chest, item)
    }

    pub fn drift_gate_ready(&self) -> bool {
        self.drift_solved || self.drift_nodes.first() == Some(&true)
    }

    fn has_pickup(&self, item: &str) -> bool {
        self.pickups.iter().any(|p| p.item == item)
    }

    fn lost(&self, item: &str) -> bool {
        !self.has_item(item) && !self.stored(item) && !self.has_pickup(item)
    }

    fn open(&mut self, flag: &str) {
        self.open_locks.push(flag.to_owned());
    }

    fn respawn(&mut self, item: &str) {
        self.pickups.extend(data().spawns.iter().filter(|p| p.item == item).cloned());
    }
}

const DRIFT_NODE_COUNT: usize = 3;
const LISTEN_NODE_COUNT: usize = 3;
const TERMINAL_DIGIT_COUNT: usize = 4;

pub fn fresh() -> State {
    let data = data();
    let mut chest: Vec<Slot> = vec![None; data.chest_size];
    chest[0] = Some("nails".to_owned());
    State {
        version: data.version,
        room: 0,
        visited: vec![0],
        slots: vec![None; data.bag_size],
        selected: 0,
        pickups: data.spawns.iter().filter(|p| p.item != "nails").cloned().collect(),
        chest,
        counts: Counts { wood: 0, nails: 0, rope: 0 },
        crafted: false,
        headset_taken: false,
        headset_on: false,
        has_boots: false,
        has_uv: false,
        lamp_out: false,
        sound_solved: false,
        listen_solved: false,
        drift_solved: false,
        drift_nodes: vec![false; DRIFT_NODE_COUNT],
        listen_step: 0,
        listen_done: vec![false; LISTEN_NODE_COUNT],
        hatch_open: false,
        digits: vec![0; TERMINAL_DIGIT_COUNT],
        code_solved: false,
        open_locks: Vec::new(),
        journal_read: false,
        fuse_in: false,
        lessons: Vec::new(),
        intro_done: false,
        bench_seen: false,
    }
}

pub fn recovery_rooms(visited: &[u64], flags: &[String], death: u64) -> Vec<u64> {
    const EXCLUDED: [u64; 10] = [0, 9, 10, 13, 20, 23, 24, 25, 26, 31];
    let open = reachable(0, flags);
    let safe: Vec<u64> = visited
        .iter()
        .copied()
        .filter(|room| *room != death && !EXCLUDED.contains(room) && open.contains(room))
        .collect();
    let storage: Vec<u64> = safe.iter().copied().filter(|room| is_chest_room(*room)).collect();
    if storage.is_empty() { safe } else { storage }
}

fn field<'a>(save: &'a Value, key: &str) -> Option<&'a Value> {
    save.get(key).filter(|value| !value.is_null())
}

fn overlay(base: State, save: &Value) -> Result<State, serde_json::Error> {
    let mut merged = serde_json::to_value(base)?;
    if let Some(target) = merged.as_object_mut() {
        for (key, value) in target.iter_mut() {
            if key != "version"
                && let Some(saved) = field(save, key)
            {
                *value = saved.clone();
            }
        }
    }
    serde_json::from_value(merged)
}

pub fn load_state(raw: &str) -> Result<State, serde_json::Error> {
    let save = Value::Object(serde_json::from_str(raw)?);
    let current = data().version;
    let version = match field(&save, "version") {
        Some(value) => u64::deserialize(value)?,
        None => return Ok(fresh()),
    };
    if version != current && version != 4 && version != 3 {
        return Ok(fresh());
    }
    let mut s = overlay(fresh(), &save)?;
    if let Some(has_seal) = field(&save, "hasSeal")
        && bool::deserialize(has_seal)?
        && !s.has_flag("kasa")
    {
        s.open("kasa");
    }
    if version == 3 {
        migrate_v3(&mut s);
    }
    if s.has_flag("ray30") && !s.has_flag("exposed") {
        s.open("exposed");
    }
    if field(&save, "listenDone").is_none() {
        s.listen_done = (0..s.listen_done.len()).map(|i| s.listen_solved || (i as u64) < s.listen_step).collect();
    }
    if field(&save, "introDone").is_none() {
        s.intro_done = s.has_uv || s.lessons.iter().any(|l| l == "look");
    }
    if !s.has_boots && !s.has_pickup("boots") {
        s.pickups.push(Spawn::at("boots", 17, 0.0, 0.75));
    }
    if version != current {
        if s.room == 24 && !s.has_flag("pres") {
            s.open("pres");
        }
        if (s.room == 24 || s.room == 25) && !s.has_flag("golge") {
            s.open("golge");
        }
        for p in &mut s.pickups {
            if p.item == "coreSound" && p.room == 26 && p.x == 0.0 && p.z == 0.0 {
                p.room = 24;
            }
        }
    }
    normalize_progress(&mut s);
    fit_storage(&mut s);
    for p in &mut s.pickups {
        let centered = p.x == 0.0 && p.z == 0.0;
        if p.item == "gear" && p.room == 25 && centered {
            p.x = 4.2;
            p.z = 2.4;
        }
        if p.item == "boots" && p.room == 17 && centered {
            p.z = 0.75;
        }
        if p.item == "coreLight" && p.room == 32 && centered {
            p.y = Some(1.26);
        }
    }
    restore_lost(&mut s);
    Ok(s)
}

fn migrate_v3(s: &mut State) {
    let raft = |item: &mut String| {
        if item == "raft" {
            *item = "bridge".to_owned();
        }
    };
    s.slots.iter_mut().flatten().for_each(raft);
    s.chest.iter_mut().flatten().for_each(raft);
    s.pickups.iter_mut().map(|p| &mut p.item).for_each(raft);
    let has_cores = ["core0", "core1", "core2"].iter().all(|core| s.has_flag(core));
    s.open_locks = std::mem::take(&mut s.open_locks)
        .into_iter()
        .filter(|f| f != "kol34" || has_cores)
        .map(|f| if f == "sal" { "bridge".to_owned() } else { f })
        .collect();
}

fn normalize_progress(s: &mut State) {
    let room_count = data().rooms.len() as u64;
    if s.room >= room_count {
        s.room = 0;
    }
    s.visited.retain(|room| *room < room_count);
    s.pickups.retain(|pickup| pickup.room < room_count);
    s.drift_nodes.resize(DRIFT_NODE_COUNT, false);
    s.listen_done.resize(LISTEN_NODE_COUNT, false);
    s.listen_step = s.listen_step.min(LISTEN_NODE_COUNT as u64);
    s.digits.resize(TERMINAL_DIGIT_COUNT, 0);
    for digit in &mut s.digits {
        if *digit > 9 {
            *digit = 0;
        }
    }
    if s.selected < -1 {
        s.selected = 0;
    }
}

fn fit_storage(s: &mut State) {
    let data = data();
    let mut extra: Vec<Slot> = s
        .slots
        .iter()
        .skip(data.bag_size)
        .filter(|slot| slot.as_deref().is_some_and(|item| item != "stone"))
        .cloned()
        .collect();
    s.slots.truncate(data.bag_size);
    if s.chest.len() != data.chest_size {
        let mut old: Vec<Slot> = std::mem::take(&mut s.chest).into_iter().filter(Option::is_some).collect();
        if old.len() > data.chest_size {
            extra.extend(old.split_off(data.chest_size));
        }
        old.resize(data.chest_size, None);
        s.chest = old;
    }
    for (n, item) in extra.into_iter().enumerate() {
        let Some(item) = item else { continue };
        match s.chest.iter_mut().find(|slot| slot.is_none()) {
            Some(free) => *free = Some(item),
            None => s.pickups.push(Spawn::at(&item, 8, -1.6 + n as f64 * 0.8, 2.6)),
        }
    }
    s.slots.resize(data.bag_size, None);
    if s.selected >= data.bag_size as i64 {
        s.selected = 0;
    }
}

fn restore_lost(s: &mut State) {
    let data = data();
    if !s.has_uv && s.lost("uvLamp") {
        s.respawn("uvLamp");
    }
    if !s.fuse_in && !s.has_flag("guc") && s.lost("fuse") {
        s.respawn("fuse");
    }
    for p in &mut s.pickups {
        if p.item == "wood" && p.room == 15 && p.x == 2.0 && p.z == -2.0 {
            p.x = 3.4;
            p.z = -5.0;
        }
    }
    if s.has_flag("kol11") && !s.has_flag("muhur12") {
        s.open("muhur12");
    }
    if seal_keys().all(|key| s.has_flag(key)) && !s.has_flag("muhur") {
        s.open("muhur");
    }
    if s.has_flag("muhur") {
        if !s.has_flag("muhur12") || !s.has_flag("muhur21") {
            s.open_locks.retain(|k| k != "muhur");
        }
        for key in ["muhur3", "muhur10"] {
            if !s.has_flag(key) {
                s.open(key);
            }
        }
    }
    if s.has_flag("kasa") && !s.has_flag("muhur") && s.lost("seal") {
        match s.slots.iter_mut().find(|slot| slot.is_none()) {
            Some(free) => *free = Some("seal".to_owned()),
            None => s.pickups.push(Spawn::at("seal", 22, data.seal_site.x, data.seal_site.z)),
        }
    }
    for (flag, core) in [("core0", "coreWater"), ("core1", "coreSound"), ("core2", "coreLight")] {
        if !s.has_flag(flag) && s.lost(core) {
            s.respawn(core);
        }
    }
    if !s.has_flag("disli") && s.lost("gear") {
        s.respawn("gear");
    }
    if !s.crafted {
        restore_materials(s);
    } else if !s.has_flag("bridge") && s.lost("bridge") {
        let mut bridge = Spawn::at("bridge", 4, -2.4, -1.6);
        bridge.y = Some(1.2);
        s.pickups.push(bridge);
    }
}

fn restore_materials(s: &mut State) {
    let data = data();
    for item in ["wood", "rope"] {
        let held = s.slots.iter().chain(&s.chest).filter(|v| v.as_deref() == Some(item)).count();
        let floor = s.pickups.iter().filter(|p| p.item == item).count();
        let missing = data.bridge_cost.of(item) as i64 - s.counts.of(item) as i64 - held as i64 - floor as i64;
        let (mut sites, occupied): (Vec<_>, Vec<_>) = data
            .spawns
            .iter()
            .filter(|p| p.item == item)
            .partition(|p| !s.pickups.iter().any(|q| q.item == item && q.room == p.room));
        sites.extend(occupied);
        s.pickups.extend(sites.into_iter().take(missing.max(0) as usize).cloned());
    }
    if s.counts.nails == 0 && s.lost("nails") {
        match s.chest.iter_mut().find(|slot| slot.is_none()) {
            Some(free) => *free = Some("nails".to_owned()),
            None => s.respawn("nails"),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InventoryState {
    pub slots: Vec<Slot>,
    pub chest: Vec<Slot>,
    pub counts: Counts,
    pub selected: i64,
    pub crafted: bool,
    pub has_uv: bool,
    pub headset_taken: bool,
    pub has_boots: bool,
    pub open_locks: Vec<String>,
    pub lamp_out: bool,
}

#[derive(Clone, Deserialize)]
pub struct InventorySlot {
    pub zone: String,
    pub i: usize,
}

#[derive(Clone, Deserialize)]
pub struct InventoryRequest {
    pub action: String,
    pub state: InventoryState,
    pub item: Option<String>,
    pub from: Option<InventorySlot>,
    pub to: Option<InventorySlot>,
    pub key: Option<String>,
    pub room: Option<u64>,
}

#[derive(Serialize)]
pub struct InventoryResult {
    pub status: &'static str,
    pub state: InventoryState,
    pub item: Option<String>,
    pub pickup: Option<Spawn>,
    pub scattered: Vec<String>,
}

impl InventoryState {
    fn add(&mut self, item: &str) -> &'static str {
        match item {
            "uvLamp" => self.has_uv = true,
            "headset" => self.headset_taken = true,
            "boots" => self.has_boots = true,
            _ => {
                let Some(i) = self.slots.iter().position(Option::is_none) else { return "full" };
                self.slots[i] = Some(item.to_owned());
                self.selected = i as i64;
            }
        }
        "applied"
    }

    fn consume(&mut self, item: &str) {
        if let Some(slot) = self.slots.iter_mut().find(|slot| slot.as_deref() == Some(item)) {
            *slot = None;
        }
    }

    fn selected_slot(&self) -> Option<usize> {
        usize::try_from(self.selected).ok().filter(|i| *i < self.slots.len())
    }

    fn slot(&mut self, at: &InventorySlot) -> Option<&mut Slot> {
        match at.zone.as_str() {
            "bag" => self.slots.get_mut(at.i),
            "chest" => self.chest.get_mut(at.i),
            _ => None,
        }
    }

    fn transfer(&mut self, from: &InventorySlot, to: &InventorySlot) -> &'static str {
        let (Some(source), Some(target)) = (self.slot(from).cloned(), self.slot(to).cloned()) else {
            return "ignored";
        };
        if source.is_none() {
            return "ignored";
        }
        let bridge = Some("bridge");
        if (to.zone == "chest" && source.as_deref() == bridge) || (from.zone == "chest" && target.as_deref() == bridge) {
            return "bridge";
        }
        if let Some(slot) = self.slot(from) {
            *slot = target;
        }
        if let Some(slot) = self.slot(to) {
            *slot = source;
        }
        if from.zone != to.zone {
            self.lamp_out = false;
            self.selected = if from.zone == "bag" { from.i } else { to.i } as i64;
        }
        "applied"
    }

    fn deposit(&mut self) -> Option<String> {
        let cost = &data().bridge_cost;
        let counts = self.counts.clone();
        let needed = |slot: &Slot| slot.as_deref().is_some_and(|item| counts.of(item) < cost.of(item));
        let i = self
            .selected_slot()
            .filter(|i| needed(&self.slots[*i]))
            .or_else(|| self.slots.iter().position(needed))?;
        let item = self.slots[i].take()?;
        match item.as_str() {
            "wood" => self.counts.wood += 1,
            "nails" => self.counts.nails += 1,
            "rope" => self.counts.rope += 1,
            _ => {}
        }
        Some(item)
    }

    fn has_flag(&self, flag: &str) -> bool {
        self.open_locks.iter().any(|f| f == flag)
    }

    fn commit_seal(&mut self, key: &str) -> &'static str {
        if !seal_keys().any(|k| k == key) || self.has_flag(key) || !holds(&self.slots, "seal") {
            return "ignored";
        }
        self.open_locks.push(key.to_owned());
        if seal_keys().all(|k| self.has_flag(k)) {
            if !self.has_flag("muhur") {
                self.open_locks.push("muhur".to_owned());
            }
            self.consume("seal");
        }
        "applied"
    }

    fn commit_door(&mut self, key: &str, room: u64) -> &'static str {
        let Some(rule) = data().rules.get(key) else { return "ignored" };
        if rule.kind == "seal" || (!rule.from.is_empty() && !rule.from.contains(&room)) {
            return "ignored";
        }
        if self.has_flag(key) {
            return "already";
        }
        if rule.manual.is_some() || rule.needs.as_deref().is_some_and(|flag| !self.has_flag(flag)) {
            return "ignored";
        }
        if let Some(item) = rule.item.as_deref() {
            let owned = match item {
                "uvLamp" => self.has_uv,
                "headset" => self.headset_taken,
                _ => holds(&self.slots, item),
            };
            if !owned {
                return "ignored";
            }
            if !rule.keep {
                self.consume(item);
            }
        }
        self.open_locks.push(key.to_owned());
        "applied"
    }
}

pub fn inventory_action(request: InventoryRequest) -> InventoryResult {
    let data = data();
    let mut s = request.state;
    let mut item = None;
    let mut pickup = None;
    let mut scattered = Vec::new();
    let status = match request.action.as_str() {
        "add" => request.item.as_deref().map_or("ignored", |id| s.add(id)),
        "transfer" => match (&request.from, &request.to) {
            (Some(from), Some(to)) => s.transfer(from, to),
            _ => "ignored",
        },
        "throw" => match s.selected_slot().filter(|i| !s.lamp_out && s.slots[*i].as_deref() != Some("stone")) {
            Some(i) => {
                item = s.slots[i].take();
                if item.is_some() { "thrown" } else { "ignored" }
            }
            None => "ignored",
        },
        "scatter" => {
            scattered = s.slots.iter_mut().filter_map(Option::take).filter(|id| id != "stone").collect();
            "applied"
        }
        "bench" => {
            let cost = &data.bridge_cost;
            if s.crafted {
                "ignored"
            } else if s.counts.wood >= cost.wood && s.counts.nails >= cost.nails && s.counts.rope >= cost.rope {
                s.crafted = true;
                "crafted"
            } else {
                item = s.deposit();
                if item.is_some() { "deposited" } else { "ignored" }
            }
        }
        "seal" => request.key.as_deref().map_or("ignored", |key| s.commit_seal(key)),
        "unlock" => match (request.key.as_deref(), request.room) {
            (Some(key), Some(room)) => s.commit_door(key, room),
            _ => "ignored",
        },
        "quarantine" => {
            if request.room != Some(22) || s.has_flag("kasa") {
                "ignored"
            } else {
                s.open_locks.push("kasa".to_owned());
                if s.add("seal") == "full" {
                    pickup = Some(Spawn::at("seal", 22, data.seal_site.x, data.seal_site.z));
                    "dropped"
                } else {
                    "applied"
                }
            }
        }
        _ => "ignored",
    };
    InventoryResult { status, state: s, item, pickup, scattered }
}
