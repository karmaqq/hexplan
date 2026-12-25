#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);
process.chdir(path.dirname(SELF));

const IS_WIN = process.platform === 'win32';
const PORT = Number(process.env.HEXPLAN_PORT) || 5173;
const DEV_URL = `http://localhost:${PORT}`;

const MARK = '\u0000';
const TPL = '\u0001';
const KEEP_RE = /^(?:\/\/\/\s*<|\/\/\s*@ts-(?:ignore|expect-error|nocheck|check)\b|\/[/*]\s*(?:eslint|prettier-ignore|istanbul|@vite-ignore|webpackIgnore|@__PURE__|#__PURE__)|\/\*!|\/\*\*?\s*@(?:license|preserve))/;
const REGEX_KW = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', 'target', 'src-tauri', 'src_target']);
const CODE_EXT = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.css', '.html', '.htm']);
const ZIP_TEXT_EXT = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.css', '.html', '.json', '.md', '.glsl', '.vert', '.frag', '.wgsl', '.txt']);
const ZIP_ROOT_FILES = new Set(['index.html', 'package.json', 'tsconfig.json', 'vite.config.ts']);
const ZIP_MAX_BYTES = 400 * 1024;

const TTY = Boolean(process.stdout.isTTY);
const STYLES = { reset: '\x1b[0m', title: '\x1b[1;36m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', cyan: '\x1b[36m' };
const paint = (style, text) => (TTY ? STYLES[style] + text + STYLES.reset : text);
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
    const child = spawn(cmd, { shell: true, env: { ...process.env, FORCE_COLOR: '0', npm_config_loglevel: 'error' } });
    let log = '';
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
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
      stripAnsi(log).trim().split('\n').slice(-40).forEach((l) => line(paint('dim', l)));
      process.exit(code || 1);
    };
    child.on('error', () => finish(1));
    child.on('close', finish);
  });
}

async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`  ${question} ${paint('dim', '(e/h)')} `)).trim().toLowerCase();
  rl.close();
  return answer === 'e' || answer === 'evet';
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
    out += MARK;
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
        out += MARK;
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
        return part.replace(/<!--(?!\[if|<!)[\s\S]*?-->/g, () => {
          count++;
          return MARK;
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
    .replace(/\u0000/g, '');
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
  const final = tidy(stage.text, eol);
  if (skeleton(final) !== skeleton(stage.text)) return { error: 'boşluk düzenlemesi kodu değiştirdi' };
  return { text: bom + final, count: stage.count };
}

async function yorum(args) {
  const opts = { all: args.includes('--hepsi') };
  const dry = args.includes('--dry');
  const targets = args.filter((a) => !a.startsWith('--'));
  title('Yorum temizliği', dry ? 'yalnızca önizleme' : 'önizleme, sonra onay');

  const files = [];
  for (const t of targets.length ? targets : ['src', 'index.html']) {
    if (!fs.existsSync(t)) {
      bad(`Bulunamadı: ${t}`);
      continue;
    }
    if (fs.statSync(t).isDirectory()) walk(t, (f) => CODE_EXT.has(path.extname(f).toLowerCase()) && files.push(f));
    else if (CODE_EXT.has(path.extname(t).toLowerCase())) files.push(t);
  }

  const plan = [];
  let total = 0;
  for (const file of files) {
    const original = fs.readFileSync(file, 'utf8');
    const r = cleanText(original, path.extname(file).toLowerCase(), opts);
    if (r.error) {
      bad(`${posix(file)}: ${r.error}`);
      continue;
    }
    if (r.text === original) continue;
    plan.push({ file, text: r.text, count: r.count });
    total += r.count;
  }

  if (!plan.length) {
    ok(`${files.length} dosya temiz, silinecek yorum yok`);
    return;
  }
  plan.slice(0, 12).forEach((p) => line(`${paint('dim', String(p.count).padStart(4))}  ${posix(p.file)}`));
  if (plan.length > 12) info(`      … ve ${plan.length - 12} dosya daha`);
  line();
  line(`${plan.length} dosyada ${paint('title', String(total))} yorum silinecek`);
  if (dry) return;

  line();
  if (!args.includes('--evet') && !(await confirm('Uygulansın mı?'))) {
    info('İptal edildi');
    return;
  }
  for (const { file, text } of plan) fs.writeFileSync(file, text, 'utf8');
  ok(`${plan.length} dosya temizlendi`);
  if (args.includes('--format')) await step('Prettier çalışıyor', `npx --no-install prettier --write ${plan.map((p) => `"${p.file}"`).join(' ')}`);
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

const zipName = () => `${path.basename(process.cwd())}-claude.zip`;

function zipla(args) {
  title('Zip', 'Claude için küçük proje paketi');
  const prefixes = args.filter((a) => !a.startsWith('--')).map((a) => posix(path.normalize(a)).replace(/\/$/, ''));
  const picked = [];
  const skipped = [];
  walk('.', (file) => {
    const rel = posix(path.relative('.', file));
    const ext = path.extname(rel).toLowerCase();
    const wanted = ext === '.md' || ZIP_ROOT_FILES.has(rel) || (rel.startsWith('src/') && ZIP_TEXT_EXT.has(ext));
    if (!wanted) return;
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
  entries.unshift({ name: '_DOSYALAR.txt', data: Buffer.from(listing + '\n', 'utf8') });

  const out = zipName();
  const buf = buildZip(entries);
  fs.writeFileSync(out, buf);
  ensureGitignore();

  ok(`${out}  ${paint('dim', fmtSize(buf.length))}`);
  info(`${picked.length} dosya · ham metin ${fmtSize(rawBytes)} · yaklaşık ${(rawBytes / 3.5 / 1000).toFixed(1)}k token`);
  if (skipped.length) info(`Büyük olduğu için atlandı: ${skipped.join(', ')}`);
}

function duzelt() {
  title('Import yolları', 'taşınan dosyalara göre düzelt');
  if (!fs.existsSync('src')) {
    bad('src klasörü bulunamadı');
    process.exit(1);
  }
  const ALIAS = { TestArena: 'RoomOverrides' };
  const files = fs.readdirSync('src', { recursive: true })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => path.join('src', f));

  const byName = new Map();
  for (const f of files) {
    const name = path.basename(f, '.ts');
    if (byName.has(name)) bad(`Aynı adlı iki dosya var: ${posix(byName.get(name))}, ${posix(f)}`);
    byName.set(name, f);
  }

  let fixed = 0;
  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8');
    const after = before.replace(/(from\s+|import\s*\(\s*|import\s+)(['"])(\.{1,2}\/[^'"]+)\2/g, (all, lead, q, spec) => {
      const name = path.basename(spec).replace(/\.ts$/, '');
      const target = byName.get(name) ?? byName.get(ALIAS[name]);
      if (!target) {
        bad(`Bulunamadı: ${spec}  ${paint('dim', '← ' + posix(file))}`);
        return all;
      }
      let rel = posix(path.relative(path.dirname(file), target)).replace(/\.ts$/, '');
      if (!rel.startsWith('.')) rel = './' + rel;
      return lead + q + rel + q;
    });
    if (after !== before) {
      fs.writeFileSync(file, after);
      fixed++;
      line(`${paint('dim', '·')} ${posix(file)}`);
    }
  }
  line();
  ok(`${files.length} dosya tarandı, ${fixed} dosyada düzeltme yapıldı`);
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

const reveal = (file) => IS_WIN && detach('explorer.exe', [`/select,${file}`]);

async function oyna() {
  title('Oyna', 'derle ve hemen aç, kurmadan');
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
    detach(exe, app ? [`--app=${url}`, '--window-size=1120,820'] : [url]);
    return true;
  }
  if (IS_WIN) detach('cmd.exe', ['/c', 'start', '', url]);
  else detach(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
  return false;
}

function probe(port = PORT) {
  return new Promise((resolve) => {
    const req = http.get({ host: 'localhost', port, path: '/', timeout: 400 }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function sunucu({ brave = false } = {}) {
  title(brave ? 'Tarayıcı' : 'Önizleme', brave ? 'Brave ile aç' : 'Vite sunucusu');
  if (await probe()) {
    ok(`Önizleme hazır  ${paint('cyan', DEV_URL)}`);
    if (brave && !openUrl(DEV_URL)) info('Brave bulunamadı, varsayılan tarayıcı açıldı');
    return;
  }
  line(paint('dim', 'Sunucu başlıyor…'));
  const child = spawn(`npx vite --port ${PORT} --strictPort --logLevel error --clearScreen false`, { shell: true, stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => {
    child.kill();
    process.exit(0);
  });
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) {
    ready = await probe();
    if (!ready) await sleep(400);
  }
  if (!ready) {
    bad('Sunucu başlamadı');
    child.kill();
    process.exit(1);
  }
  ok(`Önizleme hazır  ${paint('cyan', DEV_URL)}`);
  info('Durdurmak için Ctrl+C');
  if (brave && !openUrl(DEV_URL)) info('Brave bulunamadı, varsayılan tarayıcı açıldı');
}

async function hazirla() {
  title('Hazırlık', 'yapılandırma ve paketler');
  if (!fs.existsSync('index.html') || !fs.existsSync('src/main.ts')) {
    bad('index.html ve src/main.ts bulunamadı. Aracı proje kökünde çalıştır.');
    process.exit(1);
  }
  const pkg = fs.existsSync('package.json') ? readJson('package.json') : { name: 'hexplan', version: '0.1.0', private: true };
  pkg.type = 'module';
  pkg.scripts = {
    ...pkg.scripts,
    dev: 'vite',
    build: 'vite build',
    preview: 'vite preview',
    araclar: 'node araclar.mjs',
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
    include: ['src'],
  }, null, 2) + '\n');
  createIfMissing('.gitignore', 'node_modules\ndist\nsrc-tauri/target\n*.zip\n');
  ensureGitignore();
  ok('Yapılandırma dosyaları hazır');

  await step('Paketler kuruluyor', 'npm install three lil-gui @dimforge/rapier3d-compat');
  await step('Geliştirme paketleri kuruluyor', 'npm install -D vite typescript @types/three @tauri-apps/cli');

  if (!fs.existsSync('src-tauri')) {
    await step('Tauri iskeleti oluşturuluyor', 'npx tauri init --ci --app-name Hexplan --window-title Hexplan --frontend-dist ../dist --dev-url http://localhost:5173 --before-dev-command "npm run dev" --before-build-command "npm run build"');
    const confPath = 'src-tauri/tauri.conf.json';
    const conf = readJson(confPath);
    conf.identifier = 'com.hexplan.game';
    Object.assign(conf.app.windows[0], { width: 1280, height: 720 });
    writeJson(confPath, conf);
  }
  line();
  ok('Hazır');
}

const fileCache = new Map();

function inspectFile(file) {
  const st = fs.statSync(file);
  const hit = fileCache.get(file);
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit;
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const ext = path.extname(file).toLowerCase();
  let comments = 0;
  try {
    const strip = ext === '.css' ? stripCss : ext === '.html' || ext === '.htm' ? stripHtml : stripJs;
    comments = strip(text, { all: false }).count;
  } catch {}
  const lines = text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0;
  const rec = { file: posix(file), name: path.basename(file), mtime: st.mtimeMs, size: st.size, lines, comments };
  fileCache.set(file, rec);
  return rec;
}

let gitCache = { at: 0, data: null };

function gitInfo() {
  if (Date.now() - gitCache.at < 5000) return gitCache.data;
  const run = (args) => {
    const r = spawnSync('git', args, { encoding: 'utf8', timeout: 2000 });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const branch = run(['rev-parse', '--abbrev-ref', 'HEAD']);
  let data = null;
  if (branch !== null) {
    const status = run(['status', '--porcelain']) ?? '';
    const last = run(['log', '-1', '--format=%s\t%ct']);
    const [message, stamp] = last ? last.split('\t') : ['', ''];
    data = { branch, changed: status ? status.split('\n').length : 0, lastMessage: message, lastTime: stamp ? Number(stamp) * 1000 : null };
  }
  gitCache = { at: Date.now(), data };
  return data;
}

const fileStat = (p) => {
  if (!p) return null;
  try {
    const s = fs.statSync(p);
    return { name: path.basename(p), size: s.size, mtime: s.mtimeMs };
  } catch {
    return null;
  }
};

const history = [];

async function durum() {
  const records = [];
  if (fs.existsSync('src')) walk('src', (f) => CODE_EXT.has(path.extname(f).toLowerCase()) && records.push(inspectFile(f)));
  if (fs.existsSync('index.html')) records.push(inspectFile('index.html'));

  const folders = new Map();
  for (const r of records) {
    const parts = r.file.split('/');
    const key = parts[0] === 'src' && parts.length > 2 ? parts[1] : parts[0] === 'src' ? 'src (kök)' : 'index.html';
    folders.set(key, (folders.get(key) || 0) + r.lines);
  }
  const folderList = [...folders].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines);
  const topFolders = folderList.slice(0, 5);
  const rest = folderList.slice(5).reduce((sum, f) => sum + f.lines, 0);
  if (rest) topFolders.push({ name: 'diğer', lines: rest });

  const totalLines = records.reduce((sum, r) => sum + r.lines, 0);
  const totalComments = records.reduce((sum, r) => sum + r.comments, 0);
  const last = history[history.length - 1];
  if (!last || Date.now() - last.t > 5000) {
    history.push({ t: Date.now(), lines: totalLines, comments: totalComments });
    if (history.length > 90) history.shift();
  }

  let pkg = {};
  try {
    pkg = readJson('package.json');
  } catch {}

  return {
    zaman: Date.now(),
    proje: pkg.name || path.basename(process.cwd()),
    surum: pkg.version || '',
    toplamDosya: records.length,
    toplamSatir: totalLines,
    toplamYorum: totalComments,
    buyukDosyalar: [...records].sort((a, b) => b.lines - a.lines).slice(0, 10).map(({ file, name, lines }) => ({ file, name, lines })),
    klasorler: topFolders,
    yorumDosyalari: records.filter((r) => r.comments).sort((a, b) => b.comments - a.comments).slice(0, 5).map(({ file, comments }) => ({ file, comments })),
    gecmis: history,
    git: gitInfo(),
    sunucu: await probe(),
    sunucuUrl: DEV_URL,
    exe: fileStat(findExe()),
    kurulum: fileStat(findInstaller()),
    zip: fileStat(fs.existsSync(zipName()) ? zipName() : null),
  };
}

function openTerminal(cmd) {
  if (IS_WIN) {
    detach('cmd.exe', ['/c', `start "Hexplan ${cmd}" cmd /k node "${SELF}" ${cmd}`], { windowsVerbatimArguments: true });
  } else {
    detach(process.execPath, [SELF, cmd]);
  }
}

const PANEL_HTML = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<title>Hexplan Panel</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0d1117;--card:#161b22;--line:#252c36;--text:#e6edf3;--dim:#8b949e;--accent:#2dd4bf;--warn:#f59e0b;--bad:#f87171;--good:#34d399;--c1:#2dd4bf;--c2:#60a5fa;--c3:#a78bfa;--c4:#f472b6;--c5:#fbbf24;--c6:#94a3b8}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:20px 24px 28px;min-width:780px}
header{display:flex;align-items:center;gap:12px;margin-bottom:18px}
h1{font-size:18px;font-weight:600}
.sub{color:var(--dim);font-size:12px}
.spacer{flex:1}
.dot{width:9px;height:9px;border-radius:50%;background:var(--good);animation:pulse 2s infinite}
.dot.off{background:var(--bad);animation:none}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(52,211,153,.55)}70%{box-shadow:0 0 0 8px rgba(52,211,153,0)}100%{box-shadow:0 0 0 0 rgba(52,211,153,0)}}
.grid{display:grid;gap:12px;margin-bottom:12px}
.g4{grid-template-columns:repeat(4,1fr)}
.g2{grid-template-columns:1.5fr 1fr}
.g2e{grid-template-columns:1fr 1fr}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;min-width:0}
.label{color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px}
.big{font-size:28px;font-weight:600;font-variant-numeric:tabular-nums;line-height:36px}
.big.mid{font-size:20px}
.note{color:var(--dim);font-size:12px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ok{color:var(--good)}
.warn{color:var(--warn)}
.muted{color:var(--dim)}
.bar{display:grid;grid-template-columns:150px 1fr 56px;align-items:center;gap:10px;margin:7px 0;font-size:12px}
.bar .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .track{height:8px;background:var(--line);border-radius:4px;overflow:hidden}
.bar .fill{height:100%;background:var(--accent);border-radius:4px;transition:width .4s}
.bar .num{text-align:right;color:var(--dim);font-variant-numeric:tabular-nums}
.donut{display:flex;align-items:center;gap:18px}
.donut svg{width:130px;height:130px;flex:none;transform:rotate(-90deg)}
.legend{font-size:12px;flex:1;min-width:0}
.legend div{display:flex;align-items:center;gap:8px;margin:5px 0}
.legend i{width:9px;height:9px;border-radius:3px;flex:none}
.legend span{margin-left:auto;color:var(--dim);font-variant-numeric:tabular-nums}
.spark{width:100%;height:64px;display:block}
.list div{font-size:12px;display:flex;gap:8px;margin:4px 0}
.list span{margin-left:auto;color:var(--warn)}
.list em{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.actions{display:grid;grid-template-columns:repeat(7,1fr);gap:10px;margin-top:12px}
button{all:unset;cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;transition:border-color .15s,transform .1s}
button:hover{border-color:var(--accent)}
button:active{transform:scale(.98)}
button b{display:block;font-size:13px}
button small{color:var(--dim);font-size:11px}
#toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:var(--accent);color:#04201c;padding:7px 14px;border-radius:8px;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none}
#toast.show{opacity:1}
</style>
</head>
<body>
<header>
<div class="dot off" id="live"></div>
<h1>Hexplan · Proje Durumu</h1>
<div class="sub" id="zaman"></div>
<div class="spacer"></div>
<div class="sub">canlı, 2,5 saniyede bir yenilenir</div>
</header>
<div class="grid g4">
<div class="card" id="c-yorum"></div>
<div class="card" id="c-satir"></div>
<div class="card" id="c-git"></div>
<div class="card" id="c-sunucu"></div>
</div>
<div class="grid g2">
<div class="card"><div class="label">En büyük dosyalar · satır</div><div id="c-dosyalar"></div></div>
<div class="card"><div class="label">Klasör dağılımı · satır</div><div id="c-klasor"></div></div>
</div>
<div class="grid g2e">
<div class="card"><div class="label">Kod satırı · bu oturum</div><div id="s-satir"></div></div>
<div class="card"><div class="label">Kalan yorum · bu oturum</div><div id="s-yorum"></div></div>
</div>
<div class="grid g4" id="durum"></div>
<div class="actions" id="actions"></div>
<div id="toast"></div>
<script>
var TOKEN='__TOKEN__';
var COLORS=['var(--c1)','var(--c2)','var(--c3)','var(--c4)','var(--c5)','var(--c6)'];
var ACTIONS=[['tarayici','Tarayıcı','Brave ile aç'],['oyna','Oyna','derle ve aç'],['exe','Exe','yalnız derle'],['kurulum','Kurulum','derle ve kur'],['yorum','Yorum','temizle'],['zip','Zip','Claude paketi'],['menu','Araçlar','menü']];
function $(id){return document.getElementById(id);}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('tr-TR');}
function size(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';}
function ago(ms){if(!ms)return '—';var s=Math.round((Date.now()-ms)/1000);if(s<45)return 'az önce';if(s<3600)return Math.round(s/60)+' dk önce';if(s<86400)return Math.round(s/3600)+' sa önce';return Math.round(s/86400)+' gün önce';}
function card(label,big,note,cls,mid){return '<div class="label">'+esc(label)+'</div><div class="big '+(mid?'mid ':'')+(cls||'')+'">'+big+'</div><div class="note">'+esc(note||'')+'</div>';}
function bars(list){var max=1;list.forEach(function(f){max=Math.max(max,f.lines);});return list.map(function(f){return '<div class="bar"><div class="name" title="'+esc(f.file)+'">'+esc(f.name)+'</div><div class="track"><div class="fill" style="width:'+(f.lines/max*100)+'%"></div></div><div class="num">'+num(f.lines)+'</div></div>';}).join('');}
function donut(list){var total=0;list.forEach(function(x){total+=x.lines;});var acc=0,circles='',legend='';list.forEach(function(x,i){var pct=total?x.lines/total*100:0;circles+='<circle r="15.9155" cx="18" cy="18" fill="none" stroke="'+COLORS[i%6]+'" stroke-width="5" stroke-dasharray="'+pct+' '+(100-pct)+'" stroke-dashoffset="'+(-acc)+'"/>';acc+=pct;legend+='<div><i style="background:'+COLORS[i%6]+'"></i>'+esc(x.name)+'<span>'+num(x.lines)+'</span></div>';});return '<div class="donut"><svg viewBox="0 0 36 36"><circle r="15.9155" cx="18" cy="18" fill="none" stroke="var(--line)" stroke-width="5"/>'+circles+'</svg><div class="legend">'+legend+'</div></div>';}
function spark(values,color){if(values.length<2)return '<div class="muted" style="height:64px;font-size:12px">veri toplanıyor…</div>';var min=Math.min.apply(null,values),max=Math.max.apply(null,values),span=max-min||1;var pts=values.map(function(v,i){return (i/(values.length-1)*300).toFixed(1)+','+(56-(v-min)/span*48).toFixed(1);}).join(' ');return '<svg class="spark" viewBox="0 0 300 64" preserveAspectRatio="none"><polyline fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" points="'+pts+'"/></svg>';}
function artifact(label,f,emptyNote){return card(label,f?ago(f.mtime):'Yok',f?f.name+' · '+size(f.size):emptyNote,f?'':'muted',true);}
function render(d){
$('live').className='dot';
$('zaman').textContent=d.proje+(d.surum?' v'+d.surum:'')+' · '+new Date(d.zaman).toLocaleTimeString('tr-TR');
$('c-yorum').innerHTML=card('Kalan yorum',num(d.toplamYorum),d.toplamYorum?d.yorumDosyalari.length+' dosyada (ilk 5)':'proje temiz',d.toplamYorum?'warn':'ok');
$('c-satir').innerHTML=card('Kod satırı',num(d.toplamSatir),num(d.toplamDosya)+' dosya');
var g=d.git;
$('c-git').innerHTML=g?card('Git · '+g.branch,g.changed?num(g.changed)+' değişiklik':'temiz',g.lastMessage?g.lastMessage+' · '+ago(g.lastTime):'',g.changed?'warn':'ok',true):card('Git','Yok','depo bulunamadı','muted',true);
$('c-sunucu').innerHTML=card('Önizleme sunucusu',d.sunucu?'Açık':'Kapalı',d.sunucuUrl,d.sunucu?'ok':'muted',true);
$('c-dosyalar').innerHTML=bars(d.buyukDosyalar);
$('c-klasor').innerHTML=donut(d.klasorler);
$('s-satir').innerHTML=spark(d.gecmis.map(function(h){return h.lines;}),'var(--c2)');
$('s-yorum').innerHTML=spark(d.gecmis.map(function(h){return h.comments;}),'var(--warn)');
var list=d.yorumDosyalari.length?'<div class="label">Yorum kalan dosyalar</div><div class="list">'+d.yorumDosyalari.map(function(f){return '<div><em title="'+esc(f.file)+'">'+esc(f.file)+'</em><span>'+f.comments+'</span></div>';}).join('')+'</div>':'<div class="label">Yorum kalan dosyalar</div><div class="big mid ok">Yok</div>';
$('durum').innerHTML='<div class="card">'+artifact('Son exe',d.exe,'henüz derlenmedi')+'</div><div class="card">'+artifact('Son kurulum paketi',d.kurulum,'henüz üretilmedi')+'</div><div class="card">'+artifact('Claude zip',d.zip,'henüz üretilmedi')+'</div><div class="card">'+list+'</div>';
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

async function panel() {
  const token = crypto.randomBytes(16).toString('hex');
  const started = Date.now();
  let seen = false;
  let lastSeen = Date.now();
  let closing = null;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, type, body = '') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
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
    if (url.pathname === '/api/durum') return send(200, 'application/json', JSON.stringify(await durum()));
    if (url.pathname === '/api/calis' && req.method === 'POST') {
      const key = url.searchParams.get('k');
      if (key !== 'menu' && !(key in COMMANDS && key !== 'panel')) return send(400, 'text/plain');
      openTerminal(key);
      return send(204, 'text/plain');
    }
    return send(404, 'text/plain');
  });

  setInterval(() => {
    const idle = Date.now() - lastSeen;
    if ((seen && idle > 10 * 60 * 1000) || (!seen && Date.now() - started > 60 * 1000)) process.exit(0);
  }, 15000).unref();

  server.listen(0, '127.0.0.1', () => {
    const panelUrl = `http://127.0.0.1:${server.address().port}/?t=${token}`;
    title('Hexplan panel', 'pencereyi kapatınca durur');
    if (!openUrl(panelUrl, { app: true, browsers: ['brave', 'edge', 'chrome'] })) info(panelUrl);
  });
}

const COMMANDS = {
  tarayici: { group: 'Önizleme', info: 'Sunucuyu başlat ve Brave\'de aç', run: () => sunucu({ brave: true }) },
  sunucu: { group: 'Önizleme', info: 'Yalnızca sunucu (VS Code önizlemesi bunu kullanır)', run: () => sunucu() },
  oyna: { group: 'Derle', info: 'Exe derle ve hemen aç, kurmadan', run: oyna },
  exe: { group: 'Derle', info: 'Yalnızca exe derle, klasörünü göster', run: exeDerle },
  kurulum: { group: 'Derle', info: 'Derle ve bu bilgisayara kur, masaüstü sürümü güncellenir', run: kurulum },
  yorum: { group: 'Kod', info: 'Tüm yorumları sil (--dry --evet --hepsi --format)', run: yorum },
  zip: { group: 'Kod', info: 'Claude için küçük proje zip\'i  [yol ...]', run: zipla },
  duzelt: { group: 'Kod', info: 'Taşınan dosyalar için import yollarını düzelt', run: duzelt },
  panel: { group: 'Proje', info: 'Canlı durum paneli (grafikli pencere)', run: panel },
  hazirla: { group: 'Proje', info: 'İlk kurulum: yapılandırma, paketler, Tauri iskeleti', run: hazirla },
};

const ALIASES = { onizle: 'sunucu', paketle: 'exe', kur: 'hazirla' };

const normalize = (s) => s.toLowerCase().replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

async function menu() {
  title('Hexplan', 'araçlar');
  const index = [];
  for (const group of ['Önizleme', 'Derle', 'Kod', 'Proje']) {
    line(paint('dim', group.toLocaleUpperCase('tr')));
    for (const [key, cmd] of Object.entries(COMMANDS).filter(([, c]) => c.group === group)) {
      index.push(key);
      line(`${paint('cyan', String(index.length).padStart(2))}  ${key.padEnd(9)} ${paint('dim', cmd.info)}`);
    }
    line();
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = normalize((await rl.question('  Seçim › ')).trim());
  rl.close();
  const key = index[Number(answer) - 1] ?? (index.includes(answer) ? answer : ALIASES[answer]);
  if (key) await COMMANDS[key].run([]);
}

function printHelp() {
  title('Hexplan', 'node araclar.mjs <komut>');
  for (const [key, cmd] of Object.entries(COMMANDS)) line(`${key.padEnd(9)} ${paint('dim', cmd.info)}`);
  line();
  info('Komut verilmezse panel, "menu" yazarsan menü açılır.');
}

const [rawCmd, ...rest] = process.argv.slice(2);
const cmdName = rawCmd ? normalize(rawCmd) : 'panel';
const resolved = ALIASES[cmdName] ?? cmdName;
if (['yardim', 'help', '--help', '-h'].includes(cmdName)) printHelp();
else if (cmdName === 'menu') await menu();
else if (COMMANDS[resolved]) await COMMANDS[resolved].run(rest);
else {
  bad(`Bilinmeyen komut: ${rawCmd}`);
  printHelp();
  process.exit(1);
}
