import { invoke } from '@tauri-apps/api/core';
import data from '../../hex_core/data.blood?raw';
import wasmUrl from '../../hex_core/hex_core.wasm?url';

export function coreData(name: 'DOORS_TABLE' | 'ROOM_DEFS_JSON' | 'DIRS_JSON' | 'BRIDGE_COST_JSON' | 'RULES_JSON'): string {
  const value = new RegExp(`^pub const ${name}: str = """([\\s\\S]*?)"""`, 'm').exec(data)?.[1];
  if (!value) throw new Error(`Oyun çekirdeğinde ${name} eksik.`);
  return value;
}

export function coreNumber(name: 'VERSION' | 'BAG_SIZE' | 'CHEST_SIZE' | 'SEAL_SITE_X' | 'SEAL_SITE_Z'): number {
  const value = new RegExp(`^pub const ${name}: (?:u64|f64) = (-?\\d+(?:\\.\\d+)?)$`, 'm').exec(data)?.[1];
  if (value === undefined) throw new Error(`Oyun çekirdeğinde ${name} eksik.`);
  return Number(value);
}

export const hasCore = (): boolean =>
  typeof window !== 'undefined' && window === window.top && '__TAURI_INTERNALS__' in window;

export const coreCall = invoke;

type WasmCore = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  __blood_last_trap_ptr(): number;
  blood_alloc(length: number, align: number): number;
  blood_free(pointer: number, length: number): void;
  hex_core_bootstrap(raw: number, size: number, out: number, capacity: number): bigint;
  hex_core_inventory(raw: number, size: number, out: number, capacity: number): bigint;
  hex_core_rooms(raw: number, size: number, out: number, capacity: number): bigint;
  hex_core_route(raw: number, size: number, room: bigint, active: number, armed: number, full: number): bigint;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let wasmModule: WebAssembly.Module | undefined;
let wasmCore: WasmCore | undefined;
let loadingWasm: Promise<void> | undefined;

function wasm(): WasmCore {
  if (!wasmModule) throw new Error('Blood WebAssembly çekirdeği yüklenmedi.');
  if (!wasmCore) {
    const instance = new WebAssembly.Instance(wasmModule);
    const exports = instance.exports as unknown as WasmCore;
    exports.__wasm_call_ctors();
    wasmCore = exports;
  }
  return wasmCore;
}

export function prepareCore(): Promise<void> {
  return loadingWasm ??= (async () => {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error('Blood WebAssembly çekirdeği okunamadı.');
    wasmModule = await WebAssembly.compile(await response.arrayBuffer());
    wasm();
  })().catch(error => {
    loadingWasm = undefined;
    throw error;
  });
}

function withBuffer<T>(core: WasmCore, length: number, call: (pointer: number) => T): T {
  if (!length) return call(0);
  const pointer = core.blood_alloc(length, 16) >>> 0;
  if (!pointer) throw new Error('Blood WebAssembly belleği ayrılamadı.');
  try {
    return call(pointer);
  } finally {
    if (wasmCore === core) core.blood_free(pointer, length);
  }
}

function checkTrap(core: WasmCore): void {
  const code = new DataView(core.memory.buffer).getUint32(core.__blood_last_trap_ptr() >>> 0, true);
  if (code) {
    wasmCore = undefined;
    throw new Error(`Blood WebAssembly hatası (${code}).`);
  }
}

function withInput<T>(raw: string, call: (core: WasmCore, pointer: number, length: number) => T): T {
  const core = wasm();
  const bytes = encoder.encode(raw);
  return withBuffer(core, bytes.length, pointer => {
    new Uint8Array(core.memory.buffer, pointer, bytes.length).set(bytes);
    return call(core, pointer, bytes.length);
  });
}

function wasmJson<T>(raw: string, operation: 'hex_core_bootstrap' | 'hex_core_inventory' | 'hex_core_rooms', capacity: number): T {
  return withInput(raw, (core, pointer, length) => {
    const read = (size: number) => withBuffer(core, size, out => {
      const used = Number(core[operation](pointer, length, out, size));
      checkTrap(core);
      if (!Number.isSafeInteger(used) || used <= 0) throw new Error('Blood geçersiz yanıt döndürdü.');
      return used > size ? used : decoder.decode(new Uint8Array(core.memory.buffer, out, used));
    });
    const first = read(capacity);
    const result = typeof first === 'number' ? read(first) : first;
    if (typeof result === 'number') throw new Error('Blood yanıt boyutu değişti.');
    return JSON.parse(result) as T;
  });
}

export async function bootstrapCore<T>(raw: string): Promise<T> {
  const ready = prepareCore();
  if (hasCore()) {
    const [result] = await Promise.all([coreCall<T>('core_bootstrap', { raw }), ready]);
    return result;
  }
  await ready;
  return wasmJson<T>(raw, 'hex_core_bootstrap', 8192);
}

export type CoreRoute = { target: number; next: number | null };

export async function routeCore(request: { raw: string; room: number; active: boolean; armed: boolean; bagFull: boolean }): Promise<CoreRoute | null> {
  const { raw, room, active, armed, bagFull } = request;
  const value = hasCore() ? await coreCall<number | null>('core_route', request) : await withInput(raw, (core, pointer, length) => {
    const result = Number(core.hex_core_route(pointer, length, BigInt(room), Number(active), Number(armed), Number(bagFull)));
    checkTrap(core);
    if (result === -1) return null;
    return result;
  });
  if (value === null) return null;
  const stride = 38;
  if (value < 0 || value >= 37 * stride) throw new Error('Blood rota durumunu okuyamadı.');
  const next = value % stride;
  return { target: Math.floor(value / stride), next: next === 0 ? null : next - 1 };
}

export function coreInventory<T>(request: object): T {
  return wasmJson<T>(JSON.stringify(request), 'hex_core_inventory', 1024);
}

export function coreRooms(request: { from: number; flags: readonly string[]; visited?: readonly number[]; death?: number }): number[] {
  return wasmJson<number[]>(JSON.stringify(request), 'hex_core_rooms', 256);
}
