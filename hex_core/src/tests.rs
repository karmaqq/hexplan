use serde_json::json;

use crate::data::data;
use crate::grid::{doors, exits_for, reachable, world_layout};
use crate::route::{Quarantine, goal, next_room, passable};
use crate::state::*;
use crate::{bootstrap, route};

const IDLE: Quarantine = Quarantine { active: false, armed: false };

fn bag(items: [&str; 2]) -> Vec<Option<String>> {
    items.iter().map(|item| Some((*item).to_owned())).collect()
}

fn request(action: &str, slots: Vec<Option<String>>) -> InventoryRequest {
    InventoryRequest {
        action: action.to_owned(),
        state: InventoryState {
            slots,
            chest: vec![None; data().chest_size],
            counts: Counts { wood: 0, nails: 0, rope: 0 },
            selected: 0,
            crafted: false,
            has_uv: false,
            headset_taken: false,
            has_boots: false,
            open_locks: Vec::new(),
            lamp_out: false,
        },
        item: None,
        from: None,
        to: None,
        key: None,
        room: None,
    }
}

fn run(req: &InventoryRequest) -> InventoryResult {
    inventory_action(req.clone())
}

fn same(a: &InventoryState, b: &InventoryState) -> bool {
    serde_json::to_value(a).unwrap() == serde_json::to_value(b).unwrap()
}

fn open(s: &mut State, flags: &[&str]) {
    s.open_locks.extend(flags.iter().map(|f| (*f).to_owned()));
}

#[test]
fn dunya_grafigi_37_odayi_ve_yonlu_kacis_kapisini_korur() {
    let layout = serde_json::to_value(world_layout()).unwrap();
    assert_eq!(layout["coords"].as_array().unwrap().len(), 37);
    assert_eq!(layout["rooms"].as_array().unwrap().len(), 37);
    assert_eq!(layout["rooms"][19]["label"], "Açık Tavan");
    assert_eq!(layout["neighbors"][0], json!([6, 1, 2, 3, 4, 5]));
    assert_eq!(layout["edges"][0][0], "drift");
    assert_eq!(layout["edges"][0][1], "two-way");
    for door in doors() {
        assert!(layout["neighbors"][door.a as usize].as_array().unwrap().contains(&json!(door.b)));
        assert!(layout["neighbors"][door.b as usize].as_array().unwrap().contains(&json!(door.a)));
    }
    assert!(!reachable(0, &[]).contains(&22));
    assert_eq!(exits_for(20).map(|exit| exit.0).collect::<Vec<_>>(), vec![19]);
    let s = fresh();
    assert_eq!(next_room(&s, IDLE, 0, 8), Some(1));
    assert_eq!(next_room(&s, IDLE, 20, 0), Some(19));
    assert!(next_room(&s, IDLE, 0, 19).is_some());
    assert_eq!(goal(&s, IDLE, 6, false), Some(6));
}

#[test]
fn eski_kayit_surumu_ve_guvenli_esya_kurtarma() {
    let s = load_state(r#"{"version":4,"room":24,"pickups":[{"item":"coreSound","room":26,"x":0,"z":0}]}"#).unwrap();
    assert_eq!(s.version, 5);
    assert_eq!(s.pickups[0].room, 24);
    assert!(s.has_flag("pres") && s.has_flag("golge"));
    assert_eq!(recovery_rooms(&[0, 1, 8, 10, 13, 14, 31], &[], 8), vec![14]);
    assert_eq!(recovery_rooms(&[0, 1, 8, 10, 13, 31], &[], 8), vec![1]);
}

#[test]
fn ortak_sandik_gecersiz_aktarimi_reddeder_ve_takasi_korur() {
    let slot = |zone: &str, i| Some(InventorySlot { zone: zone.to_owned(), i });
    let mut req = request("transfer", bag(["bridge", "rope"]));
    req.state.chest[0] = Some("wood".to_owned());
    req.state.lamp_out = true;
    req.from = slot("bag", 0);
    req.to = slot("chest", 0);
    let blocked = run(&req);
    assert_eq!(blocked.status, "bridge");
    assert!(same(&blocked.state, &req.state));
    req.from = slot("bag", data().bag_size);
    let ignored = run(&req);
    assert_eq!(ignored.status, "ignored");
    assert!(same(&ignored.state, &req.state));
    req.from = slot("bag", 1);
    let applied = run(&req);
    assert_eq!(applied.status, "applied");
    assert_eq!(applied.state.slots[1].as_deref(), Some("wood"));
    assert_eq!(applied.state.chest[0].as_deref(), Some("rope"));
    assert_eq!(applied.state.selected, 1);
    assert!(!applied.state.lamp_out);
}

#[test]
fn kopru_gorevi_incelemeden_uretime_ve_yerlestirmeye_ilerler() {
    let cost = data().bridge_cost.clone();
    let mut req = request("bench", bag(["wood", "rope"]));
    req.state.counts = Counts { wood: cost.wood - 1, nails: cost.nails, rope: cost.rope - 1 };
    req.state.selected = 1;
    let first = run(&req);
    assert_eq!(first.status, "deposited");
    assert_eq!(first.item.as_deref(), Some("rope"));
    assert_eq!(first.state.slots[0].as_deref(), Some("wood"));
    assert_eq!(first.state.counts.rope, cost.rope);
    req.state = first.state;
    let second = run(&req);
    assert_eq!(second.item.as_deref(), Some("wood"));
    assert_eq!(second.state.counts.wood, cost.wood);
    req.state = second.state;
    let crafted = run(&req);
    assert!(crafted.status == "crafted" && crafted.state.crafted);
    req.state = crafted.state;
    assert_eq!(run(&req).status, "ignored");

    let mut s = fresh();
    assert_eq!(goal(&s, IDLE, 0, false), Some(0));
    s.has_uv = true;
    assert_eq!(goal(&s, IDLE, 0, false), Some(1));
    s.visited.push(1);
    assert_eq!(goal(&s, IDLE, 1, false), Some(2));
    s.headset_taken = true;
    assert_eq!(goal(&s, IDLE, 4, false), Some(13));
    s.lessons.push("bridgeSeen".to_owned());
    assert_eq!(goal(&s, IDLE, 13, false), Some(4));
    s.bench_seen = true;
    assert_eq!(goal(&s, IDLE, 4, false), Some(14));
    s.crafted = true;
    s.slots[0] = Some("bridge".to_owned());
    assert_eq!(goal(&s, IDLE, 4, false), Some(13));
    assert_eq!(goal(&s, IDLE, 13, false), Some(29));
    assert_eq!(next_room(&s, IDLE, 13, 29), Some(29));
    assert!(!passable(&s, IDLE, Some("bridge"), 29));
}

#[test]
fn karantina_hedefi_salterden_arsive_gecer_ve_muhur_bir_kez_verilir() {
    let mut req = request("quarantine", bag(["gear", "wood"]));
    req.room = Some(23);
    let wrong = run(&req);
    assert_eq!(wrong.status, "ignored");
    assert!(same(&wrong.state, &req.state));
    req.room = Some(22);
    let completed = run(&req);
    assert_eq!(completed.status, "dropped");
    assert_eq!(completed.state.open_locks, vec!["kasa"]);
    assert_eq!(completed.state.slots, req.state.slots);
    let p = completed.pickup.unwrap();
    assert!(p.item == "seal" && p.room == 22 && p.x == data().seal_site.x && p.z == data().seal_site.z);
    req.state = completed.state;
    let retry = run(&req);
    assert!(retry.status == "ignored" && retry.pickup.is_none());

    let s = fresh();
    let active = Quarantine { active: true, armed: false };
    let armed = Quarantine { active: true, armed: true };
    assert_eq!(goal(&s, active, 9, false), Some(23));
    assert_eq!(next_room(&s, active, 9, 23), Some(23));
    assert_eq!(next_room(&s, active, 23, 22), None);
    assert_eq!(goal(&s, armed, 23, false), Some(22));
    assert_eq!(next_room(&s, armed, 23, 22), Some(22));
}

#[test]
fn muhur_rotasi_gecitleri_sirayla_acar_ve_muhur_bir_kez_tuketilir() {
    let mut s = fresh();
    s.has_uv = true;
    s.headset_taken = true;
    s.visited.push(1);
    open(&mut s, &["bridge", "guc", "kasa"]);
    s.slots[0] = Some("seal".to_owned());
    assert_eq!(goal(&s, IDLE, 22, false), Some(21));
    assert_eq!(next_room(&s, IDLE, 22, 21), Some(21));
    open(&mut s, &["muhur21"]);
    assert_eq!(goal(&s, IDLE, 22, false), Some(21));
    assert_eq!(goal(&s, IDLE, 21, false), Some(8));
    assert_eq!(next_room(&s, IDLE, 21, 8), Some(8));
    open(&mut s, &["kol21"]);
    assert_eq!(goal(&s, IDLE, 8, false), Some(3));
    assert_eq!(goal(&s, IDLE, 3, false), Some(11));
    assert_eq!(next_room(&s, IDLE, 3, 11), Some(11));

    let mut req = request("seal", bag(["seal", "seal"]));
    req.state.open_locks = vec!["muhur3".to_owned(), "muhur10".to_owned()];
    req.key = Some("muhur12".to_owned());
    let third = run(&req);
    assert!(third.status == "applied" && !third.state.open_locks.contains(&"muhur".to_owned()));
    assert_eq!(third.state.slots[0].as_deref(), Some("seal"));
    req.state = third.state;
    req.key = Some("muhur21".to_owned());
    let opened = run(&req);
    assert_eq!(opened.status, "applied");
    assert!(opened.state.open_locks.contains(&"muhur".to_owned()));
    assert!(opened.state.open_locks.contains(&"muhur21".to_owned()));
    assert_eq!(opened.state.slots, vec![None, Some("seal".to_owned())]);
    req.state = opened.state;
    let retry = run(&req);
    assert_eq!(retry.status, "ignored");
    assert!(same(&retry.state, &req.state));
}

#[test]
fn cekirdeklerden_terminale_yariga_ve_kapsule_donus() {
    let mut s = fresh();
    s.has_uv = true;
    s.headset_taken = true;
    s.visited = vec![0, 1, 29];
    open(&mut s, &["bridge", "guc", "kasa", "muhur", "muhur3", "muhur12", "muhur10", "muhur21"]);
    assert_eq!(goal(&s, IDLE, 11, false), Some(26));
    open(&mut s, &["golge"]);
    assert_eq!(goal(&s, IDLE, 26, false), Some(25));
    open(&mut s, &["pres"]);
    assert_eq!(goal(&s, IDLE, 25, false), Some(24));
    s.slots = bag(["coreSound", "gear"]);
    assert_eq!(goal(&s, IDLE, 25, false), Some(29));
    open(&mut s, &["core1"]);
    s.slots[0] = None;
    assert_eq!(goal(&s, IDLE, 29, false), Some(30));
    assert_eq!(next_room(&s, IDLE, 29, 30), Some(30));
    open(&mut s, &["disli"]);
    s.slots[1] = None;
    assert_eq!(goal(&s, IDLE, 29, false), Some(28));
    open(&mut s, &["ray30", "exposed"]);
    assert_eq!(goal(&s, IDLE, 30, false), Some(17));
    assert_eq!(next_room(&s, IDLE, 30, 17), Some(29));
    s.has_boots = true;
    open(&mut s, &["core0", "core2"]);
    assert_eq!(goal(&s, IDLE, 29, false), Some(34));
    assert_eq!(next_room(&s, IDLE, 29, 34), Some(30));
    open(&mut s, &["kol34"]);
    assert_eq!(goal(&s, IDLE, 34, false), Some(0));
    open(&mut s, &["ray1", "ray2"]);
    assert_eq!(goal(&s, IDLE, 34, false), Some(35));
    assert_eq!(next_room(&s, IDLE, 34, 35), Some(35));
    open(&mut s, &["donusYarigiKullanildi"]);
    assert_eq!(goal(&s, IDLE, 0, false), Some(0));
    open(&mut s, &["final"]);
    assert_eq!(goal(&s, IDLE, 0, false), None);
}

#[test]
fn eski_kayit_buyuk_veriyle_yuklenir() {
    let lessons = json!(["Işık Çekirdeği".repeat(1500)]);
    let raw = json!({ "version": 4, "room": 24, "openLocks": ["ray30"], "lessons": lessons });
    let boot = bootstrap(&raw.to_string()).unwrap();
    let save = &boot["migrated"];
    assert_eq!(save["version"], 5);
    assert_eq!(save["room"], 24);
    assert_eq!(save["lessons"], lessons);
    assert_eq!(save["openLocks"], json!(["ray30", "exposed", "pres", "golge"]));
    assert_eq!(save["slots"], json!([null, null]));
    assert_eq!(save["chest"], json!(["nails", null, null, null]));
    assert!(bootstrap("{").unwrap()["migrated"].is_null());
}

#[test]
fn rota_bulunulan_odadan_cikisi_gosterir() {
    let mut save = bootstrap("").unwrap()["initial"].take();
    assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), Some(0));
    save["hasUv"] = json!(true);
    assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), Some(38 + 2));
    save["openLocks"] = json!(["final"]);
    assert_eq!(route(&save.to_string(), 0, false, false, false).unwrap(), None);
}
