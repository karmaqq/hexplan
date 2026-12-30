import { invoke } from '@tauri-apps/api/core';
import data from '../../hex_core/data.blood?raw';

export function coreData(name: 'DOORS_TABLE' | 'ROOM_DEFS_JSON' | 'DIRS_JSON' | 'SPAWNS_JSON' | 'BRIDGE_COST_JSON' | 'RULES_JSON'): string {
  const value = new RegExp(`^pub const ${name}: str = """([\\s\\S]*?)"""`, 'm').exec(data)?.[1];
  if (!value) throw new Error(`Oyun çekirdeğinde ${name} eksik.`);
  return value;
}

export const hasCore = (): boolean =>
  typeof window !== 'undefined' && window === window.top && '__TAURI_INTERNALS__' in window;

export const coreCall = invoke;
