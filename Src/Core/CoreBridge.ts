import { invoke } from '@tauri-apps/api/core';
import wasmUrl from '../../hex_core/hex_core.wasm?url';

export const hasCore = (): boolean =>
  typeof window !== 'undefined' && window === window.top && '__TAURI_INTERNALS__' in window;

export const coreCall = invoke;

type Operation = 'core_bootstrap' | 'core_inventory' | 'core_rooms';

type WasmCore = {
  memory: WebAssembly.Memory;
  core_alloc(length: number): number;
  core_free(pointer: number, length: number): void;
  core_bootstrap(raw: number, size: number): bigint;
  core_inventory(raw: number, size: number): bigint;
  core_rooms(raw: number, size: number): bigint;
  core_route(raw: number, size: number, room: number, active: number, armed: number, full: number): bigint;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let wasmModule: WebAssembly.Module | undefined;
let wasmCore: WasmCore | undefined;
let loadingWasm: Promise<void> | undefined;

function wasm(): WasmCore {
  if (!wasmModule) throw new Error('Oyun çekirdeği yüklenmedi.');
  return wasmCore ??= new WebAssembly.Instance(wasmModule).exports as unknown as WasmCore;
}

export function prepareCore(): Promise<void> {
  return loadingWasm ??= (async () => {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error('Oyun çekirdeği okunamadı.');
    wasmModule = await WebAssembly.compile(await response.arrayBuffer());
    wasm();
  })().catch(error => {
    loadingWasm = undefined;
    throw error;
  });
}

function wasmCall<T>(raw: string, call: (core: WasmCore, pointer: number, length: number) => bigint): T {
  const core = wasm();
  const bytes = encoder.encode(raw);
  let reply: { ok: T } | { error: string };
  try {
    const input = core.core_alloc(bytes.length) >>> 0;
    new Uint8Array(core.memory.buffer, input, bytes.length).set(bytes);
    const packed = call(core, input, bytes.length);
    const output = Number(packed >> 32n);
    const length = Number(packed & 0xffffffffn);
    reply = JSON.parse(decoder.decode(new Uint8Array(core.memory.buffer, output, length)));
    core.core_free(output, length);
    core.core_free(input, bytes.length);
  } catch (error) {
    wasmCore = undefined;
    throw error;
  }
  if ('error' in reply) throw new Error(`Oyun çekirdeği hatası: ${reply.error}`);
  return reply.ok;
}

function wasmJson<T>(raw: string, operation: Operation): T {
  return wasmCall<T>(raw, (core, pointer, length) => core[operation](pointer, length));
}

export async function bootstrapCore<T>(raw: string): Promise<T> {
  const ready = prepareCore();
  if (hasCore()) {
    const [result] = await Promise.all([coreCall<T>('core_bootstrap', { raw }), ready]);
    return result;
  }
  await ready;
  return wasmJson<T>(raw, 'core_bootstrap');
}

export type CoreRoute = { target: number; next: number | null };

export async function routeCore(request: { raw: string; room: number; active: boolean; armed: boolean; bagFull: boolean }): Promise<CoreRoute | null> {
  const { raw, room, active, armed, bagFull } = request;
  const value = hasCore()
    ? await coreCall<number | null>('core_route', request)
    : wasmCall<number | null>(raw, (core, pointer, length) =>
      core.core_route(pointer, length, room, Number(active), Number(armed), Number(bagFull)));
  if (value === null) return null;
  const stride = 38;
  if (value < 0 || value >= 37 * stride) throw new Error('Rota durumu okunamadı.');
  const next = value % stride;
  return { target: Math.floor(value / stride), next: next === 0 ? null : next - 1 };
}

export function coreInventory<T>(request: object): T {
  return wasmJson<T>(JSON.stringify(request), 'core_inventory');
}

export function coreRooms(request: { from: number; flags: readonly string[]; visited?: readonly number[]; death?: number }): number[] {
  return wasmJson<number[]>(JSON.stringify(request), 'core_rooms');
}
