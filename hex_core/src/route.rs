use crate::data::{data, is_chest_room, seal_keys};
use crate::grid::{doors, exits_for};
use crate::state::{Counts, Spawn, State};

#[derive(Clone, Copy)]
pub struct Quarantine {
    pub active: bool,
    pub armed: bool,
}

pub fn passable(s: &State, q: Quarantine, flag: Option<&str>, at: u64) -> bool {
    let Some(flag) = flag else { return true };
    if s.has_flag(flag) {
        return true;
    }
    if flag == "ekip" {
        return s.has_flag("exposed") && (s.drift_gate_ready() || at != 6);
    }
    if flag == "kasa" {
        return q.armed;
    }
    data().rules.get(flag).is_some_and(|rule| {
        rule.route
            && (rule.from.is_empty() || rule.from.contains(&at))
            && rule.item.as_deref().is_none_or(|item| s.has_item(item))
    })
}

fn carries_seal(s: &State) -> bool {
    s.has_flag("kasa") && !s.has_flag("muhur") && s.has_item("seal")
}

fn seal_goal(s: &State, from: u64) -> Option<u64> {
    if !carries_seal(s) {
        return None;
    }
    if !s.has_flag("muhur21") {
        return Some(if from == 22 { 21 } else { 22 });
    }
    if !s.has_flag("muhur3") {
        if from == 22 || !s.has_flag("kol21") {
            return Some(if from == 21 { 8 } else { 21 });
        }
        return Some(if from == 3 { 11 } else { 3 });
    }
    if !s.has_flag("muhur12") {
        return Some(if from == 11 { 12 } else { 11 });
    }
    if !s.has_flag("muhur10") {
        return Some(if from == 11 { 10 } else { 11 });
    }
    None
}

fn opens_here(s: &State, from: u64, to: u64) -> bool {
    carries_seal(s)
        && doors()
            .iter()
            .filter(|d| (d.a == from && d.b == to) || (d.a == to && d.b == from))
            .filter_map(|d| d.flag.as_deref())
            .any(|flag| seal_keys().any(|key| key == flag) || (flag == "kol21" && from == 21))
}

fn find_route(s: &State, q: Quarantine, from: u64, target: Option<u64>, through_keeper: bool) -> Option<u64> {
    let mut visited = vec![false; data().rooms.len()];
    *visited.get_mut(from as usize)? = true;
    let mut queue = vec![(from, from)];
    let mut i = 0;
    while i < queue.len() {
        let (id, initial) = queue[i];
        for (room, flag) in exits_for(id) {
            if visited[room as usize] || !passable(s, q, flag, id) {
                continue;
            }
            let blocked = (!through_keeper && room == 20)
                || (room == 6 && !s.drift_solved)
                || (room == 31 && !s.has_boots);
            if blocked && target != Some(room) {
                continue;
            }
            let step = if id == from { room } else { initial };
            if target.is_none() && is_chest_room(room) {
                return Some(room);
            }
            if target == Some(room) {
                return Some(step);
            }
            queue.push((room, step));
            visited[room as usize] = true;
        }
        i += 1;
    }
    None
}

fn chest_near(s: &State, q: Quarantine, from: u64) -> u64 {
    if is_chest_room(from) {
        return from;
    }
    find_route(s, q, from, None, false).or_else(|| find_route(s, q, from, None, true)).unwrap_or(from)
}

pub fn next_room(s: &State, q: Quarantine, from: u64, target: u64) -> Option<u64> {
    if from == target {
        return None;
    }
    if opens_here(s, from, target) {
        return Some(target);
    }
    find_route(s, q, from, Some(target), false).or_else(|| find_route(s, q, from, Some(target), true))
}

fn need_room(s: &State, q: Quarantine, item: &str, at: u64, from: u64) -> u64 {
    if s.stored(item) {
        return chest_near(s, q, from);
    }
    s.pickups
        .iter()
        .find(|p| p.item == item && (p.room == from || next_room(s, q, from, p.room).is_some()))
        .map_or(at, |p| p.room)
}

fn unseen(s: &State, id: u64) -> bool {
    !s.visited.contains(&id)
}

fn missing_for(cost: &Counts, s: &State, item: &str) -> i64 {
    let held = s.slots.iter().filter(|v| v.as_deref() == Some(item)).count() as i64;
    cost.of(item) as i64 - s.counts.of(item) as i64 - held
}

fn bridge_goal(s: &State, q: Quarantine, from: u64, full: bool, can_stash: bool) -> u64 {
    if s.crafted {
        if s.has_item("bridge") {
            return if from == 13 { 29 } else { 13 };
        }
        return if full && can_stash { chest_near(s, q, from) } else { need_room(s, q, "bridge", 4, from) };
    }
    let cost = &data().bridge_cost;
    let useful = |item: &str| s.counts.of(item) < cost.of(item);
    let loaded = ["wood", "rope", "nails"].iter().any(|item| s.has_item(item) && useful(item));
    let pending: Vec<&str> = ["wood", "nails", "rope"].into_iter().filter(|item| missing_for(cost, s, item) > 0).collect();
    let deposited = s.counts.wood + s.counts.rope + s.counts.nails;
    if pending.is_empty() || (from == 4 && loaded && deposited % 2 == 1) {
        return 4;
    }
    if full {
        let both_useful = s.slots.iter().all(|slot| slot.as_deref().is_some_and(useful));
        if loaded && (!can_stash || both_useful) {
            return 4;
        }
        return chest_near(s, q, from);
    }
    let ground: Vec<&Spawn> = s.pickups.iter().filter(|p| pending.contains(&p.item.as_str())).collect();
    if ground.iter().any(|p| p.room == from) {
        return from;
    }
    if is_chest_room(from) && pending.iter().any(|item| s.stored(item)) {
        return from;
    }
    if pending.contains(&"wood") {
        if s.stored("wood") {
            return chest_near(s, q, from);
        }
        if ground.iter().any(|p| p.room == 14) {
            return 14;
        }
        for id in [3, 16, 15] {
            if ground.iter().any(|p| p.room == id && p.item == "wood") {
                return id;
            }
        }
        return need_room(s, q, "wood", 16, from);
    }
    if pending.contains(&"rope") {
        if s.stored("rope") {
            return chest_near(s, q, from);
        }
        return need_room(s, q, "rope", 18, from);
    }
    need_room(s, q, "nails", 10, from)
}

pub fn goal(s: &State, q: Quarantine, from: u64, bag_full: bool) -> Option<u64> {
    if s.has_flag("final") {
        return None;
    }
    if q.active {
        return Some(if q.armed { 22 } else { 23 });
    }
    if from == 6 && !s.drift_solved {
        return Some(6);
    }
    if !s.has_boots && s.has_flag("exposed") {
        return Some(17);
    }
    if !s.has_uv {
        return Some(0);
    }
    if unseen(s, 1) {
        return Some(1);
    }
    if !s.headset_taken {
        return Some(2);
    }
    if !s.crafted && !s.bench_seen && !s.has_flag("bridge") {
        return Some(if s.lessons.iter().any(|l| l == "bridgeSeen") { 4 } else { 13 });
    }
    let full = !s.slots.is_empty() && !s.slots.contains(&None);
    let can_stash = s.chest.contains(&None);
    if !s.has_flag("bridge") {
        return Some(bridge_goal(s, q, from, full, can_stash));
    }
    if !s.has_flag("guc") {
        if s.fuse_in || s.has_item("fuse") {
            return Some(10);
        }
        if unseen(s, 29) {
            return Some(29);
        }
        if full && can_stash {
            return Some(chest_near(s, q, from));
        }
        return Some(need_room(s, q, "fuse", 5, from));
    }
    if !s.has_flag("kasa") {
        return Some(9);
    }
    if let Some(target) = seal_goal(s, from) {
        return Some(target);
    }
    if !s.has_flag("muhur") {
        if s.stored("seal") {
            return Some(chest_near(s, q, from));
        }
        if let Some(p) = s.pickups.iter().find(|p| p.item == "seal") {
            return Some(if full && can_stash { chest_near(s, q, from) } else { p.room });
        }
    }
    let carrying_core = (s.has_item("coreWater") && !s.has_flag("core0"))
        || (s.has_item("coreSound") && !s.has_flag("core1"))
        || (s.has_item("coreLight") && !s.has_flag("core2"));
    if s.has_flag("core0") && s.has_flag("core1") && s.has_flag("core2") {
        if !s.has_flag("kol34") {
            return Some(34);
        }
        let rift_ready = s.has_flag("ray1") && s.has_flag("ray2") && !s.has_flag("donusYarigiKullanildi");
        return Some(if rift_ready && from != 0 { 35 } else { 0 });
    }
    if carrying_core && (from == 29 || full || bag_full || !s.has_item("coreSound")) {
        return Some(29);
    }
    if !s.has_flag("core1") && !s.has_item("coreSound") {
        if full {
            if s.has_item("gear") && !s.has_flag("disli") {
                return Some(if from == 29 { 30 } else { 29 });
            }
            return Some(chest_near(s, q, from));
        }
        if s.stored("coreSound") {
            return Some(chest_near(s, q, from));
        }
        if !s.has_flag("golge") {
            return Some(26);
        }
        if !s.has_flag("pres") {
            return Some(25);
        }
        return Some(need_room(s, q, "coreSound", 24, from));
    }
    if !s.has_flag("disli") {
        if s.has_item("gear") {
            return Some(if from == 29 { 30 } else { 29 });
        }
        return Some(if full { chest_near(s, q, from) } else { need_room(s, q, "gear", 25, from) });
    }
    if carrying_core {
        return Some(29);
    }
    if !s.has_flag("core0") {
        if s.has_item("valve") || (s.has_flag("vana") && !s.has_flag("drain")) {
            return Some(23);
        }
        if full {
            return Some(chest_near(s, q, from));
        }
        if s.has_flag("drain") || s.stored("coreWater") {
            return Some(need_room(s, q, "coreWater", 13, from));
        }
        if !s.has_flag("kol28") {
            return Some(28);
        }
        return Some(need_room(s, q, "valve", 27, from));
    }
    if !s.has_flag("ray1") || !s.has_boots {
        return Some(if s.has_flag("ray30") { 31 } else { 30 });
    }
    if !s.has_flag("ray2") {
        return Some(33);
    }
    Some(if full { chest_near(s, q, from) } else { need_room(s, q, "coreLight", 32, from) })
}
