import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import { isBuiltin } from 'node:module';
import { PANEL_HTML } from './panel-ui.mjs';
import { catalog, gitFiles, search, writeZip } from './zip.mjs';
import { describe, dictionary, gameTexts, rank, recipe, related, snippet } from './sozluk.mjs';
import { countBloodFunctions, countMainFunctions, isBlood, isScript, sourceMap, terminal as tty } from './araclar.mjs';
import { spawn, spawnSync } from 'node:child_process';

const LANGUAGES = new Map(Object.entries({
  TypeScript: ['.ts', '.tsx', '.mts', '.cts'], JavaScript: ['.js', '.jsx', '.mjs', '.cjs'],
  CSS: ['.css'], HTML: ['.html', '.htm'], Rust: ['.rs'], Blood: ['.blood'],
  PowerShell: ['.ps1'], Shell: ['.sh', '.bash'], Batch: ['.bat', '.cmd'], Python: ['.py'],
  GLSL: ['.glsl', '.vert', '.frag'], WGSL: ['.wgsl'],
}).flatMap(([language, extensions]) => extensions.map(ext => [ext, language])));
const COUNT_EXT = new Set([...LANGUAGES.keys(), '.md']);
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
  const functions = isScript(ext) ? countMainFunctions(text) : isBlood(ext) ? countBloodFunctions(text) : 0;
  const rec = { file: tools.posix(file), name: path.basename(file), ext, mtime: st.mtimeMs, size: st.size, lines, code, blank, comment: lines - blank - code, comments, functions };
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

export function projectUsage(files, root = process.cwd()) {
  const languages = new Map();
  const folders = new Map();
  const add = (groups, name, bytes) => groups.set(name, (groups.get(name) ?? 0) + bytes);
  for (const file of new Set(files)) {
    if (!file) continue;
    const stat = fs.lstatSync(path.join(root, file), { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) continue;
    const [top, folder, child] = file.split('/');
    if (top === 'Src' && child) add(folders, folder + '/', stat.size);
    else if (top === 'dev' && folder) add(folders, 'dev/', stat.size);
    const language = LANGUAGES.get(path.extname(file).toLowerCase());
    if (language) add(languages, language, stat.size);
  }
  const sorted = groups => [...groups].map(([name, bytes]) => ({ name, bytes }))
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name, 'tr'));
  return { languages: sorted(languages), folders: sorted(folders) };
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
  for (const [name, result] of [['TypeScript denetimi', ts], ['Derleme denetimi', build]]) {
    if (result.code) tty.report(name, result.code, tools.stripAnsi(result.out), Date.now() - began);
  }
  checks.running = false;
}

const env = { ...process.env, LANGUAGE: 'tr', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' };
const localizeGit = text => text.replace(
  /^warning: in the working copy of '(.+)', (LF|CRLF) will be replaced by (LF|CRLF) the next time Git touches it$/gm,
  "uyarı: Git, çalışma kopyasındaki '$1' dosyasına bir sonraki erişiminde $2 satır sonlarını $3 ile değiştirecek.",
);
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
  child.on('close', (code) => resolve({ ok: code === 0, code, out: localizeGit(out.trim()), raw: out }));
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
let commitCache = { head: null, items: [] };

function commitHistory() {
  const head = gitRead(['rev-parse', '--verify', 'HEAD']);
  if (!head) return [];
  if (head === commitCache.head) return commitCache.items;
  const log = gitRead(['log', '-z', '--format=%H%x00%s%x00%an%x00%ct', head]);
  if (log === null) return [];
  const entries = log.split('\0');
  const items = [];
  for (let i = 0; i + 3 < entries.length; i += 4) {
    const [hash, message, author, time] = entries.slice(i, i + 4);
    items.push({ hash, message, author, time: Number(time) * 1000 });
  }
  commitCache = { head, items };
  return items;
}

function gitInfo() {
  if (Date.now() - gitCache.at < 2000) return gitCache.data;
  let data = null;
  if (gitRead(['rev-parse', '--git-dir']) !== null) {
    const unpushed = unpushedSet();
    const behind = gitRead(['rev-list', '--count', 'HEAD..@{u}']);
    const commits = commitHistory().map(commit => ({ ...commit, pushed: unpushed ? !unpushed.has(commit.hash) : false }));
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
      return 'Eşitlendi, uzak depodaki son kayıt güncellendi.';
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
  if (changes().length) throw new Error('Önce değişiklikleri kaydet veya "Tümünü geri al" seçeneğini kullan.');
};

const validHash = (hash) => {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash || '')) throw new Error('Geçersiz Git kayıt kimliği.');
  return hash;
};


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

const foregroundCode = Buffer.from(String.raw`
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class HexplanEditor {
    [StructLayout(LayoutKind.Sequential)]
    private struct Message {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X, Y;
        public uint Private;
    }
    private delegate bool Enumerator(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Enumerator callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder title, int length);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool PeekMessage(out Message message, IntPtr window, uint min, uint max, uint remove);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint current, uint target, bool attach);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();

    public static IntPtr Find(uint[] processes, string fileName, bool fallback) {
        var code = new HashSet<uint>(processes);
        IntPtr best = IntPtr.Zero;
        IntPtr matching = IntPtr.Zero;
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint pid;
            GetWindowThreadProcessId(window, out pid);
            if (!code.Contains(pid) || !IsWindowVisible(window)) return true;
            var title = new StringBuilder(512);
            if (GetWindowText(window, title, title.Capacity) == 0) return true;
            if (best == IntPtr.Zero) best = window;
            if (title.ToString().IndexOf(fileName, StringComparison.OrdinalIgnoreCase) < 0) return true;
            matching = window;
            return false;
        }, IntPtr.Zero);
        return matching != IntPtr.Zero ? matching : fallback ? best : IntPtr.Zero;
    }

    public static bool Activate(IntPtr window) {
        if (GetForegroundWindow() == window) return true;
        if (IsIconic(window)) ShowWindowAsync(window, 9);
        if (SetForegroundWindow(window)) return true;
        uint pid;
        uint foreground = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        uint current = GetCurrentThreadId();
        Message ignored;
        PeekMessage(out ignored, IntPtr.Zero, 0, 0, 0);
        bool attached = foreground != 0 && foreground != current && AttachThreadInput(current, foreground, true);
        try { return SetForegroundWindow(window) || GetForegroundWindow() == window; }
        finally { if (attached) AttachThreadInput(current, foreground, false); }
    }
}
'@
$until = (Get-Date).AddSeconds(4)
do {
    [uint32[]]$processes = @(Get-Process -Name Code -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
    $window = [HexplanEditor]::Find($processes, $env:HEXPLAN_EDITOR_FILENAME, $false)
    if ($window -ne [IntPtr]::Zero -and [HexplanEditor]::Activate($window)) { exit 0 }
    Start-Sleep -Milliseconds 80
} while ((Get-Date) -lt $until)
$window = [HexplanEditor]::Find($processes, $env:HEXPLAN_EDITOR_FILENAME, $true)
if ($window -ne [IntPtr]::Zero -and [HexplanEditor]::Activate($window)) { exit 0 }
exit 1
`, 'utf16le').toString('base64');

function focusCode(file) {
  return new Promise(resolve => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', foregroundCode], {
      env: { ...process.env, HEXPLAN_EDITOR_FILENAME: path.basename(file) }, windowsHide: true, stdio: 'ignore', timeout: 6500,
    });
    child.once('error', () => resolve(false));
    child.once('exit', code => resolve(code === 0));
  });
}

export async function openInEditor(file, line, column) {
  const n = (value) => Math.max(1, Math.min(10_000_000, Math.trunc(Number(value) || 1)));
  const windows = process.platform === 'win32';
  let exe = 'code';
  if (windows) {
    const roots = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
    const candidates = roots.map((r) => path.join(r, 'Microsoft VS Code', 'Code.exe'));
    const found = spawnSync('where.exe', ['code'], { windowsHide: true, encoding: 'utf8' });
    for (const entry of (found.stdout || '').split(/\r?\n/).filter(Boolean)) {
      candidates.push(path.resolve(path.dirname(entry.trim()), '..', 'Code.exe'));
    }
    exe = candidates.find((p) => fs.existsSync(p));
    if (!exe) return 'missing';
  }
  let launchFailed = false;
  const opened = await new Promise(resolve => {
    const editorEnv = { ...process.env };
    if (windows) delete editorEnv.ELECTRON_RUN_AS_NODE;
    const child = spawn(exe, ['--reuse-window', '--goto', file + ':' + n(line) + ':' + n(column)], {
      detached: true, stdio: 'ignore', windowsHide: !windows, env: editorEnv,
    });
    child.once('error', () => resolve(false));
    child.once('exit', code => { launchFailed = code !== 0; });
    child.once('spawn', () => { child.unref(); resolve(true); });
  });
  if (!opened) return 'missing';
  if (!windows || await focusCode(file)) return 'focused';
  return launchFailed ? 'missing' : 'background';
}


async function previewPatch(item) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexplan-diff-'));
  const before = path.join(dir, 'before.txt'), after = path.join(dir, 'after.txt');
  try {
    fs.writeFileSync(before, item.before, 'utf8');
    fs.writeFileSync(after, item.after, 'utf8');
    const result = await git('diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=3', '--', before, after);
    if (result.code !== 0 && result.code !== 1) throw new Error(result.out);
    const diff = result.raw.split('\n');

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
    if (!files.length) throw new Error('Kaydedilecek değişiklik yok.');
    if (files.some((f) => f.kind === 'C')) throw new Error('Çakışmalı dosya var, önce düzelt.');
    if (!message?.trim()) throw new Error('Kayıt mesajı yaz.');
    await must('add', '-A');
    await must('commit', '-m', message.trim());
    return 'Değişiklikler Git geçmişine kaydedildi.';
  },
  async amend({ message }) {
    const files = changes();
    const text = message?.trim();
    if (files.some((f) => f.kind === 'C')) throw new Error('Çakışmalı dosya var, önce düzelt.');
    if (!files.length && !text) throw new Error('Eklenecek değişiklik ya da yeni mesaj yok.');
    const head = gitRead(['rev-parse', 'HEAD']);
    if (!head) throw new Error('Henüz Git kaydı yok.');
    const upstream = gitRead(['rev-parse', '@{u}']);
    const pushed = upstream !== null && gitRead(['merge-base', '--is-ancestor', head, upstream]) !== null;
    if (pushed && upstream !== head) throw new Error('Uzak depo senden ileride. Önce Eşitle.');
    await must('add', '-A');
    await must('commit', '--amend', ...(text ? ['-m', text] : ['--no-edit']));
    if (pushed) await must('update-ref', `refs/panel/amend/${gitRead(['branch', '--show-current'])}`, head);
    return pushed ? 'Son kayda eklendi. Uzak depoyu güncellemek için Eşitle düğmesini kullan.' : 'Son kayda eklendi.';
  },
  sync,
  async discardAll() {
    if (!changes().length) return 'Çalışma ağacı zaten son kayıtla aynı.';
    await backup('son kayda dönüş');
    return 'Son kayda dönüldü. Yedeği git stash list ile görebilirsin.';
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
    return 'O sürüm yeni bir Git kaydı olarak oluşturuldu. Uzak depoya göndermek için Eşitle düğmesini kullan.';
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
      total += data.readUInt32LE(at + 24);
      at += 46 + length + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    }
    return Math.round(total / 3.5);
  } catch {
    return 0;
  }
}

let total = { at: 0, tokens: 0 };

function projectTokens() {
  if (Date.now() - total.at > 10000) {
    try {
      total = { at: Date.now(), tokens: catalog().files.reduce((sum, item) => sum + (item.standard ? item.tokens : 0), 0) };
    } catch {}
  }
  return total.tokens;
}

async function status(tools) {
  const records = sourceRecords(tools);
  const preview = await tools.probe();
  previewUp = preview;
  runChecks(tools, records).catch(() => (checks.running = false));

  const all = projectRecords(tools);
  const sum = (key) => all.reduce((total, r) => total + r[key], 0);
  const trackedAndLocal = gitRead(['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const usage = projectUsage(trackedAndLocal?.split('\0') ?? all.map(r => r.file));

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
    functions: {
      total: all.reduce((sum, r) => sum + (r.functions || 0), 0),
      src: all.filter((r) => r.file.startsWith('Src/')).reduce((sum, r) => sum + (r.functions || 0), 0),
      dev: all.filter((r) => r.file.startsWith('dev/')).reduce((sum, r) => sum + (r.functions || 0), 0),
      hex_core: all.filter((r) => r.file.startsWith('hex_core/')).reduce((sum, r) => sum + (r.functions || 0), 0),
    },
    largest: [...all].sort((a, b) => b.size - a.size || a.file.localeCompare(b.file, 'tr'))
      .slice(0, 5).map(({ file, name, size, lines }) => ({ file, name, size, lines })),
    usage,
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
    projectTokens: projectTokens(),
  };
}

const { lstatSync, readFileSync } = fs;
const { extname, isAbsolute, join, posix, relative, resolve, sep } = path;

const scripts = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const relevant = /\.(?:[cm]?[jt]s|[jt]sx|css|html?|json|toml|rs|blood|wasm|glsl|vert|frag|wgsl|ps1|sh|cmd|bat)$/i;
const excluded = /(?:^|\/)(?:node_modules|target|dist|coverage|\.git)(?:\/|$)|(?:^|\/)(?:package-lock\.json|Cargo\.lock)$/i;
const indexExtensions = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json'];
const sortText = new Intl.Collator('tr', { numeric: true });
const cache = new Map();

function scriptFacts(file, source, parseSync) {
  const { program, comments, errors } = parseSync(file, source);
  const references = [];
  const commands = [];
  let dynamic = 0;
  const add = (node, kind) => {
    const value = node?.value ?? (node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null);
    if (typeof value === 'string') references.push({ value, kind });
    else if (kind === 'Dinamik') dynamic++;
  };
  function visit(node) {
    if (!node?.type) return;
    switch (node.type) {
      case 'ImportDeclaration':
        add(node.source, node.importKind === 'type' || (node.specifiers.length > 0 &&
          node.specifiers.every(s => s.importKind === 'type')) ? 'Tür' : 'İçe aktarma');
        break;
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        if (node.source) add(node.source, node.exportKind === 'type' || (node.specifiers?.length > 0 &&
          node.specifiers.every(s => s.exportKind === 'type')) ? 'Tür' : 'Yeniden dışa aktarma');
        break;
      case 'ImportExpression':
        add(node.source, 'Dinamik');
        break;
      case 'TSImportType':
        add(node.argument ?? node.source, 'Tür');
        break;
      case 'CallExpression':
        if (node.callee.name === 'require') add(node.arguments[0], 'İçe aktarma');
        else if (node.callee.type === 'MemberExpression' && node.callee.property.name === 'glob' &&
          node.callee.object.type === 'MetaProperty' && node.callee.object.meta.name === 'import') {
          const patterns = node.arguments[0];
          for (const pattern of patterns?.type === 'ArrayExpression' ? patterns.elements : [patterns]) add(pattern, 'Dosya deseni');
        }
        else if (['coreCall', 'invoke'].includes(node.callee.name) && typeof node.arguments[0]?.value === 'string') {
          commands.push(node.arguments[0].value);
        }
        break;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value?.type) visit(value);
    }
  }
  visit(program);
  let code = source;
  for (const comment of [...comments].reverse()) {
    code = code.slice(0, comment.start) + code.slice(comment.start, comment.end).replace(/[^\n\r]/g, ' ') + code.slice(comment.end);
  }
  return { references, commands, dynamic, code, error: errors.length > 0 };
}

function nativeFacts(file, source) {
  const references = [];
  const symbols = [];
  const commands = [];
  const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\r\n]*/gm, match => match.replace(/[^\r\n]/g, ' '));
  if (/\.rs$/i.test(file)) {
    for (const match of code.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm)) {
      references.push({ value: './' + match[1] + '.rs', alternative: './' + match[1] + '/mod.rs', kind: 'Rust modülü' });
    }
    for (const match of code.matchAll(/\b(?:use\s+crate::|crate::)(\w+)::/g)) references.push({ value: './' + match[1] + '.rs', kind: 'Rust modülü' });
    for (const match of code.matchAll(/#\[tauri::command(?:\([^\]]*\))?\][\s\n]*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/g)) commands.push(match[1]);
  } else {
    for (const match of code.matchAll(/^(?:pub\s+)?(?:fn|struct|enum|const|type)\s+(\w+)/gm)) symbols.push(match[1]);
  }
  const tokens = new Set((code.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\])*"/g, ' ').match(/\b[A-Za-z_]\w*\b/g)) ?? []);
  const abi = [...code.matchAll(/@export\("([\w]+)"\)/g)].map(match => match[1]);
  return { references, symbols, tokens, abi, commands, code };
}

function sourceFacts(file, source, parseSync) {
  if (scripts.test(file)) return scriptFacts(file, source, parseSync);
  if (/\.(?:blood|rs)$/i.test(file)) return nativeFacts(file, source);
  const references = [];
  if (/\.html?$/i.test(file)) {
    const html = source.replace(/<!--[\s\S]*?-->/g, '');
    for (const tag of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
      if (tag[1].toLowerCase() === 'link' && !/\brel\s*=\s*["']stylesheet["']/i.test(tag[0])) continue;
      const ref = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag[0]);
      if (ref) references.push({ value: ref[1].startsWith('/') ? ref[1] : './' + ref[1], kind: 'Sayfa girişi' });
    }
  } else if (/\.css$/i.test(file)) {
    for (const ref of source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/gi)) {
      references.push({ value: /^[./]/.test(ref[1]) ? ref[1] : './' + ref[1], kind: 'Stil' });
    }
  }
  return { references, code: source };
}

function inspect(root, file, parseSync) {
  const full = join(root, file);
  try {
    const stat = lstatSync(full);
    if (!stat.isFile()) return null;
    const previous = cache.get(full);
    if (previous?.mtime === stat.mtimeMs && previous.size === stat.size && previous.ctime === stat.ctimeMs) return previous;
    const source = extname(file).toLowerCase() === '.wasm' ? '' : readFileSync(full, 'utf8');
    let facts;
    try { facts = sourceFacts(file, source, parseSync); }
    catch { facts = { references: [], code: source, error: true }; }
    const lines = facts.code.split(/\r?\n/).reduce((count, line) => count + Number(Boolean(line.trim())), 0);
    const { code, ...rest } = facts;
    const item = { ...rest, lines, size: stat.size, mtime: stat.mtimeMs, ctime: stat.ctimeMs };
    cache.set(full, item);
    return item;
  } catch { return null; }
}

function fileGroup(file) {
  const [top, folder, child] = file.split('/');
  if (top === 'Src') return child ? folder : 'Oyun girişi';
  if (top === 'hex_core') return 'Blood';
  if (top === 'src-tauri') return 'Tauri';
  if (top === 'dev') return child && folder === 'game' ? 'Oyun araçları' : 'Panel araçları';
  if (top === 'localization') return 'Metin verileri';
  return 'Proje girişi';
}

function packageName(value) {
  return value.startsWith('@') ? value.split('/').slice(0, 2).join('/') : value.split('/')[0];
}

export async function dependencyTree(files, root = process.cwd()) {
  const { parseSync } = await import('vite');
  root = resolve(root);
  const known = new Map();
  for (const input of [...new Set(files)].sort(sortText.compare)) {
    if (!input || !relevant.test(input) || excluded.test(input)) continue;
    const file = input.replaceAll('\\', '/').replace(/^\.\//, '');
    const inside = relative(root, resolve(root, file));
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || known.has(file)) continue;
    const facts = inspect(root, file, parseSync);
    if (facts) known.set(file, facts);
  }
  const allowed = new Set(known.keys());
  const entries = ['index.html', 'dev/araclar.mjs', 'src-tauri/src/main.rs'].filter(file => allowed.has(file));
  const byCommand = new Map();
  const bySymbol = new Map();
  const byAbi = new Map();
  const duplicateSymbols = new Set();
  const issues = [];
  const edges = new Map();
  const external = new Map();
  const unmatched = new Map();
  const outgoing = new Map([...known.keys()].map(file => [file, []]));
  const incoming = new Map([...known.keys()].map(file => [file, []]));

  function connect(from, to, kind) {
    if (from === to || !allowed.has(to)) return;
    const key = from + '\0' + to;
    const previous = edges.get(key);
    if (previous) {
      if (!previous.kinds.includes(kind)) previous.kinds.push(kind);
      return;
    }
    const edge = { from, to, kinds: [kind] };
    edges.set(key, edge);
    outgoing.get(from).push(edge);
    incoming.get(to).push(edge);
  }
  function resolveReference(from, spec) {
    const value = spec.split(/[?#]/)[0];
    const cleaned = spec.startsWith('#') ? spec : value;
    const base = cleaned.startsWith('/') ? cleaned.slice(1) : posix.normalize(posix.join(posix.dirname(from), cleaned));
    const wanted = extname(base);
    const rewritten = /\.[cm]?js$/i.test(wanted) ? base.replace(/\.([cm]?)js$/i, '.$1ts') : base;
    return [...new Set([base, rewritten, ...indexExtensions.slice(1).map(ext => base + ext),
      ...indexExtensions.slice(1).map(ext => posix.join(base, 'index' + ext))])].find(candidate => allowed.has(candidate));
  }

  for (const [file, facts] of known) {
    if (facts.error) issues.push(file);
    for (const command of facts.commands ?? []) if (file.endsWith('.rs')) byCommand.set(command, file);
    for (const symbol of facts.symbols ?? []) {
      if (bySymbol.has(symbol)) duplicateSymbols.add(symbol);
      bySymbol.set(symbol, file);
    }
    for (const symbol of facts.abi ?? []) byAbi.set(symbol, file);
  }
  for (const [file, facts] of known) {
    const packages = new Set();
    const unresolved = new Set();
    const patterns = facts.references.filter(ref => ref.kind === 'Dosya deseni').map(ref => ref.value);
    const glob = pattern => pattern.startsWith('/') ? pattern.slice(1) : posix.join(posix.dirname(file), pattern);
    const excludedPatterns = patterns.filter(pattern => pattern.startsWith('!')).map(pattern => glob(pattern.slice(1)));
    for (const ref of facts.references) {
      if (ref.kind === 'Dosya deseni') {
        if (ref.value.startsWith('!')) continue;
        const pattern = glob(ref.value);
        const files = [...allowed].filter(target => posix.matchesGlob(target, pattern) &&
          !excludedPatterns.some(exclusion => posix.matchesGlob(target, exclusion)));
        files.forEach(target => connect(file, target, ref.kind));
        if (!files.length) unresolved.add(ref.value);
      } else if (ref.value === '#local-tools') {
        connect(file, 'Src/Tools.ts', 'Yayın takma adı');
        connect(file, 'dev/game/Dev.local.ts', 'Geliştirme takma adı');
      } else if (/^[./]/.test(ref.value)) {
        const target = resolveReference(file, ref.value) ?? (ref.alternative && resolveReference(file, ref.alternative));
        if (target) connect(file, target, ref.kind);
        else unresolved.add(ref.value);
      } else if (ref.value.startsWith('#')) {
        unresolved.add(ref.value);
      } else if (!isBuiltin(ref.value) && !/^(?:https?:|data:)/.test(ref.value)) {
        packages.add(packageName(ref.value));
      }
    }
    if (scripts.test(file)) {
      for (const command of facts.commands ?? []) if (byCommand.has(command)) connect(file, byCommand.get(command), 'Tauri çağrısı');
    } else if (file.endsWith('.blood')) {
      for (const token of facts.tokens ?? []) {
        if (bySymbol.has(token) && !duplicateSymbols.has(token)) connect(file, bySymbol.get(token), 'Blood simgesi');
      }
    } else if (file.endsWith('.rs')) {
      for (const token of facts.tokens ?? []) if (byAbi.has(token)) connect(file, byAbi.get(token), 'Yerel arayüz');
    }
    external.set(file, [...packages].sort(sortText.compare));
    unmatched.set(file, [...unresolved].sort(sortText.compare));
  }
  if (known.get('src-tauri/src/main.rs')?.tokens?.has('app_lib')) connect('src-tauri/src/main.rs', 'src-tauri/src/lib.rs', 'Rust kitaplığı');

  const reach = new Map(entries.map(file => [file, 0]));
  const parent = new Map();
  const queue = [...entries];
  for (let i = 0; i < queue.length; i++) {
    const file = queue[i];
    for (const edge of outgoing.get(file)) {
      if (edge.kinds.every(kind => kind === 'Tür') || reach.has(edge.to)) continue;
      reach.set(edge.to, reach.get(file) + 1);
      parent.set(edge.to, file);
      queue.push(edge.to);
    }
  }
  const weight = edges => edges.reduce((sum, edge) => sum + (edge.kinds.every(kind => kind === 'Tür') ? .35 : 1), 0);
  const scale = (value, max) => Math.log1p(value) / Math.log1p(Math.max(1, max));
  const maxLines = Math.max(1, ...[...known.values()].map(facts => facts.lines));
  const maxIncoming = Math.max(1, ...[...incoming.values()].map(weight));
  const maxOutgoing = Math.max(1, ...[...outgoing.values()].map(weight));
  const nodes = [...known].map(([id, facts]) => {
    const group = fileGroup(id);
    const requiredBy = incoming.get(id);
    const dependsOn = outgoing.get(id);
    const scope = new Set(requiredBy.map(edge => fileGroup(edge.from))).size;
    const score = Math.round(100 * (
      .5 * scale(weight(requiredBy), maxIncoming) + .22 * scale(weight(dependsOn), maxOutgoing) +
      .18 * scale(facts.lines, maxLines) + .1 * Math.min(1, scope / 4)
    ));
    const tier = entries.includes(id) || id === 'Src/Core/App.ts' || score >= 60 ? 'key' : score >= 31 ? 'linked' : 'tip';
    const rootZone = group === 'Blood' || group === 'Tauri' || group === 'Metin verileri' || id === 'Src/Core/Defaults.json' ||
      (scope >= 3 && requiredBy.length >= 5 && tier === 'key' && id !== 'Src/Core/App.ts' && !entries.includes(id));
    const chain = [];
    if (reach.has(id)) for (let step = id; step; step = parent.get(step)) chain.unshift(step);
    return {
      id, name: posix.basename(id), group, score, tier, zone: rootZone ? 'root' : 'branch',
      lines: facts.lines, bytes: facts.size, incoming: requiredBy.length, outgoing: dependsOn.length,
      depth: reach.get(id) ?? null, chain, external: external.get(id), unresolved: unmatched.get(id),
      partial: Boolean(facts.error), dynamic: facts.dynamic ?? 0,
    };
  });
  return { entries, nodes, edges: [...edges.values()], issues };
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
    const assets = {
      '/term/xterm.js': 'node_modules/@xterm/xterm/lib/xterm.js',
      '/term/xterm.css': 'node_modules/@xterm/xterm/css/xterm.css',
      '/term/fit.js': 'node_modules/@xterm/addon-fit/lib/addon-fit.js',
    };
    if (Object.hasOwn(assets, url.pathname)) return send(200, url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript', read(assets[url.pathname]));
    if (url.pathname === '/api/akis' && url.searchParams.get('t') === token) {
      touch();
      return tty.stream(res);
    }
    if (url.pathname === '/') {
      if (url.searchParams.get('t') !== token) return send(403, 'text/plain', 'Yetkisiz');
      touch();
      return send(200, 'text/html; charset=utf-8', PANEL_HTML.replace('__TOKEN__', token)
        .replace("'__WINDOWS_PTY__'", JSON.stringify(tty.windowsPty ?? null)));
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
    if (url.pathname === '/api/harita' && req.method === 'GET') {
      try {
        return send(200, 'application/json', JSON.stringify(sourceMap()));
      } catch (error) {
        return send(500, 'text/plain; charset=utf-8', 'Harita oluşturulamadı: ' + error.message);
      }
    }
    if (url.pathname === '/api/bagimlilik' && req.method === 'GET') {
      try {
        const files = gitRead(['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
        if (files === null) return send(503, 'text/plain', 'Proje dosyaları okunamadı.');
        return send(200, 'application/json', JSON.stringify(await dependencyTree(files.split('\0'))));
      } catch (error) {
        return send(500, 'text/plain', 'Bağımlılık ağacı oluşturulamadı: ' + error.message);
      }
    }
    if (url.pathname === '/api/zip' && req.method === 'POST') {
      try {
        let raw = '';
        req.setEncoding('utf8');
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        const { files, skipped } = catalog();
        const query = String(body.query ?? '').trim().slice(0, 500);
        const graph = await dependencyTree(gitFiles());
        const dict = await dictionary(files);
        const texts = gameTexts(files);
        const core = query ? rank(query, dict, texts) : [];
        const hits = query ? search(query, { files, graph, core, map: sourceMap() }) : null;
        if (body.action === 'build') {
          const wanted = new Set(Array.isArray(body.files) ? body.files : []);
          const picked = files.filter((item) => wanted.has(item.file) || item.always);
          if (!picked.length || picked.filter((item) => wanted.has(item.file)).length !== wanted.size) throw Error('Seçim boş ya da dosyalar değişmiş. Listeyi yenile.');
          const result = writeZip(tools.zipName(), picked, await recipe({ picked, query, hits, graph }));
          gitCache.at = 0;
          tty.print('\n' + tty.paint('green', '✓ Zip') + `: ${tools.zipName()} · ${result.count} dosya · ~${result.tokens.toLocaleString('tr-TR')} token\n`);
          return send(200, 'application/json', JSON.stringify(result));
        }
        const list = files.map(({ file, tokens, standard, always }) => ({ file, tokens, standard, always, ...hits?.get(file), star: core[0]?.item.file === file,
          symbols: !hits?.has(file) ? [] : related(file, { files, query, core, dict, graph, hits }).map((entry) => ({ name: entry.item.name, line: entry.item.line,
            info: core.includes(entry) ? describe(entry, dict, texts).slice(0, 2) : [`Neden: ${[...entry.why][0]}.`], code: snippet(entry, dict) })) }));
        return send(200, 'application/json', JSON.stringify({ files: list, skipped }));
      } catch (error) {
        return send(400, 'text/plain; charset=utf-8', error.message);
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
    if (url.pathname === '/api/temizle' && req.method === 'POST') {
      return send(tty.clearInput() ? 204 : 409, 'text/plain', 'Yalnızca açık kabuk satırı temizlenebilir.');
    }
    if (url.pathname === '/api/ornek' && req.method === 'POST') {
      tty.demo();
      return send(204, 'text/plain');
    }
    if (url.pathname === '/api/yeniden-baslat' && req.method === 'POST') {
      const restarted = await tty.restart();
      return send(restarted ? 204 : 503, 'text/plain', restarted ? '' : 'Kabuk yeniden başlatılamadı. Terminal durumunu kontrol et.');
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
      const result = await openInEditor(file, url.searchParams.get('satir'), url.searchParams.get('sutun'));
      if (result === 'focused') return send(204, 'text/plain');
      if (result === 'background') return send(409, 'text/plain', 'Dosya VS Code’a gönderildi. Pencere öne getirilemedi.');
      return send(503, 'text/plain', 'VS Code bulunamadı veya açılamadı.');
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

          const validated = items.map((item) => {
            const full = projectFile(item.file);
            if (!full || fs.readFileSync(full, 'utf8') !== item.before) throw Error(item.file + ' değişmiş. Yeniden tara.');
            return { full, after: item.after };
          });
          for (const item of validated) fs.writeFileSync(item.full, item.after, 'utf8');
          toolPlans.delete(body.id);
          gitCache.at = 0;
          tty.print('\n' + tty.paint('green', '✓ ' + (plan.kind === 'yorum' ? 'Yorum temizliği' : 'İçe aktarma yolları')) + ': ' + items.length + ' dosya uygulandı\n');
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
