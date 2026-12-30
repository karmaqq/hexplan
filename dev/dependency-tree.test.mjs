import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { dependencyTree } from './dependency-tree.mjs';

test('tür, dinamik, Tauri ve Blood bağlantılarını ayırır', t => {
  const temp = realpathSync(tmpdir());
  const root = realpathSync(mkdtempSync(join(temp, 'hexplan-tree-')));
  assert.equal(dirname(root), temp);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = new Set();
  function put(file, contents) {
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
    files.add(file);
  }
  put('index.html', '<script type="module" src="/Src/App.ts"></script>');
  put('Src/App.ts', [
    "import type { Room } from './Room.js';",
    "import './style.css';",
    "import './missing';",
    "import '#local-tools';",
    "coreCall('bootstrap');",
    "const load = () => import('./Extra');",
    "const modules = import.meta.glob(['./{Extra,Room}.ts', '!./Room.ts']);",
  ].join('\n'));
  put('Src/Room.ts', 'export type Room = { id: number };');
  put('Src/Tools.ts', 'export const installed = true;');
  put('Src/style.css', '@import "./theme.css";');
  put('Src/theme.css', 'body { color: green; }');
  put('src-tauri/src/lib.rs', '#[tauri::command]\npub fn bootstrap() { hex_core_bootstrap(); }');
  put('hex_core/lib.blood', '@export("hex_core_bootstrap")\npub fn boot() { load() }');
  put('hex_core/data.blood', 'pub fn load() {}');
  put('dist/ignored.js', '');
  let graph = dependencyTree(files, root);
  const edge = (from, to) => graph.edges.find(item => item.from === from && item.to === to)?.kinds;
  assert.deepEqual(edge('index.html', 'Src/App.ts'), ['Sayfa girişi']);
  assert.deepEqual(edge('Src/App.ts', 'Src/Room.ts'), ['Tür']);
  assert.deepEqual(edge('Src/App.ts', 'Src/Tools.ts'), ['Yayın takma adı']);
  assert.deepEqual(edge('Src/style.css', 'Src/theme.css'), ['Stil']);
  assert.deepEqual(edge('Src/App.ts', 'src-tauri/src/lib.rs'), ['Tauri çağrısı']);
  assert.deepEqual(edge('src-tauri/src/lib.rs', 'hex_core/lib.blood'), ['Yerel arayüz']);
  assert.deepEqual(edge('hex_core/lib.blood', 'hex_core/data.blood'), ['Blood simgesi']);
  assert.ok(!graph.nodes.some(node => node.id === 'dist/ignored.js'));
  const before = graph.nodes.length;

  put('Src/Extra.ts', 'export const value = 42;');
  graph = dependencyTree(files, root);
  assert.equal(graph.nodes.length, before + 1);
  assert.deepEqual(edge('Src/App.ts', 'Src/Extra.ts'), ['Dinamik', 'Dosya deseni']);
  assert.deepEqual(graph.nodes.find(node => node.id === 'Src/App.ts').unresolved, ['./missing']);
  assert.equal(graph.nodes.find(node => node.id === 'Src/Room.ts').depth, null);
  assert.equal(graph.nodes.find(node => node.id === 'Src/Extra.ts').depth, 2);
  assert.deepEqual(graph.nodes.find(node => node.id === 'Src/Extra.ts').chain, ['index.html', 'Src/App.ts', 'Src/Extra.ts']);
  assert.equal(graph.nodes.find(node => node.id === 'hex_core/data.blood').zone, 'root');
});
