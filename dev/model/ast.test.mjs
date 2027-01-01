import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFile, findBinding } from './ast-core.mjs';
import { instrumentCode } from './ast-instrument.mjs';
import { resolveValue, resolveModulePath } from './ast-query.mjs';
import { computePatchEdits, resolveProvenance } from './provenance-resolve.mjs';

const readCache = new Map();
function getSource(rel) {
  const key = String(rel).replaceAll('\\', '/');
  if (readCache.has(key)) return readCache.get(key);
  try {
    const code = readFileSync(key, 'utf8');
    readCache.set(key, code);
    return code;
  } catch {
    return null;
  }
}

function spanInCode(rel, snippet, occurrence = 0) {
  const code = getSource(rel);
  let at = -1;
  for (let i = 0; i <= occurrence; i++) {
    at = code.indexOf(snippet, at + 1);
    if (at < 0) throw new Error(`Bulunamadı: ${snippet} (${rel})`);
  }
  return { f: rel, s: at, e: at + snippet.length };
}

test('instrumentCode gerçek Src dosyalarında satır sayısını korur ve sözdizimi hatası üretmez', () => {
  for (const file of ['Src/Rooms/RoomCore.ts', 'Src/Player/Inventory.ts', 'Src/Rooms/RoomModels.ts', 'Src/Rooms/RoomsMechanisms.ts', 'Src/Rooms/RoomsHazards.ts']) {
    const code = getSource(file);
    const r = instrumentCode(file, code);
    assert.ok(r && r.instrumented, `${file} enstrümante edilmeli`);
    assert.equal(r.code.split('\n').length, code.split('\n').length, `${file} satır sayısı aynı kalmalı`);
    const parsed = parseFile(file, r.code);
    assert.equal(parsed.errors.length, 0, `${file} enstrümante kodda parse hatası olmamalı`);
    assert.ok(r.map && r.map.mappings.length > 0, 'sourcemap üretilmeli');
  }
});

test('instrumentCode this ve değerlendirme sırasını korur, trace çağrılarını yapar', () => {
  const src = [
    "import * as THREE from 'three';",
    'class Maker {',
    '  constructor() { this.v = 3; }',
    '  build(k) {',
    '    const m = new THREE.Mesh(new THREE.BoxGeometry(k, 2, 3));',
    '    m.position.set(this.v, k, 1);',
    '    m.material = { roughness: 0.5 };',
    '    m.material.roughness = 0.9;',
    '    return m;',
    '  }',
    '}',
    'const list = [[1, 2, 3], [4, 5, 6]];',
    'const out = [];',
    'for (const p of list) { const o = new Maker().build(p[0]); o.scale.set(...p); out.push(o); }',
  ].join('\n');
  const r = instrumentCode('Src/Test/Sim.ts', src);
  assert.equal(r.code.split('\n').length, src.split('\n').length);

  const events = [];
  globalThis.__hpL = [];
  globalThis.__hpLoop = function* (iter, d) {
    for (const item of iter) yield item;
  };
  globalThis.__hexplanTrace = (target, kind, d, extra) => {
    events.push({ kind, d, extra, target });
  };
  const THREE = {
    BoxGeometry: class { constructor(w, h, d) { this.parameters = { width: w, height: h, depth: d }; } },
    Mesh: class {
      constructor(g) {
        this.geometry = g;
        this.position = { set: (x, y, z) => { this.px = x; this.py = y; this.pz = z; } };
        this.scale = { set: (x, y, z) => { this.sx = x; this.sy = y; this.sz = z; } };
      }
    },
  };
  const noImport = r.code.slice(r.code.indexOf(';') + 1);
  const fn = new Function('THREE', `${noImport}\nreturn { out, Maker };`);
  const { out } = fn(THREE);
  assert.equal(out.length, 2);
  assert.equal(out[0].px, 3);
  assert.equal(out[0].py, 1);
  assert.equal(out[0].pz, 1);
  assert.equal(out[1].px, 3);
  assert.equal(out[1].sx, 4);
  assert.equal(out[1].sy, 5);
  assert.equal(out[1].sz, 6);
  assert.equal(events.filter(e => e.kind === 'new' && e.d.c === 'BoxGeometry').length, 2);
});

test('Inventory.ts yapısal çözümlenmiş add parametresi gerçek çağrı argümanına bağlanır', () => {
  const file = 'Src/Player/Inventory.ts';
  const code = getSource(file);
  const info = parseFile(file, code);

  const call = spanInCode(file, 'add(box(0.02, 0.012, 0.035), mat(\'#ff5d5d\'), [0, 0.04, 0.03])');
  const pBind = findBinding(info, 'p', code.indexOf('mesh.position.set(...p)'));
  assert.ok(pBind && pBind.kind === 'param', 'p parametre binding olmalı');

  const pNode = info.byStart.get(pBind.idNode.start).find(n => n.type === 'Identifier');
  const chain = [{ f: file, s: call.s, e: call.e, name: 'add' }];
  const res = resolveValue(file, pNode.start, pNode.end, chain, [], getSource);
  assert.equal(res.kind, 'array', `dizi bekleniyordu, gelen: ${JSON.stringify(res)}`);
  assert.equal(res.items.length, 3);
  assert.equal(res.items[1].value, 0.04);

  const patched = computePatchEdits([{ file: res.items[1].target.f, s: res.items[1].target.s, e: res.items[1].target.e, value: 0.05, kind: 'number' }], getSource);
  assert.deepEqual(patched.errors, []);
  assert.ok(patched.files[0].code.includes('[0, 0.05, 0.03]'));
});

test('Inventory.ts spread varsayılan dizi kullanımında çağrıya argüman eklenir (varsayılan ezilmez)', () => {
  const file = 'Src/Player/Inventory.ts';
  const code = getSource(file);
  const info = parseFile(file, code);

  const call = spanInCode(file, 'add(rod(0.035, 0.035, 0.19), dark)');
  const pBind = findBinding(info, 'p', code.indexOf('mesh.position.set(...p)'));
  const pNode = info.byStart.get(pBind.idNode.start).find(n => n.type === 'Identifier');
  const chain = [{ f: file, s: call.s, e: call.e, name: 'add' }];

  const res = resolveValue(file, pNode.start, pNode.end, chain, [], getSource);
  assert.equal(res.kind, 'array');
  const yItem = res.items[1];
  assert.equal(yItem.value, 0);
  assert.ok(yItem.callInsert, 'callInsert üretilmeli');
  assert.ok(yItem.defaultArraySpan, 'defaultArraySpan üretilmeli');

  const patched = computePatchEdits([{
    file: yItem.callInsert.file, s: 0, e: 0,
    callInsert: { ...yItem.callInsert, arraySpan: yItem.defaultArraySpan, itemIndex: yItem.defaultItemIndex },
    value: 0.05, kind: 'number',
  }], getSource);
  assert.deepEqual(patched.errors, []);
  assert.ok(patched.files[0].code.includes('add(rod(0.035, 0.035, 0.19), dark, [0, 0.05, 0])'), patched.files[0].code.slice(call.s, call.s + 120));

  const origCode = getSource(file);
  assert.ok(!origCode.includes('dark, [0, 0.05, 0]'), 'orijinal dosya değişmemeli');
});

test('Eksik varsayılan skaler argüman eklenirken aradaki varsayılanlar korunur', () => {
  const file = 'Src/Player/Inventory.ts';
  const code = getSource(file);
  const info = parseFile(file, code);

  const call = spanInCode(file, "mat('#ff5d5d')");
  const matBind = findBinding(info, 'roughness', code.indexOf('emissiveIntensity: glow'));
  const rNode = info.byStart.get(matBind.idNode.start).find(n => n.type === 'Identifier');
  const chain = [{ f: file, s: call.s, e: call.e, name: 'mat' }];

  const res = resolveValue(file, rNode.start, rNode.end, chain, [], getSource);
  assert.ok(res.callInsert, 'callInsert olmalı');
  assert.equal(res.callInsert.paramIndex, 2);

  const patched = computePatchEdits([{
    file, callInsert: res.callInsert, s: 0, e: 0, value: 0.8, kind: 'number',
  }], getSource);
  assert.deepEqual(patched.errors, []);
  assert.ok(patched.files[0].code.includes("mat('#ff5d5d', 0.1, 0.8)"), patched.files[0].code.slice(call.s, call.s + 80));
});

test('for..of döngü indeksi ile dizi elemanı literal hedeflenir', () => {
  const file = 'Src/Player/Inventory.ts';
  const code = getSource(file);
  parseFile(file, code);

  const loopStart = code.indexOf('for (const z of [-0.06, -0.035, -0.01])');
  assert.ok(loopStart > 0);
  const zIdPos = code.indexOf(', z])', loopStart) + 2;
  assert.equal(code[zIdPos], 'z');
  const arrS = code.indexOf('[-0.06, -0.035, -0.01]');
  const loops = [{ f: file, s: arrS, e: arrS + '[-0.06, -0.035, -0.01]'.length, index: 1 }];
  const res = resolveValue(file, zIdPos, zIdPos + 1, [], loops, getSource);
  assert.equal(res.kind, 'number', JSON.stringify(res));
  assert.equal(res.value, -0.035);
  assert.equal(res.shared, false);
});

test('Döngü değişkenli matematik ifadesi UI alanında readonly (düzenlenemez) olur', () => {
  const vfile = 'Src/Test/LoopExpr.ts';
  const vcode = 'function f() { for (const i of [1, 2]) { const x = i * 0.05; m.position.set(x, 0, 0); } }';
  const info = parseFile(vfile, vcode);
  const idNode = info.byStart.get(vcode.indexOf('x, 0, 0')).find(n => n.type === 'Identifier');
  const map = new Map([[vfile, vcode]]);
  const gs = f => map.get(f) ?? null;
  const res = resolveValue(vfile, idNode.start, idNode.end, [], [], gs);
  assert.equal(res.kind, 'expr', JSON.stringify(res));
  assert.equal(res.shared, true);

  const vecS = vcode.indexOf('m.position.set');
  const prov = resolveProvenance({
    objectOps: [{ k: 'vec', d: { f: vfile, s: vecS, e: vecS + 'm.position.set(x, 0, 0)'.length, p: 'position', m: 'position.set', a: [[idNode.start, idNode.end], [vcode.indexOf('0,'), vcode.indexOf('0,') + 1], [vcode.indexOf('0)'), vcode.indexOf('0)') + 1]] }, c: [], l: [] }],
    live: { pos: [0.05, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
  }, gs);
  const px = prov.objectFields.find(f => f.key === 'position.x');
  assert.equal(px.editable, false);
  assert.equal(px.value, 0.05);
});

test('computePatchEdits sözdizimi bozmaz, çakışan ve geçersiz aralıkları reddeder, radian formatlar', () => {
  const vfile = 'Src/Test/Patch.ts';
  const vcode = 'const a = 1;\nconst b = 2;\n';
  const map = new Map([[vfile, vcode]]);
  const gs = f => map.get(f) ?? null;

  const bad = computePatchEdits([{ file: vfile, s: 0, e: 5, value: 3, kind: 'number' }], gs);
  assert.ok(bad.errors.length > 0, 'const anahtar kelimesi değiştirilmemeli');

  const rad = computePatchEdits([{ file: vfile, s: 10, e: 11, value: 90, kind: 'radian' }], gs);
  assert.deepEqual(rad.errors, []);
  assert.ok(rad.files[0].code.includes('Math.PI / 2'), rad.files[0].code);

  const outside = computePatchEdits([{ file: 'Src/../evil.ts', s: 0, e: 1, value: 1, kind: 'number' }], gs);
  assert.ok(outside.errors.length > 0);
});

test('resolveProvenance slot birleştirme: son vec ve axis olayı doğru kazanır', () => {
  const vfile = 'Src/Test/Prov.ts';
  const vcode = 'm.position.set(1, 2, 3); m.position.x = 9;';
  const map = new Map([[vfile, vcode]]);
  const gs = f => map.get(f) ?? null;
  const vecS = vcode.indexOf('m.position.set');
  const oneS = vcode.indexOf('1');
  const twoS = vcode.indexOf('2');
  const threeS = vcode.indexOf('3');
  const axisS = vcode.indexOf('m.position.x');
  const nineS = vcode.indexOf('9');
  const res = resolveProvenance({
    objectOps: [
      { k: 'vec', d: { f: vfile, s: vecS, e: vecS + 'm.position.set(1, 2, 3)'.length, p: 'position', m: 'position.set', a: [[oneS, oneS + 1], [twoS, twoS + 1], [threeS, threeS + 1]] }, c: [], l: [] },
      { k: 'axis', d: { f: vfile, s: axisS, e: axisS + 'm.position.x = 9'.length, p: 'position.x', a: [[nineS, nineS + 1]] }, c: [], l: [] },
    ],
    live: { pos: [9, 2, 3], rot: [0, 0, 0], scale: [1, 1, 1] },
  }, gs);
  const px = res.objectFields.find(f => f.key === 'position.x');
  const py = res.objectFields.find(f => f.key === 'position.y');
  assert.equal(px.editable, true);
  assert.equal(px.target.s, nineS);
  assert.equal(py.target.s, twoS);
});

test('resolveModulePath uzantısız göreli importu çözer', () => {
  const r = resolveModulePath('Src/Player/Inventory.ts', '../Core/World');
  assert.equal(r, 'Src/Core/World.ts');
});
