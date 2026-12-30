import type { App } from './Core/App';
import type { RoomBuildContext, RoomPlayerState } from './Rooms/RoomCore';
import type { Vector3 } from 'three';

declare global {
  const __LOCAL__: boolean;
}

export interface Tools {
  readonly ghostActive: boolean;
  readonly storyPlayback: boolean;
  prepare(app: App): void;
  mount(): void;
  reset(): void;
  sync(): void;
  open(): void;
  frame(): void;
  hub(ctx: RoomBuildContext): { update(player: RoomPlayerState): void; dispose(): void };
  flyCamera(move: Vector3, keys: Record<string, boolean>, sprint: boolean): void;
}

export let tools: Tools;
export function install(extension: Tools): void {
  tools = extension;
}
