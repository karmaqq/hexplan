import * as THREE from "three";
import { CONFIG } from "../core/world";
import type { Box, RoomPlayerState } from "../rooms/types";
import { orientedTouches } from "../rooms/boxMath";
import { type Prompt } from "../ui/prompt";
import {
  LASER_HEIGHTS,
  PANEL_CLEAR,
  PANEL_HOLD,
  PANEL_REACH,
  PANEL_SLIDE_TIME,
  laserOn,
  laserWarning,
  panelOffset,
} from "../rooms/doorMath";

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                         KAPI SİSTEMİ (oda kenarları)                        */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Her açık kenar için: lento (her açıklıkta) + türüne göre panel ya da lazer.  */
/*  Kapılar kenar grubunun yerel koordinatlarında kurulur: x = teğet,           */
/*  z = normal. Çarpışma kutuları dünya koordinatında tutulur (rot ile).        */
/*  E: panel kapıyı açar. Lazer: açıkken dokunan oyuncu ölür (merkeze döner).   */

const FRAME_W = 0.12;
const PANEL_THICKNESS = 0.16;
const LASER_THICKNESS = 0.06;
const BODY_CONTACT = 0.05;

export type Opening = {
  /** Açıklığın dünya merkezi (duvarın orta noktası) */
  cx: number;
  cz: number;
  /** Y ekseni dönüşü: yerel x = teğet, yerel z = normal */
  rot: number;
  /** Açıklık genişliği (çerçeve dahil) */
  width: number;
  /** Açıklığın üst kenarı (lentonun alt kenarı) */
  top: number;
  /** Kapı parçalarının bağlı olduğu kenar grubu */
  parent: THREE.Object3D;
  /** Lazerin kendi zaman kayması */
  phase: number;
};

type Panel = {
  o: Opening;
  box: Box;
  mesh: THREE.Mesh;
  slide: number;
  progress: number;
  target: 0 | 1;
  hold: number;
};

type Laser = {
  o: Opening;
  zone: Box;
  mat: THREE.MeshStandardMaterial;
};

export class DoorSystem {
  private readonly panels: Panel[] = [];
  private readonly lasers: Laser[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private player: RoomPlayerState | null = null;
  private clock = 0;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code !== "KeyE" || e.repeat || !this.player) return;
    if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
    const best = this.nearestPanel();
    if (!best || best.target === 1) return;
    best.target = 1;
    best.hold = PANEL_HOLD;
    this.player.face?.(best.o.cx, best.o.cz);
    this.player.act("push");
    this.player.mechanical("doorOpen");
  };

  private nearestPanel(): Panel | null {
    if (!this.player) return null;
    const p = this.player.position;
    let best: Panel | null = null;
    let bestDist = PANEL_REACH;
    for (const panel of this.panels) {
      const d = Math.hypot(p.x - panel.o.cx, p.z - panel.o.cz);
      if (d <= bestDist) {
        best = panel;
        bestDist = d;
      }
    }
    return best;
  }

  /** Kapalı kayar kapının yazısı; açılırken gösterilmez */
  prompt(): Prompt | null {
    const panel = this.nearestPanel();
    if (!panel || panel.target === 1) return null;
    return {
      title: "Kapı",
      at: new THREE.Vector3(panel.o.cx, 1.7, panel.o.cz),
      ready: true,
    };
  }

  constructor() {
    window.addEventListener("keydown", this.onKey);
  }

  /** Panel kapı: çarpışma kutusunu döndürür; RoomBuilder listeye ekler. */
  addPanel(o: Opening): Box {
    const inner = o.width - FRAME_W * 2;
    const slide = o.width;
    const geo = new THREE.BoxGeometry(inner, o.top, PANEL_THICKNESS);
    const mat = new THREE.MeshStandardMaterial({
      color: "#b8c6d6",
      roughness: 0.4,
      metalness: 0.45,
      emissive: new THREE.Color("#1d3550"),
      emissiveIntensity: 0.3,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, o.top / 2, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    o.parent.add(mesh);
    this.disposables.push(geo, mat);

    const box: Box = {
      x: o.cx,
      z: o.cz,
      w: inner,
      d: PANEL_THICKNESS,
      y0: 0,
      y1: o.top,
      rot: o.rot,
    };
    this.panels.push({ o, box, mesh, slide, progress: 0, target: 0, hold: 0 });
    return box;
  }

  /** Lazer geçidi: üç ışın, zamanlı açılıp kapanır. Açıklıkta duran ışınla temas öldürür. */
  addLaser(o: Opening): void {
    const inner = o.width - FRAME_W * 2;
    const mat = new THREE.MeshStandardMaterial({
      color: "#ff2d2d",
      emissive: new THREE.Color("#ff2d2d"),
      emissiveIntensity: 0.15,
      transparent: true,
      opacity: 0.9,
    });
    const beamGeo = new THREE.BoxGeometry(inner, 0.03, 0.03);
    this.disposables.push(beamGeo, mat);
    for (const h of LASER_HEIGHTS) {
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.position.set(0, h, 0);
      o.parent.add(beam);
    }
    // Çerçevede iki yayıcı sütun
    const postGeo = new THREE.BoxGeometry(0.08, o.top, 0.1);
    const postMat = new THREE.MeshStandardMaterial({
      color: "#2a2f38",
      roughness: 0.6,
      metalness: 0.4,
    });
    this.disposables.push(postGeo, postMat);
    for (const sign of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sign * (inner / 2 + FRAME_W / 2), o.top / 2, 0);
      o.parent.add(post);
    }
    const zone: Box = {
      x: o.cx,
      z: o.cz,
      w: inner,
      d: LASER_THICKNESS,
      y0: 0,
      y1: CONFIG.world.wallHeight,
      rot: o.rot,
    };
    this.lasers.push({ o, zone, mat });
  }

  update(dt: number, player: RoomPlayerState): void {
    this.player = player;
    this.clock += dt;
    const p = player.position;
    const radius = CONFIG.player.radius;

    for (const panel of this.panels) {
      const near = Math.hypot(p.x - panel.o.cx, p.z - panel.o.cz);
      if (panel.target === 1) {
        if (near < PANEL_CLEAR) {
          panel.hold = PANEL_HOLD;
        } else {
          panel.hold -= dt;
          if (panel.hold <= 0) {
            panel.target = 0;
            player.mechanical("doorClose");
          }
        }
      }
      const step = dt / PANEL_SLIDE_TIME;
      panel.progress =
        panel.target === 1
          ? Math.min(1, panel.progress + step)
          : Math.max(0, panel.progress - step);
      const off = panelOffset(panel.progress, panel.slide);
      const { cos, sin } = {
        cos: Math.cos(panel.o.rot),
        sin: Math.sin(panel.o.rot),
      };
      // Yerel teğet yönü dünyada (cos, −sin)
      panel.box.x = panel.o.cx + cos * off;
      panel.box.z = panel.o.cz - sin * off;
      panel.mesh.position.x = off;
    }

    for (const laser of this.lasers) {
      const on = laserOn(this.clock, laser.o.phase);
      const warn = laserWarning(this.clock, laser.o.phase);
      const flicker = warn && Math.floor(this.clock * 12) % 2 === 0;
      laser.mat.emissiveIntensity = on ? 3 : flicker ? 1.2 : 0.15;
      if (!on) continue;
      if (!orientedTouches(laser.zone, p.x, p.z, radius)) continue;
      // Gövdenin yüksekliği ile en az bir ışın kesişiyor mu
      const top = p.y + CONFIG.player.height;
      const hit = LASER_HEIGHTS.some((h) => h > p.y + BODY_CONTACT && h < top);
      if (hit) {
        player.cue("fail");
        player.die?.();
        return;
      }
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    for (const d of this.disposables) d.dispose();
    this.panels.length = 0;
    this.lasers.length = 0;
    this.disposables.length = 0;
    this.player = null;
  }
}
