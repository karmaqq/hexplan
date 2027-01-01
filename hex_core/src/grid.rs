use std::collections::HashMap;
use std::sync::LazyLock;

use serde::Serialize;

use crate::data::{Axial, RoomDef, data};

pub struct Door {
    pub a: u64,
    pub b: u64,
    pub kind: char,
    pub flag: Option<String>,
}

#[derive(Serialize)]
pub struct WorldLayout {
    rooms: Vec<RoomDef>,
    coords: Vec<Axial>,
    neighbors: Vec<Vec<Option<u64>>>,
    edges: Vec<Vec<&'static str>>,
}

fn parse_door(token: &str) -> Door {
    let (a, rest) = token.split_once('-').expect("kapı satırında '-' eksik");
    let split = rest.find(|c: char| !c.is_ascii_digit()).expect("kapı satırında tür eksik");
    let (b, tail) = rest.split_at(split);
    let mut chars = tail.chars();
    let kind = chars.next().expect("kapı satırında tür eksik");
    Door {
        a: a.parse().expect("kapı oda numarası geçersiz"),
        b: b.parse().expect("kapı oda numarası geçersiz"),
        kind,
        flag: chars.as_str().strip_prefix(':').map(str::to_owned),
    }
}

static DOORS: LazyLock<Vec<Door>> = LazyLock::new(|| data().doors.split_whitespace().map(parse_door).collect());

pub fn doors() -> &'static [Door] {
    &DOORS
}

pub fn exit_room(door: &Door, id: u64) -> Option<u64> {
    if door.a == id {
        Some(door.b)
    } else if door.b == id && door.kind != 'T' {
        Some(door.a)
    } else {
        None
    }
}

pub fn exits_for(id: u64) -> impl Iterator<Item = (u64, Option<&'static str>)> {
    let exits = move |laser: bool| {
        doors()
            .iter()
            .filter(move |door| (door.kind == 'L') == laser)
            .filter_map(move |door| exit_room(door, id).map(|room| (room, door.flag.as_deref())))
    };
    exits(false).chain(exits(true))
}

pub fn reachable(from: u64, flags: &[String]) -> Vec<u64> {
    let mut seen = vec![from];
    let mut i = 0;
    while i < seen.len() {
        let id = seen[i];
        for door in doors() {
            if let Some(flag) = door.flag.as_deref() {
                let key = if flag == "ekip" { "exposed" } else { flag };
                if !flags.iter().any(|f| f == key) {
                    continue;
                }
            }
            if let Some(room) = exit_room(door, id)
                && !seen.contains(&room)
            {
                seen.push(room);
            }
        }
        i += 1;
    }
    seen
}

fn edge_mode(kind: char) -> &'static str {
    match kind {
        'A' | 'K' => "two-way",
        'P' => "panel",
        'L' => "laser",
        'S' => "drift",
        'T' => "one-way",
        _ => "closed",
    }
}

fn clockwise_coords(dirs: &[Axial]) -> Vec<Axial> {
    let mut result = vec![Axial { q: 0, r: 0 }];
    for ring in 1..=3usize {
        let mut cell = Axial { q: ring as i64, r: -(ring as i64) };
        let mut cells = Vec::with_capacity(ring * 6);
        for side in 0..6 {
            let dir = dirs[(2 + side) % 6];
            for _ in 0..ring {
                cells.push(cell);
                cell.q += dir.q;
                cell.r += dir.r;
            }
        }
        cells.rotate_left(ring);
        result.extend(cells);
    }
    result
}

pub fn world_layout() -> WorldLayout {
    let data = data();
    let coords = clockwise_coords(&data.dirs);
    let index: HashMap<(i64, i64), u64> = coords.iter().zip(0..).map(|(c, id)| ((c.q, c.r), id)).collect();
    let neighbors: Vec<Vec<Option<u64>>> = coords
        .iter()
        .map(|c| data.dirs.iter().map(|d| index.get(&(c.q + d.q, c.r + d.r)).copied()).collect())
        .collect();
    let mut edges: Vec<Vec<&'static str>> = neighbors.iter().map(|list| vec!["closed"; list.len()]).collect();
    for door in doors() {
        let (a, b) = (door.a as usize, door.b as usize);
        if let Some(side) = neighbors[a].iter().position(|n| *n == Some(door.b)) {
            let mode = edge_mode(door.kind);
            edges[a][side] = mode;
            edges[b][(side + 3) % 6] = mode;
        }
    }
    WorldLayout { rooms: data.rooms.clone(), coords, neighbors, edges }
}
