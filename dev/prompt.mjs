import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseSync } from 'vite';

const SKIP = new Set(['node_modules', 'dist', 'target', '.git', 'localization', 'gen', 'icons']);
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;
const SHOWN = /^(title|label|ink|text|caption|manual|textContent|showNotice|aria-label|placeholder|alt|refuse|hint|message)$/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (SKIP.has(e.name)) return [];
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /(\.ts|\.blood|\.html)$/.test(e.name) && !/(\.local\.ts|\.d\.ts|tests\.blood)$/.test(e.name) ? [path] : [];
  });
}

function human(text, context) {
  if (!/\p{L}{2}/u.test(text) || /[{}\\]|=>|;\s*$|^\.|^#|\b(px|rgba?|vec[234])\b|\w:\s*[\w#-]+;/.test(text)) return false;
  if (TURKISH.test(text)) return true;
  if (!/^\p{Lu}/u.test(text)) return false;
  return /\s/.test(text) || context.some(name => SHOWN.test(name));
}

function segments(raw, start, context, quote) {
  const found = [];
  const push = (at, piece, names, q) => {
    const lead = piece.length - piece.trimStart().length;
    const body = piece.trim();
    const text = body.replace(/\\(['"`])/g, '$1');
    if (human(text, names)) found.push({ start: at + lead, end: at + lead + body.length, text, context: names, quote: q });
  };
  if (!/<\/?[a-z][^>]*>|<[a-z][^>]*$|^[^<]*">/i.test(raw)) {
    for (const m of raw.matchAll(/[^\n]+/g)) push(start + m.index, m[0], context, quote);
    return found;
  }
  for (const m of raw.matchAll(/\b(title|aria-label|placeholder|alt)=(["'])(.*?)\2/g)) {
    push(start + m.index + m[1].length + 2, m[3], [m[1]], m[2]);
  }
  for (const m of raw.matchAll(/(^|>)([^<>]+)(?=<|$)/g)) {
    if (!/="|='/.test(m[2])) push(start + m.index + m[1].length, m[2], ['html', ...context], quote);
  }
  return found;
}

function nameOf(node) {
  if (node.type === 'CallExpression') return node.callee.property?.name ?? node.callee.name;
  if (node.type === 'AssignmentExpression') return node.left.property?.name;
  const id = node.key ?? node.id;
  return id?.name ?? (typeof id?.value === 'string' ? id.value : undefined);
}

function units(path, source) {
  if (path.endsWith('.blood')) {
    return [...source.matchAll(/"([\w-]+)"\s*:\s*"([^"\n]*)"/g)].flatMap(m => {
      const at = m.index + m[0].length - 1 - m[2].length;
      return segments(m[2], at, [m[1]], '"');
    });
  }
  if (path.endsWith('.html')) return segments(source, 0, ['html'], '"');
  const found = [];
  const visit = (node, chain) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(child => visit(child, chain));
    if (/^(Import|Export(All|Named))/.test(node.type) && node.source) return;
    const context = () => chain.map(nameOf).filter(Boolean).reverse().slice(0, 4);
    if (node.type === 'Literal' && typeof node.value === 'string') {
      found.push(...segments(source.slice(node.start + 1, node.end - 1), node.start + 1, context(), source[node.start]));
    } else if (node.type === 'TemplateElement') {
      const from = source.indexOf(node.value.raw, node.start);
      found.push(...segments(source.slice(from, from + node.value.raw.length), from, context(), '`'));
    }
    const next = node.type ? [...chain, node] : chain;
    for (const [key, child] of Object.entries(node)) if (key !== 'parent') visit(child, next);
  };
  visit(parseSync(path, source).program, []);
  return found;
}

function category(context) {
  const all = context.join(' ');
  if (/die|death|olum|hazard|cause/i.test(all)) return 'Ölüm';
  if (/note|ink|journal|page/i.test(all)) return 'Notlar';
  if (/notice|refuse|warn/i.test(all)) return 'Uyarılar';
  if (/title|prompt/i.test(all)) return 'Promptlar';
  if (/label|need|name|manual/i.test(all)) return 'Etiketler';
  if (/row|table|column/i.test(all)) return 'Tablolar';
  return 'Arayüz';
}

const keyOf = text => createHash('sha1').update(text).digest('hex').slice(0, 8);

function escape(text, quote) {
  const safe = text.replace(/\\/g, '\\\\').split(quote).join('\\' + quote);
  return quote === '`' ? safe.split('${').join('\\${') : safe;
}

export function syncPrompts(root = process.cwd()) {
  const doc = join(root, 'dev', 'prompt.md');
  const locale = join(root, 'localization', 'tr.json');
  const old = existsSync(locale) ? JSON.parse(readFileSync(locale, 'utf8')) : {};
  const changes = new Map();
  if (existsSync(doc)) {
    for (const m of readFileSync(doc, 'utf8').matchAll(/^### ([0-9a-f]{8})[^\n]*\r?\n([^\r\n]*)/gm)) {
      const before = old[m[1]];
      if (before !== undefined && m[2].trim() && m[2].trim() !== before) changes.set(before, m[2].trim());
    }
  }
  const paths = ['Src', 'hex_core'].flatMap(dir => files(join(root, dir))).concat(join(root, 'index.html'));
  const entries = new Map();
  let written = 0;
  for (const path of paths) {
    let source = readFileSync(path, 'utf8');
    const edits = units(path, source).filter(u => changes.has(u.text)).sort((a, b) => b.start - a.start);
    for (const u of edits) {
      const next = changes.get(u.text);
      const value = path.endsWith('.html') ? next : escape(next, u.quote);
      source = source.slice(0, u.start) + value + source.slice(u.end);
    }
    if (edits.length) writeFileSync(path, source);
    written += edits.length;
    for (const u of units(path, source)) if (!entries.has(u.text)) entries.set(u.text, u.context);
  }
  const groups = {};
  const table = {};
  for (const [text, context] of entries) {
    table[keyOf(text)] = text;
    (groups[category(context)] ??= []).push(`### ${keyOf(text)} · ${context[0] ?? 'metin'}\n${text}\n`);
  }
  mkdirSync(join(root, 'localization'), { recursive: true });
  writeFileSync(locale, JSON.stringify(table, null, 2) + '\n');
  writeFileSync(doc, '# Oyun metinleri\n\nYalnız başlığın altındaki satırı değiştir, sonra paneldeki Prompt düğmesine bas.\n\n'
    + Object.entries(groups).map(([name, list]) => `## ${name}\n\n${list.join('\n')}`).join('\n'));
  return `${entries.size} metin, ${changes.size} değişiklik, ${written} yerde güncellendi`;
}

const sourcePaths = root => ['Src', 'hex_core'].flatMap(dir => files(join(root, dir))).concat(join(root, 'index.html'));

export function listPrompts(root = process.cwd()) {
  const entries = new Map();
  for (const path of sourcePaths(root)) {
    const source = readFileSync(path, 'utf8');
    for (const u of units(path, source)) {
      const entry = entries.get(u.text) ?? { key: keyOf(u.text), text: u.text, category: category(u.context), context: u.context[0] ?? 'metin', locations: [] };
      entry.locations.push({ file: relative(root, path).split('\\').join('/'), line: source.slice(0, u.start).split('\n').length });
      entries.set(u.text, entry);
    }
  }
  return [...entries.values()];
}

export function editPrompt(root, key, input) {
  const value = String(input ?? '').trim();
  if (!value || /[\r\n\\]|\$\{/.test(value)) throw new Error('Metin boş olamaz; satır sonu, \\ ve ${ kullanılamaz.');
  syncPrompts(root);
  const entry = listPrompts(root).find(e => e.key === key);
  if (!entry) throw new Error('Metin bulunamadı, listeyi yenile.');
  const writes = [];
  for (const file of new Set(entry.locations.map(l => l.file))) {
    const path = join(root, file);
    let source = readFileSync(path, 'utf8');
    for (const u of units(path, source).filter(u => u.text === entry.text).sort((a, b) => b.start - a.start)) {
      const html = path.endsWith('.html');
      if ((html && (/[<>"]/.test(value) || (u.quote === "'" && value.includes("'")))) || (path.endsWith('.blood') && value.includes('"'))) throw new Error(`Bu karakter ${file} içinde kullanılamaz.`);
      source = source.slice(0, u.start) + (html ? value : escape(value, u.quote)) + source.slice(u.end);
    }
    if (!units(path, source).some(u => u.text === value)) throw new Error('Yeni metin aramada tanınmayacak (büyük harfle başlat). Dosyaya yazılmadı.');
    writes.push([path, source]);
  }
  for (const [path, source] of writes) writeFileSync(path, source);
  syncPrompts(root);
  return { key: keyOf(value), files: writes.map(([path]) => relative(root, path)), places: entry.locations.length };
}
