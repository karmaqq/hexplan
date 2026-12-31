import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { editPrompt, listPrompts, syncPrompts } from './prompt.mjs';
import { dependencyTree } from './panel.mjs';
import { sourceMap } from './araclar.mjs';
import { catalog, search } from './zip.mjs';
import { dictionary, rank, recipe } from './sozluk.mjs';

function fixture(t, dirs = []) {
  const temp = realpathSync(tmpdir());
  const root = realpathSync(mkdtempSync(join(temp, 'hexplan-tools-')));
  assert.equal(dirname(root), temp);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of dirs) mkdirSync(join(root, dir), { recursive: true });
  return root;
}

test('oyun kataloğunda kategori, konum ve dinamik metin', () => {
  const list = listPrompts();
  const examples = {
    'Devam et': 'Menü ve ayarlar',
    'Kapı': 'Etkileşimler',
    Odun: 'Eşyalar ve envanter',
    'İlk adımlar': 'Görevler ve öğretici',
    'Mühür · [] yük kaldı': 'Oyun içi bildirimler',
    Merkez: 'Odalar ve cihazlar',
    'Gölgenin hafızası': 'Notlar ve kitaplar',
    '[]: Burası tanıdık geldi.': 'Hikâye ve sinematikler',
    'Eşyalarını []. odada bulabilirsin': 'Ölüm ve yeniden doğma',
    'Oyun yükleniyor…': 'Açılış ve yükleme',
  };
  for (const [text, category] of Object.entries(examples)) {
    const entry = list.find(item => item.text === text && item.category === category);
    assert.ok(entry, text);
    assert.ok(entry.locations.every(location => location.file && location.line > 0));
  }
  for (const text of ['app container bulunamadı', 'Kapı kuralı eksik:', 'Kayıt okunamadı', '6 kapılı nötr çıkış', 'Pirana sürüsü']) {
    assert.ok(!list.some(entry => entry.text === text), text);
  }
});

test('yeni arayüzü kaynaktan bulur ve değişkenli metinleri güvenli düzenler', t => {
  const root = fixture(t, ['Src/Rooms', 'Src/Core', 'hex_core', 'dev']);
  const file = join(root, 'Src/Rooms/Room42.ts');
  const original = [
    "console.warn('İç hata');",
    "const label = ready === 'oyunDurumu' ? 'On' : 'Off';",
    'sign.textContent = label;',
    "card.replaceChildren('Eşyalarını ', number, '. odada bulabilirsin');",
    'showNotice(`İlerleme ${current} / ${total}`);',
    'card.innerHTML = `<p aria-label="Açıklama">Selam</p><i class="${className}">Oda ${room}</i>`;',
    'panel.innerHTML = "<button title=\\"Kapı\\">Gir</button>";',
  ].join('\n');
  assert.deepEqual(listPrompts(root), []);
  writeFileSync(file, original);
  const list = listPrompts(root);
  const entry = text => list.find(item => item.text === text);
  assert.ok(entry('On'));
  assert.ok(entry('Off'));
  assert.ok(!entry('İç hata'));
  assert.ok(!entry('oyunDurumu'));

  const lost = entry('Eşyalarını []. odada bulabilirsin');
  assert.throws(() => editPrompt(root, lost.key, 'Eşyalarını burada bulabilirsin'), /Değer yerlerini/);
  assert.equal(readFileSync(file, 'utf8'), original);
  editPrompt(root, lost.key, 'Sandığın [] numaralı odada.');
  assert.match(readFileSync(file, 'utf8'), /replaceChildren\("Sandığın ", number, " numaralı odada\."\)/);

  const notice = entry('İlerleme [1] / [2]');
  assert.throws(() => editPrompt(root, notice.key, '[2] üzerinden [1]'), /Değer yerlerini/);
  editPrompt(root, notice.key, 'Toplanan [1] / [2]');
  assert.match(readFileSync(file, 'utf8'), /Toplanan \$\{current\} \/ \$\{total\}/);

  editPrompt(root, entry('Açıklama').key, 'aç & "kapat"');
  assert.match(readFileSync(file, 'utf8'), /aria-label="aç &amp; &quot;kapat&quot;"/);
  editPrompt(root, entry('Oda []').key, '[] numaralı <oda>');
  assert.match(readFileSync(file, 'utf8'), /\$\{room\} numaralı &lt;oda&gt;/);
  editPrompt(root, entry('Kapı').key, 'Geçit');
  assert.ok(readFileSync(file, 'utf8').includes('title=\\"Geçit\\"'));
  const doc = join(root, 'dev/prompt.md');
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('\nSelam\n', '\nmerhaba <oda>\n'));
  syncPrompts(root);
  assert.match(readFileSync(file, 'utf8'), /merhaba &lt;oda&gt;/);
  assert.ok(listPrompts(root).some(item => item.text === 'merhaba <oda>'));
});

test('taşınmış kaynak adlarında ekran kategorilerini korur', t => {
  const root = fixture(t, ['Src/Core/Ayrı', 'Src/Rooms/Ayrı']);
  writeFileSync(join(root, 'Src/Core/Ayrı/App.ts'), "panel.textContent = 'Başlangıç metni';");
  writeFileSync(join(root, 'Src/Rooms/Ayrı/Inventory.ts'), "panel.textContent = 'Oda metni';");
  const categories = new Map(listPrompts(root).map(({ text, category }) => [text, category]));
  assert.equal(categories.get('Başlangıç metni'), 'Açılış ve yükleme');
  assert.equal(categories.get('Oda metni'), 'Odalar ve cihazlar');
});

test('Blood oda adını ve kapı koşulunu düzenler, oda açıklamasını atlar', t => {
  const root = fixture(t, ['Src/Rooms', 'Src/Core', 'hex_core', 'dev']);
  const file = join(root, 'hex_core/data.blood');
  writeFileSync(file, [
    'pub const ROOM_DEFS_JSON: str = """',
    '[{"id":0,"label":"Merkez","note":"Panel açıklaması"}]',
    '""";',
    'pub const RULES_JSON: str = """',
    '{"guc":{"manual":"Güç ver"}}',
    '""";',
  ].join('\n'));
  const [rule, room] = listPrompts(root);
  assert.equal(rule.text, 'Güç ver');
  assert.equal(room.text, 'Merkez');
  editPrompt(root, room.key, 'ana "oda"');
  assert.deepEqual(listPrompts(root).map(item => item.text), ['Güç ver', 'ana "oda"']);
  assert.match(readFileSync(file, 'utf8'), /"note":"Panel açıklaması"/);
});

test('Vite Blood modülü düzeni, kayıt göçünü ve ilk rota adımını yürütür', async t => {
  const asset = readFileSync(new URL('../hex_core/hex_core.wasm', import.meta.url));
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(String(url), /hex_core\.wasm/);
    return new Response(asset);
  });
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
  t.after(() => vite.close());
  const { bootstrapCore, routeCore, coreInventory, coreRooms } = await vite.ssrLoadModule('/Src/Core/CoreBridge.ts');
  const boot = await bootstrapCore('{');
  assert.equal(boot.migrated, null);
  assert.equal(boot.initial.version, 5);
  assert.equal(boot.layout.rooms.length, 37);
  assert.deepEqual(boot.layout.neighbors[0], [6, 1, 2, 3, 4, 5]);
  assert.equal(boot.layout.edges[0][0], 'drift');

  const legacy = { version: 4, room: 24, openLocks: ['ray30'], lessons: ['Işık Çekirdeği'.repeat(1500)] };
  const { migrated } = await bootstrapCore(JSON.stringify(legacy));
  assert.equal(migrated.version, 5);
  assert.equal(migrated.room, 24);
  assert.deepEqual(migrated.lessons, legacy.lessons);
  assert.deepEqual(migrated.openLocks, ['ray30', 'exposed', 'pres', 'golge']);
  assert.deepEqual(migrated.chest, ['nails', null, null, null]);

  const route = { raw: JSON.stringify(boot.initial), room: 0, active: false, armed: false, bagFull: false };
  assert.equal(await routeCore(route), null);
  route.raw = JSON.stringify({ ...boot.initial, hasUv: true });
  assert.equal(await routeCore(route), 1);

  const fullBag = { ...boot.initial, slots: ['gear', 'wood'] };
  const reward = coreInventory({ action: 'quarantine', room: 22, state: fullBag });
  assert.equal(reward.status, 'dropped');
  assert.deepEqual(reward.state.openLocks, ['kasa']);
  assert.deepEqual(reward.pickup, { item: 'seal', room: 22, x: 0, z: 1 });
  assert.deepEqual(coreRooms({ from: 0, flags: [], visited: [0, 1, 8, 14], death: 8 }), [14]);
});

test('harita kılavuz kapsamı ile sembolleri aynı dosyaya bağlar', t => {
  const root = fixture(t, ['Src']);
  writeFileSync(join(root, 'AGENTS.md'), 'Src/A.ts');
  writeFileSync(join(root, 'Src/A.ts'), 'export function build() {}');
  writeFileSync(join(root, 'Src/B.ts'), 'export const ready = true;');
  assert.deepEqual(sourceMap(root), [
    { file: 'Src/A.ts', documented: true, symbols: ['build'] },
    { file: 'Src/B.ts', documented: false, symbols: ['ready'] },
  ]);
});

test('tür, dinamik, Tauri ve Blood bağlantılarını ayırır', async t => {
  const root = fixture(t);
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
    "import coreUrl from '../hex_core/hex_core.wasm?url';",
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
  put('hex_core/hex_core.wasm', Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]));
  put('dist/ignored.js', '');
  let graph = await dependencyTree(files, root);
  const edge = (from, to) => graph.edges.find(item => item.from === from && item.to === to)?.kinds;
  assert.deepEqual(edge('index.html', 'Src/App.ts'), ['Sayfa girişi']);
  assert.deepEqual(edge('Src/App.ts', 'Src/Room.ts'), ['Tür']);
  assert.deepEqual(edge('Src/App.ts', 'Src/Tools.ts'), ['Yayın takma adı']);
  assert.deepEqual(edge('Src/style.css', 'Src/theme.css'), ['Stil']);
  assert.deepEqual(edge('Src/App.ts', 'hex_core/hex_core.wasm'), ['İçe aktarma']);
  assert.equal(graph.nodes.find(node => node.id === 'hex_core/hex_core.wasm').lines, 0);
  assert.deepEqual(edge('Src/App.ts', 'src-tauri/src/lib.rs'), ['Tauri çağrısı']);
  assert.deepEqual(edge('src-tauri/src/lib.rs', 'hex_core/lib.blood'), ['Yerel arayüz']);
  assert.deepEqual(edge('hex_core/lib.blood', 'hex_core/data.blood'), ['Blood simgesi']);
  assert.ok(!graph.nodes.some(node => node.id === 'dist/ignored.js'));
  const before = graph.nodes.length;

  put('Src/Extra.ts', 'export const value = 42;');
  graph = await dependencyTree(files, root);
  assert.equal(graph.nodes.length, before + 1);
  assert.deepEqual(edge('Src/App.ts', 'Src/Extra.ts'), ['Dinamik', 'Dosya deseni']);
  assert.deepEqual(graph.nodes.find(node => node.id === 'Src/App.ts').unresolved, ['./missing']);
  assert.equal(graph.nodes.find(node => node.id === 'Src/Room.ts').depth, null);
  assert.equal(graph.nodes.find(node => node.id === 'Src/Extra.ts').depth, 2);
  assert.deepEqual(graph.nodes.find(node => node.id === 'Src/Extra.ts').chain, ['index.html', 'Src/App.ts', 'Src/Extra.ts']);
  assert.equal(graph.nodes.find(node => node.id === 'hex_core/data.blood').zone, 'root');
});

test('zip kataloğu sınırları uygular, arama oda ve dev grubunu seçer', async () => {
  const { files } = catalog();
  assert.ok(files.every(item => !/node_modules|\.(?:dll|wasm|lock)$|src-tauri\/icons/.test(item.file)));
  assert.ok(files.filter(item => item.file.startsWith('src-tauri/')).every(item => !item.standard));
  const graph = await dependencyTree(files.map(item => item.file));
  const find = query => search(query, { files, graph });
  const room = find('oda 5i düzenlemek istiyorum');
  assert.equal(room.get('Src/Rooms/RoomsFoundation.ts')?.level, 'match');
  assert.equal(room.get('hex_core/data.blood')?.level, 'match');
  const dev = find('dev');
  assert.equal(dev.get('dev/zip.mjs')?.level, 'match');
  assert.equal(dev.get('Src/Tools.ts')?.level, 'match');
  assert.equal(find('qqqzzz').size, 0);
});

test('sözlük oyun metninden ana kodu bulur, tarif yalnız ilgiliyi yazar', async () => {
  const file = (name, code) => ({ file: name, data: Buffer.from(code) });
  const picked = [file('a.ts', 'export function openDoor() {}\nfunction other() {}\n'), file('b.ts', 'function fuse() {\n  openDoor();\n}\n')];
  const dict = await dictionary(picked);
  const texts = [{ text: 'Sigorta yuvası', locations: [{ file: 'b.ts', line: 2 }] }];
  assert.equal(rank('sigorta', dict, texts)[0].item.name, 'fuse');
  const text = await recipe({ picked, query: 'kapı' });
  assert.match(text, /★ openDoor — `a\.ts:1-1`/);
  assert.doesNotMatch(text, /other/);
  const next = await dictionary([file('a.ts', 'export function openDoor() {}\nfunction added() {}\n')]);
  assert.ok(next.symbols.some(item => item.name === 'added'));
});

test('AGENTS.md, Level.md ve index.html her zipte zorunlu', () => {
  assert.deepEqual(catalog().files.filter(item => item.always).map(item => item.file).sort(), ['AGENTS.md', 'Level.md', 'index.html']);
});
