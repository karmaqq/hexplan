#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

const SELF = fileURLToPath(import.meta.url);

const IS_WIN = process.platform === 'win32';
const PORT = Number(process.env.HEXPLAN_PORT) || 5173;
const DEV_URL = `http://localhost:${PORT}/`;

const MARK = '\u0000';
const TPL = '\u0001';
const KEEP_RE = /^(?:\/\/\/\s*<|\/\/\s*@ts-(?:ignore|expect-error|nocheck|check)\b|\/[/*]\s*(?:eslint|prettier-ignore|istanbul|@vite-ignore|webpackIgnore|@__PURE__|#__PURE__)|\/\*!|\/\*\*?\s*@(?:license|preserve))/;
const REGEX_KW = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', 'target', 'src-tauri', 'src_target']);
const CODE_EXT = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.css', '.html', '.htm']);
const ZIP_TEXT_EXT = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.css', '.html', '.json', '.md', '.glsl', '.vert', '.frag', '.wgsl', '.txt']);
const ZIP_ROOT_FILES = new Set(['index.html', 'package.json', 'tsconfig.json', 'tsconfig.release.json', 'vite.config.ts']);
const ZIP_MAX_BYTES = 400 * 1024;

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

function stripJs(src, opts) {
  const n = src.length;
  let i = 0;
  let out = '';
  let count = 0;
  let prevChar = '';
  let prevWord = '';

  const setPrev = (ch, word = '') => {
    prevChar = ch;
    prevWord = word;
  };

  const regexAllowed = () => {
    if (prevChar === '') return true;
    if (prevChar === 'a') return REGEX_KW.has(prevWord);
    return '(,=:[!&|?{;+-*%<>~^'.includes(prevChar);
  };

  const comment = (end) => {
    const text = src.slice(i, end);
    i = end;
    if (!opts.all && KEEP_RE.test(text)) {
      out += text;
      return;
    }
    out += MARK + '\n'.repeat((text.match(/\n/g) || []).length);
    count++;
  };

  const lineComment = () => {
    let j = i;
    while (j < n && src[j] !== '\n') j++;
    comment(j);
  };

  const blockComment = () => {
    const j = src.indexOf('*/', i + 2);
    comment(j < 0 ? n : j + 2);
  };

  const str = (q) => {
    let j = i + 1;
    while (j < n && src[j] !== q && src[j] !== '\n') {
      if (src[j] === '\\') j++;
      j++;
    }
    if (src[j] === q) j++;
    out += src.slice(i, j);
    i = j;
    setPrev('"');
  };

  const regex = () => {
    let j = i + 1;
    let inClass = false;
    while (j < n && src[j] !== '\n') {
      const c = src[j];
      if (c === '\\') {
        j += 2;
        continue;
      }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
      j++;
    }
    if (src[j] !== '/') {
      out += '/';
      i++;
      setPrev('/');
      return;
    }
    j++;
    while (j < n && /[a-z]/i.test(src[j])) j++;
    out += src.slice(i, j);
    i = j;
    setPrev('"');
  };

  const template = () => {
    out += '`';
    i++;
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        out += src.slice(i, i + 2).replace(/\n/g, TPL + '\n');
        i += 2;
        continue;
      }
      if (c === '`') {
        out += c;
        i++;
        break;
      }
      if (c === '$' && src[i + 1] === '{') {
        out += '${';
        i += 2;
        code(true);
        if (i < n) {
          out += '}';
          i++;
        }
        continue;
      }
      out += c === '\n' ? TPL + '\n' : c;
      i++;
    }
    setPrev('"');
  };

  function code(inTemplate) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      const d = src[i + 1];
      if (c === '/' && d === '/') { lineComment(); continue; }
      if (c === '/' && d === '*') { blockComment(); continue; }
      if (c === '"' || c === "'") { str(c); continue; }
      if (c === '`') { template(); continue; }
      if (c === '/' && regexAllowed()) { regex(); continue; }
      if (c === '{') depth++;
      if (c === '}') {
        if (inTemplate && depth === 0) return;
        depth--;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let j = i + 1;
        while (j < n && /[\w$]/.test(src[j])) j++;
        const word = src.slice(i, j);
        out += word;
        i = j;
        setPrev('a', word);
        continue;
      }
      if (/[0-9]/.test(c)) {
        let j = i + 1;
        while (j < n && /[\w.]/.test(src[j])) j++;
        out += src.slice(i, j);
        i = j;
        setPrev('0');
        continue;
      }
      out += c;
      i++;
      if (!/\s/.test(c)) setPrev(c);
    }
  }

  if (src.startsWith('#!')) {
    const j = src.indexOf('\n');
    const end = j < 0 ? n : j;
    out += src.slice(0, end);
    i = end;
  }
  code(false);
  return { text: out, count };
}

function stripCss(src, opts) {
  const n = src.length;
  let i = 0;
  let out = '';
  let count = 0;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') {
      const j = src.indexOf('*/', i + 2);
      const end = j < 0 ? n : j + 2;
      const text = src.slice(i, end);
      i = end;
      if (!opts.all && text.startsWith('/*!')) out += text;
      else {
        out += MARK + '\n'.repeat((text.match(/\n/g) || []).length);
        count++;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        j++;
      }
      if (src[j] === c) j++;
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (c === 'u' && src.startsWith('url(', i) && !/[\w-]/.test(src[i - 1] || '')) {
      const m = /^url\(\s*[^'"\s)][^)]*\)/.exec(src.slice(i, i + 2000));
      if (m) {
        out += m[0];
        i += m[0].length;
        continue;
      }
    }
    out += c;
    i++;
  }
  return { text: out, count };
}

function stripHtml(src, opts) {
  let count = 0;
  const parts = src.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi);
  const text = parts
    .map((part) => {
      const m = /^(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)$/i.exec(part);
      if (!m) {
        return part.replace(/<!--(?!\[if|<!)[\s\S]*?-->/g, (comment) => {
          count++;
          return MARK + '\n'.repeat((comment.match(/\n/g) || []).length);
        });
      }
      const [, open, tag, body, close] = m;
      let r;
      if (tag.toLowerCase() === 'style') r = stripCss(body, opts);
      else if (/\btype\s*=\s*(?!["']?(?:module|text\/javascript|application\/javascript)\b)/i.test(open)) r = { text: body, count: 0 };
      else r = stripJs(body, opts);
      count += r.count;
      return open + r.text + close;
    })
    .join('');
  return { text, count };
}

function cleanMarks(line) {
  return line
    .replace(/^([ \t]*)\u0000[ \t]*/, '$1')
    .replace(/([\w$])\u0000([\w$])/g, '$1 $2')
    .replace(/([ \t])\u0000[ \t]+/g, '$1')
    .replace(/\u0000/g, ' ');
}

function tidy(text, eol) {
  const rows = [];
  let prevProtected = false;
  for (const raw of text.split('\n')) {
    const endsInTemplate = raw.endsWith(TPL);
    const isProtected = prevProtected || endsInTemplate;
    prevProtected = endsInTemplate;
    const hadMark = raw.includes(MARK);
    let line = cleanMarks(raw.split(TPL).join(''));
    if (!endsInTemplate) line = line.trimEnd();
    if (!isProtected && hadMark && line.trim() === '') continue;
    rows.push({ t: line, prot: isProtected });
  }

  const isBlank = (r) => !r.prot && r.t.trim() === '';
  const res = [];
  for (let k = 0; k < rows.length; k++) {
    if (!isBlank(rows[k])) {
      res.push(rows[k]);
      continue;
    }
    if (!res.length) continue;
    const last = res[res.length - 1];
    if (isBlank(last)) continue;
    if (!last.prot && /[{(\[]$/.test(last.t.trim())) continue;
    let m = k + 1;
    while (m < rows.length && isBlank(rows[m])) m++;
    if (m < rows.length && !rows[m].prot && /^[})\]]/.test(rows[m].t.trim())) continue;
    res.push({ t: '', prot: false });
  }
  while (res.length && isBlank(res[res.length - 1])) res.pop();
  return res.length ? res.map((r) => r.t).join(eol) + eol : '';
}

const skeleton = (s) => s.replace(/[\s\u0000\u0001]/g, '');

function cleanText(original, ext, opts) {
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = bom ? original.slice(1) : original;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const normalized = body.replace(/\r\n/g, '\n');
  let stage;
  if (ext === '.css') stage = stripCss(normalized, opts);
  else if (ext === '.html' || ext === '.htm') stage = stripHtml(normalized, opts);
  else stage = stripJs(normalized, opts);
  if (!stage.count) return { text: original, count: 0 };
  const final = opts.keepLayout ? stage.text.replace(/\u0000/g, ' ').replace(/\u0001/g, '').replace(/\n/g, eol) : tidy(stage.text, eol);
  if (skeleton(final) !== skeleton(stage.text)) return { error: 'boşluk düzenlemesi kodu değiştirdi' };
  return { text: bom + final, count: stage.count };
}

function planComments(options = {}) {
  return commentPlan(options, cleanText, CODE_EXT);
}

function printPlan(plan, kind, apply) {
  for (const item of plan.items) {
    line(paint('cyan', item.file) + '  ' + paint('dim', item.count + (kind === 'yorum' ? ' yorum' : ' import')));
    for (const d of item.details || []) {
      line(paint('dim', '  ' + item.file + ':' + d.line) + '  ' + paint('red', d.from) + '  →  ' + paint('green', d.to));
    }
  }
  for (const w of plan.warnings) {
    line(paint('red', '•') + ' ' + w.file + (w.line ? ':' + w.line : '') + '  ' + w.message);
    for (const candidate of w.candidates || []) info('  Aday: ' + candidate);
  }
  line();
  ok(plan.scanned + ' dosya tarandı · ' + plan.items.length + ' dosya · ' + plan.items.reduce((n,p)=>n+p.count,0) + ' değişiklik' + (plan.warnings.length ? ' · ' + plan.warnings.length + ' uyarı' : ''));
  if(!apply && plan.items.length)info('Önizleme: değişiklik yazılmadı. Uygulamak için --evet ekle.');
}

function applyPlan(plan) {
  for (const item of plan.items) {
    if (fs.readFileSync(item.file, 'utf8') !== item.before) throw Error(item.file + ' değişti. Tekrar tara.');
  }
  for (const item of plan.items) fs.writeFileSync(item.file, item.after, 'utf8');
}

async function yorum(args = []) {
  const apply = args.includes('--evet') && !args.includes('--dry');
  const targets = args.filter((a) => !a.startsWith('--'));
  title('Yorum temizliği', apply ? 'uygulama' : 'önizleme');
  const plan = planComments({ targets: targets.length ? targets : ['Src', 'index.html'], all: args.includes('--hepsi'), compact: args.includes('--sikistir') || args.includes('--format') });
  printPlan(plan, 'yorum', apply);
  if (!apply || !plan.items.length) return;
  applyPlan(plan);
  ok(plan.items.length + ' dosya temizlendi');
  if (args.includes('--format')) await step('Prettier çalışıyor', 'npx --no-install prettier --write ' + plan.items.map((p) => '"' + p.file + '"').join(' '));
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

function ensureGitignore() {
  const file = '.gitignore';
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/^\*\.zip\s*$/m.test(text)) return;
  fs.writeFileSync(file, text + (text && !text.endsWith('\n') ? '\n' : '') + '*.zip\n');
}

const zipName = () => {
  try {
    return `${readJson('package.json').name}-claude.zip`;
  } catch {
    return 'proje-claude.zip';
  }
};

function zipla(args) {
  title('Zip', 'Claude için küçük proje paketi');
  const prefixes = args.filter((a) => !a.startsWith('--')).map((a) => posix(path.normalize(a)).replace(/\/$/, ''));
  const picked = [];
  const skipped = [];
  walk('.', (file) => {
    const rel = posix(path.relative('.', file));
    const ext = path.extname(rel).toLowerCase();
    const wanted = ext === '.md' || ZIP_ROOT_FILES.has(rel) || ((rel.startsWith('Src/') || rel.startsWith('dev/')) && ZIP_TEXT_EXT.has(ext))
      || (rel.startsWith('hex_core/') && ext === '.blood');
    if (!wanted || /\.local\.ts$/.test(rel)) return;
    if (prefixes.length && !prefixes.some((p) => rel === p || rel.startsWith(p + '/'))) return;
    if (fs.statSync(file).size > ZIP_MAX_BYTES) {
      skipped.push(rel);
      return;
    }
    picked.push(rel);
  });
  picked.sort();

  const entries = picked.map((rel) => ({
    name: rel,
    data: Buffer.from(fs.readFileSync(rel, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), 'utf8'),
  }));
  const rawBytes = entries.reduce((sum, e) => sum + e.data.length, 0);
  const listing = entries.map((e) => `${(e.data.length / 1024).toFixed(1).padStart(7)} KB  ${e.name}`).join('\n');
  entries.unshift({ name: '_Dosyalar.txt', data: Buffer.from(listing + '\n', 'utf8') });

  const out = zipName();
  const buf = buildZip(entries);
  fs.writeFileSync(out, buf);
  ensureGitignore();

  ok(`${out}  ${paint('dim', fmtSize(buf.length))}`);
  info(`${picked.length} dosya · ham metin ${fmtSize(rawBytes)} · yaklaşık ${(rawBytes / 3.5 / 1000).toFixed(1)}k token`);
  if (skipped.length) info(`Büyük olduğu için atlandı: ${skipped.join(', ')}`);
}

async function duzelt(args = []) {
  const apply = args.includes('--evet') && !args.includes('--dry');
  const targets = args.filter((a) => !a.startsWith('--'));
  title('Import yolları', apply ? 'uygulama' : 'önizleme');
  const plan = await importPlan({ targets: targets.length ? targets : ['Src', 'dev'], aliases: !args.includes('--alias-yok'), normalize: args.includes('--uzanti-kaldir') });
  printPlan(plan, 'duzelt', apply);
  if (!apply || !plan.items.length) return;
  applyPlan(plan);
  ok(plan.items.length + ' dosyada import düzeltildi');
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
  title('Önizleme', 'linke Ctrl + sol tık');
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  if (await probe()) {
    ok(`Önizleme hazır  ${paint('cyan', DEV_URL)}`);
    return;
  }
  line(paint('dim', 'Sunucu başlıyor…'));
  const { createServer } = await import('vite');
  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error', clearScreen: false });
  await server.listen();
  process.once('SIGINT', async () => {
    await server.close();
    process.exit(0);
  });
  ok(`Önizleme hazır  ${paint('cyan', DEV_URL)}`);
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

async function onizle() {
  if (!fs.existsSync('node_modules')) await step('Paketler kuruluyor', 'npm install');
  if (!(await probe())) await background(['sunucu', '--arka'], 'node_modules/.hexplan-server.log', probe);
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
  createIfMissing('.gitignore', 'node_modules\ndist\nsrc-tauri/target\n*.zip\n');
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


const SOURCE_EXT = new Set(['.ts', '.tsx', '.mts', '.cts']);
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

function findFiles(root, targets, extensions, warnings) {
  const files = new Set();
  function visit(full) {
    const st = fs.lstatSync(full);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name) || entry.isSymbolicLink()) continue;
        visit(path.join(full, entry.name));
      }
    } else if (st.isFile() && extensions.has(path.extname(full).toLowerCase())) files.add(full);
  }
  for (const target of targets) {
    try {
      const full = fs.realpathSync(path.resolve(root, target));
      if (!inside(root, full)) throw Error('Proje dışındaki konum atlandı');
      visit(full);
    } catch (error) {
      warnings.push({ file: String(target), message: error.code === 'ENOENT' ? 'Tarama konumu bulunamadı' : error.message });
    }
  }
  return [...files].sort((a, b) => a.localeCompare(b, 'tr'));
}

function commentPlan({ root = process.cwd(), targets = ['Src', 'index.html'], all = false, compact = false }, cleanText, extensions) {
  root = fs.realpathSync(root);
  const warnings = [], items = [];
  const files = findFiles(root, targets, extensions, warnings);
  for (const full of files) {
    const file = posix(path.relative(root, full));
    try {
      const before = fs.readFileSync(full, 'utf8');
      const result = cleanText(before, path.extname(full).toLowerCase(), { all, keepLayout: !compact });
      if (result.error) { warnings.push({ file, message: result.error }); continue; }
      if (!result.count || result.text === before) continue;
      items.push({ file, before, after: result.text, count: result.count, details: [] });
    } catch (error) { warnings.push({ file, message: error.message }); }
  }
  return { scanned: files.length, warnings, items };
}

function actualTarget(base) {
  const known = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'];
  const ext = path.extname(base).toLowerCase();
  const mapped = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }[ext] || [];
  const possible = [base, ...mapped.map((x) => base.slice(0, -ext.length) + x)];
  if (!known.includes(ext)) possible.push(...known.map((x) => base + x), ...known.map((x) => path.join(base, 'index' + x)));
  for (const name of possible) {
    try {

      if (fs.existsSync(name)) return name;
    } catch {}
  }
  return null;
}

function specFor(file, target, oldSpec, normalize) {
  let rel = posix(path.relative(path.dirname(file), target));
  const ext = path.extname(rel).toLowerCase(), oldExt = path.extname(oldSpec).toLowerCase();
  if (SOURCE_EXT.has(ext)) {
    if (![...SOURCE_EXT, '.js', '.jsx', '.mjs', '.cjs'].includes(oldExt) || (normalize && ['.ts', '.tsx'].includes(oldExt))) rel = rel.slice(0, -ext.length);
    else if (['.js', '.jsx', '.mjs', '.cjs'].includes(oldExt)) rel = rel.slice(0, -ext.length) + oldExt;
  }
  return rel.startsWith('.') ? rel : './' + rel;
}




function scanImportLiterals(source) {
  const tokens = [], n = source.length;
  const id = (c) => !!c && /[A-Za-z0-9_$]/.test(c);
  function quoted(i) {
    const q = source[i]; let j = i + 1;
    while (j < n) {
      if (source[j] === '\\') { j += 2; continue; }
      if (source[j] === q) return j + 1;
      if (source[j] === '\n' || source[j] === '\r') return j;
      j++;
    }
    return n;
  }
  function commentEnd(i) {
    if (source[i + 1] === '/') { const end = source.indexOf('\n', i + 2); return end < 0 ? n : end; }
    const end = source.indexOf('*/', i + 2); return end < 0 ? n : end + 2;
  }
  function template(i) {
    let j = i + 1;
    while (j < n) {
      if (source[j] === '\\') { j += 2; continue; }
      if (source[j] === '`') return j + 1;
      if (source[j] === '$' && source[j + 1] === '{') {
        j += 2; let depth = 1;
        while (j < n && depth) {
          const c = source[j];
          if (c === '"' || c === "'") { j = quoted(j); continue; }
          if (c === '`') { j = template(j); continue; }
          if (c === '/' && ['/', '*'].includes(source[j + 1])) { j = commentEnd(j); continue; }
          if (c === '{') depth++; else if (c === '}') depth--;
          j++;
        }
      } else j++;
    }
    return n;
  }
  for (let i = 0; i < n;) {
    const c = source[i], next = source[i + 1], prev = tokens.at(-1)?.value;
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && (next === '/' || next === '*')) { i = commentEnd(i); continue; }
    if (c === '"' || c === "'") {
      const end = quoted(i), closed = source[end - 1] === c;
      const raw = source.slice(i + 1, end - 1);

      tokens.push({ kind: closed && !raw.includes('\\') ? 'string' : 'opaque', value: raw, start: i, end });
      i = Math.max(i + 1, end); continue;
    }
    if (c === '`') { const end = template(i); tokens.push({kind:'opaque',value:'template'}); i = end; continue; }
    if (c === '/' && (!prev || ['=','(', '[','{',',',':',';','return','throw','=>','!','?','&&','||'].includes(prev))) {
      let j = i + 1, inClass = false, closed = false;
      while (j < n && !/[\r\n]/.test(source[j])) {
        if (source[j] === '\\') { j += 2; continue; }
        if (source[j] === '[') inClass = true; else if (source[j] === ']') inClass = false;
        else if (source[j] === '/' && !inClass) { j++; while (id(source[j])) j++; closed = true; break; }
        j++;
      }
      if (closed) { tokens.push({kind:'opaque',value:'regex'}); i = j; continue; }
    }
    if (id(c)) { let j = i + 1; while (id(source[j])) j++; tokens.push({kind:'id',value:source.slice(i,j),start:i,end:j});i=j;continue; }
    const two = source.slice(i,i+2);if(['=>','?.','&&','||'].includes(two)){tokens.push({kind:'symbol',value:two});i+=2;continue;}
    tokens.push({kind:'symbol',value:c,start:i,end:i+1});i++;
  }
  const found = [], seen = new Set();
  const add = (t) => { if(t?.kind==='string'&&!seen.has(t.start)){seen.add(t.start);found.push({text:t.value,start:t.start,end:t.end,line:source.slice(0,t.start).split('\n').length});} };
  let depth = 0;
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i],v=t.value,prev=tokens[i-1]?.value,next=tokens[i+1];
    if(t.kind==='symbol'){if(v==='{')depth++;else if(v==='}')depth=Math.max(0,depth-1);continue;}
    if(t.kind!=='id'||(v!=='import'&&v!=='export')||prev==='.'||prev==='?.')continue;
    if(v==='import'&&next?.value==='('){if([')',','].includes(tokens[i+3]?.value))add(tokens[i+2]);continue;}
    if(depth!==0)continue;
    if(v==='import'&&next?.kind==='string'){add(next);continue;}
    if(v==='export'&&(!['{','*','type'].includes(next?.value)||(next.value==='type'&&!['{','*'].includes(tokens[i+2]?.value))))continue;
    let braces=0;
    for(let j=i+1;j<Math.min(tokens.length,i+200);j++){
      const q=tokens[j],value=q.value;
      if(q.kind==='symbol'){if(value==='{')braces++;else if(value==='}')braces--;if(value===';'&&braces===0)break;}
      if(braces===0&&q.kind==='id'&&value==='from'){add(tokens[j+1]);break;}
      if(braces===0&&v==='import'&&value==='require'&&tokens[j+1]?.value==='('){if(tokens[j+3]?.value===')')add(tokens[j+2]);break;}
      if(braces===0&&q.kind==='id'&&['import','export','const','let','function','class'].includes(value))break;
    }
  }
  return found;
}

async function importPlan({ root = process.cwd(), targets = ['Src', 'dev'], aliases = true, normalize = false } = {}) {
  root = fs.realpathSync(root);
  const module = await import('typescript');
  const ts = module.default || module;
  const astAvailable = typeof ts.createSourceFile === 'function' && !!ts.ScriptTarget;
  const warnings = [], items = [];
  const files = findFiles(root, targets, SOURCE_EXT, warnings);
  const pool = new Set([...files, ...findFiles(root, ['Src', 'dev'].filter((d) => fs.existsSync(path.join(root, d))), SOURCE_EXT, [])]);
  const names = new Map();
  const fold = (s) => process.platform === 'win32' ? s.toLowerCase() : s;
  for (const f of pool) {
    const name = path.basename(f, path.extname(f));
    for (const key of new Set([name, ...(name === 'index' ? [path.basename(path.dirname(f))] : [])])) {
      const k = fold(key);
      if (!names.has(k)) names.set(k, []);
      names.get(k).push(f);
    }
  }
  const alias = { TestArena: 'RoomOverrides' };
  for (const full of files) {
    const file = posix(path.relative(root, full));
    try {
      const before = fs.readFileSync(full, 'utf8');
      const changes = [];
      function inspect(literal) {
        if (!literal || !/^\.{1,2}[\\/]/.test(literal.text)) return;
        const source = literal.text, match = /^(.*?)([?#].*)?$/.exec(source), spec = match[1], suffix = match[2] || '';
        const {start,line,end} = literal;
        const current = actualTarget(path.resolve(path.dirname(full), spec));
        let target = current;
        if (current && !(normalize && /\.tsx?$/i.test(spec))) return;
        if (!current) {
          const name = path.basename(spec).replace(/\.(?:tsx?|mts|cts|jsx?|mjs|cjs)$/i, '');
          const direct = names.get(fold(name)) || [];
          const alternatives = direct.length ? direct : aliases && alias[name] ? names.get(fold(alias[name])) || [] : [];
          if (alternatives.length !== 1) {
            warnings.push({ file, line, message: alternatives.length ? 'Birden fazla aday: ' + source : 'Bulunamadı: ' + source, candidates: alternatives.map((x) => posix(path.relative(root, x))) });
            return;
          }
          target = alternatives[0];
        }
        if (!inside(root, target) || target === full) return;
        const to = specFor(full, target, spec, normalize) + suffix;
        if (to === source) return;
        const q = before[start], escaped = to.replace(/\\/g, '\\\\').split(q).join('\\' + q);
        changes.push({ start: start + 1, end: end - 1, replacement: escaped, line, from: source, to, target: posix(path.relative(root, target)) });
      }
      if (astAvailable) {
        const ast = ts.createSourceFile(full, before, ts.ScriptTarget.Latest, true);
        function fromNode(node) {
          if(!node || !ts.isStringLiteralLike(node))return;
          const start=node.getStart(ast);
          inspect({text:node.text,start,end:node.getEnd(),line:ast.getLineAndCharacterOfPosition(start).line+1});
        }
        function visit(node) {
          if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) fromNode(node.moduleSpecifier);
          else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) fromNode(node.arguments[0]);
          else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) fromNode(node.moduleReference.expression);
          ts.forEachChild(node, visit);
        }
        visit(ast);
      } else for (const literal of scanImportLiterals(before)) inspect(literal);
      if (!changes.length) continue;
      let after = before;
      for (const change of [...changes].sort((a, b) => b.start - a.start)) after = after.slice(0, change.start) + change.replacement + after.slice(change.end);
      items.push({ file, before, after, count: changes.length, details: changes.map(({ line, from, to, target }) => ({ line, from, to, target })) });
    } catch (error) { warnings.push({ file, message: error.message }); }
  }
  return { scanned: files.length, items, warnings };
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
  const { runPanel } = await import('./panel.mjs');
  const countComments = (text, ext) => {
    const strip = ext === '.css' ? stripCss : ext === '.html' || ext === '.htm' ? stripHtml : stripJs;
    return strip(text, { all: false }).count;
  };
  const stripComments = (text, ext) => {
    const strip = ext === '.css' ? stripCss : ext === '.html' || ext === '.htm' ? stripHtml : stripJs;
    return strip(text, { all: true }).text;
  };
  await runPanel({
    stripComments,
    walk, readJson, posix, stripAnsi, detach, probe, openUrl, findExe, findInstaller, zipName, reveal, title, info, countComments,
    codeExt: CODE_EXT, planComments, planImports: importPlan,
    devUrl: DEV_URL, urlFile: PANEL_URL_FILE,
    self: SELF,
    isWin: IS_WIN,
    commands: ['sunucu', 'tarayici', 'gelistir', 'oyna', 'build', 'cekirdek', 'exe', 'kurulum', 'yorum', 'duzelt', 'zip', 'prompt', 'harita'],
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
    const { dependencyTree } = await import('./panel.mjs');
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
  prompt: { group: 'Kod', info: 'prompt.md değişikliklerini koda uygula ve listeyi yenile', run: async () => console.log((await import('./prompt.mjs')).syncPrompts()) },
  gelistir: { group: 'Önizleme', info: 'Tauri geliştirme penceresini yerel Vite sunucusu ile aç', run: gelistir },
  build: { group: 'Derle', info: 'Web sürümünü dist klasörüne derle', run: webBuild },
  cekirdek: { group: 'Derle', info: 'Blood çekirdeğini test et ve DLL üret', run: cekirdek },
  oyna: { group: 'Derle', info: 'Exe derle ve hemen aç, kurmadan', run: oyna },
  exe: { group: 'Derle', info: 'Yalnızca exe derle, klasörünü göster', run: exeDerle },
  kurulum: { group: 'Derle', info: 'Derle ve bu bilgisayara kur, masaüstü sürümü güncellenir', run: kurulum },
  yorum: { group: 'Kod', info: 'Yorumları önizle ve seçerek temizle (--dry --evet --hepsi --sikistir)', run: yorum },
  zip: { group: 'Kod', info: 'Claude için küçük proje zip\'i  [yol ...]', run: zipla },
  duzelt: { group: 'Kod', info: 'Import yollarını önizle (--evet --alias-yok --uzanti-kaldir)', run: duzelt },
  harita: { group: 'Kod', info: 'Harita kapsamını, sembolleri ve bağımlılıkları göster (--sembol, --denetle)', run: harita },
  panel: { group: 'Proje', info: 'Canlı durum paneli (grafikli pencere)', run: panel },
  arka: { group: 'Önizleme', info: 'Sunucuyu arka planda başlat', run: onizle },
  'panel-ac': { group: 'Proje', info: 'Paneli terminalsiz kendi penceresinde aç', run: panelAc },
  hazirla: { group: 'Proje', info: 'İlk kurulum: yapılandırma, paketler, Tauri iskeleti', run: hazirla },
};

const ALIASES = { onizle: 'sunucu', paketle: 'exe', kur: 'hazirla', yolfix: 'duzelt' };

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
