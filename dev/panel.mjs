import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { PANEL_HTML } from './panel-ui.mjs';
import { spawn, spawnSync } from 'node:child_process';

const COUNT_EXT = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.htm', '.md', '.bat', '.cmd', '.ps1', '.sh', '.py', '.rs', '.glsl', '.vert', '.frag', '.wgsl', '.blood']);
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
  const ext = path.extname(file).toLowerCase();
  const filled = (s) => s.split('\n').filter((l) => l.trim()).length;
  const lines = text.split('\n').length;
  const blank = lines - filled(text);
  let comments = 0;
  let code = lines - blank;
  if (tools.codeExt.has(ext)) {
    try {
      comments = tools.countComments(text, ext);
      code = filled(tools.stripComments(text, ext).replace(/[\u0000\u0001]/g, ''));
    } catch {}
  }
  const rec = { file: tools.posix(file), name: path.basename(file), ext, mtime: st.mtimeMs, size: st.size, lines, code, blank, comment: lines - blank - code, comments };
  fileCache.set(file, rec);
  return rec;
}

function projectRecords(tools) {
  const records = [];
  tools.walk('.', (f) => COUNT_EXT.has(path.extname(f).toLowerCase()) && records.push(inspectFile(tools, f)));
  return records;
}

function sourceRecords(tools) {
  const records = [];
  if (fs.existsSync('Src')) tools.walk('Src', (f) => tools.codeExt.has(path.extname(f).toLowerCase()) && records.push(inspectFile(tools, f)));
  if (fs.existsSync('index.html')) records.push(inspectFile(tools, 'index.html'));
  return records;
}

const job = { key: '', running: false, log: '', code: null, child: null, cwd: '' };
let term = null;
let server = null;
let previewUp = false;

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
  if (job.running || checks.running || signature === checks.signature) return;
  checks.running = true;
  checks.signature = signature;

  const ts = await shell('npx --no-install tsc --noEmit --pretty false');
  const errors = tools.stripAnsi(ts.out).split('\n').filter((l) => /error TS\d+/.test(l));
  checks.ts = ts.code === 0
    ? { state: 'ok', count: 0, first: '' }
    : { state: 'bad', count: errors.length || 1, first: (errors[0] || ts.out.trim().split('\n')[0] || 'tsc çalışmadı').trim() };

  if (await tools.probe()) {
    checks.signature = '';
    checks.running = false;
    return;
  }
  const build = await shell(`npx --no-install vite build --outDir ${BUILD_DIR} --emptyOutDir --logLevel error`);
  checks.build = build.code === 0
    ? { state: 'ok', size: bundleSize(), first: '' }
    : { state: 'bad', size: 0, first: tools.stripAnsi(build.out).trim().split('\n')[0] || 'build çalışmadı' };
  checks.running = false;
}

const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' };
const base = ['-c', 'core.quotepath=false'];

const gitRead = (args) => {
  const r = spawnSync('git', [...base, ...args], { windowsHide: true, encoding: 'utf8', timeout: 4000, env, maxBuffer: 8e6 });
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
    const commits = (gitRead(['log', '-8', '--format=%H%x1f%s%x1f%an%x1f%ct']) || '').split('\n').filter(Boolean).map((l) => {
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
  const marker = `refs/panel/amend/${branch}`;
  const old = gitRead(['rev-parse', '-q', '--verify', marker]);
  if (old) {
    if (gitRead(['rev-parse', '@{u}']) === old) {
      const remote = gitRead(['config', `branch.${branch}.remote`]);
      const target = gitRead(['config', `branch.${branch}.merge`]);
      const push = await git('push', `--force-with-lease=${target}:${old}`, remote, `HEAD:${target}`);
      if (!push.ok) await git('fetch', remote);
      if (!push.ok) throw new Error('Uzak depo bu arada değişmiş ya da erişilemiyor, hiçbir şeyin üzerine yazılmadı.\n' + push.out);
      await git('update-ref', '-d', marker);
      return 'Eşitlendi, uzaktaki son commit güncellendi.';
    }
    await git('update-ref', '-d', marker);
  }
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
    const files = changes();
    if (!files.length) throw new Error('Commit edilecek değişiklik yok.');
    if (files.some((f) => f.kind === 'C')) throw new Error('Çakışmalı dosya var, önce düzelt.');
    if (!message?.trim()) throw new Error('Commit mesajı yaz.');
    await must('add', '-A');
    await must('commit', '-m', message.trim());
    return 'Commit tamam.';
  },
  async amend({ message }) {
    const files = changes();
    const text = message?.trim();
    if (files.some((f) => f.kind === 'C')) throw new Error('Çakışmalı dosya var, önce düzelt.');
    if (!files.length && !text) throw new Error('Eklenecek değişiklik ya da yeni mesaj yok.');
    const head = gitRead(['rev-parse', 'HEAD']);
    if (!head) throw new Error('Henüz commit yok.');
    const upstream = gitRead(['rev-parse', '@{u}']);
    const pushed = upstream !== null && gitRead(['merge-base', '--is-ancestor', head, upstream]) !== null;
    if (pushed && upstream !== head) throw new Error('Uzak depo senden ileride. Önce Eşitle.');
    await must('add', '-A');
    await must('commit', '--amend', ...(text ? ['-m', text] : ['--no-edit']));
    if (pushed) await must('update-ref', `refs/panel/amend/${gitRead(['branch', '--show-current'])}`, head);
    return pushed ? 'Son commite eklendi. Uzağa yansıması için Eşitle.' : 'Son commite eklendi.';
  },
  sync,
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
  async goto({ hash }) {
    validHash(hash);
    if (changes().length) await backup('eski sürüme dönmeden önce');
    await must('restore', `--source=${hash}`, '--staged', '--worktree', '--', ':/');
    if (!changes().length) return 'Dosyalar zaten o sürümle aynı.';
    await must('commit', '-m', `Geri dönüş: ${hash.slice(0, 7)} sürümü`);
    return 'O sürüme dönüldü (yeni commit olarak). Yüklemek için Eşitle.';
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

function killTree(child) {
  if (!child) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  else {
    try {
      process.kill(-child.pid);
    } catch {}
  }
}

function startJob(tools, key, onReady) {
  if (job.running || busy) return 'Başka bir işlem sürüyor.';
  if (key === 'sunucu' && server) return 'Önizleme zaten açık.';
  const args = key === 'yorum-onay' ? ['yorum', '--evet'] : key === 'yorum' ? ['yorum', '--dry'] : [key];
  const child = spawn(process.execPath, [tools.self, ...args], { windowsHide: true, detached: !tools.isWin });
  Object.assign(job, { key, running: true, code: null, child });
  append(`\n» ${args.join(' ')}\n`);
  let out = '';
  const collect = (data) => {
    if (job.child !== child) return;
    const text = tools.stripAnsi(String(data));
    out += text;
    append(text);
    if (key === 'sunucu' && job.running && out.includes('Önizleme hazır')) {
      server = child;
      job.running = false;
      job.code = 0;
      onReady?.();
    }
  };
  const finish = (code) => {
    if (server === child) server = null;
    if (job.child !== child) return;
    job.running = false;
    job.code = code;
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (e) => {
    collect(e);
    finish(1);
  });
  child.on('close', finish);
  return '';
}

const append = (text) => (job.log = (job.log + text).slice(-30000));

function bashPath() {
  if (process.platform !== 'win32') return 'bash';
  const exec = gitRead(['--exec-path']);
  const file = exec && path.resolve(exec, '../../../bin/bash.exe');
  return file && fs.existsSync(file) ? file : 'bash.exe';
}

function openShell(tools) {
  const child = spawn(bashPath(), ['--login'], {
    windowsHide: true,
    detached: !tools.isWin,
    env: { ...process.env, MSYSTEM: 'MINGW64', CHERE_INVOKING: '1', TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' },
  });
  let pending = '';
  const collect = (data) => {
    if (term !== child) return;
    pending += tools.stripAnsi(String(data));
    const end = /__HXP__ (\d+) (.*)\n/.exec(pending);
    if (end) {
      append(pending.slice(0, end.index));
      pending = '';
      job.cwd = end[2];
      if (job.child === child) Object.assign(job, { running: false, code: Number(end[1]) });
      return;
    }
    const keep = pending.lastIndexOf('__HXP');
    const safe = keep < 0 ? Math.max(0, pending.length - 6) : keep;
    append(pending.slice(0, safe));
    pending = pending.slice(safe);
  };
  const close = (code) => {
    if (term !== child) return;
    term = null;
    append(pending);
    if (job.child === child) Object.assign(job, { running: false, code });
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.stdin.on('error', () => {});
  child.on('error', (e) => {
    append(`bash açılamadı: ${e.message}\n`);
    close(1);
  });
  child.on('close', close);
  return child;
}

function runShell(tools, command) {
  if (job.running || busy) return 'Başka bir işlem sürüyor.';
  if (!command.trim()) return '';
  term ||= openShell(tools);
  Object.assign(job, { key: 'term', running: true, code: null, child: term });
  append(`\nMINGW64 ${job.cwd || process.cwd()}\n$ ${command}\n`);
  const encoded = Buffer.from(command, 'utf8').toString('base64');
  term.stdin.write(`eval "$(echo ${encoded} | base64 -d)" </dev/null; printf '__HXP__ %s %s\\n' "$?" "$PWD"\n`);
  return '';
}

const jobState = () => ({ key: job.key, running: job.running, log: job.log, code: job.code, server: Boolean(server) || previewUp, cwd: job.cwd || process.cwd() });

export async function gitAction(body) {
  if (job.running && body.a !== 'diff') return { ok: false, text: 'Bir araç çalışıyor, bitmesini bekle.' };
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

function builtRooms(world, builder) {
  const dir = 'Src/Rooms';
  const sources = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => read(`${dir}/${f}`)) : [];
  const source = sources.join('\n');
  const numbers = (text = '') => (text.match(/\d+/g) || []).map(Number);
  const constant = (name) => new RegExp(`const ${name}\\b[^=\\n]*=\\s*(\\d+|\\[[^\\]]*\\])`).exec(world)?.[1];
  const built = new Set();
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const start = new RegExp(`^(?:export )?const ${name}\\b`, 'm').exec(source);
    if (!start) return;
    const rest = source.slice(start.index);
    const end = rest.slice(1).search(/^(?:export|const|let|function|class|type|interface|import)\b/m);
    const block = end < 0 ? rest : rest.slice(0, end + 1);
    for (const m of block.matchAll(/(?:\bmake\(|\bid:)\s*(\d+|[A-Z_]{2,})\b/g)) {
      for (const id of numbers(/^\d/.test(m[1]) ? m[1] : constant(m[1]))) built.add(id);
    }
    for (const m of block.matchAll(/\b([A-Z_]+)\.map\(/g)) for (const id of numbers(constant(m[1]))) built.add(id);
    for (const m of block.slice(start[0].length).matchAll(/\broom\d+\b/g)) visit(m[0]);
  };
  const modules = /const MODULES[^=]*=\s*\[([^\]]*)\]/.exec(builder)?.[1] || '';
  for (const m of modules.matchAll(/[A-Za-z_]\w*/g)) visit(m[0]);
  return built;
}

function gameInfo() {
  const world = read('Src/Core/World.ts');
  const core = read('hex_core/data.blood');
  const builder = read('Src/Rooms/RoomBuilder.ts');
  const design = read('Level.md');

  const roomDefs = /pub const ROOM_DEFS_JSON: str = """([\s\S]*?)"""/.exec(core)?.[1] ?? '[]';
  const labels = new Map(JSON.parse(roomDefs).map(({ id, label }) => [id, label]));

  const built = builtRooms(world, builder);

  const info = {};
  for (const block of design.split('\n### ').slice(1)) {
    const head = /^(\d+)\.\s*(.+?)\s*\((Kurulu|Boş)\)/.exec(block);
    if (!head) continue;
    const fields = [...block.split('\n## ')[0].matchAll(/^- \*\*(.+?):\*\* (.*)$/gm)].map((m) => [m[1], m[2]]);
    info[head[1]] = { name: head[2], state: head[3], fields };
  }
  const rooms = hexCoords().map(([q, r], id) => ({
    id,
    q,
    r,
    label: info[id]?.name || labels.get(id) || '',
    built: info[id] ? info[id].state === 'Kurulu' : built.has(id),
  }));

  const items = (design.split('## Eşyalar')[1]?.split('\n## ')[0] || '')
    .split('\n').filter((l) => l.startsWith('|')).slice(2)
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
    .filter((c) => c.length > 4)
    .map(([name, at, need, use, code]) => ({ name, at, need, use, done: code === 'var' }));

  const codeDoors = new Set();
  const doorTable = /pub const DOORS_TABLE: str = """([\s\S]*?)"""/.exec(core)?.[1] ?? '';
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

  return { rooms, info, items, issues, doors: codeDoors.size };
}

function roomFile(id) {
  const dir = 'Src/Rooms';
  if (!fs.existsSync(dir)) return null;
  const name = fs.readdirSync(dir).find((f) => /^Room(\d+(?:_\d+)*)\.ts$/.exec(f)?.[1].split('_').map(Number).includes(id));
  return name ? `${dir}/${name}` : null;
}

function roomFiles() {
  const out = {};
  for (let id = 0; id < 37; id++) {
    const file = roomFile(id);
    if (file) out[id] = { file, mtime: fileStat(file)?.mtime };
  }
  return out;
}

function zipTokens(file) {
  try {
    const data = fs.readFileSync(file);
    const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    let at = data.readUInt32LE(end + 16);
    let total = 0;
    for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
      const length = data.readUInt16LE(at + 28);
      if (data.toString('utf8', at + 46, at + 46 + length) !== '_Dosyalar.txt') total += data.readUInt32LE(at + 24);
      at += 46 + length + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    }
    return Math.round(total / 3.5);
  } catch {
    return 0;
  }
}

async function status(tools) {
  const records = sourceRecords(tools);
  const preview = await tools.probe();
  previewUp = preview;
  if (!preview) runChecks(tools, records).catch(() => (checks.running = false));

  const all = projectRecords(tools);
  const sum = (key) => all.reduce((total, r) => total + r[key], 0);
  const folders = new Map();
  for (const r of all) {
    const parts = r.file.split('/');
    const key = parts.length > 2 ? parts[1] : parts.length > 1 ? parts[0] : 'Kök';
    folders.set(key, (folders.get(key) || 0) + r.code);
  }

  let pkg = {};
  try {
    pkg = tools.readJson('package.json');
  } catch {}

  const newest = [...records, ...all.filter((r) => r.ext === '.blood')].reduce((max, r) => Math.max(max, r.mtime), 0);
  const artifact = (p) => {
    const stat = fileStat(p);
    return stat && { ...stat, stale: stat.mtime < newest };
  };

  return {
    time: Date.now(),
    name: pkg.name || path.basename(process.cwd()),
    version: pkg.version || '',
    fileCount: all.length,
    lineCount: sum('code'),
    blankLines: sum('blank'),
    commentLines: sum('comment'),
    totalLines: sum('lines'),
    commentCount: records.reduce((sum, r) => sum + r.comments, 0),
    commentFiles: records.filter((r) => r.comments).map((r) => r.name),
    largest: [...all].sort((a, b) => b.lines - a.lines).slice(0, 10).map(({ file, name, lines }) => ({ file, name, lines })),
    folders: [...folders].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines),
    limits: { warn: WARN_LINES, max: MAX_LINES },
    ts: checks.ts,
    build: checks.build,
    checking: checks.running,
    game: gameInfo(),
    roomFiles: roomFiles(),
    git: gitInfo(),
    server: preview,
    job: jobState(),
    serverUrl: tools.devUrl,
    exe: artifact(tools.findExe()),
    setup: artifact(tools.findInstaller()),
    zip: artifact(fs.existsSync(tools.zipName()) ? tools.zipName() : null),
    zipTokens: zipTokens(tools.zipName()),
  };
}

export async function runPanel(tools) {
  const token = crypto.randomBytes(16).toString('hex');
  const started = Date.now();
  let seen = false;
  let lastSeen = Date.now();
  let closing = null;
  const touch = () => {
    seen = true;
    lastSeen = Date.now();
    if (closing !== null) clearTimeout(closing);
    closing = null;
  };

  process.on('exit', () => {
    killTree(server);
    killTree(term);
    if (job.running) killTree(job.child);
  });

  const web = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (code, type, body = '') => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(403, 'text/plain');
    if (url.pathname === '/') {
      if (url.searchParams.get('t') !== token) return send(403, 'text/plain', 'Yetkisiz');
      touch();
      return send(200, 'text/html; charset=utf-8', PANEL_HTML.replace('__TOKEN__', token));
    }
    if (url.pathname === '/api/kapat' && req.method === 'POST' && url.searchParams.get('t') === token) {
      if (closing !== null) clearTimeout(closing);
      closing = setTimeout(() => process.exit(0), 4000);
      return send(204, 'text/plain');
    }
    if (req.headers['x-token'] !== token) return send(403, 'text/plain');
    touch();
    if (url.pathname === '/api/durum') {
      try {
        return send(200, 'application/json', JSON.stringify(await status(tools)));
      } catch (error) {
        return send(500, 'text/plain', String(error));
      }
    }
    if (url.pathname === '/api/calis' && req.method === 'POST') {
      const key = url.searchParams.get('k');
      if (key !== 'yorum-onay' && !tools.commands.includes(key)) return send(400, 'text/plain');
      let text;
      if (key !== 'tarayici') text = startJob(tools, key);
      else if (await tools.probe()) {
        tools.openUrl(tools.devUrl);
        text = 'Tarayıcıda açıldı';
      } else text = startJob(tools, 'sunucu', () => tools.openUrl(tools.devUrl));
      return send(200, 'application/json', JSON.stringify({ text }));
    }
    if (url.pathname === '/api/is') return send(200, 'application/json', JSON.stringify(jobState()));
    if (url.pathname === '/api/durdur' && req.method === 'POST') {
      if (job.running) {
        const child = job.child;
        if (child === term) term = null;
        killTree(child);
        Object.assign(job, { running: false, code: 130, child: null });
        append('^C\n');
      } else {
        killTree(server);
        server = null;
        await fetch(new URL('/__hexplan/stop', tools.devUrl), { method: 'POST', headers: { 'x-hexplan-dev': '1' } }).catch(() => {});
        previewUp = false;
      }
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/temizle' && req.method === 'POST') {
      job.log = '';
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/komut' && req.method === 'POST') {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) raw += chunk;
      return send(200, 'application/json', JSON.stringify({ text: runShell(tools, raw) }));
    }
    if (url.pathname === '/api/goster' && req.method === 'POST') {
      const find = { exe: tools.findExe, setup: tools.findInstaller, zip: tools.zipName }[url.searchParams.get('k')];
      const file = find?.();
      if (!file || !fs.existsSync(file)) return send(404, 'text/plain');
      tools.reveal(file);
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/ac' && req.method === 'POST') {
      const file = roomFile(Number(url.searchParams.get('oda')));
      if (!file) return send(404, 'text/plain');
      const result = await shell(`code -g "${file}"`);
      return send(result.code === 0 ? 204 : 500, 'text/plain');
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

  process.once('SIGINT', () => process.exit(0));
  setInterval(() => {
    const idle = Date.now() - lastSeen;
    if ((seen && !job.running && idle > 10 * 60 * 1000) || (!seen && Date.now() - started > 60 * 1000)) process.exit(0);
  }, 15000).unref();

  web.listen(0, '127.0.0.1', () => {
    const panelUrl = `http://127.0.0.1:${web.address().port}/?t=${token}`;
    fs.writeFileSync(tools.urlFile, panelUrl);
    tools.title('Hexplan panel', 'pencereyi kapatınca durur');
    if (!tools.openUrl(panelUrl, { app: true, browsers: ['brave', 'edge', 'chrome'] })) tools.info(panelUrl);
  });
}
