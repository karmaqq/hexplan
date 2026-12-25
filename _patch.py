from pathlib import Path

def rep(path, old, new):
    p=Path(path)
    s=p.read_text(encoding='utf-8')
    if old not in s:
        raise SystemExit('NOT FOUND in '+path+': '+old[:80])
    p.write_text(s.replace(old,new,1), encoding='utf-8')

# room01
rep('src/rooms/room01UvCode.ts',
    "import { CONFIG, type RoomState } from '../core/world';\nimport { type Box, type RoomThemeResult } from './registry';",
    "import { CONFIG, type RoomState } from '../core/world';\nimport type { Box, RoomModule, RoomRuntime } from './types';")
rep('src/rooms/room01UvCode.ts',
    "export function buildRoom01Uv(\n  room: RoomState,\n  radius: number,\n  wallHeight: number\n): RoomThemeResult {",
    "function buildRoom01Uv(\n  room: RoomState,\n  radius: number,\n  wallHeight: number\n): RoomRuntime {")
p=Path('src/rooms/room01UvCode.ts'); s=p.read_text(encoding='utf-8')
if 'export const room01' not in s:
    p.write_text(s.rstrip()+"\n\nexport const room01: RoomModule = { id: 1, build: buildRoom01Uv };\n", encoding='utf-8')

# room02
rep('src/rooms/room02Sound.ts',
    "import { type RoomState, edgeAllowsPass } from '../core/world';\nimport { type Box, type NoiseLevel, type RoomThemeResult } from './registry';",
    "import { type RoomState, edgeAllowsPass } from '../core/world';\nimport type { Box, NoiseLevel, RoomModule, RoomRuntime } from './types';")
rep('src/rooms/room02Sound.ts',
    "export function buildRoom02Sound(\n  room: RoomState,\n  radius: number,\n): RoomThemeResult {",
    "function buildRoom02Sound(\n  room: RoomState,\n  radius: number,\n): RoomRuntime {")
p=Path('src/rooms/room02Sound.ts'); s=p.read_text(encoding='utf-8')
if 'export const room02' not in s:
    p.write_text(s.rstrip()+"\n\nexport const room02: RoomModule = { id: 2, build: buildRoom02Sound };\n", encoding='utf-8')

# room03
rep('src/rooms/room03Dust.ts',
    "import { CONFIG, type RoomState } from '../core/world';\nimport { type RoomThemeResult } from './registry';",
    "import { CONFIG, type RoomState } from '../core/world';\nimport type { RoomModule, RoomRuntime } from './types';")
rep('src/rooms/room03Dust.ts',
    "export function buildRoom03Dust(room: RoomState, radius: number): RoomThemeResult {",
    "function buildRoom03Dust(room: RoomState, radius: number): RoomRuntime {")
p=Path('src/rooms/room03Dust.ts'); s=p.read_text(encoding='utf-8')
if 'export const room03' not in s:
    p.write_text(s.rstrip()+"\n\nexport const room03: RoomModule = { id: 3, build: buildRoom03Dust };\n", encoding='utf-8')

# room04
rep('src/rooms/room04Workshop.ts',
    "import { type RoomState } from '../core/world';\nimport { type Box, type RoomThemeResult } from './registry';",
    "import { type RoomState } from '../core/world';\nimport type { Box, RoomModule, RoomRuntime } from './types';")
rep('src/rooms/room04Workshop.ts',
    "export function buildRoom04Workshop(room: RoomState, radius: number): RoomThemeResult {",
    "function buildRoom04Workshop(room: RoomState, radius: number): RoomRuntime {")
p=Path('src/rooms/room04Workshop.ts'); s=p.read_text(encoding='utf-8')
if 'export const room04' not in s:
    p.write_text(s.rstrip()+"\n\nexport const room04: RoomModule = { id: 4, build: buildRoom04Workshop };\n", encoding='utf-8')

# room13
rep('src/rooms/room13_23Piranha.ts',
    "import { CONFIG, type RoomState, POOL_DEPTH, poolRadius, edgeAllowsPass } from '../core/world';\nimport { type Box, type RoomThemeResult } from './registry';",
    "import { CONFIG, type RoomState, POOL_DEPTH, poolRadius, edgeAllowsPass } from '../core/world';\nimport type { Box, RoomModule, RoomRuntime } from './types';")
rep('src/rooms/room13_23Piranha.ts',
    "export function buildPiranhaPool(room: RoomState, radius: number): RoomThemeResult {",
    "function buildPiranhaPool(room: RoomState, radius: number): RoomRuntime {")
p=Path('src/rooms/room13_23Piranha.ts'); s=p.read_text(encoding='utf-8')
if 'export const room13' not in s:
    p.write_text(s.rstrip()+"\n\nexport const room13: RoomModule = { id: 13, build: buildPiranhaPool };\n", encoding='utf-8')

print('ok')
