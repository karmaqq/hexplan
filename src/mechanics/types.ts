/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          MEKANİK TİPLERİ                                  */
/* ═══════════════════════════════════════════════════════════════════════════ */

import type * as THREE from "three";
import type { WorldState } from "../core/world";
import type { PlayerController } from "../player/PlayerController";
import type { ItemSystem } from "../player/inventory";
import type { Prompt } from "../ui/prompt";
import type { Box } from "../rooms/types";

export type MechanicContext = {
  scene: THREE.Scene;
  world: WorldState;
  player: PlayerController;
  items: ItemSystem;
  cue: (name: "step" | "fail" | "solve", rate?: number) => void;
};

export type Mechanic = {
  update?: (dt: number) => Box[];
  prompt?: () => Prompt | null;
  dispose?: () => void;
};
