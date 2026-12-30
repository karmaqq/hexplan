import { lstatSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { extname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { parseSync } from 'vite';

const scripts = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const relevant = /\.(?:[cm]?[jt]s|[jt]sx|css|html?|json|toml|rs|blood|glsl|vert|frag|wgsl|ps1|sh|cmd|bat)$/i;
const excluded = /(?:^|\/)(?:node_modules|target|dist|coverage|\.git)(?:\/|$)|(?:^|\/)(?:package-lock\.json|Cargo\.lock)$/i;
const indexExtensions = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json'];
const sortText = new Intl.Collator('tr', { numeric: true });
const cache = new Map();

function scriptFacts(file, source) {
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

function sourceFacts(file, source) {
  if (scripts.test(file)) return scriptFacts(file, source);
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

function inspect(root, file) {
  const full = join(root, file);
  try {
    const stat = lstatSync(full);
    if (!stat.isFile()) return null;
    const previous = cache.get(full);
    if (previous?.mtime === stat.mtimeMs && previous.size === stat.size && previous.ctime === stat.ctimeMs) return previous;
    const source = readFileSync(full, 'utf8');
    let facts;
    try { facts = sourceFacts(file, source); }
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

export function dependencyTree(files, root = process.cwd()) {
  root = resolve(root);
  const known = new Map();
  for (const input of [...new Set(files)].sort(sortText.compare)) {
    if (!input || !relevant.test(input) || excluded.test(input)) continue;
    const file = input.replaceAll('\\', '/').replace(/^\.\//, '');
    const inside = relative(root, resolve(root, file));
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || known.has(file)) continue;
    const facts = inspect(root, file);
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
