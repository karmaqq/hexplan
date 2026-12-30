#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);
process.chdir(path.join(path.dirname(SELF), '..'));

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
  for (const t of targets.length ? targets : ['Src', 'index.html']) {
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

  if (!args.includes('--evet')) return;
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

function duzelt() {
  title('Import yolları', 'taşınan dosyalara göre düzelt');
  if (!fs.existsSync('Src')) {
    bad('Src klasörü bulunamadı');
    process.exit(1);
  }
  const ALIAS = { TestArena: 'RoomOverrides' };
  const files = ['Src', 'dev'].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d, { recursive: true })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => path.join(d, f)));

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
  if (!fs.existsSync(dll)) return true;
  const built = fs.statSync(dll).mtimeMs;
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
    codeExt: CODE_EXT,
    devUrl: DEV_URL, urlFile: PANEL_URL_FILE,
    self: SELF,
    isWin: IS_WIN,
    commands: ['sunucu', 'tarayici', 'gelistir', 'oyna', 'build', 'cekirdek', 'exe', 'kurulum', 'yorum', 'duzelt', 'zip', 'prompt'],
  });
}

const COMMANDS = {
  md: { group: 'Kod', info: 'Markdown dosyasını terminalde tablo ve listeyle göster', run: async ([file = 'README.md']) => process.stdout.write((await import('./terminal.mjs')).md(fs.readFileSync(file, 'utf8'))) },
  sunucu: { group: 'Önizleme', info: 'Yerel sunucuyu başlat, linki yaz', run: sunucu },
  tarayici: { group: 'Önizleme', info: 'Sunucuyu başlat ve tarayıcıda aç', run: tarayici },
  prompt: { group: 'Kod', info: 'prompt.md değişikliklerini koda uygula ve listeyi yenile', run: async () => console.log((await import('./prompt.mjs')).syncPrompts()) },
  gelistir: { group: 'Önizleme', info: 'Tauri geliştirme penceresini yerel Vite sunucusu ile aç', run: gelistir },
  build: { group: 'Derle', info: 'Web sürümünü dist klasörüne derle', run: webBuild },
  cekirdek: { group: 'Derle', info: 'Blood çekirdeğini test et ve DLL üret', run: cekirdek },
  oyna: { group: 'Derle', info: 'Exe derle ve hemen aç, kurmadan', run: oyna },
  exe: { group: 'Derle', info: 'Yalnızca exe derle, klasörünü göster', run: exeDerle },
  kurulum: { group: 'Derle', info: 'Derle ve bu bilgisayara kur, masaüstü sürümü güncellenir', run: kurulum },
  yorum: { group: 'Kod', info: 'Tüm yorumları sil (--dry --evet --hepsi --format)', run: yorum },
  zip: { group: 'Kod', info: 'Claude için küçük proje zip\'i  [yol ...]', run: zipla },
  duzelt: { group: 'Kod', info: 'Taşınan dosyalar için import yollarını düzelt', run: duzelt },
  panel: { group: 'Proje', info: 'Canlı durum paneli (grafikli pencere)', run: panel },
  arka: { group: 'Önizleme', info: 'Sunucuyu arka planda başlat', run: onizle },
  'panel-ac': { group: 'Proje', info: 'Paneli terminalsiz kendi penceresinde aç', run: panelAc },
  hazirla: { group: 'Proje', info: 'İlk kurulum: yapılandırma, paketler, Tauri iskeleti', run: hazirla },
};

const ALIASES = { onizle: 'sunucu', paketle: 'exe', kur: 'hazirla', yolfix: 'duzelt' };

const normalize = (s) => s.toLowerCase().replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

const [rawCmd, ...rest] = process.argv.slice(2);
const cmdName = rawCmd ? normalize(rawCmd) : 'panel';
const resolved = ALIASES[cmdName] ?? cmdName;
if (COMMANDS[resolved]) await COMMANDS[resolved].run(rest);
else {
  bad(`Bilinmeyen komut: ${rawCmd}`);
  process.exit(1);
}
