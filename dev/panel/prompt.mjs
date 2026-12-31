import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { parseSync } from 'vite';

const categories = [
  'Menü ve ayarlar', 'Etkileşimler', 'Eşyalar ve envanter', 'Görevler ve öğretici',
  'Oyun içi bildirimler', 'Odalar ve cihazlar', 'Notlar ve kitaplar', 'Hikâye ve sinematikler',
  'Ölüm ve yeniden doğma', 'Açılış ve yükleme', 'Arayüz',
];

const [MENU, USE, ITEMS, LESSON, NOTICE, ROOM, NOTE, STORY, DEATH, LOAD, UI] = categories;
const visibleAttributes = new Set(['title', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'alt']);
const textProperties = new Set(['textContent', 'innerText', 'title', 'ariaLabel', 'ariaDescription', 'placeholder', 'alt']);
const name = node => node?.name ?? node?.value;
const member = node => node?.type === 'MemberExpression' ? name(node.property) : undefined;
const callName = node => member(node?.callee) ?? name(node?.callee);
const visible = text => /[\p{L}\p{N}]/u.test(text);
const quote = text => JSON.stringify(text);
const templateText = text => text.replace(/[\\`]/g, '\\$&').replaceAll('${', '\\${');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeHTML = text => text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (entity, key) => {
  if (!key.startsWith('#')) return entities[key.toLowerCase()];
  const code = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
});
const encodeHTML = text => text.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function dynamicValue(parts, renderText) {
  const expressions = parts.filter(part => part.expression).map(part => part.expression);
  if (!expressions.length || !parts.some(part => visible(part.text ?? ''))) return;
  const tokens = expressions.map((_, i) => expressions.length === 1 ? '[]' : '[' + (i + 1) + ']');
  let index = 0;
  const text = parts.map(part => part.expression ? tokens[index++] : part.text).join('').trim();
  return {
    text,
    render(value) {
      const fragments = value.split(/(\[\d*\])/);
      if (fragments.filter((_, i) => i % 2).join() !== tokens.join()) {
        throw new Error('Değer yerlerini aynı sırada ve birer kez kullan: ' + tokens.join(', '));
      }
      return renderText(fragments, expressions);
    },
  };
}

const templateParts = (fragments, expressions, encode = templateText) =>
  fragments.map((fragment, i) => i % 2 ? '${' + expressions[(i - 1) / 2] + '}' : encode(fragment)).join('');

function literalOffsets(raw) {
  const offsets = [0];
  for (const match of raw.matchAll(/\\(?:\r\n|u\{[a-f\d]+\}|u[a-f\d]{4}|x[a-f\d]{2}|[\s\S])|[\s\S]/gi)) {
    const piece = match[0];
    if (piece.length > 1 && /^\\[\r\n]/.test(piece)) {
      offsets[offsets.length - 1] += piece.length;
      continue;
    }
    if (piece.startsWith('\\u{') && parseInt(piece.slice(3), 16) > 0xffff) offsets.push(match.index);
    offsets.push(match.index + piece.length);
  }
  return offsets;
}

function htmlUnits(raw, start, category, add, encode = value => value, interpolations = new Map()) {
  const tags = /<!--[\s\S]*?-->|<![^>]*>|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/?[a-z][\w:-]*(?=[\s/>])(?:[^<>'"]|"[^"]*"|'[^']*')*>/gi;
  const textAt = (piece, offset, context) => {
    const lead = piece.length - piece.trimStart().length;
    const body = piece.trim();
    const at = offset + lead;
    const escape = value => encode(encodeHTML(value));
    if (body.includes('\0')) {
      const parts = [];
      let end = 0;
      for (const match of body.matchAll(/\0+/g)) {
        parts.push({ text: decodeHTML(body.slice(end, match.index)) });
        let start = match.index;
        end = start + match[0].length;
        while (start < end) {
          const interpolation = interpolations.get(at + start);
          if (!interpolation) return;
          parts.push({ expression: interpolation.expression });
          start += interpolation.length;
        }
      }
      parts.push({ text: decodeHTML(body.slice(end)) });
      const dynamic = dynamicValue(parts, (fragments, expressions) => templateParts(fragments, expressions, escape));
      if (dynamic) add(start + at, start + at + body.length, dynamic.text, category, context, dynamic.render, 'dynamic');
    } else {
      const text = decodeHTML(body);
      if (visible(text)) add(start + at, start + at + body.length, text, category, context, escape);
    }
  };
  let offset = 0;
  for (const tag of raw.matchAll(tags)) {
    textAt(raw.slice(offset, tag.index), offset, 'HTML metni');
    offset = tag.index + tag[0].length;
    if (/^<\w/.test(tag[0]) && !tag[1]) {
      for (const attr of tag[0].matchAll(/([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
        const key = attr[1].toLowerCase();
        if (!visibleAttributes.has(key)) continue;
        const value = attr[2] ?? attr[3] ?? attr[4];
        const relative = attr[0].length - value.length - (attr[4] === undefined ? 1 : 0);
        if (attr[4] === undefined) {
          textAt(value, tag.index + attr.index + relative, key);
        } else if (visible(decodeHTML(value)) && !value.includes('\0')) {
          const at = start + tag.index + attr.index + relative;
          add(at, at + value.length, decodeHTML(value), category, key, next => encode('"' + encodeHTML(next) + '"'));
        }
      }
    }
  }
  textAt(raw.slice(offset), offset, 'HTML metni');
}

function defaultNameUnits(source, add) {
  const current = JSON.parse(source).player?.name;
  if (typeof current !== 'string') return;
  const match = /"player"\s*:\s*\{[^{}]*?"name"\s*:\s*("(?:\\.|[^"\\])*")/.exec(source);
  if (match) add(match.index + match[0].length - match[1].length, match.index + match[0].length, current, MENU, 'Varsayılan karakter adı', quote);
}

const bloodFields = {
  ROOM_DEFS_JSON: { key: 'label', category: ROOM, context: 'Oda tabelası' },
  RULES_JSON: { key: 'manual', category: USE, context: 'Kapı koşulu' },
};
const bloodBlocks = new RegExp(`\\b(${Object.keys(bloodFields).join('|')}):\\s*str\\s*=\\s*"""([\\s\\S]*?)"""`, 'g');

function bloodUnits(source, add) {
  for (const block of source.matchAll(bloodBlocks)) {
    const { key, category, context } = bloodFields[block[1]];
    const offset = block.index + block[0].length - block[2].length - 3;
    JSON.parse(block[2]);
    const strings = /("(?:\\.|[^"\\])*")\s*:\s*("(?:\\.|[^"\\])*")|"(?:\\.|[^"\\])*"/g;
    for (const value of block[2].matchAll(strings)) {
      if (value[1] !== quote(key)) continue;
      const end = offset + value.index + value[0].length;
      add(end - value[2].length, end, JSON.parse(value[2]), category, context,
        next => quote(next).replaceAll('\\"', '\\u0022'), 'blood');
    }
  }
}

const calls = {
  showNotice: [NOTICE, 0], refuse: [NOTICE, 0], showNote: [NOTE, 1, 2], characterLine: [STORY, 0],
  fillText: [ROOM, 0], strokeText: [ROOM, 0], drawDoorPlate: [ROOM, 1, 2],
  drawScreen: [ROOM, 3], createTextNode: [null, 0],
};

const sourceGroups = {
  'Src/Story/': { page: STORY },
  'Src/Rooms/': { page: ROOM, calls: { note: [NOTE, 3] } },
};

const sourceRules = {
  'index.html': { read: (source, add) => htmlUnits(source, 0, LOAD, add) },
  'Src/Core/Defaults.json': { read: defaultNameUnits },
  'hex_core/data.blood': { read: bloodUnits },
  'Src/UI/UI.ts': {
    page: MENU,
    scopes: { ClassDeclaration: { PromptView: UI } },
    calls: { el: [MENU, 2], flash: [MENU, 0] },
    fields: {
      BODY_COLORS: { keys: ['label'] },
      ACCENT_COLORS: { keys: ['label'] },
      VISOR_COLORS: { keys: ['label'] },
      CHARACTER_ITEMS: { keys: ['label', 'section'] },
      SETTING_GROUPS: { keys: ['title', 'label', 'section'] },
      ACTION_NAMES: { keys: true },
    },
  },
  'Src/Core/App.ts': { page: LOAD, calls: { step: [LOAD, 0] } },
  'Src/Core/Rules.ts': { page: DEATH, fields: { DEATHS: { keys: true } } },
  'Src/Player/Inventory.ts': { fallbackPage: ITEMS, fields: { NAMES: { keys: true } } },
  'Src/Story/Scenes.ts': {
    calls: { key: [LESSON, 0], echo: [LESSON, 1, 2] },
    fields: { LESSONS: { keys: ['title', 'text'], page: LESSON } },
  },
  'Src/Rooms/RoomModels.ts': { calls: { draw: [ROOM, 0] } },
  'Src/Rooms/RoomsFoundation.ts': { assignments: { field: ['value'] } },
  'Src/Rooms/RoomsHazards.ts': {
    scopes: { VariableDeclarator: { pages: NOTE, room11: NOTE } },
    calls: { draw: [ROOM, 0] },
    fields: { pages: { keys: ['title', 'line', 'ink', 'mark'] }, CORES: { keys: ['title'] } },
  },
  'Src/Rooms/RoomGeometry.ts': { fields: { CORES: { keys: ['name'] } } },
  'Src/Rooms/RoomsFinale.ts': { calls: { mirror: [ROOM, 5] } },
};

const listed = (table, key) => Object.hasOwn(table ?? {}, key) ? table[key] : undefined;
const rulesByFileName = Object.fromEntries(Object.entries(sourceRules)
  .filter(([path]) => path.includes('/'))
  .map(([path, rules]) => [path.split('/').at(-1), rules]));

function extractUnits(path, source) {
  const result = new Map();
  const add = (start, end, text, category, context, render, format) => {
    if (!visible(text)) return;
    const previous = result.get(start);
    if (!previous || end > previous.end) result.set(start, { start, end, text, category, context, render, format });
  };
  const rules = listed(sourceRules, path) ?? {};
  if (rules.read) rules.read(source, add);
  else scanTypeScript(path, source, add, rules);
  let end = -1;
  return [...result.values()].sort((a, b) => a.start - b.start).filter(unit => {
    if (unit.start < end) return false;
    end = unit.end;
    return true;
  });
}

function scanTypeScript(path, source, add, rules) {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(path + ' çözümlenemedi: ' + errors[0].message);
  const nodes = [];
  const scopes = new Map();
  const group = Object.entries(sourceGroups).find(([prefix]) => path.startsWith(prefix))?.[1];
  const fileRules = listed(rulesByFileName, path.split('/').at(-1)) ?? {};
  function walk(node, parent, scope, inCatch, page) {
    if (!node?.type) return;
    inCatch ||= node.type === 'CatchClause';
    page = listed(listed(fileRules.scopes, node.type), name(node.id)) ?? page;
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      scope.bindings.set(node.id.name, parent.kind === 'const' ? node.init : null);
    }
    if (node.type === 'BlockStatement' || /Function(?:Declaration|Expression)$|ArrowFunctionExpression/.test(node.type)) {
      scope = { parent: scope, bindings: new Map() };
      for (const param of node.params ?? []) if (param.type === 'Identifier') scope.bindings.set(param.name, null);
    }
    scopes.set(node, scope);
    nodes.push({ node, inCatch, page });
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(value => walk(value, node, scope, inCatch, page));
      else walk(child, node, scope, inCatch, page);
    }
  }
  walk(program, null, { bindings: new Map() }, false, fileRules.page ?? group?.page ?? fileRules.fallbackPage ?? UI);

  function binding(node) {
    for (let scope = scopes.get(node); scope; scope = scope.parent) {
      if (scope.bindings.has(node.name)) return scope.bindings.get(node.name);
    }
  }

  function isText(node) {
    return node?.type === 'TemplateLiteral' || (node?.type === 'Literal' && typeof node.value === 'string')
      || (node?.type === 'BinaryExpression' && node.operator === '+' && (isText(node.left) || isText(node.right)));
  }

  function concatParts(node) {
    if (node.type === 'Literal' && typeof node.value === 'string') return [{ text: node.value }];
    if (node.type === 'TemplateLiteral') return node.quasis.flatMap((quasi, i) => [
      { text: quasi.value.cooked }, ...(node.expressions[i] ? [{ expression: node.expressions[i] }] : []),
    ]);
    if (node.type === 'BinaryExpression' && node.operator === '+' && isText(node)) return [...concatParts(node.left), ...concatParts(node.right)];
    return [{ expression: node }];
  }

  function dynamic(start, end, parts, category, context, dom) {
    const values = parts.map(part => part.expression
      ? { expression: source.slice(part.expression.start, part.expression.end) } : part);
    const dynamic = dynamicValue(values, (fragments, expressions) => {
      if (dom) return fragments.map((fragment, i) => i % 2 ? expressions[(i - 1) / 2] : quote(fragment)).join(', ');
      return '`' + templateParts(fragments, expressions) + '`';
    });
    if (dynamic) add(start, end, dynamic.text, category, context, dynamic.render, 'dynamic');
  }

  function emit(node, category, context, html = false, seen = new Set()) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    const next = child => emit(child, category, context, html, seen);
    if (node.type === 'Literal' && typeof node.value === 'string') {
      if (html) {
        const start = node.start + 1;
        const offsets = literalOffsets(source.slice(start, node.end - 1));
        const encode = value => {
          const escaped = quote(value).slice(1, -1);
          return source[node.start] === "'" ? escaped.replaceAll("'", "\\'") : escaped;
        };
        htmlUnits(node.value, 0, category, (from, to, ...unit) => {
          if (offsets[from] < offsets[to]) add(start + offsets[from], start + offsets[to], ...unit);
        }, encode);
      } else {
        const text = node.value.trim();
        const leading = node.value.slice(0, node.value.length - node.value.trimStart().length);
        const trailing = node.value.slice(node.value.trimEnd().length);
        add(node.start, node.end, text, category, context, value => quote(leading + value + trailing));
      }
    } else if (node.type === 'TemplateLiteral') {
      if (html) {
        const interpolations = new Map();
        const raw = node.quasis.map((quasi, i) => {
          const piece = quasi.value.raw;
          const expression = node.expressions[i];
          if (!expression) return piece;
          const from = quasi.start + 1 + piece.length;
          const length = node.quasis[i + 1].start + 1 - from;
          interpolations.set(from - node.start - 1, { expression: source.slice(expression.start, expression.end), length });
          return piece + '\0'.repeat(length);
        }).join('');
        htmlUnits(raw, node.start + 1, category, add, templateText, interpolations);
      } else if (node.expressions.length) dynamic(node.start, node.end, concatParts(node), category, context);
      else {
        const value = node.quasis[0].value.cooked;
        const text = value.trim();
        if (visible(text)) add(node.start, node.end, text, category, context, next => quote(value.replace(text, () => next)));
      }
    } else if (node.type === 'Identifier') next(binding(node));
    else if (node.type === 'ConditionalExpression') {
      next(node.consequent);
      next(node.alternate);
    } else if (node.type === 'LogicalExpression') {
      if (node.operator !== '&&') next(node.left);
      next(node.right);
    } else if (node.type === 'BinaryExpression' && node.operator === '+' && !html) {
      const parts = concatParts(node);
      if (parts.some(part => part.expression)) dynamic(node.start, node.end, parts, category, context);
      else add(node.start, node.end, parts.map(part => part.text).join('').trim(), category, context, quote);
    } else if (node.type === 'ArrayExpression') node.elements.forEach(next);
    else if (node.type === 'MemberExpression' && node.computed && typeof node.property.value === 'number') {
      const array = node.object.type === 'Identifier' ? binding(node.object) : node.object;
      if (array?.type === 'ArrayExpression') next(array.elements[node.property.value]);
    } else if (node.type === 'CallExpression' && callName(node) === 'join') {
      const receiver = node.callee.object;
      const slice = receiver.type === 'CallExpression' && callName(receiver) === 'slice' ? receiver : null;
      const origin = slice ? slice.callee.object : receiver;
      const array = origin.type === 'Identifier' ? binding(origin) : origin;
      if (array?.type === 'ArrayExpression') array.elements.slice(slice?.arguments[0]?.value, slice?.arguments[1]?.value).forEach(next);
    } else if (['ParenthesizedExpression', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(node.type)) next(node.expression);
  }

  function fields(node, allowed, category, context) {
    if (node?.type === 'ArrayExpression') node.elements.forEach(item => fields(item, allowed, category, context));
    if (node?.type !== 'ObjectExpression') return;
    for (const property of node.properties) {
      if (property.type !== 'Property') continue;
      if (allowed === true || allowed.includes(name(property.key))) emit(property.value, category, context);
      else if (['items', 'options'].includes(name(property.key))) fields(property.value, allowed, category, context);
    }
  }

  for (const { node, inCatch, page } of nodes) {
    if (inCatch && (page === LOAD || page === MENU)) continue;
    if (node.type === 'VariableDeclarator') {
      const id = name(node.id);
      const fieldRule = listed(rules.fields, id);
      if (fieldRule) fields(node.init, fieldRule.keys, fieldRule.page ?? page, id);
    } else if (node.type === 'ObjectExpression') {
      const keys = new Set(node.properties.map(property => name(property.key)));
      if (keys.has('title') && ['at', 'run', 'ready', 'labelOnly'].some(key => keys.has(key))) fields(node, ['title'], USE, 'Etkileşim başlığı');
      if (keys.has('label') && keys.has('met')) fields(node, ['label'], USE, 'Etkileşim koşulu');
    } else if (node.type === 'AssignmentExpression' && ['=', '+='].includes(node.operator)) {
      const key = member(node.left);
      const assignments = listed(fileRules.assignments, name(node.left.object));
      if (textProperties.has(key) || assignments?.includes(key)) emit(node.right, page, key);
      if (key === 'innerHTML' || key === 'outerHTML') emit(node.right, page, key, true);
    } else if (node.type === 'CallExpression') {
      const callee = callName(node);
      const args = node.arguments;
      const rule = listed(rules.calls, callee) ?? listed(group?.calls, callee) ?? listed(calls, callee);
      if (rule) for (const i of rule.slice(1)) emit(args[i], rule[0] ?? page, callee);
      if (callee === 'setAttribute' && visibleAttributes.has(args[0]?.value)) emit(args[1], page, args[0].value);
      if (callee === 'insertAdjacentHTML') emit(args[1], page, callee, true);
      if (callee === 'noteStand') fields(args[4], ['title', 'text', 'mark'], NOTE, callee);
      if (['append', 'prepend', 'replaceChildren', 'after', 'before'].includes(callee)) {
        if (args.length > 2 && args.every(arg => arg.type !== 'SpreadElement') &&
            args[0].type === 'Literal' && args.at(-1).type === 'Literal' && args.some(arg => !isText(arg))) {
          dynamic(args[0].start, args.at(-1).end, args.flatMap(concatParts), page, callee, true);
        } else args.forEach(arg => emit(arg, page, callee));
      }
    }
  }
}

const collator = new Intl.Collator('tr', { numeric: true });
const cache = new Map();
const digest = text => createHash('sha1').update(text).digest('hex');
const keyOf = (category, text) => digest(category + '\0' + text).slice(0, 12);
const optional = path => existsSync(path) ? readFileSync(path, 'utf8') : '';
const markdownPath = root => join(root, 'dev', 'panel', 'prompt.md');
const localePath = root => join(root, 'localization', 'tr.json');

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) return sourceFiles(path);
    return entry.isFile() && /\.tsx?$/.test(entry.name) && !/\.(local|d|test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function readCatalog(root, pending = new Map()) {
  const paths = Object.keys(sourceRules).filter(file => sourceRules[file].read)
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
  const document = markdownPath(root);
  if (optional(document) !== markdown) {
    mkdirSync(dirname(document), { recursive: true });
    writeFileSync(document, markdown);
  }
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
