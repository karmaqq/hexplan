import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const MAX_BYTES = 400 * 1024;
const TEXT = /\.(?:[cm]?[jt]s|[jt]sx|css|html?|json|md|glsl|vert|frag|wgsl|txt)$/i;
const ROOT = new Set(['index.html', 'package.json', 'tsconfig.json', 'tsconfig.release.json', 'vite.config.ts']);
const ALWAYS = new Set(['AGENTS.md', 'Level.md', 'index.html']);
const HIDDEN = /(?:^|\/)(?:node_modules|dist|build|coverage|target|\.git)\/|^src-tauri\/(?:icons|gen)\/|(?:^|\/)(?:package-lock\.json|_Dosyalar\.txt|tarif\.md)$|\.(?:lock|dll|lib|wasm|exe|pdb|zip|7z|png|jpe?g|gif|webp|ico|icns|mp[34]|wav|ogg|glb|woff2?|ttf)$|^hex_core\/[^/]+\.h$/i;
const STOP = new Set('ve veya ile icin bir bu su da de mi ne gibi olan olarak daha cok az var yok degistir degistirmek degisiklik istiyorum istedigim yapmak yap ekle eklemek duzelt sorun hata dosya kod sistem oda odasi odada odanin'.split(' '));
const ALIAS = { blood: 'hex_core', tauri: 'src-tauri', rust: 'src-tauri', arayuz: 'ui', hikaye: 'story', karakter: 'player' };

export const fold = text => text.toLocaleLowerCase('tr-TR').replace(/[ışçğöü]/g, c => 'iscgou'['ışçğöü'.indexOf(c)]);
export const words = text => fold(text.replace(/([a-z])([A-Z])/g, '$1 $2')).split(/[^a-z0-9_-]+/).filter(Boolean);
const GLOSSARY = Object.fromEntries('kapi:door|ses:sound,audio|muzik:music|envanter:inventory|esya:item|canta:bag|sandik:chest|fener:flashlight,uv|kulaklik:headphone|isik:light|olum:death|kilit:lock|merdiven:ladder|lazer:laser|kamera:camera|bekci:keeper|rota:route|hedef:goal|kayit:save,state|menu:menu|yaratik:creature|tehlike:hazard|cizim:render|hareket:movement,move|girdi:input|muhur:seal|prizma:prism|metin:prompt,text|kural:rule|dunya:world|bildirim:notice'.split('|').map(pair => { const [key, list] = pair.split(':'); return [key, list.split(',')]; }));
export const stem = word => word.replace(/(?<=.{3})(?:lari|leri|lar|ler|nin|nun|inda|inde|da|de|yi|yu)$/, '');
export const same = (word, term) => word === term || (Math.min(word.length, term.length) >= 4 && (word.startsWith(term) || term.startsWith(word)));
const isDefault = file => !/\.local\.ts$/.test(file) && file !== 'dev/prompt.md' && (/\.md$/i.test(file) || ROOT.has(file) ||
  (/^(?:Src|dev)\//.test(file) && TEXT.test(file)) || /^hex_core\/.*\.blood$/.test(file));

export const roomNumbers = query => [...fold(query).matchAll(/\boda\w*\s*(\d+)|\b(\d+)\s*\.?\s*oda/g)].map(match => Number(match[1] ?? match[2]));
export const plain = query => words(fold(query)).filter(word => word.length >= 2 && !STOP.has(word) && !/^\d/.test(word)).map(stem);
export const terms = query => [...new Set(plain(query)
  .flatMap(term => [term, ...Object.entries(GLOSSARY).filter(([key]) => term.startsWith(key) && term.length - key.length <= 4).flatMap(([, list]) => list)]))];

export function gitFiles(root = process.cwd()) {
  const result = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 8e6 });
  if (result.status !== 0) throw new Error('Proje dosyaları Git üzerinden okunamadı.');
  return result.stdout.split('\0').filter(Boolean);
}

export function catalog(root = process.cwd()) {
  const files = [];
  const skipped = [];
  for (const file of gitFiles(root).sort()) {
    if (HIDDEN.test(file)) continue;
    const full = path.join(root, file);
    const stat = fs.lstatSync(full, { throwIfNoEntry: false });
    if (!stat?.isFile()) continue;
    if (stat.size > MAX_BYTES) { skipped.push(file); continue; }
    const raw = fs.readFileSync(full);
    if (raw.subarray(0, 8000).includes(0)) continue;
    const data = Buffer.from(raw.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), 'utf8');
    files.push({ file, data, bytes: data.length, tokens: Math.round(data.length / 3.5), standard: isDefault(file), always: ALWAYS.has(file) });
  }
  return { files, skipped };
}

export function search(query, { files, graph, map = [], core = [], root = process.cwd() }) {
  const known = new Set(files.map(item => item.file));
  const hits = new Map();
  const seeds = new Set();
  const add = (file, reason, expand = true) => {
    if (!known.has(file)) return;
    if (!hits.has(file)) hits.set(file, { level: 'match', reason });
    if (expand) seeds.add(file);
  };
  const read = file => { try { return fs.readFileSync(path.join(root, file), 'utf8'); } catch { return ''; } };
  for (const entry of core) add(entry.item.file, (entry === core[0] ? '★ Ana kod: ' : 'Hedef: ') + entry.item.name);
  const rooms = roomNumbers(query);
  const guide = read('AGENTS.md');
  const index = guide.split(/^## Oda indeksi[ \t]*\r?$/m)[1]?.split(/^## /m)[0] ?? read('YAPI_RAPORU.md');
  for (const room of rooms) {
    const file = new RegExp('\\|\\s*' + room + '\\s*\\|\\s*`([^`]+)`').exec(index)?.[1];
    if (!file) continue;
    add(file, `Oda ${room} tema dosyası`);
    add('hex_core/data.blood', `Oda ${room} verisi`, false);
  }
  const wanted = terms(query);
  const rows = (guide.split(/^## Yönlendirme.*$/m)[1]?.split(/^## /m)[0] ?? '').split('\n').filter(row => row.startsWith('|')).slice(2);
  for (const row of rows) {
    const [, task = '', targets = '', symbols = ''] = row.split('|');
    if (task.includes('Belirli bir oda')) continue;
    const keys = words(task + ' ' + symbols);
    if (!wanted.some(term => keys.some(key => same(key, term)))) continue;
    for (const match of targets.matchAll(/`([^`]+)`/g)) add(match[1], 'AGENTS: ' + task.trim());
  }
  const symbols = new Map(map.map(entry => [entry.file, entry.symbols.map(fold)]));
  for (const { file } of files) {
    const segments = fold(file).split('/');
    const folders = segments.slice(0, -1);
    const names = words(path.posix.basename(file).replace(/\.[^.]+$/, ''));
    for (const term of wanted) {
      const target = ALIAS[term] ?? term;
      if (file !== 'dev/prompt.md' && (folders.includes(target) || (target === 'dev' && file === 'Src/Tools.ts'))) add(file, `${target} grubu`, false);
      else if (names.some(name => same(name, term)) || segments.at(-1) === term) add(file, 'Ad eşleşmesi: ' + term);
      else if (term.length >= 5 && symbols.get(file)?.some(symbol => symbol.includes(term))) add(file, 'Sembol eşleşmesi: ' + term);
    }
  }
  for (const edge of graph?.edges ?? []) {
    if (!seeds.has(edge.from) || !known.has(edge.to) || hits.has(edge.to) || edge.kinds.every(kind => kind === 'Tür')) continue;
    hits.set(edge.to, { level: 'dep', reason: 'Bağımlılık: ' + path.posix.basename(edge.from) });
  }
  return hits;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);

    locals.push(lh, nameBuf, body);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export function writeZip(out, picked, guide, root = process.cwd()) {
  const buf = buildZip([{ name: 'tarif.md', data: Buffer.from(guide, 'utf8') }, ...picked.map(item => ({ name: item.file, data: item.data }))]);
  fs.writeFileSync(path.join(root, out), buf);
  const ignore = path.join(root, '.gitignore');
  const text = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  if (!/^\*\.zip\s*$/m.test(text)) fs.writeFileSync(ignore, text + (text && !text.endsWith('\n') ? '\n' : '') + '*.zip\n');
  const bytes = picked.reduce((sum, item) => sum + item.bytes, Buffer.byteLength(guide));
  return { size: buf.length, count: picked.length, bytes, tokens: Math.round(bytes / 3.5) };
}
