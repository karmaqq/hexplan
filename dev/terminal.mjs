import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const clients = new Set();
let history = '';
let shell = null;
let size = [100, 30];
const C = { red: 31, green: 32, yellow: 33, cyan: 36, dim: 2, bold: 1 };
export const paint = (c, s) => `\x1b[${C[c]}m${s}\x1b[0m`;

export function print(text) {
  const out = String(text).replace(/\r?\n/g, '\r\n');
  history = (history + out).slice(-200000);
  for (const res of clients) res.write(`data: ${JSON.stringify(out)}\n\n`);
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
      const widths = body[0].map((_, k) => Math.min(60, Math.max(...body.map((r) => (r[k] || '').length))));
      while (widths.reduce((a, b) => a + b + 3, -3) >= size[0] && Math.max(...widths) > 8) widths[widths.indexOf(Math.max(...widths))]--;
      body.forEach((r, n) => {
        out.push(widths.map((w, k) => (r[k] || '').slice(0, w).padEnd(w)).join(paint('dim', ' │ ')));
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

function open() {
  if (shell) return;
  try {
    const [file, args] = pickShell();
    const child = require('node-pty').spawn(file, args, { name: 'xterm-256color', cols: size[0], rows: size[1], cwd: process.cwd(), env: { ...process.env, CHERE_INVOKING: '1', CARGO_TERM_COLOR: 'always' } });
    shell = child;
    child.onData(print);
    child.onExit(({ exitCode }) => {
      if (shell === child) shell = null;
      print(paint(exitCode ? 'red' : 'dim', `\nKabuk kapandı (kod ${exitCode}). Enter: yeniden aç\n`));
    });
  } catch (error) {
    print(paint('red', `Terminal açılamadı: ${error.message}\n`) + 'Kur: npm i -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0\n');
  }
}

export const input = (text) => (shell ? shell.write(text) : open());
export const resize = (c, r) => {
  if (!(c > 1 && r > 1)) return;
  size = [c, r];
  shell?.resize(c, r);
};
export const close = () => shell?.kill();
export function stream(res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  res.write(`data: ${JSON.stringify(history)}\n\n`);
  clients.add(res);
  res.on('close', () => clients.delete(res));
  open();
}

export const clear = () => {
  history = '';
  shell?.clear();
  shell?.write('\x0c');
};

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
