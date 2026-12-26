import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const WARN_LINES = 800;
const MAX_LINES = 1000;
const BUILD_DIR = 'node_modules/.hexplan-panel';

const read = (p) => {
  try {
    return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
};

const fileStat = (p) => {
  if (!p) return null;
  try {
    const s = fs.statSync(p);
    return { name: path.basename(p), size: s.size, mtime: s.mtimeMs };
  } catch {
    return null;
  }
};

const fileCache = new Map();

function inspectFile(tools, file) {
  const st = fs.statSync(file);
  const hit = fileCache.get(file);
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit;
  const text = read(file);
  let comments = 0;
  try {
    comments = tools.countComments(text, path.extname(file).toLowerCase());
  } catch {}
  const lines = text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0;
  const rec = { file: tools.posix(file), name: path.basename(file), mtime: st.mtimeMs, size: st.size, lines, comments };
  fileCache.set(file, rec);
  return rec;
}

function sourceRecords(tools) {
  const records = [];
  if (fs.existsSync('Src')) tools.walk('Src', (f) => tools.codeExt.has(path.extname(f).toLowerCase()) && records.push(inspectFile(tools, f)));
  if (fs.existsSync('index.html')) records.push(inspectFile(tools, 'index.html'));
  return records;
}

const checks = {
  ts: { state: 'wait', count: 0, first: '' },
  build: { state: 'wait', size: 0, first: '' },
  signature: '',
  running: false,
};

function shell(command) {
  return new Promise((resolve) => {
    let out = '';
    const child = spawn(command, { shell: true, windowsHide: true });
    const timer = setTimeout(() => child.kill(), 120000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', () => resolve({ code: 1, out }));
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

function bundleSize() {
  const dir = path.join(BUILD_DIR, 'assets');
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + fs.statSync(path.join(dir, f)).size, 0);
}

async function runChecks(tools, records) {
  const signature = records.map((r) => `${r.file}:${r.mtime}`).join('|') + fileStat('tsconfig.json')?.mtime;
  if (checks.running || signature === checks.signature) return;
  checks.running = true;
  checks.signature = signature;

  const ts = await shell('npx --no-install tsc --noEmit --pretty false');
  const errors = tools.stripAnsi(ts.out).split('\n').filter((l) => /error TS\d+/.test(l));
  checks.ts = ts.code === 0
    ? { state: 'ok', count: 0, first: '' }
    : { state: 'bad', count: errors.length || 1, first: (errors[0] || ts.out.trim().split('\n')[0] || 'tsc çalışmadı').trim() };

  const build = await shell(`npx --no-install vite build --outDir ${BUILD_DIR} --emptyOutDir --logLevel error`);
  checks.build = build.code === 0
    ? { state: 'ok', size: bundleSize(), first: '' }
    : { state: 'bad', size: 0, first: tools.stripAnsi(build.out).trim().split('\n')[0] || 'build çalışmadı' };
  checks.running = false;
}

const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' };
const base = ['-c', 'core.quotepath=false'];

const gitRead = (args) => {
  const r = spawnSync('git', [...base, ...args], { encoding: 'utf8', timeout: 4000, env, maxBuffer: 8e6 });
  return r.status === 0 ? r.stdout.trimEnd() : null;
};

const git = (...args) => new Promise((resolve) => {
  let out = '';
  const child = spawn('git', [...base, ...args], { env, windowsHide: true, timeout: 120000 });
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('error', (e) => resolve({ ok: false, out: String(e) }));
  child.on('close', (code) => resolve({ ok: code === 0, out: out.trim() }));
});

async function must(...args) {
  const r = await git(...args);
  if (!r.ok) throw new Error(r.out.split('\n').slice(-6).join('\n') || `git ${args[0]} başarısız`);
  return r.out;
}

function changes() {
  const parts = (gitRead(['status', '--porcelain', '-z', '-uall']) || '').split('\0');
  const stats = new Map();
  for (const row of (gitRead(['diff', '--numstat', '--no-renames', '-z', 'HEAD']) || '').split('\0')) {
    const [add, del, file] = row.split('\t');
    if (file) stats.set(file, { add, del });
  }
  const list = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    const code = parts[i].slice(0, 2);
    const path = parts[i].slice(3);
    const old = /[RC]/.test(code) ? parts[++i] : null;
    const kind = /U|AA|DD/.test(code) ? 'C' : code === '??' ? 'A' : code.includes('R') ? 'R' : code.includes('D') ? 'D' : code.includes('A') ? 'A' : 'M';
    list.push({ path, old, kind, ...stats.get(path) });
  }
  return list;
}

const stashes = () => (gitRead(['stash', 'list', '--format=%gd%x1f%H%x1f%s']) || '').split('\n').filter(Boolean).map((l) => {
  const [ref, hash, text] = l.split('\x1f');
  return { ref, hash, text };
});

const unpushedSet = () => {
  const r = gitRead(['rev-list', '@{u}..HEAD']);
  return r === null ? null : new Set(r.split('\n').filter(Boolean));
};

let gitCache = { at: 0, data: null };

function gitInfo() {
  if (Date.now() - gitCache.at < 2000) return gitCache.data;
  let data = null;
  if (gitRead(['rev-parse', '--git-dir']) !== null) {
    const unpushed = unpushedSet();
    const behind = gitRead(['rev-list', '--count', 'HEAD..@{u}']);
    const commits = (gitRead(['log', '-5', '--format=%H%x1f%s%x1f%an%x1f%ct']) || '').split('\n').filter(Boolean).map((l) => {
      const [hash, message, author, time] = l.split('\x1f');
      return { hash, message, author, time: time * 1000, pushed: unpushed ? !unpushed.has(hash) : false };
    });
    const remote = gitRead(['remote', 'get-url', 'origin']) || '';
    const web = /(?:@|\/\/(?:[^@/]*@)?)(github\.com|gitlab\.com)[:/](.+?)(?:\.git)?$/.exec(remote);
    data = {
      branch: gitRead(['branch', '--show-current']) || 'HEAD (kopuk)',
      branches: (gitRead(['for-each-ref', 'refs/heads', '--format=%(refname:short)']) || '').split('\n').filter(Boolean),
      files: changes(),
      unpushed: unpushed ? unpushed.size : null,
      behind: behind === null ? null : Number(behind),
      commits,
      stashes: stashes().slice(0, 5),
      web: web ? `https://${web[1]}/${web[2]}` : '',
      lastMessage: commits[0]?.message || '',
      lastTime: commits[0]?.time || null,
    };
  }
  gitCache = { at: Date.now(), data };
  return data;
}

async function sync() {
  if (!gitRead(['remote'])) return 'Uzak depo tanımlı değil, değişiklikler yalnızca yerelde.';
  const branch = gitRead(['branch', '--show-current']);
  if (!branch) throw new Error('Bir dala bağlı değilsin, önce dal seç.');
  if (gitRead(['rev-parse', '--abbrev-ref', '@{u}']) === null) {
    await must('push', '-u', 'origin', branch);
    return 'Dal uzak depoya yüklendi.';
  }
  const pull = await git('pull', '--rebase', '--autostash');
  if (!pull.ok) {
    await git('rebase', '--abort');
    throw new Error('Eşitleme durdu (çakışma veya bağlantı sorunu). Commitin yerelde duruyor.\n' + pull.out);
  }
  if (changes().some((f) => f.kind === 'C')) throw new Error('Eşitlendi ama yerel değişikliklerde çakışma var. Dosyaları düzelt.');
  await must('push');
  return 'Eşitlendi.';
}

async function backup(label, paths = []) {
  const specs = paths.map((p) => ':(literal)' + p);
  if (specs.length) await must('reset', '-q', '--', ...specs);
  await must('stash', 'push', '-u', '-m', `Panel yedeği: ${label}`, ...(specs.length ? ['--', ...specs] : []));
}

const clean = () => {
  if (changes().length) throw new Error('Önce değişiklikleri commit et veya "Son commite dön" kullan.');
};

const validHash = (hash) => {
  if (!/^[0-9a-f]{40}$/.test(hash || '')) throw new Error('Geçersiz commit');
  return hash;
};

const actions = {
  async commit({ message }) {
    if (!message?.trim()) throw new Error('Commit mesajı yaz.');
    const files = changes();
    if (files.some((f) => f.kind === 'C')) throw new Error('Çakışmalı dosya var, önce düzelt.');
    if (files.length) {
      await must('add', '-A');
      await must('commit', '-m', message.trim());
    }
    return 'Commit tamam. ' + (await sync());
  },
  sync,
  async fetch() {
    await must('fetch', '--all', '--prune');
    return 'Uzak depo kontrol edildi.';
  },
  async discardAll() {
    if (!changes().length) return 'Zaten son commitle aynı.';
    await backup('son commite dönüş');
    return 'Son commite dönüldü. Değişiklikler "Yedekler" listesinde.';
  },
  async discardFile({ file }) {
    const f = changes().find((c) => c.path === file);
    if (!f) throw new Error('Dosya listede yok.');
    await backup(f.path, f.old ? [f.old, f.path] : [f.path]);
    return 'Dosya geri alındı, kopyası "Yedekler" listesinde.';
  },
  async restore({ hash }) {
    const s = stashes().find((x) => x.hash === hash);
    if (!s) throw new Error('Yedek bulunamadı.');
    await must('stash', 'pop', s.ref);
    return 'Yedek geri getirildi.';
  },
  async revert({ hash }) {
    clean();
    const r = await git('revert', '--no-edit', validHash(hash));
    if (!r.ok) {
      await git('revert', '--abort');
      throw new Error('Bu commit otomatik geri alınamadı.\n' + r.out);
    }
    return 'Commit tersine çevrildi. Yüklemek için Eşitle.';
  },
  async goto({ hash }) {
    validHash(hash);
    if (changes().length) await backup('eski sürüme dönmeden önce');
    await must('restore', `--source=${hash}`, '--staged', '--worktree', '--', ':/');
    if (!changes().length) return 'Dosyalar zaten o sürümle aynı.';
    await must('commit', '-m', `Geri dönüş: ${hash.slice(0, 7)} sürümü`);
    return 'O sürüme dönüldü (yeni commit olarak). Yüklemek için Eşitle.';
  },
  async undoLast({ hash }) {
    if (gitRead(['rev-parse', 'HEAD']) !== validHash(hash)) throw new Error('Liste eskimiş, tekrar dene.');
    if (unpushedSet()?.has(hash) === false) throw new Error('Bu commit yüklenmiş. "Tersine çevir" kullan.');
    await must('reset', '--soft', 'HEAD~1');
    return 'Commit kaldırıldı, değişiklikler duruyor.';
  },
  async branch({ hash, name }) {
    await must('check-ref-format', '--branch', name || '');
    await must('switch', '-c', name, validHash(hash));
    return `${name} dalı açıldı.`;
  },
  async switch({ name }) {
    if (!gitInfo()?.branches.includes(name)) throw new Error('Dal bulunamadı.');
    await must('switch', name);
    return `${name} dalına geçildi.`;
  },
  async diff({ file, hash }) {
    if (hash) return must('show', '--stat', '--patch', validHash(hash));
    const f = changes().find((c) => c.path === file);
    if (!f) throw new Error('Dosya listede yok.');
    const text = await must('diff', 'HEAD', '--', ...[f.old, f.path].filter(Boolean).map((p) => ':(literal)' + p));
    return text || fs.readFileSync(`${gitRead(['rev-parse', '--show-toplevel'])}/${f.path}`, 'utf8');
  },
};

let busy = false;

export async function gitAction(body) {
  if (!Object.hasOwn(actions, body.a)) return { ok: false, text: 'Bilinmeyen işlem' };
  if (busy) return { ok: false, text: 'Başka bir git işlemi sürüyor.' };
  busy = true;
  try {
    return { ok: true, text: String(await actions[body.a](body)).slice(0, 60000) };
  } catch (error) {
    return { ok: false, text: error.message };
  } finally {
    busy = false;
    gitCache.at = 0;
  }
}

function hexCoords() {
  const dirs = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
  const cells = [[0, 0]];
  for (let ring = 1; ring <= 3; ring++) {
    let q = ring;
    let r = -ring;
    const around = [];
    for (let side = 0; side < 6; side++) {
      const [dq, dr] = dirs[(2 + side) % 6];
      for (let step = 0; step < ring; step++) {
        around.push([q, r]);
        q += dq;
        r += dr;
      }
    }
    cells.push(...around.slice(ring), ...around.slice(0, ring));
  }
  return cells;
}

function gameInfo() {
  const world = read('Src/Core/World.ts');
  const builder = read('Src/Rooms/RoomBuilder.ts');
  const design = read('Level.md');

  const labels = new Map([...world.matchAll(/\{\s*id:\s*(\d+),\s*label:\s*'([^']*)'/g)].map((m) => [Number(m[1]), m[2]]));

  const built = new Set();
  const modules = /const MODULES[^=]*=\s*\[([^\]]*)\]/.exec(builder)?.[1] || '';
  for (const m of modules.matchAll(/\broom(\d+)\b/g)) built.add(Number(m[1]));
  if (modules.includes('chestRooms')) {
    const chest = /CHEST_ROOMS[^=]*=\s*\[([^\]]*)\]/.exec(world)?.[1] || '';
    for (const id of chest.split(',')) if (id.trim()) built.add(Number(id));
  }

  const rooms = hexCoords().map(([q, r], id) => ({ id, q, r, label: labels.get(id) || '', built: built.has(id) }));

  const items = [];
  const table = design.split('## Eşyalar')[1]?.split('\n## ')[0] || '';
  for (const row of table.split('\n').filter((l) => l.startsWith('|')).slice(2)) {
    const cells = row.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length > 1) items.push({ name: cells[0], done: cells.at(-1) === 'var' });
  }

  const todo = (design.split('## Açık işler')[1]?.split('\n## ')[0] || '')
    .split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));

  const codeDoors = new Set();
  const doorTable = /const TABLE = `([^`]*)`/.exec(world)?.[1] || '';
  for (const m of doorTable.matchAll(/(\d+)-(\d+)[APLSTK]/g)) codeDoors.add([Number(m[1]), Number(m[2])].sort((a, b) => a - b).join('-'));

  const docDoors = new Set();
  const issues = [];
  for (const block of design.split('\n### ').slice(1)) {
    const head = /^(\d+)\.[^\n]*\((Kurulu|Boş)\)/.exec(block);
    if (!head) continue;
    const id = Number(head[1]);
    const doors = /\*\*Kapılar:\*\* ([^\n]*)/.exec(block)?.[1] || '';
    for (const m of doors.matchAll(/(?:^|, )(\d+) \(/g)) docDoors.add([id, Number(m[1])].sort((a, b) => a - b).join('-'));
    if ((head[2] === 'Kurulu') !== built.has(id)) issues.push(`Oda ${id}: Level.md "${head[2]}" diyor, kod farklı`);
  }
  if (design && codeDoors.size) {
    for (const d of codeDoors) if (!docDoors.has(d)) issues.push(`Kapı ${d} kodda var, Level.md'de yok`);
    for (const d of docDoors) if (!codeDoors.has(d)) issues.push(`Kapı ${d} Level.md'de var, kodda yok`);
  }

  return { rooms, items, todo, issues, doors: codeDoors.size };
}

async function status(tools) {
  const records = sourceRecords(tools);
  runChecks(tools, records).catch(() => (checks.running = false));

  const folders = new Map();
  for (const r of records) {
    const parts = r.file.split('/');
    const key = parts.length > 2 ? parts[1] : parts[0];
    folders.set(key, (folders.get(key) || 0) + r.lines);
  }

  let pkg = {};
  try {
    pkg = tools.readJson('package.json');
  } catch {}

  const newest = records.reduce((max, r) => Math.max(max, r.mtime), 0);
  const artifact = (p) => {
    const stat = fileStat(p);
    return stat && { ...stat, stale: stat.mtime < newest };
  };

  return {
    time: Date.now(),
    name: pkg.name || path.basename(process.cwd()),
    version: pkg.version || '',
    fileCount: records.length,
    lineCount: records.reduce((sum, r) => sum + r.lines, 0),
    commentCount: records.reduce((sum, r) => sum + r.comments, 0),
    commentFiles: records.filter((r) => r.comments).map((r) => r.name),
    largest: [...records].sort((a, b) => b.lines - a.lines).slice(0, 10).map(({ file, name, lines }) => ({ file, name, lines })),
    folders: [...folders].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines),
    limits: { warn: WARN_LINES, max: MAX_LINES },
    ts: checks.ts,
    build: checks.build,
    checking: checks.running,
    game: gameInfo(),
    git: gitInfo(),
    server: await tools.probe(),
    serverUrl: tools.devUrl,
    exe: artifact(tools.findExe()),
    setup: artifact(tools.findInstaller()),
    zip: artifact(fs.existsSync(tools.zipName()) ? tools.zipName() : null),
  };
}

const PANEL_HTML = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<title>Hexplan Panel</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0d1117;--card:#161b22;--line:#252c36;--text:#e6edf3;--dim:#8b949e;--accent:#2dd4bf;--warn:#f59e0b;--bad:#f87171;--good:#34d399}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:18px 24px 24px;min-width:780px}
header{display:flex;align-items:center;gap:12px;margin-bottom:14px}
h1{font-size:18px;font-weight:600}
.sub{color:var(--dim);font-size:12px}
.spacer{flex:1}
.dot{width:9px;height:9px;border-radius:50%;background:var(--good)}
.dot.off{background:var(--bad)}
#alerts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.chip{border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:12px;background:var(--card);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip.bad{border-color:var(--bad);color:var(--bad)}
.chip.warn{border-color:var(--warn);color:var(--warn)}
.chip.ok{border-color:var(--good);color:var(--good)}
.grid{display:grid;gap:12px;margin-bottom:12px}
.g5{grid-template-columns:repeat(5,minmax(0,1fr))}
.g3{grid-template-columns:1.15fr 1fr 1.15fr}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:13px 16px;min-width:0}
.label{color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.8px;margin-bottom:6px}
.big{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums;line-height:32px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.note{color:var(--dim);font-size:12px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ok{color:var(--good)}
.warn{color:var(--warn)}
.bad{color:var(--bad)}
.muted{color:var(--dim)}
#map svg{display:block;width:100%;max-height:420px}
#map polygon{fill:#1d242e;stroke:var(--bg);stroke-width:1.5}
#map .built polygon{fill:var(--accent)}
#map text{fill:var(--dim);font-size:9px;text-anchor:middle;dominant-baseline:central;pointer-events:none}
#map .built text{fill:#04201c;font-weight:700}
#map g:hover polygon{stroke:var(--text)}
#items{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:12px;margin-bottom:14px}
#items div:before{content:'○ ';color:var(--dim)}
#items div{color:var(--dim)}
#items div.done{color:var(--text)}
#items div.done:before{content:'● ';color:var(--accent)}
#todo{padding-left:16px;font-size:12px}
#todo li{margin:4px 0}
.bar{display:grid;grid-template-columns:130px 1fr 44px;align-items:center;gap:10px;margin:6px 0;font-size:12px}
.bar .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .track{height:8px;background:var(--line);border-radius:4px;overflow:hidden}
.bar .fill{height:100%;background:var(--accent);border-radius:4px}
.bar .num{text-align:right;color:var(--dim);font-variant-numeric:tabular-nums}
#folders{font-size:12px;color:var(--dim);margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
#folders span{margin-right:14px;white-space:nowrap}
#folders b{color:var(--text);font-weight:600}
.actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.g2{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr)}
.row{display:flex;align-items:center;gap:8px;padding:4px 0;font-size:12px;border-bottom:1px solid var(--line)}
.row .grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.scroll{height:220px;overflow:auto;margin-bottom:8px}
.A{color:var(--good)}.M{color:var(--warn)}.D{color:var(--bad)}.R{color:#60a5fa}.C{color:#e879f9}
.mini{padding:2px 8px;font-size:11px;border-radius:6px;white-space:nowrap}
.main{background:var(--accent);color:#04201c;font-weight:600;text-align:center}
.danger{border-color:var(--bad);color:var(--bad);text-align:center;font-weight:600}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
input,select{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
#msg{width:100%}
dialog{margin:auto;width:85vw;max-height:80vh;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:16px}
pre{font:12px/1.4 Consolas,monospace;white-space:pre-wrap}
button{all:unset;cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
button:hover,button:focus-visible{border-color:var(--accent)}
button b{display:block;font-size:13px}
button small{color:var(--dim);font-size:11px}
#toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:var(--accent);color:#04201c;padding:7px 14px;border-radius:8px;font-size:13px;opacity:0;pointer-events:none}
#toast.show{opacity:1}
@media(max-width:1250px){.g3,.g2{grid-template-columns:1fr 1fr}.g5{grid-template-columns:repeat(3,minmax(0,1fr))}.actions{grid-template-columns:repeat(4,1fr)}}
</style>
</head>
<body>
<header>
<div class="dot off" id="live"></div>
<h1>Hexplan · Proje Durumu</h1>
<div class="sub" id="time"></div>
<div class="spacer"></div>
<div class="sub" id="check"></div>
</header>
<div id="alerts"></div>
<div class="grid g5" id="top"></div>
<div class="grid g2" id="git">
<div class="card"><div class="label" id="chlabel">Değişiklikler</div><div class="scroll" id="changes"></div>
<input id="msg" placeholder="Commit mesajı (Enter: commit ve eşitle)" autocomplete="off">
<div class="tools"><button class="mini main" data-a="commit">Commit ve eşitle</button><button class="mini" data-a="sync">Eşitle</button><button class="mini" data-a="fetch">Uzağı kontrol et</button><button class="mini danger" data-a="discardAll">↶ Son commite dön</button></div></div>
<div class="card"><div class="label">Son 5 commit</div><div id="commits"></div>
<div class="tools"><select id="branches" title="Dal değiştir"></select><a id="web" class="sub" target="_blank" rel="noopener">Depoyu aç ↗</a></div>
<div class="label" style="margin-top:12px">Yedekler</div><div id="stashes"></div></div>
</div>
<div class="grid g3">
<div class="card"><div class="label" id="maplabel">Petek haritası</div><div id="map"></div></div>
<div class="card"><div class="label" id="itemlabel">Eşyalar</div><div id="items"></div><div class="label">Açık işler</div><ul id="todo"></ul></div>
<div class="card"><div class="label">En büyük dosyalar · satır</div><div id="files"></div><div id="folders"></div></div>
</div>
<div class="grid g5" id="bottom"></div>
<div class="actions" id="actions"></div>
<div id="toast"></div>
<dialog id="dlg"><form method="dialog"><button class="mini">Kapat</button></form><pre id="out"></pre></dialog>
<script>
var TOKEN='__TOKEN__';
var ACTIONS=[['tarayici','Tarayıcı','Brave ile aç'],['oyna','Oyna','derle ve aç'],['exe','Exe','yalnız derle'],['kurulum','Kurulum','derle ve kur'],['yorum','Yorum','temizle'],['zip','Zip','Claude paketi'],['duzelt','Yolfix','importları düzelt'],['sunucu','Sunucu','Vite önizleme'],['hazirla','Hazırla','paket ve ayar'],['menu','Araçlar','menü']];
function $(id){return document.getElementById(id);}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('tr-TR');}
function size(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';}
function ago(ms){if(!ms)return '—';var s=Math.round((Date.now()-ms)/1000);if(s<45)return 'az önce';if(s<3600)return Math.round(s/60)+' dk önce';if(s<86400)return Math.round(s/3600)+' sa önce';return Math.round(s/86400)+' gün önce';}
function card(label,big,note,cls){return '<div class="card"><div class="label">'+esc(label)+'</div><div class="big '+(cls||'')+'">'+esc(big)+'</div><div class="note" title="'+esc(note||'')+'">'+esc(note||'')+'</div></div>';}
function chip(cls,text){return '<div class="chip '+cls+'" title="'+esc(text)+'">'+esc(text)+'</div>';}
function artifact(label,f,empty){if(!f)return card(label,'Yok',empty,'muted');return card(label,f.stale?'Eski':'Güncel',ago(f.mtime)+' · '+size(f.size),f.stale?'warn':'ok');}
function alerts(d){
var a=[],g=d.git;
if(d.ts.state==='bad')a.push(chip('bad',d.ts.count+' TypeScript hatası: '+d.ts.first));
if(d.build.state==='bad')a.push(chip('bad','Build başarısız: '+d.build.first));
d.largest.forEach(function(f){if(f.lines>d.limits.max)a.push(chip('bad',f.name+' '+d.limits.max+' satırı geçti'));});
d.game.issues.slice(0,4).forEach(function(t){a.push(chip('warn',t));});
if(d.game.issues.length>4)a.push(chip('warn','+'+(d.game.issues.length-4)+' tutarsızlık daha'));
if(g&&g.files.length)a.push(chip('warn','Commit bekliyor: '+g.files.slice(0,3).map(function(f){return f.path;}).join(', ')+(g.files.length>3?' …':'')));
if(g&&g.unpushed)a.push(chip('warn',g.unpushed+' commit push edilmedi'));
if(d.exe&&d.exe.stale)a.push(chip('warn','Exe son koddan eski'));
if(d.setup&&d.setup.stale)a.push(chip('warn','Kurulum paketi son koddan eski'));
if(d.commentCount)a.push(chip('warn',d.commentCount+' yorum satırı: '+d.commentFiles.join(', ')));
if(!a.length)a.push(chip(d.ts.state==='wait'?'':'ok',d.ts.state==='wait'?'Kontrol ediliyor…':'Her şey yolunda'));
return a.join('');
}
function hexMap(rooms){
var R=24,out='';
rooms.forEach(function(o){
var x=R*Math.sqrt(3)*(o.q+o.r/2),y=R*1.5*o.r,pts=[];
for(var i=0;i<6;i++){var a=Math.PI/6+i*Math.PI/3;pts.push((x+R*Math.cos(a)).toFixed(1)+','+(y+R*Math.sin(a)).toFixed(1));}
out+='<g class="'+(o.built?'built':'')+'"><title>'+o.id+'. '+esc(o.label)+(o.built?' · kurulu':' · boş')+'</title><polygon points="'+pts.join(' ')+'"/><text x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'">'+o.id+'</text></g>';
});
return '<svg viewBox="-150 -134 300 268">'+out+'</svg>';
}
var ASK={discardAll:'Commit edilmemiş tüm değişiklikler kaldırılıp son commite dönülecek. Yedeği saklanır. Devam?',discardFile:'Bu dosyadaki değişiklik geri alınsın mı? Yedeği saklanır.',revert:'Bu commitin yaptığını tersine çeviren yeni bir commit oluşturulsun mu?',goto:'Proje dosyaları bu commitin haline getirilsin mi? Geçmiş silinmez.',undoLast:'Son commit kaldırılsın mı? Değişiklikler dosyalarda kalır.'};
var lastGit='';
function btn(a,label,attr){return '<button class="mini" data-a="'+a+'" '+(attr||'')+'>'+label+'</button>';}
function renderGit(g){
$('git').style.display=g?'':'none';
if(!g)return;
var key=JSON.stringify(g);if(key===lastGit)return;lastGit=key;
$('chlabel').textContent='Son committen beri · '+g.files.length+' dosya'+(g.unpushed?' · ↑'+g.unpushed:'')+(g.behind?' · ↓'+g.behind:'');
var names={A:'yeni',M:'değişti',D:'silindi',R:'taşındı',C:'çakışma'};
$('changes').innerHTML=g.files.map(function(f){var p=esc(f.path);return '<div class="row '+f.kind+'"><b style="width:52px">'+names[f.kind]+'</b><span class="grow" data-a="diff" data-file="'+p+'" title="'+p+'">'+p+'</span>'+(f.add?'<span class="ok">+'+f.add+'</span><span class="bad">−'+f.del+'</span>':'')+btn('discardFile','↶','data-file="'+p+'" title="Geri al"')+'</div>';}).join('')||'<div class="muted">Değişiklik yok</div>';
$('commits').innerHTML=g.commits.map(function(c,i){var h='data-hash="'+c.hash+'"';return '<div class="row"><code class="muted">'+c.hash.slice(0,7)+'</code><span class="grow" data-a="diff" '+h+' title="'+esc(c.message+' · '+c.author)+'">'+(c.pushed?'':'↑ ')+esc(c.message)+'</span><span class="muted">'+ago(c.time)+'</span>'+btn('copy','Kopyala',h)+btn('branch','Dal aç',h)+btn('revert','Tersine çevir',h)+(i?btn('goto','Buraya dön',h):c.pushed?'':btn('undoLast','Commiti kaldır',h))+'</div>';}).join('')||'<div class="muted">Henüz commit yok</div>';
$('stashes').innerHTML=g.stashes.map(function(s){return '<div class="row"><span class="grow" title="'+esc(s.text)+'">'+esc(s.text)+'</span>'+btn('restore','Geri getir','data-hash="'+s.hash+'"')+'</div>';}).join('')||'<div class="muted">Yedek yok</div>';
$('branches').innerHTML=g.branches.map(function(b){return '<option'+(b===g.branch?' selected':'')+'>'+esc(b)+'</option>';}).join('');
$('web').href=g.web;$('web').style.display=g.web?'':'none';
}
function show(text){$('out').textContent=text;$('dlg').showModal();}
function gitRun(body){
if(ASK[body.a]&&!confirm(ASK[body.a]))return;
if(body.a!=='diff')toast('Çalışıyor…');
fetch('/api/git',{method:'POST',headers:{'x-token':TOKEN},body:JSON.stringify(body)}).then(function(r){return r.json();}).then(function(r){
if(!r.ok||body.a==='diff')show(r.text);else{toast(r.text);if(body.a==='commit')$('msg').value='';}
tick();}).catch(function(){toast('İşlem başarısız');});
}
document.addEventListener('click',function(e){
var el=e.target.closest('[data-a]');if(!el)return;
var b={a:el.dataset.a,file:el.dataset.file,hash:el.dataset.hash};
if(b.a==='copy'){navigator.clipboard.writeText(b.hash);toast('Commit id kopyalandı');return;}
if(b.a==='branch'){b.name=prompt('Yeni dal adı');if(!b.name)return;}
if(b.a==='commit')b.message=$('msg').value;
gitRun(b);
});
$('msg').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.isComposing)gitRun({a:'commit',message:this.value});});
$('branches').addEventListener('change',function(){lastGit='';gitRun({a:'switch',name:this.value});});
function render(d){
renderGit(d.git);
$('live').className='dot';
$('time').textContent=d.name+(d.version?' v'+d.version:'')+' · '+new Date(d.time).toLocaleTimeString('tr-TR');
$('check').textContent=d.checking?'TypeScript ve build kontrol ediliyor…':'canlı';
$('alerts').innerHTML=alerts(d);
var g=d.game,built=g.rooms.filter(function(r){return r.built;}).length,done=g.items.filter(function(i){return i.done;}).length,git=d.git;
var ts=d.ts.state==='ok'?['Temiz','0 hata','ok']:d.ts.state==='bad'?[d.ts.count+' hata',d.ts.first,'bad']:['…','kontrol ediliyor','muted'];
var bd=d.build.state==='ok'?['Geçti','paket '+size(d.build.size),'ok']:d.build.state==='bad'?['Kaldı',d.build.first,'bad']:['…','kontrol ediliyor','muted'];
$('top').innerHTML=card('Oyun ilerlemesi','%'+Math.round(built/g.rooms.length*100),built+' / '+g.rooms.length+' oda kurulu · '+g.doors+' kapı')+card('TypeScript',ts[0],ts[1],ts[2])+card('Build',bd[0],bd[1],bd[2])+(git?card('Git · '+git.branch,git.files.length?git.files.length+' değişiklik':git.unpushed?git.unpushed+' push bekliyor':'Temiz',git.lastMessage+' · '+ago(git.lastTime),git.files.length||git.unpushed?'warn':'ok'):card('Git','Yok','depo bulunamadı','muted'))+card('Kod',num(d.lineCount)+' satır',d.fileCount+' dosya · '+d.commentCount+' yorum');
$('maplabel').textContent='Petek haritası · '+built+' / '+g.rooms.length;
$('map').innerHTML=hexMap(g.rooms);
$('itemlabel').textContent='Eşyalar · '+done+' / '+g.items.length;
$('items').innerHTML=g.items.map(function(i){return '<div class="'+(i.done?'done':'')+'">'+esc(i.name)+'</div>';}).join('');
$('todo').innerHTML=g.todo.map(function(t){return '<li>'+esc(t)+'</li>';}).join('');
$('files').innerHTML=d.largest.map(function(f){var c=f.lines>d.limits.max?'var(--bad)':f.lines>d.limits.warn?'var(--warn)':'var(--accent)';return '<div class="bar"><div class="name" title="'+esc(f.file)+'">'+esc(f.name)+'</div><div class="track"><div class="fill" style="width:'+Math.min(100,f.lines/d.limits.max*100)+'%;background:'+c+'"></div></div><div class="num">'+num(f.lines)+'</div></div>';}).join('');
$('folders').innerHTML=d.folders.map(function(f){return '<span>'+esc(f.name)+' <b>'+num(f.lines)+'</b></span>';}).join('');
$('bottom').innerHTML=artifact('Exe',d.exe,'henüz derlenmedi')+artifact('Kurulum paketi',d.setup,'henüz üretilmedi')+artifact('Claude zip',d.zip,'henüz üretilmedi')+card('Önizleme sunucusu',d.server?'Açık':'Kapalı',d.serverUrl,d.server?'ok':'muted')+card('Belge ve kod',g.issues.length?g.issues.length+' fark':'Uyumlu','Level.md ↔ kapılar ve odalar',g.issues.length?'warn':'ok');
}
function toast(t){var el=$('toast');el.textContent=t;el.className='show';setTimeout(function(){el.className='';},1800);}
function run(k){fetch('/api/calis?k='+k,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){toast(r.ok?'Terminal penceresi açıldı':'Başlatılamadı');}).catch(function(){toast('Başlatılamadı');});}
$('actions').innerHTML=ACTIONS.map(function(a){return '<button onclick="run(\''+a[0]+'\')"><b>'+a[1]+'</b><small>'+a[2]+'</small></button>';}).join('');
function tick(){fetch('/api/durum',{headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(render).catch(function(){$('live').className='dot off';});}
setInterval(tick,2500);tick();
window.addEventListener('pagehide',function(){navigator.sendBeacon('/api/kapat?t='+TOKEN);});
</script>
</body>
</html>
`;

export async function runPanel(tools) {
  const token = crypto.randomBytes(16).toString('hex');
  const started = Date.now();
  let seen = false;
  let lastSeen = Date.now();
  let closing = null;

  const openTerminal = (cmd) => {
    if (tools.isWin) tools.detach('cmd.exe', ['/c', `start "Hexplan ${cmd}" cmd /k node "${tools.self}" ${cmd}`], { windowsVerbatimArguments: true });
    else tools.detach(process.execPath, [tools.self, cmd]);
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (code, type, body = '') => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(403, 'text/plain');
    if (url.pathname === '/') {
      if (url.searchParams.get('t') !== token) return send(403, 'text/plain', 'Yetkisiz');
      return send(200, 'text/html; charset=utf-8', PANEL_HTML.replace('__TOKEN__', token));
    }
    if (url.pathname === '/api/kapat' && url.searchParams.get('t') === token) {
      const mark = Date.now();
      closing = mark;
      setTimeout(() => closing === mark && process.exit(0), 2500);
      return send(204, 'text/plain');
    }
    if (req.headers['x-token'] !== token) return send(403, 'text/plain');
    seen = true;
    lastSeen = Date.now();
    closing = null;
    if (url.pathname === '/api/durum') {
      try {
        return send(200, 'application/json', JSON.stringify(await status(tools)));
      } catch (error) {
        return send(500, 'text/plain', String(error));
      }
    }
    if (url.pathname === '/api/calis' && req.method === 'POST') {
      const key = url.searchParams.get('k');
      if (!tools.commands.includes(key)) return send(400, 'text/plain');
      openTerminal(key);
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/git' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      let body = {};
      try {
        body = JSON.parse(raw) || {};
      } catch {}
      return send(200, 'application/json', JSON.stringify(await gitAction(body)));
    }
    return send(404, 'text/plain');
  });

  setInterval(() => {
    const idle = Date.now() - lastSeen;
    if ((seen && idle > 10 * 60 * 1000) || (!seen && Date.now() - started > 60 * 1000)) process.exit(0);
  }, 15000).unref();

  server.listen(0, '127.0.0.1', () => {
    const panelUrl = `http://127.0.0.1:${server.address().port}/?t=${token}`;
    tools.title('Hexplan panel', 'pencereyi kapatınca durur');
    if (!tools.openUrl(panelUrl, { app: true, browsers: ['brave', 'edge', 'chrome'] })) tools.info(panelUrl);
  });
}