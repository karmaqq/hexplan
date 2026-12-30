import fs from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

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
const windows = process.platform === 'win32';
const windowsBuild = windows ? Number(os.release().split('.')[2]) : 0;
const useConptyDll = windowsBuild >= 18309;
export const windowsPty = windows ? { backend: windowsBuild >= 18309 ? 'conpty' : 'winpty', buildNumber: windowsBuild } : undefined;
const C = { red: 31, green: 32, yellow: 33, cyan: 36, dim: 2, bold: 1 };
export const paint = (c, s) => `\x1b[${C[c]}m${s}\x1b[0m`;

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

export function print(text) {
  output(String(text).replace(/\r?\n/g, '\r\n'));
}

export function md(text) {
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
          out.push(widths.map((w, k) => (wrapped[k][line] || '').padEnd(w)).join(paint('dim', ' │ ')));
        }
        if (!n) out.push(paint('dim', widths.map((w) => '─'.repeat(w)).join('─┼─')));
      });
    } else if (/^#+ /.test(rows[i])) out.push(paint('cyan', paint('bold', rows[i].replace(/^#+ /, ''))));
    else out.push(inline(rows[i].replace(/^(\s*)[-*] /, '$1• ')));
  }
  return out.join('\n') + '\n';
}

export function report(name, code, log, ms) {
  const found = [];
  for (const m of log.matchAll(/^(.+?)(?:\((\d+),\d+\)|:(\d+):\d+ -):? error (TS\d+): (.*)$/gm)) found.push([`${m[1]}:${m[2] || m[3]}`, m[4], m[5]]);
  for (const m of log.matchAll(/^error(?:\[(\w+)\])?: (.*)\r?\n\s*--> (.+?):(\d+)/gm)) found.push([`${m[3]}:${m[4]}`, m[1] || 'rust', m[2]]);
  if (!found.length && code) for (const l of log.split('\n').filter((l) => /error|hata|✗|panic|failed/i.test(l)).slice(-8)) found.push(['—', 'çıktı', l.trim()]);
  const warnings = (log.match(/^\s*(warning|uyarı)\b/gim) || []).length;
  if (found.length) print('\n' + md(['## Sorunlar', '| Konum | Kod | Mesaj |', '|---|---|---|', ...found.slice(0, 20).map((r) => `| ${r.join(' | ').replace(/\n/g, ' ')} |`)].join('\n')));
  const status = code ? paint('red', `✗ ${name} başarısız (kod ${code})`) : paint('green', `✓ ${name} tamamlandı`);
  print(`${status}${warnings ? paint('yellow', `  ⚠ ${warnings} uyarı`) : ''}  ${paint('dim', (ms / 1000).toFixed(1) + ' sn')}\n`);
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
      print(paint(exitCode ? 'red' : 'dim', `\nKabuk kapandı (kod ${exitCode}). Enter: yeniden aç\n`));
      setState({ status: 'exited', code: exitCode });
    });
    setState({ status: 'running' });
    return true;
  } catch (error) {
    print(paint('red', `Terminal açılamadı: ${error.message}\n`) + 'Kur: npm i -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0\n');
    setState({ status: 'error' });
    return false;
  }
}

export function input(text) {
  if (state.status === 'stopping') return false;
  if (!shell) return /^[\r\n]+$/.test(text) && open();
  try {
    shell.write(text);
    return true;
  } catch {
    return false;
  }
}
export function clearInput() {
  if (state.status !== 'running' || !state.clearable) return false;
  return input(/^bash(\.exe)?$/i.test(state.name) ? '\x01\x0b' : '\x1b');
}
export const resize = (c, r) => {
  if (!Number.isInteger(c) || !Number.isInteger(r) || c < 2 || r < 2 || c > 1000 || r > 500) return false;
  if (c === size[0] && r === size[1]) return true;
  size = [c, r];
  try { shell?.resize(c, r); return true; } catch { return false; }
};
const treeArgs = child => ['/PID', String(child.pid), '/T', '/F'];
const hiddenProcess = { windowsHide: true, timeout: 4000 };

function killPty(child) {
  try { child.kill(windows ? undefined : 'SIGKILL'); } catch {}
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
  if (windows) await new Promise(resolve => execFile('taskkill.exe', treeArgs(child), hiddenProcess, () => resolve()));
  killPty(child);
  const deadline = Date.now() + 4000;
  while (shell === child && !processExited(child.pid)) {
    if (Date.now() >= deadline) return false;
    await delay(50);
  }
  if (shell === child) shell = null;
  return true;
}

export function close() {
  const child = shell;
  if (!child) return;
  if (windows) spawnSync('taskkill.exe', treeArgs(child), { ...hiddenProcess, stdio: 'ignore' });
  killPty(child);
}

export function restart() {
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
export function stream(res) {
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

export function demo() {
  print('\n' + md(['## Markdown örneği', 'Bu bir **deneme çıktısı**, projede hiçbir şey değişmez.', '- Liste maddesi', '- Komut adı: `git status`', '', '| Araç | Görev | Süre |', '|---|---|---|', '| tsc | Tür denetimi | 2 sn |', '| vite | Web build | 6 sn |', '| cargo | Exe derleme | 90 sn |'].join('\n')));
  print('\n' + paint('cyan', '▶ örnek: başarılı iş') + '\n');
  report('başarılı örnek', 0, '', 1200);
  print('\n' + paint('cyan', '▶ örnek: uyarılı iş') + '\n');
  report('uyarılı örnek', 0, 'warning: kullanılmayan değişken', 800);
  print('\n' + paint('cyan', '▶ örnek: hatalı iş (sahte)') + '\n');
  report('hatalı örnek', 1, "Src/Ornek.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.\nerror[E0425]: cannot find value `oda` in this scope\n  --> src-tauri/src/ornek.rs:8", 2400);
  print(paint('dim', 'Örnek bitti. Enter ile kabuk satırına dön.') + '\n');
}
