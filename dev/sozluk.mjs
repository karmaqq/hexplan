import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fold, plain, stem, terms, roomNumbers, same, words } from './zip.mjs';
import { listPrompts } from './prompt.mjs';

const SCRIPT = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const NATIVE = /\.(?:blood|rs)$/i;
const TYPES = new Set(['tür', 'struct', 'enum', 'type']);
const cache = new Map();

function scriptSymbols(file, source, parseSync) {
  const found = [];
  const add = (name, kind, node) => name && found.push({ name, kind, start: node.start, end: node.end });
  const isFn = node => /FunctionExpression$/.test(node?.type);
  (function visit(node, owner, top) {
    if (!node?.type) return;
    const { type } = node;
    if (type === 'FunctionDeclaration') add(node.id?.name, 'fonksiyon', node);
    else if (type === 'ClassDeclaration') add(node.id?.name, 'sınıf', node);
    else if (type === 'MethodDefinition') add(owner + '.' + node.key.name, 'metot', node);
    else if (type === 'Property' && isFn(node.value)) add(node.key.name, 'metot', node);
    else if (/^TS(?:Interface|TypeAlias|Enum)Declaration$/.test(type)) add(node.id.name, 'tür', node);
    else if (type === 'VariableDeclaration') {
      for (const item of node.declarations) {
        if (isFn(item.init)) add(item.id.name, 'fonksiyon', node);
        else if (top) add(item.id.name, 'sabit', node);
      }
    }
    const name = type === 'ClassDeclaration' ? node.id?.name : owner;
    const nextTop = type === 'Program' || (top && type === 'ExportNamedDeclaration');
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => visit(child, name, nextTop));
      else if (value?.type) visit(value, name, nextTop);
    }
  })(parseSync(file, source).program, '', false);
  const lineAt = offset => source.slice(0, offset).split('\n').length;
  return found.map(({ name, kind, start, end }) => ({ name, kind, line: lineAt(start), end: lineAt(end) }));
}

function nativeSymbols(source) {
  const code = source.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*/g, match => ' '.repeat(match.length));
  const pattern = /^[ \t]*(?:pub(?:\([^)\n]*\))?[ \t]+)?(?:async[ \t]+)?(fn|struct|enum|const|type|static)[ \t]+(\w+)/gm;
  return [...code.matchAll(pattern)].map(match => {
    let depth = 0;
    let at = match.index + match[0].length;
    for (; at < code.length; at++) {
      if ('{[('.includes(code[at])) depth++;
      else if ('}])'.includes(code[at])) { if (!--depth && code[at] === '}') break; }
      else if (code[at] === ';' && !depth) break;
    }
    const line = code.slice(0, match.index).split('\n').length;
    return { name: match[2], kind: match[1], line, end: code.slice(0, at + 1).split('\n').length };
  });
}

const bare = name => name.split('.').pop();

export async function dictionary(files) {
  const { parseSync } = await import('vite');
  const symbols = [];
  const lines = new Map();
  for (const { file, data } of files) {
    if (!SCRIPT.test(file) && !NATIVE.test(file)) continue;
    let entry = cache.get(file);
    if (!entry || !entry.data.equals(data)) {
      const source = data.toString('utf8');
      let list = [];
      try { list = SCRIPT.test(file) ? scriptSymbols(file, source, parseSync) : nativeSymbols(source); } catch {}
      const text = source.split('\n');
      list = list.map(item => {
        const code = text.slice(item.line - 1, item.end).join('\n').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*/g, ' ').replace(/(?<!\.)\.[A-Za-z_$][\w$]*/g, ' ');
        return { ...item, file, id: `${file}:${item.line}:${item.name}`, ids: new Set(code.match(/[A-Za-z_$][\w$]*/g)) };
      });
      cache.set(file, entry = { data, list, text });
    }
    symbols.push(...entry.list);
    lines.set(file, entry.text);
  }
  const byName = new Map();
  for (const item of symbols) byName.set(bare(item.name), [...(byName.get(bare(item.name)) ?? []), item]);
  const parents = new Map(symbols.map(item => [item.id, symbols.filter(other => other !== item && other.file === item.file &&
    other.line <= item.line && other.end >= item.end && (other.line < item.line || other.end > item.end))]));
  const visible = (target, from) => target.kind !== 'metot' && parents.get(target.id).every(parent =>
    parent.file === from.file && parent.line <= from.line && parent.end >= from.end);
  const uses = item => [...item.ids].flatMap(name => {
    const all = (byName.get(name) ?? []).filter(target => visible(target, item));
    const local = all.filter(other => other.file === item.file);
    const best = local.length ? local : all;
    return best.length <= 3 ? best.filter(other => other.id !== item.id && bare(item.name) !== name) : [];
  });
  const links = new Map(symbols.map(item => [item.id, uses(item)]));
  const refs = new Map(symbols.map(item => [item.id, []]));
  for (const item of symbols) for (const target of links.get(item.id)) refs.get(target.id).push(item);
  const lineOf = (item, name) => {
    const text = lines.get(item.file);
    const word = new RegExp('(?<![\\w$])' + name.replace(/\$/g, '\\$') + '(?![\\w$])');
    for (let i = item.line - 1; i < item.end; i++) if (word.test(text[i])) return { line: i + 1, text: text[i].trim().slice(0, 140) };
    return { line: item.line, text: text[item.line - 1].trim().slice(0, 140) };
  };
  return { symbols, lines, links, refs, lineOf, byId: new Map(symbols.map(item => [item.id, item])) };
}

let spoken = { key: '', list: [] };

export function gameTexts(files, root = process.cwd()) {
  const key = files.map(({ file, data }) => file + data.length + ':' + data.reduce((sum, byte) => (sum * 31 + byte) | 0, 0)).join('|');
  if (spoken.key !== key) {
    let list = [];
    try { list = listPrompts(root); } catch {}
    spoken = { key, list };
  }
  return spoken.list;
}

export function rank(query, dict, texts = []) {
  const wanted = terms(query);
  const spokenTerms = plain(query);
  const rooms = roomNumbers(query).map(room => ({ room, pattern: new RegExp('room0*' + room + '(?!\\d)', 'i') }));
  const found = new Map();
  const give = (item, points, why, line) => {
    const entry = found.get(item.id) ?? { item, score: item.kind === 'sabit' ? -2 : 0, why: new Set(), lines: [] };
    entry.score += points;
    entry.why.add(why);
    if (line) entry.lines.push(line);
    found.set(item.id, entry);
  };
  for (const item of dict.symbols) {
    for (const { room, pattern } of rooms) if (pattern.test(item.name)) give(item, 12, `Oda ${room} kodu`);
    const names = words(item.name.replace(/(\d)([A-Z])/g, '$1 $2'));
    for (const term of wanted) if (names.some(name => same(name, term))) give(item, 5, `Adında “${term}” geçiyor`);
  }
  const homes = [...found.values()].filter(entry => entry.why.has(`Oda ${rooms[0]?.room} kodu`)).map(entry => entry.item);
  for (const { text, locations } of texts) {
    const keys = words(text).map(stem);
    const count = spokenTerms.filter(term => keys.some(key => same(key, term))).length;
    if (!count || count < Math.ceil(spokenTerms.length / 2)) continue;
    const points = 4 * count + (fold(text).includes(fold(query.trim())) ? 6 : 0);
    for (const { file, line } of locations) {
      const item = dict.symbols.filter(other => other.file === file && other.line <= line && other.end >= line)
        .sort((a, b) => (a.end - a.line) - (b.end - b.line))[0];
      if (!item) continue;
      const home = homes.some(other => other.file === file && other.line <= line && other.end >= line);
      give(item, found.get(item.id)?.lines.length ? 1 : points + (home ? 8 : 0), `Ekrandaki “${text.slice(0, 60)}” metni`, line);
    }
  }
  const wraps = entry => entry.item.kind === 'sabit' && [...found.values()].some(other => other !== entry && other.item.file === entry.item.file && entry.item.ids.has(other.item.name));
  const list = [...found.values()].filter(entry => !wraps(entry)).sort((a, b) => b.score - a.score || a.item.end - a.item.line - (b.item.end - b.item.line));
  const floor = Math.max(3, (list[0]?.score ?? 0) * 0.45);
  return list.filter(entry => entry.score >= floor).slice(0, 6);
}

export function related(file, { files, query, core, dict, graph, hits }) {
  const mine = core.filter(entry => entry.item.file === file);
  if (mine.length) return mine;
  const local = dict.symbols.filter(item => item.file === file);
  const rankKind = item => (item.kind === 'fonksiyon' || item.kind === 'fn' || item.kind === 'metot' ? 1 : 0);
  const best = list => list.sort((a, b) => rankKind(b) - rankKind(a) || (b.end - b.line) - (a.end - a.line))[0];
  const link = (from, reason) => {
    for (const source of from) {
      const item = best(dict.links.get(source.id).filter(other => other.file === file));
      if (item) return [{ item, why: new Set([reason(source)]), lines: [] }];
    }
  };
  const users = new Set((graph?.edges ?? []).filter(edge => edge.to === file && hits.has(edge.from)).map(edge => edge.from));
  const linked = link(core.map(entry => entry.item), source => `${source.name} bunu kullanıyor`) ??
    link(dict.symbols.filter(item => users.has(item.file)), source => `${path.posix.basename(source.file)} içindeki ${source.name} bunu kullanıyor`);
  if (linked) return linked;
  const text = dict.lines.get(file) ?? files.find(entry => entry.file === file).data.toString('utf8').split('\n');
  dict.lines.set(file, text);
  const wanted = terms(query);
  const found = text.findIndex(line => words(line).some(word => wanted.some(term => same(word, term))));
  const at = Math.max(0, found) + 1;
  const around = local.filter(item => item.line <= at && item.end >= at).sort((a, b) => (a.end - a.line) - (b.end - b.line))[0];
  const item = (found >= 0 && around) || best([...local]);
  if (item) return [{ item, why: new Set([found >= 0 && around ? 'Aranan kelime burada geçiyor' : 'Dosyanın ana tanımı']), lines: found >= 0 && item === around ? [at] : [] }];
  return [{ item: { id: file, file, name: `satır ${at}`, kind: 'bölüm', line: at, end: Math.min(text.length, at + 7) },
    why: new Set([found >= 0 ? 'Aranan kelime burada geçiyor' : 'Dosyada fonksiyon yok, başlangıcı']), lines: found >= 0 ? [at] : [] }];
}

export function snippet({ item, lines }, dict) {
  const source = dict.lines.get(item.file);
  const word = lines[0];
  const shown = new Set([item.line]);
  for (let n = word ? word - 2 : item.line; n <= (word ? word + 3 : item.line + 7); n++) if (n >= item.line && n <= item.end) shown.add(n);
  return [...shown].sort((a, b) => a - b).map(n => ({ n, text: source[n - 1].slice(0, 120), mark: lines.includes(n) }));
}

export function describe({ item, why }, dict, texts = []) {
  const size = item.end - item.line + 1;
  const shown = texts.filter(text => text.locations.some(at => at.file === item.file && at.line >= item.line && at.line <= item.end))
    .slice(0, 4).map(text => `“${text.text.slice(0, 50)}”`);
  const helpers = dict.links.get(item.id).filter(other => !TYPES.has(other.kind) && other.kind !== 'sabit').slice(0, 4).map(other => other.name);
  const callers = dict.refs.get(item.id).slice(0, 3).map(other => `${other.name} (${other.file}:${dict.lineOf(other, bare(item.name)).line})`);
  return [
    `Neden: ${[...why].slice(0, 3).join(', ')}.`,
    `Ne: ${size} satırlık ${item.kind}.`,
    shown.length && `Ekranda gösterdiği: ${shown.join(', ')}.`,
    helpers.length && `Yardım aldığı: ${helpers.join(', ')}.`,
    callers.length && `Onu kullanan: ${callers.join(', ')}.`,
  ].filter(Boolean);
}

export function changedLines(root = process.cwd()) {
  const run = args => spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 8e6 }).stdout ?? '';
  const changes = new Map();
  let file = '';
  for (const row of run(['diff', '-U0', '--no-color', '--no-ext-diff', 'HEAD']).split('\n')) {
    if (row.startsWith('+++ ')) file = row.slice(6).trimEnd();
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(row);
    const count = Number(hunk?.[2] ?? 1);
    if (hunk && count) changes.set(file, [...(changes.get(file) ?? []), [Number(hunk[1]), Number(hunk[1]) + count - 1]]);
  }
  for (const added of run(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean)) changes.set(added, [[1, Infinity]]);
  return changes;
}

export async function recipe({ picked, query = '', hits, graph, root = process.cwd() }) {
  const dict = await dictionary(picked);
  const texts = gameTexts(picked, root);
  const core = query ? rank(query, dict, texts) : [];
  const inside = new Set(picked.map(item => item.file));
  const out = ['# Zip tarifi', '', 'Arşivin **başlangıç noktası**. Seçime göre otomatik üretilir. Proje kuralları `AGENTS.md` içindedir.', '',
    '**İstek:** ' + (query || 'yazılmadı, genel paket.')];
  if (core.length) out.push('', '## Önce buraya bak', '', 'Yalnız verilen satırları aç. Eşleşme kelimeye dayanır; değiştirmeden önce kodda doğrula.');
  for (const [index, entry] of core.entries()) {
    const { item } = entry;
    const code = snippet(entry, dict);
    out.push('', `### ${index ? '' : '★ '}${item.name} — \`${item.file}:${item.line}-${item.end}\``, '', ...describe(entry, dict, texts).map(line => '- ' + line),
      '', '```' + path.extname(item.file).slice(1), ...code.flatMap((row, i) => [...(i && row.n > code[i - 1].n + 1 ? ['…'] : []), row.text]), '```');
  }
  if (query && !core.length) out.push('', 'İstekle eşleşen kod bulunamadı; dosya listesinden ilerle.');
  out.push('', core.length ? '## Arşivdeki diğer dosyalar' : '## Arşivdeki dosyalar', '');
  const main = new Set(core.map(entry => entry.item.file));
  for (const { file } of picked) {
    if (main.has(file)) continue;
    const [{ item }] = query && hits ? related(file, { files: picked, query, core, dict, graph, hits }) : [{}];
    out.push(`- \`${file}\`${hits?.get(file) ? ': ' + hits.get(file).reason : ''}${item ? ` → ${item.name} (satır ${item.line}-${item.end})` : ''}`);
  }
  const missing = [...new Set((graph?.edges ?? []).filter(edge => (main.size ? main : inside).has(edge.from) && !inside.has(edge.to)).map(edge => edge.to))].sort();
  if (missing.length) out.push('', '## Arşivde olmayan bağlantılar', '', 'Gerekirse kullanıcıdan iste: ' + missing.map(file => `\`${file}\``).join(', '));
  const changed = [...changedLines(root)].filter(([file]) => inside.has(file));
  if (changed.length) out.push('', '## Henüz commit edilmemiş', '', ...changed.map(([file, ranges]) =>
    `- \`${file}\`: ${ranges.slice(0, 6).map(([a, b]) => b === Infinity ? 'yeni dosya' : `satır ${a}-${b}`).join(', ')}`));
  return out.join('\n') + '\n';
}
