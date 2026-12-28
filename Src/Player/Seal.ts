import * as THREE from 'three';
import { game, quarantine, saveGame, SEAL_SITE } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { createItemModel } from './Inventory';
import type { PlayerController } from './PlayerController';

const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const IMPACT = 0.94;
const PALM = new THREE.Vector3(0, -0.269, 0.064);
const UP = new THREE.Vector3(0, 1, 0);
const FRONT = new THREE.Vector3(0, 0, 1);
const SIZE = 2.1;

type Reader = { door: THREE.Group; key: string };

export class SealSequence {
  private readonly seal = createItemModel('seal');
  private readonly from = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly face = new THREE.Quaternion();
  private reader?: Reader;
  private t = -1;
  private spin = 0;

  constructor(private readonly p: PlayerController) {}

  get active(): boolean { return this.t >= 0; }

  reset(): void {
    if (this.active) this.p.cine = false;
    this.t = -1;
    this.reader = undefined;
    this.seal.removeFromParent();
    quarantine.catching = false;
    quarantine.impact = -1;
  }

  private begin(): void {
    const p = this.p;
    this.t = 0;
    p.releaseKeys();
    p.cine = true;
    game.lampOut = false;
    p.body.visible = true;
    p.clearTrail();
    this.from.copy(p.group.position);
    this.side.crossVectors(UP, this.forward);
    p.group.rotation.y = Math.atan2(this.forward.x, this.forward.z);
  }

  unlock(door: THREE.Group, key: string): void {
    if (!game.hasSeal || this.active || this.p.locked || game.openLocks.includes(key)) return;
    this.reader = { door, key };
    this.target.copy(door.position).setY(1.24);
    this.forward.set(Math.sin(door.rotation.y), 0, Math.cos(door.rotation.y));
    if (this.p.group.position.clone().sub(door.position).dot(this.forward) > 0) this.forward.negate();
    this.begin();
  }

  private bind(): void {
    const hand = this.p.sealRig.arms[0].elbow;
    if (this.seal.parent !== hand) {
      hand.add(this.seal);
      this.seal.position.copy(PALM);
      this.seal.rotation.set(0, 0, 0);
      this.seal.scale.setScalar(0.88);
    }
  }

  update(dt: number): void {
    const p = this.p;
    const scene = p.group.parent;
    if (!scene) return;
    const center = p.world.rooms[22].center;
    if (!this.active) {
      if (game.hasSeal) { this.bind(); return; }
      if (p.currentRoomId !== 22 || game.openLocks.includes('muhur')) {
        if (this.seal.parent) this.seal.removeFromParent();
        return;
      }
      this.target.set(center.x + SEAL_SITE.x, 0, center.z + SEAL_SITE.z);
      this.spin += dt;
      if (this.seal.parent !== scene) scene.add(this.seal);
      this.seal.position.copy(this.target).setY(1.62 + 0.06 * Math.sin(2 * this.spin));
      this.seal.rotation.set(0, this.spin * 1.9, 0);
      this.seal.scale.setScalar(SIZE);
      if (!quarantine.armed || quarantine.left <= 0 || p.locked || p.mauled || p.usingStation) return;
      this.forward.subVectors(this.target, p.group.position).setY(0);
      if (this.forward.length() > 2.25) return;
      if (this.forward.lengthSq() < 0.01) this.forward.set(1, 0, 0);
      this.forward.normalize();
      quarantine.catching = true;
      this.begin();
      return;
    }
    const before = this.t;
    this.t += dt;
    if (this.reader) this.openDoor(before, this.reader);
    else this.capture(before);
  }

  private carry(contact: number, grounded: boolean): void {
    const hand = this.p.sealRig.arms[0].elbow;
    hand.localToWorld(this.palm.copy(PALM));
    const scene = this.p.group.parent!;
    if (this.seal.parent !== scene) scene.add(this.seal);
    const blend = grounded ? smooth(this.t, 0.19, 0.4) : 1;
    this.seal.position.copy(this.target).setY(1.62).lerp(this.palm, blend);
    this.focus.copy(this.target);
    if (grounded) this.focus.y = 0.27;
    else this.focus.addScaledVector(this.forward, -0.18);
    this.seal.position.lerp(this.focus, contact);
    hand.getWorldQuaternion(this.rotation);
    this.face.setFromUnitVectors(FRONT, grounded ? UP : this.view.copy(this.forward).negate());
    this.seal.quaternion.copy(this.rotation).slerp(this.face, contact);
    if (grounded && blend < 1) {
      this.face.setFromAxisAngle(UP, this.spin * 1.9);
      this.seal.quaternion.slerp(this.face, 1 - blend);
    }
    this.seal.scale.setScalar(mix(SIZE, 0.88, blend) + contact * 0.36);
  }

  private capture(before: number): void {
    const p = this.p, t = this.t;
    if (p.currentRoomId !== 22 || (!game.hasSeal && quarantine.left <= 0)) { this.reset(); return; }
    const { hips, spine, head, legs, arms } = p.sealRig;
    const leap = Math.min(1, t / 0.71);
    const air = 4 * leap * (1 - leap);
    const reach = smooth(t, 0.03, 0.34) * (1 - smooth(t, 0.47, 0.81));
    const down = smooth(t, 0.54, IMPACT) * (1 - smooth(t, 1.19, 1.85));
    const show = smooth(t, 1.4, 1.92) * (1 - smooth(t, 2.33, 2.74));
    const contact = smooth(t, 0.76, IMPACT) * (1 - smooth(t, 1.18, 1.44));
    this.view.copy(this.target).addScaledVector(this.forward, -0.62).addScaledVector(this.side, -0.24);
    p.group.position.lerpVectors(this.from, this.view, 1 - (1 - leap) ** 2);
    p.group.position.y = this.from.y * (1 - leap) + air * 0.52 + 0.22 * smooth(t, 0.52, 0.73);
    hips.position.y = mix(0.82, 0.43, down);
    spine.rotation.set(0.23 * air + 1.05 * down, 0, -0.09 * air);
    head.rotation.x = -0.36 * air - 0.5 * down + 0.22 * show;
    legs.forEach((l, i) => {
      l.hip.rotation.x = (i ? 0.28 : -1.05) * air - (i ? 0.25 : 1.54) * down;
      l.knee.rotation.x = 1.03 * air + (i ? 1.75 : 1.6) * down;
      l.ankle.rotation.x = -0.5 * air - (i ? 1.4 : 0.1) * down;
    });
    arms[0].shoulder.rotation.set(-1.72 * reach - 1.42 * down - 0.72 * show, 0, 0.05);
    arms[0].elbow.rotation.x = -0.16 - 1.42 * show;
    arms[1].shoulder.rotation.set(0.95 * air - 0.6 * down, 0, -0.28 - air * 0.48);
    arms[1].elbow.rotation.x = -0.35 - 0.54 * down;
    this.carry(contact, true);
    if (before < IMPACT && t >= IMPACT) quarantine.impact = IMPACT - before;
    this.view.copy(this.target).addScaledVector(this.side, 3.2 - 1.95 * show)
      .addScaledVector(this.forward, 0.94 + 0.54 * show).setY(1.51 + air * 0.45 - 0.62 * down);
    this.focus.copy(p.group.position).addScaledVector(this.forward, 0.35);
    this.focus.y += 0.94 - 0.58 * down;
    this.focus.lerp(this.palm, show * 0.82);
    p.camera.position.copy(this.view);
    p.camera.lookAt(this.focus);
    if (t >= 2.74) this.finish();
  }

  private openDoor(before: number, reader: Reader): void {
    const p = this.p, t = this.t;
    const arm = p.sealRig.arms[0];
    const reach = smooth(t, 0.24, 0.74) * (1 - smooth(t, 1.03, 1.49));
    const contact = smooth(t, 0.54, 0.76) * (1 - smooth(t, 0.9, 1.16));
    this.view.copy(this.target).setY(0).addScaledVector(this.forward, -0.74).addScaledVector(this.side, -0.26);
    p.group.position.lerpVectors(this.from, this.view, smooth(t, 0, 0.42));
    p.sealRig.spine.rotation.x = 0.16 * reach;
    arm.shoulder.rotation.set(-1.6 * reach, 0, 0);
    arm.elbow.rotation.x = -0.14;
    this.carry(contact, false);
    this.view.copy(this.target).addScaledVector(this.forward, -1.56).addScaledVector(this.side, 1.38).setY(1.56);
    p.camera.position.copy(this.view);
    p.camera.lookAt(this.target);
    if (before < 0.76 && t >= 0.76) {
      reader.door.userData.sealGlow.color.set('#73ffab');
      game.openLocks.push(reader.key);
      if (game.openLocks.includes('muhur3') && game.openLocks.includes('muhur10')) {
        game.openLocks.push('muhur');
        game.hasSeal = false;
      }
      p.sealClick();
      saveGame();
    }
    if (!game.hasSeal) this.seal.scale.multiplyScalar(1 - smooth(t, 0.84, 1.45));
    if (t >= 1.68) {
      if (!game.hasSeal) showNotice('Mühür tükendi');
      this.finish();
    }
  }

  private finish(): void {
    const p = this.p;
    p.group.position.y = 0;
    p.yaw = p.group.rotation.y;
    p.pitch = -0.16;
    this.reset();
    if (game.hasSeal) this.bind();
    p.poseCamera();
  }
}
