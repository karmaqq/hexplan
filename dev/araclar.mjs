#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

const SELF = fileURLToPath(import.meta.url);

const IS_WIN = process.platform === 'win32';
const PORT = Number(process.env.HEXPLAN_PORT) || 5173;
const VIEWERS_PORT = 5174;
const DEV_URL = `http://localhost:${PORT}/`;

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', 'target', 'src-tauri', 'src_target']);
const CODE_EXT = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.css', '.html', '.htm']);

const TTY = Boolean(process.stdout.isTTY);
const STYLES = { reset: '\x1b[0m', title: '\x1b[1;36m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', cyan: '\x1b[36m' };
const paint = (style, text) => (TTY || process.env.FORCE_COLOR === '1' ? STYLES[style] + text + STYLES.reset : text);
const line = (text = '') => console.log(text ? '  ' + text : '');
const title = (text, sub) => {
  line();
  line(paint('title', text) + (sub ? '  ' + paint('dim', sub) : ''));
  line();
};
const ok = (text) => line(paint('green', '✓') + ' ' + text);
const bad = (text) => line(paint('red', '✗') + ' ' + text);
const info = (text) => line(paint('dim', text));

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const createIfMissing = (p, text) => fs.existsSync(p) || fs.writeFileSync(p, text);
const posix = (p) => p.split(path.sep).join('/');
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`;
};
const fmtSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function detach(cmd, args, options = {}) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', ...options });
  child.on('error', () => {});
  child.unref();
}

function step(label, cmd) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, { shell: true, windowsHide: true, env: { ...process.env, FORCE_COLOR: process.env.HEXPLAN_PANEL ? '1' : '0', npm_config_loglevel: 'error' } });
    let log = '';
    const take = (d) => {
      log += d;
      if (process.env.HEXPLAN_PANEL) process.stdout.write(d);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    let frame = 0;
    const clear = () => TTY && process.stdout.write('\r\x1b[2K');
    const timer = TTY
      ? setInterval(() => {
          clear();
          process.stdout.write(`  ${paint('cyan', frames[frame++ % frames.length])} ${label} ${paint('dim', fmtDuration(Date.now() - started))}`);
        }, 120)
      : null;
    const finish = (code) => {
      if (timer) clearInterval(timer);
      clear();
      if (code === 0) {
        ok(`${label} ${paint('dim', fmtDuration(Date.now() - started))}`);
        resolve();
        return;
      }
      bad(label);
      if (!process.env.HEXPLAN_PANEL) stripAnsi(log).trim().split('\n').slice(-40).forEach((l) => line(paint('dim', l)));
      process.exit(code || 1);
    };
    child.on('error', () => finish(1));
    child.on('close', finish);
  });
}

function walk(dir, visit) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}

function cargoName() {
  try {
    const m = /^\s*name\s*=\s*"([^"]+)"/m.exec(fs.readFileSync('src-tauri/Cargo.toml', 'utf8'));
    if (m) return m[1];
  } catch {}
  return 'app';
}

function productName() {
  try {
    return readJson('src-tauri/tauri.conf.json').productName || null;
  } catch {
    return null;
  }
}

function findExe() {
  const exe = path.resolve('src-tauri', 'target', 'release', cargoName() + (IS_WIN ? '.exe' : ''));
  return fs.existsSync(exe) ? exe : null;
}

function findInstaller() {
  const dir = path.join('src-tauri', 'target', 'release', 'bundle', 'nsis');
  if (!fs.existsSync(dir)) return null;
  const list = fs.readdirSync(dir)
    .filter((f) => f.endsWith('-setup.exe'))
    .map((f) => ({ file: path.resolve(dir, f), mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return list.length ? list[0].file : null;
}

function reveal(file) {
  const full = path.resolve(file);
  if (IS_WIN) {
    const quote = (text) => `'${text.replace(/'/g, "''")}'`;
    const script = [
      `Add-Type -Name W -Namespace H -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);'`,
      `Start-Process explorer.exe -ArgumentList ('/select,"' + ${quote(full)} + '"')`,
      `$shell = New-Object -ComObject Shell.Application`,
      `foreach ($i in 1..30) { Start-Sleep -Milliseconds 150; $w = $shell.Windows() | Where-Object { $_.Document.Folder.Self.Path -eq ${quote(path.dirname(full))} } | Select-Object -Last 1; if ($w) { break } }`,
      `if ($w) { $h = [IntPtr]$w.HWND; [H.W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [H.W]::ShowWindowAsync($h, 9); [H.W]::SetForegroundWindow($h); [H.W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero) }`,
    ].join('\n');
    const child = spawn('powershell.exe', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' });
    child.on('error', () => {});
  } else if (process.platform === 'darwin') detach('open', ['-R', full]);
  else detach('xdg-open', [path.dirname(full)]);
}

function coreStale() {
  const dll = 'hex_core/hex_core.dll';
  const wasm = 'hex_core/hex_core.wasm';
  if (!fs.existsSync(dll) || !fs.existsSync(wasm)) return true;
  const built = Math.min(fs.statSync(dll).mtimeMs, fs.statSync(wasm).mtimeMs);
  return fs.readdirSync('hex_core')
    .filter((f) => (f.endsWith('.blood') && f !== 'tests.blood') || f === 'package.lock')
    .some((f) => fs.statSync(path.join('hex_core', f)).mtimeMs > built);
}

const buildCore = () => step('Blood çekirdeği kontrol, test ve derleme', 'npm run core:build');

async function ensureCore() {
  if (coreStale()) await buildCore();
}

async function prepareBuild() {
  const marker = path.join('src-tauri', 'target', '.hexplan-root');
  const here = process.cwd();
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') !== here) {
    info('Proje taşınmış, eski derleme önbelleği siliniyor');
    fs.rmSync(path.join('src-tauri', 'target'), { recursive: true, force: true });
  }
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, here);
  await ensureCore();
}

async function oyna() {
  title('Oyna', 'derle ve hemen aç, kurmadan');
  await prepareBuild();
  await step('Exe derleniyor', 'npx tauri build --no-bundle');
  const exe = findExe();
  if (!exe) {
    bad('Exe bulunamadı: src-tauri/target/release');
    process.exit(1);
  }
  detach(exe, []);
  ok(`Oyun açıldı  ${paint('dim', fmtSize(fs.statSync(exe).size))}`);
}

async function exeDerle() {
  title('Exe', 'yalnızca derle, klasörünü göster');
  await prepareBuild();
  await step('Exe derleniyor', 'npx tauri build --no-bundle');
  const exe = findExe();
  if (!exe) {
    bad('Exe bulunamadı: src-tauri/target/release');
    process.exit(1);
  }
  ok(`${posix(path.relative('.', exe))}  ${paint('dim', fmtSize(fs.statSync(exe).size))}`);
  reveal(exe);
}

async function kurulum() {
  title('Kurulum', 'derle ve bu bilgisayara kur');
  await prepareBuild();
  await step('Kurulum paketi derleniyor', 'npx tauri build --bundles nsis');
  const installer = findInstaller();
  if (!installer) {
    bad('Kurulum paketi bulunamadı: src-tauri/target/release/bundle/nsis');
    process.exit(1);
  }
  if (!IS_WIN) {
    info(`Windows dışında kurulum atlandı: ${installer}`);
    return;
  }
  const names = new Set([`${cargoName()}.exe`, productName() && `${productName()}.exe`].filter(Boolean));
  for (const name of names) spawnSync('taskkill', ['/IM', name, '/F'], { stdio: 'ignore' });
  const started = Date.now();
  const r = spawnSync(installer, ['/S'], { stdio: 'ignore' });
  if (r.status !== 0) {
    bad(`Kurulum başarısız (kod ${r.status})`);
    process.exit(1);
  }
  ok(`Bu bilgisayara kuruldu ${paint('dim', fmtDuration(Date.now() - started))}`);
  info('Masaüstü ve başlat menüsü kısayolları artık son sürümü açar');
}

function browserPaths(name) {
  const e = process.env;
  const roots = [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean);
  const rel = {
    brave: ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'],
    edge: ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
    chrome: ['Google', 'Chrome', 'Application', 'chrome.exe'],
  }[name];
  return roots.map((r) => path.join(r, ...rel));
}

function findBrowser(names) {
  for (const name of names) {
    const found = browserPaths(name).find((p) => fs.existsSync(p));
    if (found) return found;
  }
  return null;
}

function openUrl(url, { app = false, browsers = ['brave'] } = {}) {
  const exe = findBrowser(browsers);
  if (exe) {
    detach(exe, app ? [`--app=${url}`, '--start-maximized'] : [url]);
    return true;
  }
  if (IS_WIN) detach('cmd.exe', ['/c', 'start', '', url]);
  else detach(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
  return false;
}

function probe(port = PORT) {
  return new Promise((resolve) => {
    const request = http.get({ host: '127.0.0.1', port, path: '/__hexplan/ready' }, response => {
      response.resume();
      resolve(response.statusCode === 204 && response.headers['x-hexplan-dev'] === '1');
    });
    request.setTimeout(1000, () => request.destroy());
    request.once('error', () => resolve(false));
  });
}

async function sunucu(args = []) {
  const viewers = args.includes('--izleyici');
  const port = viewers ? VIEWERS_PORT : PORT;
  const url = viewers ? `http://127.0.0.1:${port}/dev/story/index.html` : DEV_URL;
  title(viewers ? 'İzleyiciler' : 'Önizleme', 'linke Ctrl + sol tık');
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  if (await probe(port)) {
    ok(`Önizleme hazır  ${paint('cyan', url)}`);
    return;
  }
  line(paint('dim', 'Sunucu başlıyor…'));
  const { createServer } = await import('vite');
  const options = { server: { port, strictPort: true }, logLevel: 'error', clearScreen: false };
  if (viewers) {
    const { viewerServer } = await import('./model/viewer-server.mjs');
    Object.assign(options, {
      configFile: false,
      publicDir: false,
      cacheDir: 'node_modules/.vite-hexplan-tools',
      optimizeDeps: { entries: ['dev/model/viewer.html', 'dev/story/index.html', 'dev/story/playback.html'] },
      define: { __LOCAL__: 'false' },
      resolve: { alias: { '#local-tools': path.resolve('Src/Tools.ts') } },
      plugins: [viewerServer(), {
        name: 'hexplan-viewers-ready',
        configureServer(server) {
          server.middlewares.use('/__hexplan/ready', (req, res, next) => {
            if (req.method !== 'GET') return next();
            res.writeHead(204, { 'x-hexplan-dev': '1' });
            res.end();
          });
        },
      }],
    });
    options.server.host = '127.0.0.1';
  }
  const server = await createServer(options);
  await server.listen();
  process.once('SIGINT', async () => {
    await server.close();
    process.exit(0);
  });
  ok(`Önizleme hazır  ${paint('cyan', url)}`);
  info('Durdurmak için Ctrl+C');
  if (!args.includes('--arka')) return;
  let idle = 0;
  setInterval(() => {
    idle = server.ws.clients.size ? 0 : idle + 1;
    if (idle >= 15) process.exit(0);
  }, 60000);
}

const PANEL_URL_FILE = 'node_modules/.hexplan-panel-url';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

const reachable = (url) => new Promise((resolve) => {
  if (!url) return resolve(false);
  const request = http.get(url, (response) => {
    response.resume();
    resolve(response.statusCode === 200);
  });
  request.setTimeout(1000, () => request.destroy());
  request.once('error', () => resolve(false));
});

async function background(args, logFile, ready) {
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [SELF, ...args], { detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  fs.closeSync(fd);
  child.unref();
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    await pause(250);
    if (await ready()) return;
  }
  bad('Başlatılamadı');
  line(readText(logFile));
  process.exit(1);
}

async function onizle(args = []) {
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  const viewers = args.includes('--izleyici');
  const ready = () => probe(viewers ? VIEWERS_PORT : PORT);
  const launch = viewers ? ['sunucu', '--arka', '--izleyici'] : ['sunucu', '--arka'];
  const log = viewers ? 'node_modules/.hexplan-viewers.log' : 'node_modules/.hexplan-server.log';
  if (!(await ready())) await background(launch, log, ready);
}

async function panelAc() {
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  const running = readText(PANEL_URL_FILE);
  if (await reachable(running)) {
    openUrl(running, { app: true, browsers: ['brave', 'edge', 'chrome'] });
    return;
  }
  fs.rmSync(PANEL_URL_FILE, { force: true });
  await background(['panel'], 'node_modules/.hexplan-panel.log', () => reachable(readText(PANEL_URL_FILE)));
}

async function tarayici() {
  if (!(await probe())) await sunucu();
  openUrl(DEV_URL);
  ok('Tarayıcıda açıldı');
}

async function webBuild() {
  title('Build', 'web sürümü, dist klasörü');
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  await step('Web sürümü derleniyor', 'npm run build');
}

async function cekirdek() {
  title('Çekirdek', 'Blood kontrol, test ve DLL');
  await buildCore();
  const source = fs.readFileSync('hex_core/tests.blood', 'utf8');
  for (const [, name] of source.matchAll(/^test "(.+)" \{/gm)) ok(name);
}

async function gelistir() {
  await ensureCore();
  const code = await new Promise(resolve => {
    const child = spawn('npm run tauri:dev', { shell: true, stdio: 'inherit' });
    child.once('error', () => resolve(1));
    child.once('close', (code, signal) => resolve(code ?? (signal ? 130 : 1)));
  });
  process.exitCode = code;
}

async function hazirla() {
  title('Hazırlık', 'yapılandırma ve paketler');
  if (!fs.existsSync('index.html') || !fs.existsSync('Src/Core/App.ts')) {
    bad('index.html ve Src/Core/App.ts bulunamadı. Aracı proje kökünde çalıştır.');
    process.exit(1);
  }
  const pkg = fs.existsSync('package.json') ? readJson('package.json') : { name: 'hexplan', version: '0.1.0', private: true };
  pkg.type = 'module';
  pkg.scripts = {
    ...pkg.scripts,
    dev: 'vite',
    build: 'npm run check:unused -- --project tsconfig.release.json && vite build',
    'check:unused': 'tsc --noEmit --noUnusedLocals --noUnusedParameters',
    preview: 'vite preview',
    araclar: 'node dev/araclar.mjs',
  };
  writeJson('package.json', pkg);

  createIfMissing('vite.config.ts', `import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
});
`);
  createIfMissing('tsconfig.json', JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler',
      lib: ['ES2022', 'DOM'], strict: true, noEmit: true, skipLibCheck: true,
    },
    include: ['Src', 'dev'],
  }, null, 2) + '\n');
  createIfMissing('tsconfig.release.json', JSON.stringify({ extends: './tsconfig.json', exclude: ['dev/**/*.local.ts'] }, null, 2) + '\n');
  createIfMissing('.gitignore', 'node_modules\ndist\nsrc-tauri/target\n');
  ensureGitignore();
  ok('Yapılandırma dosyaları hazır');

  await step('Terminal paketleri kuruluyor', 'npm install -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0');
  await step('Oyun paketi kuruluyor', 'npm install three');
  await step('Geliştirme paketleri kuruluyor', 'npm install -D vite typescript @types/three @tauri-apps/cli lil-gui');

  if (!fs.existsSync('src-tauri')) {
    await step('Tauri iskeleti oluşturuluyor', 'npx tauri init --ci --app-name Hexplan --window-title Hexplan --frontend-dist ../dist --dev-url http://127.0.0.1:5173 --before-dev-command "npm run dev" --before-build-command "npm run build"');
    const confPath = 'src-tauri/tauri.conf.json';
    const conf = readJson(confPath);
    conf.identifier = 'com.hexplan.game';
    Object.assign(conf.app.windows[0], { width: 1280, height: 720 });
    writeJson(confPath, conf);
  }
  line();
  ok('Hazır');
}


const SCRIPT_EXT = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const REGEX_TOKENS = new Set(['(', '[', '{', ',', ';', ':', '=', '!', '&', '|', '?', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_KEYWORDS = new Set(['return', 'throw', 'case', 'typeof', 'in', 'of', 'new', 'delete', 'void', 'await', 'yield', 'else', 'do', 'instanceof']);
const FUNCTION_DECL = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*[A-Za-z_$][\w$]*\s*\(/gm;
const FUNCTION_ASSIGN = /^(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*(?:\s*:[^=]+)?\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/gm;
const BLOOD_FN = /^\s*(?:(?:pub|static|extern|inline|unsafe)\s+)*fn\s+[A-Za-z_]\w*\s*\(/gm;

export const isScript = (ext) => SCRIPT_EXT.has(ext);
export const isBlood = (ext) => ext === '.blood';

const blank = (text, from, to) => text.slice(from, to).replace(/[^\n]/g, ' ');

function scanRegex(text, start) {
  let j = start + 1;
  let inClass = false;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) { j++; break; }
    else if (ch === '\n') return start;
    j++;
  }
  if (text[j - 1] !== '/') return start;
  while (j < text.length && /[a-z]/i.test(text[j])) j++;
  return j;
}

function stripLiterals(text) {
  let out = '';
  let i = 0;
  let last = '';
  let word = '';
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      out += blank(text, i, j);
      i = j;
      continue;
    }
    if (c === '/' && next === '*') {
      let j = text.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      out += blank(text, i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === c) { j++; break; }
        j++;
      }
      j = Math.min(j, n);
      out += blank(text, i, j);
      i = j;
      last = c;
      word = '';
      continue;
    }
    if (c === '/' && (REGEX_TOKENS.has(last) || REGEX_KEYWORDS.has(word))) {
      const j = scanRegex(text, i);
      if (j > i + 1) {
        out += blank(text, i, j);
        i = j;
        last = '/';
        word = '';
        continue;
      }
    }
    out += c;
    if (/[A-Za-z_$0-9]/.test(c)) word += c;
    else if (!/\s/.test(c)) { last = c; word = ''; }
    i++;
  }
  return out;
}

function scriptParts(text) {
  const parts = [text];
  for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(match[1])) parts.push(match[2]);
  }
  return parts;
}

export function countMainFunctions(text) {
  let count = 0;
  for (const part of scriptParts(text)) {
    const code = stripLiterals(part);
    count += (code.match(FUNCTION_DECL) || []).length;
    count += (code.match(FUNCTION_ASSIGN) || []).length;
  }
  return count;
}

export function countBloodFunctions(text) {
  return (stripLiterals(text).match(BLOOD_FN) || []).length;
}

const require = createRequire(import.meta.url);
const clients = new Set();
const HISTORY_LIMIT = 2_000_000;
const EVENT_LIMIT = 20_000;
let history = [];
let historySize = 0;
let shell = null;
let size = [100, 30];
let started = false;
let restarting = null;
let state = { status: 'idle', name: '', code: null, session: 0 };
const windowsBuild = IS_WIN ? Number(os.release().split('.')[2]) : 0;
const useConptyDll = windowsBuild >= 18309;
const windowsPty = IS_WIN ? { backend: windowsBuild >= 18309 ? 'conpty' : 'winpty', buildNumber: windowsBuild } : undefined;
const C = { red: 31, green: 32, yellow: 33, cyan: 36, dim: 2, bold: 1 };
const paintTerminal = (c, s) => `\x1b[${C[c]}m${s}\x1b[0m`;

function send(res, event) {
  if (!res.destroyed && !res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function broadcast(event) {
  for (const res of clients) send(res, event);
}

function record(event) {
  history.push(event);
  historySize += event.text?.length || 0;
  if (historySize > HISTORY_LIMIT || history.length > EVENT_LIMIT) {
    let remove = 0;
    while (remove < history.length - 1 && (historySize > HISTORY_LIMIT * .85 || history.length - remove > EVENT_LIMIT * .85)) {
      historySize -= history[remove++].text?.length || 0;
    }
    history.splice(0, remove);
  }
  broadcast(event);
}

function setState(next) {
  state = { ...state, ...next };
  broadcast({ type: 'state', ...state });
}

function output(text) {
  if (text) record({ type: 'output', text: String(text) });
}

function print(text) {
  output(String(text).replace(/\r?\n/g, '\r\n'));
}

function md(text) {
  const rows = text.split(/\r?\n/);
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, '\x1b[1m$1\x1b[22m').replace(/`([^`]+)`/g, '\x1b[36m$1\x1b[39m');
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].startsWith('|')) {
      const table = [];
      while (rows[i]?.startsWith('|')) table.push(cells(rows[i++]));
      i--;
      const body = table.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
      if (!body.length) continue;
      const widths = Array.from({ length: Math.max(...body.map((r) => r.length)) }, (_, k) =>
        Math.max(1, Math.min(60, Math.max(...body.map((r) => Array.from(r[k] || '').length)))));
      while (widths.reduce((a, b) => a + b + 3, -3) >= size[0] && Math.max(...widths) > 8) widths[widths.indexOf(Math.max(...widths))]--;
      body.forEach((r, n) => {
        const wrapped = widths.map((w, k) => {
          const char = Array.from(r[k] || '');
          const lines = [];
          for (let pos = 0; pos < char.length; pos += w) lines.push(char.slice(pos, pos + w).join(''));
          return lines;
        });
        for (let line = 0; line < Math.max(1, ...wrapped.map((c) => c.length)); line++) {
          out.push(widths.map((w, k) => (wrapped[k][line] || '').padEnd(w)).join(paintTerminal('dim', ' │ ')));
        }
        if (!n) out.push(paintTerminal('dim', widths.map((w) => '─'.repeat(w)).join('─┼─')));
      });
    } else if (/^#+ /.test(rows[i])) out.push(paintTerminal('cyan', paintTerminal('bold', rows[i].replace(/^#+ /, ''))));
    else out.push(inline(rows[i].replace(/^(\s*)[-*] /, '$1• ')));
  }
  return out.join('\n') + '\n';
}

function report(name, code, log, ms) {
  const found = [];
  for (const m of log.matchAll(/^(.+?)(?:\((\d+),\d+\)|:(\d+):\d+ -):? error (TS\d+): (.*)$/gm)) found.push([`${m[1]}:${m[2] || m[3]}`, m[4], m[5]]);
  for (const m of log.matchAll(/^error(?:\[(\w+)\])?: (.*)\r?\n\s*--> (.+?):(\d+)/gm)) found.push([`${m[3]}:${m[4]}`, m[1] || 'rust', m[2]]);
  if (!found.length && code) for (const l of log.split('\n').filter((l) => /error|hata|✗|panic|failed/i.test(l)).slice(-8)) found.push(['—', 'çıktı', l.trim()]);
  const warnings = (log.match(/^\s*(warning|uyarı)\b/gim) || []).length;
  if (found.length) print('\n' + md(['## Sorunlar', '| Konum | Kod | Mesaj |', '|---|---|---|', ...found.slice(0, 20).map((r) => `| ${r.join(' | ').replace(/\n/g, ' ')} |`)].join('\n')));
  const status = code ? paintTerminal('red', `✗ ${name} başarısız (kod ${code})`) : paintTerminal('green', `✓ ${name} tamamlandı`);
  print(`${status}${warnings ? paintTerminal('yellow', `  ⚠ ${warnings} uyarı`) : ''}  ${paintTerminal('dim', (ms / 1000).toFixed(1) + ' sn')}\n`);
}

function pickShell() {
  if (process.platform !== 'win32') return [process.env.SHELL || 'bash', []];
  const has = (exe) => spawnSync('where', [exe], { windowsHide: true }).status === 0;
  const bash = `${process.env.ProgramFiles}\\Git\\bin\\bash.exe`;
  if (process.env.HEXPLAN_SHELL) return [process.env.HEXPLAN_SHELL, []];
  if (has('pwsh.exe')) return ['pwsh.exe', ['-NoLogo']];
  return fs.existsSync(bash) ? [bash, ['--login', '-i']] : ['powershell.exe', ['-NoLogo']];
}

const clearPowerShellLine = Buffer.from(
  "if (Get-Module PSReadLine) { Set-PSReadLineKeyHandler -Chord Escape -ScriptBlock { " +
  "$line = ''; $cursor = 0; [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$cursor); " +
  "if ($line.Length) { [Microsoft.PowerShell.PSConsoleReadLine]::Replace(0, $line.Length, '') } } }",
  'utf16le',
).toString('base64');

function open() {
  if (shell) return true;
  started = true;
  try {
    const [file, args] = pickShell();
    const name = file.split(/[\\/]/).pop();
    const powerShell = /^(powershell|pwsh)(\.exe)?$/i.test(name);
    const clearable = powerShell || /^bash(\.exe)?$/i.test(name);
    const shellArgs = powerShell ? [...args, '-NoExit', '-EncodedCommand', clearPowerShellLine] : args;
    setState({ status: 'starting', name, code: null, clearable, session: state.session + 1 });
    const child = require('node-pty').spawn(file, shellArgs, {
      name: 'xterm-256color', cols: size[0], rows: size[1], cwd: process.cwd(), useConptyDll,
      env: { ...process.env, LANGUAGE: 'tr', CHERE_INVOKING: '1', CARGO_TERM_COLOR: 'always' },
    });
    shell = child;
    child.onData((data) => { if (shell === child) output(data); });
    child.onExit(({ exitCode }) => {
      if (shell !== child) return;
      shell = null;
      if (state.status === 'stopping') return;
      print(paintTerminal(exitCode ? 'red' : 'dim', `\nKabuk kapandı (kod ${exitCode}). Enter: yeniden aç\n`));
      setState({ status: 'exited', code: exitCode });
    });
    setState({ status: 'running' });
    return true;
  } catch (error) {
    print(paintTerminal('red', `Terminal açılamadı: ${error.message}\n`) + 'Kur: npm i -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0\n');
    setState({ status: 'error' });
    return false;
  }
}

function input(text) {
  if (state.status === 'stopping') return false;
  if (!shell) return /^[\r\n]+$/.test(text) && open();
  try {
    shell.write(text);
    return true;
  } catch {
    return false;
  }
}
function clearInput() {
  if (state.status !== 'running' || !state.clearable) return false;
  return input(/^bash(\.exe)?$/i.test(state.name) ? '\x01\x0b' : '\x1b');
}
const resize = (c, r) => {
  if (!Number.isInteger(c) || !Number.isInteger(r) || c < 2 || r < 2 || c > 1000 || r > 500) return false;
  if (c === size[0] && r === size[1]) return true;
  size = [c, r];
  try { shell?.resize(c, r); return true; } catch { return false; }
};
const treeArgs = child => ['/PID', String(child.pid), '/T', '/F'];
const hiddenProcess = { windowsHide: true, timeout: 4000 };

function killPty(child) {
  try { child.kill(IS_WIN ? undefined : 'SIGKILL'); } catch {}
}

function processExited(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error.code === 'ESRCH';
  }
}

async function stopShell(child) {
  if (IS_WIN) await new Promise(resolve => execFile('taskkill.exe', treeArgs(child), hiddenProcess, () => resolve()));
  killPty(child);
  const deadline = Date.now() + 4000;
  while (shell === child && !processExited(child.pid)) {
    if (Date.now() >= deadline) return false;
    await delay(50);
  }
  if (shell === child) shell = null;
  return true;
}

function close() {
  const child = shell;
  if (!child) return;
  if (IS_WIN) spawnSync('taskkill.exe', treeArgs(child), { ...hiddenProcess, stdio: 'ignore' });
  killPty(child);
}

function restart() {
  if (restarting) return restarting;
  restarting = (async () => {
    if (shell) {
      setState({ status: 'stopping' });
      if (!await stopShell(shell)) {
        setState({ status: shell ? 'running' : 'exited' });
        return false;
      }
    }
    history = [];
    historySize = 0;
    broadcast({ type: 'reset' });
    return open();
  })().finally(() => { restarting = null; });
  return restarting;
}
function stream(res) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
  send(res, { type: 'snapshot', events: history, state });
  clients.add(res);
  const heartbeat = setInterval(() => {
    if (!res.destroyed && !res.writableEnded) res.write(': heartbeat\n\n');
  }, 15000);
  heartbeat.unref();
  res.on('close', () => { clearInterval(heartbeat); clients.delete(res); });
  if (!started) open();
}

function demo() {
  print('\n' + md(['## Markdown örneği', 'Bu bir **deneme çıktısı**, projede hiçbir şey değişmez.', '- Liste maddesi', '- Komut adı: `git status`', '', '| Araç | Görev | Süre |', '|---|---|---|', '| tsc | Tür denetimi | 2 sn |', '| vite | Web build | 6 sn |', '| cargo | Exe derleme | 90 sn |'].join('\n')));
  print('\n' + paintTerminal('cyan', '▶ örnek: başarılı iş') + '\n');
  report('başarılı örnek', 0, '', 1200);
  print('\n' + paintTerminal('cyan', '▶ örnek: uyarılı iş') + '\n');
  report('uyarılı örnek', 0, 'warning: kullanılmayan değişken', 800);
  print('\n' + paintTerminal('cyan', '▶ örnek: hatalı iş (sahte)') + '\n');
  report('hatalı örnek', 1, "Src/Ornek.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.\nerror[E0425]: cannot find value `oda` in this scope\n  --> src-tauri/src/ornek.rs:8", 2400);
  print(paintTerminal('dim', 'Örnek bitti. Enter ile kabuk satırına dön.') + '\n');
}

export const terminal = { windowsPty, paint: paintTerminal, print, md, report, input, clearInput, resize, close, restart, stream, demo };

async function panel() {
  const { runPanel } = await import('./panel/panel.mjs');
  await runPanel({
    walk, readJson, posix, stripAnsi, detach, probe, openUrl, findExe, findInstaller, reveal, title, info,
    codeExt: CODE_EXT,
    devUrl: DEV_URL, urlFile: PANEL_URL_FILE,
    self: SELF,
    isWin: IS_WIN,
    commands: ['sunucu', 'tarayici', 'gelistir', 'oyna', 'build', 'cekirdek', 'exe', 'kurulum', 'prompt', 'harita'],
  });
}

export function sourceMap(root = process.cwd(), symbols = true) {
  const roots = ['Src', 'dev', 'hex_core', 'src-tauri/src'];
  const exts = new Set(['.ts', '.mjs', '.css', '.blood', '.rs', '.json', '.html']);
  const symbolPatterns = {
    '.ts': /^export[ \t]+(?:default[ \t]+|declare[ \t]+|abstract[ \t]+|async[ \t]+)*(?:function\*?|class|const|let|var|type|interface|enum)[ \t]+([A-Za-z_$][\w$]*)/gm,
    '.blood': /^(?:pub[ \t]+(?:fn|type|struct|const)[ \t]+(\w+)|@export\(["']([^"']+)["']\))/gm,
    '.rs': /^[ \t]*(?:pub(?:\([^\r\n)]+\))?[ \t]+)?(?:async[ \t]+)?(?:fn|struct|enum|const|type|trait)[ \t]+(\w+)/gm,
  };
  symbolPatterns['.mjs'] = symbolPatterns['.ts'];
  const files = ['index.html', 'src-tauri/build.rs', 'src-tauri/capabilities/default.json'].filter(rel => fs.existsSync(path.join(root, rel)));
  for (const dir of roots) {
    const fullDir = path.join(root, dir);
    if (!fs.existsSync(fullDir)) continue;
    walk(fullDir, full => {
      const rel = posix(path.relative(root, full));
      if (exts.has(path.extname(rel))) files.push(rel);
    });
  }
  files.sort();
  const readGuide = file => {
    const full = path.join(root, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  };
  const roomIndex = readGuide('YAPI_RAPORU.md').split(/^## Oda indeksi[ \t]*\r?$/m)[1]?.split(/^## /m, 1)[0] ?? '';
  const doc = readGuide('AGENTS.md') + '\n' + roomIndex;
  return files.map(file => {
    const pattern = symbols ? symbolPatterns[path.extname(file)] : undefined;
    const found = pattern ? [...new Set(Array.from(fs.readFileSync(path.join(root, file), 'utf8').matchAll(pattern), match => match[1] ?? match[2]))] : [];
    return { file, documented: doc.includes(file), symbols: found };
  });
}

async function harita(args = []) {
  const symbols = args.includes('--sembol');
  const files = sourceMap(process.cwd(), symbols);
  title('Harita', `${files.length} kaynak dosya`);
  if (symbols) {
    for (const entry of files) line([entry.file, entry.symbols.join(', ')].filter(Boolean).join('  '));
    return;
  }
  const missing = files.filter(entry => !entry.documented);
  ok(`${files.length - missing.length} dosya haritada`);
  for (const entry of missing) bad(entry.file);
  if (args.includes('--denetle')) {
    const tracked = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', windowsHide: true });
    if (tracked.status !== 0) {
      bad('Bağımlılık denetimi için proje dosyaları okunamadı.');
      process.exitCode = 1;
      return;
    }
    const { dependencyTree } = await import('./panel/panel.mjs');
    const graph = await dependencyTree(tracked.stdout.split('\0'));
    const broken = graph.nodes.flatMap(node => node.unresolved.map(target => `${node.id} → ${target}`));
    for (const failure of broken) bad(failure);
    for (const file of graph.issues) bad(`Kaynak çözümlenemedi: ${file}`);
    if (!broken.length && !graph.issues.length) ok(`${graph.edges.length} bağımlılık bağlantısı doğrulandı`);
    if (missing.length || broken.length || graph.issues.length) process.exitCode = 1;
  }
  info('Sembol indeksi: node dev/araclar.mjs harita --sembol');
}

const COMMANDS = {
  md: { group: 'Kod', info: 'Markdown dosyasını terminalde tablo ve listeyle göster', run: ([file = 'README.md']) => process.stdout.write(md(fs.readFileSync(file, 'utf8'))) },
  sunucu: { group: 'Önizleme', info: 'Yerel sunucuyu başlat, linki yaz', run: sunucu },
  tarayici: { group: 'Önizleme', info: 'Sunucuyu başlat ve tarayıcıda aç', run: tarayici },
  prompt: { group: 'Kod', info: 'prompt.md değişikliklerini koda uygula ve listeyi yenile', run: async () => console.log((await import('./panel/prompt.mjs')).syncPrompts()) },
  gelistir: { group: 'Önizleme', info: 'Tauri geliştirme penceresini yerel Vite sunucusu ile aç', run: gelistir },
  build: { group: 'Derle', info: 'Web sürümünü dist klasörüne derle', run: webBuild },
  cekirdek: { group: 'Derle', info: 'Blood çekirdeğini test et ve DLL üret', run: cekirdek },
  oyna: { group: 'Derle', info: 'Exe derle ve hemen aç, kurmadan', run: oyna },
  exe: { group: 'Derle', info: 'Yalnızca exe derle, klasörünü göster', run: exeDerle },
  kurulum: { group: 'Derle', info: 'Derle ve bu bilgisayara kur, masaüstü sürümü güncellenir', run: kurulum },
  harita: { group: 'Kod', info: 'Harita kapsamını, sembolleri ve bağımlılıkları göster (--sembol, --denetle)', run: harita },
  panel: { group: 'Proje', info: 'Canlı durum paneli (grafikli pencere)', run: panel },
  arka: { group: 'Önizleme', info: 'Sunucuyu arka planda başlat', run: onizle },
  'panel-ac': { group: 'Proje', info: 'Paneli terminalsiz kendi penceresinde aç', run: panelAc },
  hazirla: { group: 'Proje', info: 'İlk kurulum: yapılandırma, paketler, Tauri iskeleti', run: hazirla },
};

const ALIASES = { onizle: 'sunucu', paketle: 'exe', kur: 'hazirla' };

const normalize = (s) => s.toLowerCase().replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

if (import.meta.main ?? (process.argv[1] && path.resolve(process.argv[1]) === SELF)) {
  process.chdir(path.join(path.dirname(SELF), '..'));
  const [rawCmd, ...rest] = process.argv.slice(2);
  const cmdName = rawCmd ? normalize(rawCmd) : 'panel';
  const resolved = ALIASES[cmdName] ?? cmdName;
  if (COMMANDS[resolved]) {
    Promise.resolve(COMMANDS[resolved].run(rest)).catch((error) => {
      console.error(error);
      process.exit(1);
    });
  }
  else {
    bad(`Bilinmeyen komut: ${rawCmd}`);
    process.exit(1);
  }
}
