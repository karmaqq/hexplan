import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fold, terms, roomNumbers, same, words } from './zip.mjs';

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

export function matchSymbols(query, dict) {
  const wanted = terms(query);
  const rooms = roomNumbers(query).map(room => new RegExp('room0*' + room + '(?!\\d)', 'i'));
  return dict.symbols.map(item => {
    const names = [...words(item.name.replace(/(\d)([A-Z])/g, '$1 $2')), fold(bare(item.name))];
    const score = (rooms.some(room => room.test(item.name)) ? 10 : 0) + wanted.filter(term => names.some(name => same(name, term))).length;
    return { item, score };
  }).filter(entry => entry.score).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id)).map(entry => entry.item);
}

export function symbolDetail(id, dict) {
  const item = dict.byId.get(id);
  if (!item) throw new Error('Sembol bulunamadı. Listeyi yenile.');
  const brief = (other, at) => ({ id: other.id, name: other.name, kind: other.kind, file: other.file, ...at });
  const end = Math.min(item.end, item.line + 59);
  return {
    ...brief(item, { line: item.line }),
    end: item.end,
    code: dict.lines.get(item.file).slice(item.line - 1, end).join('\n'),
    uses: dict.links.get(id).slice(0, 20).map(other => brief(other, { line: other.line, type: TYPES.has(other.kind) })),
    refs: dict.refs.get(id).slice(0, 20).map(other => brief(other, dict.lineOf(other, bare(item.name)))),
  };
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
  const inside = new Set(picked.map(item => item.file));
  const matched = query ? matchSymbols(query, dict).slice(0, 30) : [];
  const changes = changedLines(root);
  const spot = item => `\`${item.file}:${item.line}-${item.end}\``;
  const out = ['# Zip tarifi', '',
    'Bu dosya arşivin **başlangıç noktasıdır**; seçime göre otomatik üretilir, repoda tutulmaz. Proje kuralları için `AGENTS.md` dosyasına da bak.', '',
    'Okuma sırası: istek → hedef semboller → gerektikçe zincir. Dosyaları baştan sona okuma, verilen satır aralıklarını aç. Bağlantılar ada göre çıkarılır; değiştirmeden önce kodda doğrula.', '',
    '## İstek', '', query || 'Belirli bir istek yazılmadı; genel proje paketi.'];
  if (matched.length) {
    out.push('', '## Hedef semboller');
    for (const item of matched) {
      out.push('', `### ${item.name} (${item.kind}) ${spot(item)}`, `- Bildirim: \`${dict.lines.get(item.file)[item.line - 1].trim().slice(0, 140)}\``);
      for (const other of dict.links.get(item.id).slice(0, 8)) out.push(`- Kullanır: ${other.name} → ${spot(other)}`);
      for (const other of dict.refs.get(item.id).slice(0, 8)) {
        const at = dict.lineOf(other, bare(item.name));
        out.push(`- Çağıran/başvuran: ${other.name} → \`${other.file}:${at.line}\` \`${at.text}\``);
      }
    }
  } else if (query) out.push('', 'İstekle doğrudan eşleşen sembol bulunamadı; aşağıdaki dosya listesinden ilerle.');
  out.push('', '## Dosyalar', '', '| Dosya | Satır | Neden burada |', '|---|---:|---|');
  for (const { file, data } of picked) out.push(`| \`${file}\` | ${data.toString('utf8').split('\n').length} | ${(hits?.get(file)?.reason ?? (query ? 'Elle seçildi' : 'Seçim')).replaceAll('|', '/')} |`);
  const edges = (graph?.edges ?? []).filter(edge => inside.has(edge.from));
  const chain = edges.filter(edge => inside.has(edge.to));
  if (chain.length) out.push('', '## Bağımlılık zinciri', '', ...[...inside].flatMap(file => {
    const to = chain.filter(edge => edge.from === file).map(edge => path.posix.basename(edge.to));
    return to.length ? [`- \`${file}\` → ${to.join(', ')}`] : [];
  }));
  const missing = [...new Set(edges.filter(edge => !inside.has(edge.to)).map(edge => edge.to))].sort();
  if (missing.length) out.push('', '## Zip dışında kalan bağımlılıklar', '', 'Gerekirse kullanıcıdan iste.', '', ...missing.map(file => `- \`${file}\``));
  const fresh = dict.symbols.filter(item => changes.get(item.file)?.some(([a, b]) => a <= item.end && b >= item.line));
  const changed = [...changes].filter(([file]) => inside.has(file));
  if (changed.length) out.push('', '## Son committen beri değişenler', '', ...changed.map(([file, ranges]) => {
    const names = fresh.filter(item => item.file === file).slice(0, 12).map(item => item.name);
    return `- \`${file}\` satır ${ranges.slice(0, 8).map(([a, b]) => b === Infinity ? 'tümü (yeni)' : `${a}-${b}`).join(', ')}${names.length ? ': ' + names.join(', ') : ''}`;
  }));
  const index = picked.map(({ file }) => ({ file, list: dict.symbols.filter(item => item.file === file && item.kind !== 'sabit' && item.kind !== 'metot') })).filter(entry => entry.list.length);
  if (query && index.length) out.push('', '## Sembol sözlüğü (ad:satır)', '', ...index.map(({ file, list }) => `- \`${file}\`: ${list.map(item => `${item.name}:${item.line}`).join(', ')}`));
  return out.join('\n') + '\n';
}
