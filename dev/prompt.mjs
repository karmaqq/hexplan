import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { categories, extractUnits } from './prompt-sources.mjs';

const collator = new Intl.Collator('tr', { numeric: true });
const cache = new Map();
const digest = text => createHash('sha1').update(text).digest('hex');
const keyOf = (category, text) => digest(category + '\0' + text).slice(0, 12);
const optional = path => existsSync(path) ? readFileSync(path, 'utf8') : '';
const markdownPath = root => join(root, 'dev', 'prompt.md');
const localePath = root => join(root, 'localization', 'tr.json');

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) return sourceFiles(path);
    return entry.isFile() && /\.tsx?$/.test(entry.name) && !/\.(local|d|test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function readCatalog(root, pending = new Map()) {
  const paths = ['index.html', 'Src/Core/Defaults.json', 'hex_core/data.blood']
    .map(file => join(root, file)).filter(existsSync).concat(sourceFiles(join(root, 'Src')));
  const files = new Map();
  const entries = new Map();
  for (const path of paths) {
    const file = relative(root, path).replaceAll('\\', '/');
    const source = pending.get(path) ?? readFileSync(path, 'utf8');
    let units = cache.get(path)?.source === source ? cache.get(path).units : undefined;
    if (!units) {
      units = extractUnits(file, source);
      if (!pending.has(path)) cache.set(path, { source, units });
    }
    files.set(path, source);
    for (const unit of units) {
      const { category, text, context, format } = unit;
      const key = keyOf(category, text);
      const entry = entries.get(key) ?? { key, text, category, context, locations: [], units: [] };
      if (format === 'dynamic') entry.dynamic = true;
      if (format === 'blood') entry.core = true;
      entry.locations.push({ file, line: source.slice(0, unit.start).split('\n').length });
      entry.units.push({ ...unit, path });
      entries.set(key, entry);
    }
  }
  const sorted = [...entries.values()].sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category)
    || collator.compare(a.locations[0].file, b.locations[0].file)
    || a.locations[0].line - b.locations[0].line);
  return { files, entries: sorted };
}

function markdownEdits(root, catalog) {
  const previous = JSON.parse(optional(localePath(root)) || '{}');
  const edits = new Map();
  for (const line of optional(markdownPath(root)).matchAll(/^### ([a-f0-9]{12}|[a-f0-9]{8})(?=\s)[^\r\n]*\r?\n([^\r\n]*)/gm)) {
    const [, key, input] = line;
    const before = previous[key];
    if (before === undefined || before === input.trim()) continue;
    const matches = catalog.entries.filter(entry => entry.key === key || (key.length === 8 && entry.text === before));
    if (!matches.length) throw new Error('prompt.md içindeki metnin kaynağı değişmiş veya kaldırılmış: ' + before);
    for (const entry of matches) {
      if (edits.has(entry.key) && edits.get(entry.key) !== input.trim()) throw new Error('prompt.md içinde çakışan düzenleme: ' + before);
      edits.set(entry.key, input.trim());
    }
  }
  return edits;
}

function validate(entry, value) {
  if (!/[\p{L}\p{N}]/u.test(value) || /[\x00-\x1f\x7f]/.test(value)) {
    throw new Error('En az bir harf veya rakam içeren tek satır yaz.');
  }
  const player = text => text.match(/\{oyuncu\}/g)?.length ?? 0;
  if (player(entry.text) !== player(value)) throw new Error('{oyuncu} yer tutucusunu koru.');
}

function stageEdits(catalog, edits) {
  const byFile = new Map();
  for (const entry of catalog.entries) {
    const value = edits.get(entry.key);
    if (value === undefined || value === entry.text) continue;
    validate(entry, value);
    for (const unit of entry.units) {
      const items = byFile.get(unit.path) ?? [];
      items.push({ ...unit, value, replacement: unit.render(value) });
      byFile.set(unit.path, items);
    }
  }
  const pending = new Map();
  for (const [path, units] of byFile) {
    const source = catalog.files.get(path);
    let output = '';
    let offset = 0;
    for (const unit of units.sort((a, b) => a.start - b.start)) {
      if (unit.start < offset) throw new Error('Çakışan metin aralıkları: ' + path);
      output += source.slice(offset, unit.start);
      unit.nextStart = output.length;
      output += unit.replacement;
      offset = unit.end;
    }
    pending.set(path, output + source.slice(offset));
  }
  return { pending, byFile };
}

function finish(root, catalog, edits) {
  const { pending, byFile } = stageEdits(catalog, edits);
  const updated = pending.size ? readCatalog(root, pending) : catalog;
  const locations = new Map(updated.entries.flatMap(entry => entry.units.map(unit => [unit.path + ':' + unit.start, unit])));
  for (const [path, units] of byFile) {
    for (const unit of units) {
      const next = locations.get(path + ':' + unit.nextStart);
      if (next?.text !== unit.value || next.category !== unit.category) throw new Error('Düzenlenen metin yeniden okunamadı: ' + unit.value);
    }
  }
  const table = Object.fromEntries(updated.entries.map(entry => [entry.key, entry.text]));
  const sections = categories.map(category => {
    const entries = updated.entries.filter(entry => entry.category === category);
    return entries.length ? '## ' + category + '\n\n' + entries.map(entry => {
      const location = entry.locations[0];
      const extra = entry.locations.length - 1;
      return `### ${entry.key} · ${entry.context} · ${location.file}:${location.line}${extra ? ' +' + extra : ''}\n${entry.text}\n`;
    }).join('\n') : '';
  }).filter(Boolean);
  const markdown = [
    '# Oyun metinleri',
    'Başlığın altındaki tek satırı düzenle ve paneldeki **Prompt** düğmesiyle uygula. Panelin **Oyun metinleri** alanından da doğrudan düzenleyebilirsin.',
    '`[]` oyun sırasında gelen bir değeri gösterir. Birden fazla değer `[1]`, `[2]` olarak görünür. Değer yerlerini sırasıyla ve birer kez kullan. `{oyuncu}` oyuncu adı için kullanılır.',
    'Her başlık ilk kaynak konumunu ve varsa ek kullanım sayısını gösterir. Aynı kategoride aynı metni kullanan yerler birlikte güncellenir. Blood kaynağındaki oda adı ve kapı koşulu değişikliklerini oyunda görmek için çekirdeği yeniden derle.',
    ...sections,
  ].join('\n\n');
  for (const [path, source] of pending) writeFileSync(path, source);
  mkdirSync(join(root, 'localization'), { recursive: true });
  const json = JSON.stringify(table, null, 2) + '\n';
  if (optional(localePath(root)) !== json) writeFileSync(localePath(root), json);
  if (optional(markdownPath(root)) !== markdown) writeFileSync(markdownPath(root), markdown);
  return { updated, pending, written: [...byFile.values()].reduce((sum, units) => sum + units.length, 0) };
}

export function syncPrompts(root = process.cwd()) {
  const catalog = readCatalog(root);
  const edits = markdownEdits(root, catalog);
  const { updated, written } = finish(root, catalog, edits);
  return `${updated.entries.length} oyun metni, ${edits.size} düzenleme, ${written} kullanım güncellendi`;
}

export function listPrompts(root = process.cwd()) {
  return readCatalog(root).entries.map(({ units, ...entry }) => entry);
}

export function editPrompt(root, key, input) {
  const catalog = readCatalog(root);
  const entry = catalog.entries.find(item => item.key === key);
  if (!entry) throw new Error('Metin bulunamadı, listeyi yenile.');
  const value = String(input ?? '').trim();
  const edits = markdownEdits(root, catalog);
  if (edits.has(key) && edits.get(key) !== value) throw new Error('Bu metin prompt.md içinde de değiştirilmiş. Önce o düzenlemeyi uygula.');
  edits.set(key, value);
  const { pending } = finish(root, catalog, edits);
  return {
    key: keyOf(entry.category, value),
    files: [...pending.keys()].map(path => relative(root, path)),
    places: entry.units.length,
  };
}
