import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import { PANEL_HTML } from './panel-ui.mjs';
import * as tty from './terminal.mjs';
import { spawn, spawnSync } from 'node:child_process';

const COUNT_EXT = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.htm', '.md', '.bat', '.cmd', '.ps1', '.sh', '.py', '.rs', '.glsl', '.vert', '.frag', '.wgsl', '.blood']);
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

const job = { key: '', running: false, log: '', code: null, child: null };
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
  const began = Date.now();

  const ts = await shell('npx --no-install tsc --noEmit --pretty false');
  const errors = tools.stripAnsi(ts.out).split('\n').filter((l) => /error TS\d+/.test(l));
  checks.ts = ts.code === 0
    ? { state: 'ok', count: 0, first: '' }
    : { state: 'bad', count: errors.length || 1, first: (errors[0] || ts.out.trim().split('\n')[0] || 'tsc çalışmadı').trim() };

  const build = await shell(`npx --no-install vite build --outDir ${BUILD_DIR} --emptyOutDir --logLevel error`);
  checks.build = build.code === 0
    ? { state: 'ok', size: bundleSize(), first: '' }
    : { state: 'bad', size: 0, first: tools.stripAnsi(build.out).trim().split('\n')[0] || 'build çalışmadı' };
  for (const [name, result] of [['TypeScript denetimi', ts], ['Build denetimi', build]]) {
    if (result.code) tty.report(name, result.code, tools.stripAnsi(result.out), Date.now() - began);
  }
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
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('error', (e) => resolve({ ok: false, code: null, out: String(e), raw: String(e) }));
  child.on('close', (code) => resolve({ ok: code === 0, code, out: out.trim(), raw: out }));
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
    const description = gitRead(['describe', '--tags', '--long']) || '';
    const tagMatch = /^(.*)-(\d+)-g[0-9a-f]+$/i.exec(description);
    data = {
      branch: gitRead(['branch', '--show-current']) || 'HEAD (kopuk)',
      tag: tagMatch ? tagMatch[1] : null,
      tagAhead: tagMatch ? Number(tagMatch[2]) : null,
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
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash || '')) throw new Error('Geçersiz commit');
  return hash;
};

// File links are editor actions, never shell commands or executable launches.
export function projectFile(file, root = process.cwd()) {
  if (typeof file !== 'string' || !file || /[\u0000-\u001f]/.test(file)) return null;
  try {
    const baseDir = fs.realpathSync(root);
    const homePath = file.replace(/^~[\\/]/, os.homedir() + path.sep);
    const name = process.platform === 'win32' ? homePath.replace(/^\/([a-z])\//i, '$1:/') : homePath;
    const full = fs.realpathSync(path.resolve(baseDir, name));
    const rel = path.relative(baseDir, full);
    if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) || !fs.statSync(full).isFile()) return null;
    return full;
  } catch {
    return null;
  }
}

async function openInEditor(file, line, column) {
  const n = (value) => Math.max(1, Math.min(10_000_000, Math.trunc(Number(value) || 1)));
  let exe = 'code';
  if (process.platform === 'win32') {
    const roots = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
    const candidates = roots.map((r) => path.join(r, 'Microsoft VS Code', 'Code.exe'));
    const found = spawnSync('where.exe', ['code'], { windowsHide: true, encoding: 'utf8' });
    for (const entry of (found.stdout || '').split(/\r?\n/).filter(Boolean)) {
      candidates.push(path.resolve(path.dirname(entry.trim()), '..', 'Code.exe'));
    }
    exe = candidates.find((p) => fs.existsSync(p));
    if (!exe) return false;
  }
  return new Promise((resolve) => {
    const child = spawn(exe, ['-g', file + ':' + n(line) + ':' + n(column)], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', () => resolve(false));
    child.once('spawn', () => { child.unref(); resolve(true); });
  });
}

// The same unified diff renderer is used for unpublished tool plans.
async function previewPatch(item) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexplan-diff-'));
  const before = path.join(dir, 'before.txt'), after = path.join(dir, 'after.txt');
  try {
    fs.writeFileSync(before, item.before, 'utf8');
    fs.writeFileSync(after, item.after, 'utf8');
    const result = await git('diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=3', '--', before, after);
    if (result.code !== 0 && result.code !== 1) throw new Error(result.out);
    const diff = result.raw.split('\n');
    // Do not expose temporary file names in the preview.
    const hunk = diff.findIndex((line) => line.startsWith('@@'));
    return '--- a/' + item.file + '\n+++ b/' + item.file + '\n' + (hunk >= 0 ? diff.slice(hunk).join('\n') : 'Gösterilecek metin farkı yok.');
  } finally {
    for (const name of [before, after]) { try { fs.unlinkSync(name); } catch {} }
    try { fs.rmdirSync(dir); } catch {}
  }
}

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
    return 'Son commite dönüldü. Yedeği git stash list ile görebilirsin.';
  },
  async discardFile({ file }) {
    const f = changes().find((c) => c.path === file);
    if (!f) throw new Error('Dosya listede yok.');
    await backup(f.path, f.old ? [f.old, f.path] : [f.path]);
    return 'Dosya geri alındı, kopyası git stash list ile erişilebilir.';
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
    const opts = ['--no-color', '--no-ext-diff', '--no-textconv', '--unified=3'];
    if (hash) {
      const result = await git('show', ...opts, '--format=fuller', '--patch', validHash(hash));
      if (!result.ok) throw new Error(result.out);
      return result.raw;
    }
    const f = changes().find((c) => c.path === file);
    if (!f) throw new Error('Dosya listede yok.');
    if (f.kind === 'A' && gitRead(['ls-files', '--error-unmatch', '--', ':(literal)' + f.path]) === null) {
      const result = await git('diff', '--no-index', ...opts, '--', '/dev/null', f.path);
      if (result.code !== 0 && result.code !== 1) throw new Error(result.out);
      return result.raw;
    }
    const ref = gitRead(['rev-parse', '--verify', 'HEAD']);
    const result = await git('diff', ...opts, ...(ref ? ['HEAD'] : ['--cached']), '--', ...[f.old, f.path].filter(Boolean).map((p) => ':(literal)' + p));
    if (!result.ok) throw new Error(result.out);
    return result.raw || 'Gösterilecek metin farkı yok.';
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
  const args = [key];
  const child = spawn(process.execPath, [tools.self, ...args], { windowsHide: true, detached: !tools.isWin, env: { ...process.env, FORCE_COLOR: '1', CARGO_TERM_COLOR: 'always', HEXPLAN_PANEL: '1' } });
  Object.assign(job, { key, running: true, code: null, child, log: '' });
  tty.print('\n' + tty.paint('cyan', `▶ ${args.join(' ')}`) + '\n');
  const started = Date.now();
  const finish = (code) => {
    if (server === child) server = null;
    if (job.child !== child || !job.running) return;
    job.running = false;
    job.code = code;
    tty.report(args.join(' '), code, job.log, Date.now() - started);
  };
  const collect = (data) => {
    if (job.child !== child && server !== child) return;
    tty.print(String(data));
    job.log = (job.log + tools.stripAnsi(String(data))).slice(-30000);
    if (key === 'sunucu' && job.running && job.log.includes('Önizleme hazır')) {
      server = child;
      finish(0);
      onReady?.();
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (e) => {
    collect(String(e));
    finish(1);
  });
  child.on('close', (code) => finish(code ?? 1));
  return '';
}

const jobState = () => ({ key: job.key, running: job.running, log: job.log, code: job.code, server: Boolean(server) || previewUp });

export async function gitAction(body) {
  if (job.running && body.a !== 'diff') return { ok: false, text: 'Bir araç çalışıyor, bitmesini bekle.' };
  if (!Object.hasOwn(actions, body.a)) return { ok: false, text: 'Bilinmeyen işlem' };
  if (busy) return { ok: false, text: 'Başka bir git işlemi sürüyor.' };
  busy = true;
  try {
    const raw = String(await actions[body.a](body));
    const limit = body.a === 'diff' ? 1_000_000 : 60000;
    const text = raw.slice(0, limit) + (raw.length > limit ? '\n\n… Çıktı sınır nedeniyle kısaltıldı.' : '');
    if (body.a !== 'diff') tty.print(`\n${tty.paint('green', '✓ git ' + body.a)}  ${text}\n`);
    return { ok: true, text };
  } catch (error) {
    tty.print(`\n${tty.paint('red', '✗ git ' + body.a)}\n${error.message}\n`);
    return { ok: false, text: error.message };
  } finally {
    busy = false;
    gitCache.at = 0;
  }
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
  runChecks(tools, records).catch(() => (checks.running = false));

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
    largest: [...all].sort((a, b) => b.lines - a.lines).slice(0, 10).map(({ file, name, lines, size }) => ({ file, name, lines, size })),
    folders: [...folders].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines),
    ts: checks.ts,
    build: checks.build,
    checking: checks.running,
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
  const toolPlans = new Map();
  const touch = () => {
    seen = true;
    lastSeen = Date.now();
    if (closing !== null) clearTimeout(closing);
    closing = null;
  };

  process.on('exit', () => {
    killTree(server);
    tty.close();
    if (job.running) killTree(job.child);
  });

  const web = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (code, type, body = '') => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(403, 'text/plain');
    const assets = { '/term/xterm.js': '@xterm/xterm/lib/xterm.js', '/term/xterm.css': '@xterm/xterm/css/xterm.css', '/term/fit.js': '@xterm/addon-fit/lib/addon-fit.js' };
    if (Object.hasOwn(assets, url.pathname)) return send(200, url.pathname.endsWith('css') ? 'text/css' : 'text/javascript', read('node_modules/' + assets[url.pathname]));
    if (url.pathname === '/api/akis' && url.searchParams.get('t') === token) {
      touch();
      return tty.stream(res);
    }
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
      if (!tools.commands.includes(key) || ['yorum', 'duzelt'].includes(key)) return send(400, 'application/json', JSON.stringify({ text: 'Bu araç için önizleme kullan.' }));
      let text;
      if (key !== 'tarayici') text = startJob(tools, key);
      else if (await tools.probe()) {
        tools.openUrl(tools.devUrl);
        text = 'Tarayıcıda açıldı';
      } else text = startJob(tools, 'sunucu', () => tools.openUrl(tools.devUrl));
      return send(200, 'application/json', JSON.stringify({ text }));
    }
    if (url.pathname === '/api/is') return send(200, 'application/json', JSON.stringify(jobState()));
    const readBody = async () => {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) raw += chunk;
      return raw;
    };
    if (url.pathname === '/api/denetle' && req.method === 'POST') {
      checks.signature = '';
      return send(204, 'text/plain');
    }
    if ((url.pathname === '/api/temizle' || url.pathname === '/api/ornek') && req.method === 'POST') {
      if (url.pathname === '/api/ornek') tty.demo();
      else tty.clear();
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/yeniden-baslat' && req.method === 'POST') {
      return send(tty.restart() ? 204 : 503, 'text/plain');
    }
    if (url.pathname === '/api/girdi' && req.method === 'POST') {
      const text = await readBody();
      if (text.length > 1_000_000) return send(413, 'text/plain', 'Terminal girdisi çok büyük');
      return send(tty.input(text) ? 204 : 409, 'text/plain');
    }
    if (url.pathname === '/api/boyut' && req.method === 'POST') {
      return send(tty.resize(Number(url.searchParams.get('c')), Number(url.searchParams.get('r'))) ? 204 : 400, 'text/plain');
    }
    if (url.pathname === '/api/metin') {
      try {
        const prompts = await import('./prompt.mjs');
        if (req.method !== 'POST') return send(200, 'application/json', JSON.stringify(prompts.listPrompts()));
        const { key, value } = JSON.parse(await readBody());
        const result = prompts.editPrompt(process.cwd(), key, value);
        tty.print(`\n${tty.paint('green', '✓ Metin güncellendi')} (${result.places} yer)\n${tty.md(result.files.map((f) => '- `' + f + '`').join('\n'))}`);
        if (result.files.some((f) => f.endsWith('.blood'))) tty.print(tty.paint('yellow', '⚠ Blood metni değişti: Çekirdek düğmesiyle derle.') + '\n');
        return send(200, 'application/json', JSON.stringify(result));
      } catch (error) {
        tty.print(`\n${tty.paint('red', '✗ Metin')}  ${error.message}\n`);
        return send(400, 'text/plain', error.message);
      }
    }
    if (url.pathname === '/api/durdur' && req.method === 'POST') {
      if (job.running) {
        const child = job.child;
        killTree(child);
        Object.assign(job, { running: false, code: 130, child: null });
        tty.print(tty.paint('yellow', '^C durduruldu') + '\n');
      } else {
        killTree(server);
        server = null;
        await fetch(new URL('/__hexplan/stop', tools.devUrl), { method: 'POST', headers: { 'x-hexplan-dev': '1' } }).catch(() => {});
        previewUp = false;
      }
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/goster' && req.method === 'POST') {
      const find = { exe: tools.findExe, setup: tools.findInstaller, zip: tools.zipName }[url.searchParams.get('k')];
      const file = find?.();
      if (!file || !fs.existsSync(file)) return send(404, 'text/plain');
      tools.reveal(file);
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/ac' && req.method === 'POST') {
      const file = projectFile(url.searchParams.get('dosya'));
      if (!file) return send(404, 'text/plain', 'Proje içinde dosya bulunamadı.');
      return send(await openInEditor(file, url.searchParams.get('satir'), url.searchParams.get('sutun')) ? 204 : 503, 'text/plain', 'VS Code bulunamadı veya açılamadı.');
    }
    if (url.pathname === '/api/arac-plan' && req.method === 'POST') {
      try {
        const body = JSON.parse(await readBody());
        const reply = (value) => send(200, 'application/json', JSON.stringify(value));
        if (body.action === 'preview') {
          if (!['yorum','duzelt'].includes(body.kind)) throw Error('Geçersiz araç');
          const allowed = ['Src', 'index.html', 'dev'];
          const targets = Array.isArray(body.targets) ? allowed.filter((x) => body.targets.includes(x) && (body.kind === 'yorum' || x !== 'index.html')) : [];
          if (!targets.length) throw Error('En az bir tarama alanı seç.');
          const plan = body.kind === 'yorum'
            ? tools.planComments({ targets, all: body.all === true, compact: body.compact === true })
            : await tools.planImports({ targets, aliases: body.aliases !== false, normalize: body.normalize === true });
          const id = crypto.randomBytes(12).toString('hex');
          toolPlans.set(id, { ...plan, kind: body.kind, at: Date.now() });
          while (toolPlans.size > 4) toolPlans.delete(toolPlans.keys().next().value);
          return reply({ id, scanned: plan.scanned, warnings: plan.warnings, items: plan.items.map(({ file, count, details }) => ({ file, count, details })) });
        }
        const plan = toolPlans.get(body.id);
        if (!plan || Date.now() - plan.at > 15 * 60 * 1000) throw Error('Önizleme eski. Tekrar tara.');
        if (body.action === 'diff') {
          const item = plan.items.find((x) => x.file === body.file);
          if (!item) throw Error('Dosya planda bulunamadı.');
          return reply({ text: (await previewPatch(item)).slice(0, 1_000_000) });
        }
        if (body.action === 'apply') {
          if (job.running || busy || checks.running) throw Error('Bir işlem veya denetim sürüyor. Biraz bekle.');
          const wanted = new Set(Array.isArray(body.files) ? body.files : []);
          const items = plan.items.filter((x) => wanted.has(x.file));
          if (!items.length || items.length !== wanted.size) throw Error('Önizlemeden en az bir geçerli dosya seç.');
          // Validate every selected file before changing any.
          const validated = items.map((item) => {
            const full = projectFile(item.file);
            if (!full || fs.readFileSync(full, 'utf8') !== item.before) throw Error(item.file + ' değişmiş. Yeniden tara.');
            return { full, after: item.after };
          });
          for (const item of validated) fs.writeFileSync(item.full, item.after, 'utf8');
          toolPlans.delete(body.id);
          gitCache.at = 0;
          tty.print('\n' + tty.paint('green', '✓ ' + (plan.kind === 'yorum' ? 'Yorum temizliği' : 'Import düzeltme')) + ': ' + items.length + ' dosya uygulandı\n');
          for (const item of items) tty.print('  ' + item.file + ' · ' + item.count + ' değişiklik\n');
          return reply({ count: items.length });
        }
        throw Error('Geçersiz plan işlemi');
      } catch (error) {
        return send(400, 'text/plain; charset=utf-8', error.message);
      }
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
