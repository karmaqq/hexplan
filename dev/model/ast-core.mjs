import { parseSync } from 'vite';

const cache = new Map();
const CACHE_LIMIT = 48;
const SKIP_KEYS = new Set(['start', 'end', 'loc', 'typeAnnotation', 'typeParameters', 'returnType', 'typeArguments', 'decorators']);
const FN_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const BLOCK_SCOPE = new Set(['Program', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'BlockStatement', 'ForStatement', 'ForOfStatement', 'ForInStatement', 'CatchClause', 'StaticBlock']);

export function parseFile(file, code) {
  const hit = cache.get(file);
  if (hit && hit.code === code) {
    cache.delete(file);
    cache.set(file, hit);
    return hit;
  }
  const parsed = parseSync(file, code);
  const parents = new Map();
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) lineStarts.push(i + 1);

  const link = (node, parent) => {
    if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
    parents.set(node, parent);
    for (const [k, v] of Object.entries(node)) {
      if (SKIP_KEYS.has(k)) continue;
      if (Array.isArray(v)) v.forEach(c => link(c, node));
      else if (v && typeof v === 'object' && typeof v.type === 'string') link(v, node);
    }
  };
  link(parsed.program, null);

  const byStart = new Map();
  for (const [node] of parents) {
    if (typeof node.start !== 'number') continue;
    const list = byStart.get(node.start);
    if (list) list.push(node);
    else byStart.set(node.start, [node]);
  }
  const sortedStarts = [...byStart.keys()].sort((a, b) => a - b);
  const info = { file, code, program: parsed.program, comments: parsed.comments ?? [], errors: parsed.errors ?? [], parents, byStart, sortedStarts, bindings: [], lineStarts };
  collectBindings(info);
  cache.set(file, info);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return info;
}

export function ancestorsOf(info, node) {
  const out = [];
  let at = info.parents.get(node) ?? null;
  while (at) {
    out.push(at);
    at = info.parents.get(at) ?? null;
  }
  return out;
}

function enclosingScope(info, node, kind) {
  for (const at of ancestorsOf(info, node)) {
    if (kind === 'var' ? (FN_TYPES.has(at.type) || at.type === 'Program') : BLOCK_SCOPE.has(at.type)) return at;
  }
  return info.program;
}

function collectBindings(info) {
  const bindings = [];
  walkNodes(info.program, node => {
    if (node.type === 'FunctionDeclaration' && node.id) {
      bindings.push({ name: node.id.name, kind: 'fn', scope: enclosingScope(info, node, 'let'), fnNode: node, idNode: node.id });
    } else if (node.type === 'ClassDeclaration' && node.id) {
      bindings.push({ name: node.id.name, kind: 'class', scope: enclosingScope(info, node, 'let'), classNode: node, idNode: node.id });
    } else if (node.type === 'VariableDeclarator') {
      const parentDecl = info.parents.get(node);
      const forParent = info.parents.get(parentDecl);
      if (parentDecl?.type === 'VariableDeclaration' && (forParent?.type === 'ForOfStatement' || forParent?.type === 'ForInStatement') && forParent.left === parentDecl) {
        if (forParent.type === 'ForOfStatement') {
          for (const entry of patternBindings(node.id, [])) {
            bindings.push({ name: entry.name, kind: 'loopOf', scope: forParent, loopNode: forParent, patternPath: entry.path, idNode: entry.node });
          }
        }
        return;
      }
      const declKind = parentDecl?.kind ?? 'let';
      const varScope = enclosingScope(info, node, declKind === 'var' ? 'var' : 'let');
      for (const entry of patternBindings(node.id, [])) {
        const isCounter = declKind === 'let' && forParent?.type === 'ForStatement' && forParent.init === parentDecl;
        bindings.push({
          name: entry.name, kind: isCounter ? 'counter' : declKind, scope: isCounter ? forParent : varScope,
          node, value: node.init, patternPath: entry.path, idNode: entry.node, loopNode: isCounter ? forParent : undefined,
        });
      }
    } else if (FN_TYPES.has(node.type)) {
      node.params.forEach((param, index) => {
        const inner = param.type === 'AssignmentPattern' ? param.left : param;
        const defaultNode = param.type === 'AssignmentPattern' ? param.right : null;
        for (const entry of patternBindings(inner, [])) {
          bindings.push({ name: entry.name, kind: 'param', scope: node, fnNode: node, paramIndex: index, paramPath: entry.path, defaultNode, paramNode: param, idNode: entry.node });
        }
      });
    } else if (node.type === 'ImportDefaultSpecifier' || node.type === 'ImportSpecifier' || node.type === 'ImportNamespaceSpecifier') {
      const imported = node.type === 'ImportDefaultSpecifier' ? 'default' : node.type === 'ImportNamespaceSpecifier' ? '*' : node.imported?.name ?? node.imported?.value;
      const decl = ancestorsOf(info, node).find(a => a.type === 'ImportDeclaration');
      bindings.push({ name: node.local.name, kind: 'import', scope: info.program, imported, importSource: decl?.source?.value ?? '', idNode: node.local });
    }
  });
  info.bindings = bindings;
}

function patternBindings(pattern, basePath, out = []) {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') out.push({ name: pattern.name, path: basePath, node: pattern });
  else if (pattern.type === 'AssignmentPattern') patternBindings(pattern.left, basePath, out);
  else if (pattern.type === 'ArrayPattern') {
    pattern.elements.forEach((el, i) => { if (el) patternBindings(el, [...basePath, i], out); });
  } else if (pattern.type === 'ObjectPattern') {
    for (const prop of pattern.properties ?? []) {
      if (prop.type === 'Property' && !prop.computed) {
        const key = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
        patternBindings(prop.value, [...basePath, key], out);
      } else if (prop.type === 'RestElement') patternBindings(prop.argument, [...basePath, '...'], out);
    }
  }
  return out;
}

export function isFn(node) {
  return !!node && FN_TYPES.has(node.type);
}

export function fnNameOf(fn, info) {
  if (fn.id?.name) return fn.id.name;
  const p = info.parents.get(fn);
  if (p?.type === 'VariableDeclarator' && p.id?.type === 'Identifier') return p.id.name;
  if (p?.type === 'Property' && !p.computed) return p.key.name ?? String(p.key.value ?? '');
  if (p?.type === 'MethodDefinition' && !p.computed) return p.key.name ?? String(p.key.value ?? '');
  return '';
}

export function unwrap(node) {
  let n = node;
  while (n) {
    if (n.type === 'ParenthesizedExpression') n = n.expression;
    else if (n.type === 'TSAsExpression' || n.type === 'TSSatisfiesExpression' || n.type === 'TSTypeAssertion' || n.type === 'TSNonNullExpression') n = n.expression;
    else break;
  }
  return n;
}

export function lineColOf(lineStarts, pos) {
  let lo = 0, hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: pos - lineStarts[lo] + 1 };
}

export function walkNodes(node, visit) {
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
  visit(node);
  for (const [k, v] of Object.entries(node)) {
    if (SKIP_KEYS.has(k)) continue;
    if (Array.isArray(v)) v.forEach(c => walkNodes(c, visit));
    else if (v && typeof v === 'object' && typeof v.type === 'string') walkNodes(v, visit);
  }
}

export function nodeAtOffset(info, start, end = start) {
  let best = null;
  const starts = info.byStart.get(start);
  if (starts) {
    for (const node of starts) {
      if (node.end < end) continue;
      if (!best || (node.end - node.start) <= (best.end - best.start)) best = node;
    }
  }
  let lo = 0, hi = info.sortedStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (info.sortedStarts[mid] < start) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < info.sortedStarts.length && info.sortedStarts[i] <= end; i++) {
    for (const node of info.byStart.get(info.sortedStarts[i])) {
      if (node.end < end) continue;
      if (!best || (node.end - node.start) <= (best.end - best.start)) best = node;
    }
  }
  return best;
}

export function exactNode(info, start, end) {
  const list = info.byStart.get(start);
  return list ? list.find(n => n.end === end) ?? null : null;
}

export function findBinding(info, name, pos) {
  let best = null, bestWidth = Infinity, bestDecl = -1;
  for (const b of info.bindings) {
    if (b.name !== name || b.kind === 'var') continue;
    if (b.scope.start > pos || b.scope.end < pos) continue;
    const width = b.scope.end - b.scope.start;
    const decl = b.idNode?.start ?? 0;
    if (width < bestWidth || (width === bestWidth && decl >= bestDecl && (b.kind !== 'import' && best?.kind !== 'import' || b.kind === best?.kind))) {
      if (width === bestWidth && best && b.kind === 'import' && best.kind !== 'import') continue;
      best = b;
      bestWidth = width;
      bestDecl = decl;
    }
  }
  return best;
}

export function hasUnsafeExpr(node) {
  let unsafe = false;
  const check = n => {
    if (unsafe || !n || typeof n !== 'object' || typeof n.type !== 'string') return;
    if (n.type === 'AwaitExpression' || n.type === 'YieldExpression' || n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression' || n.type === 'FunctionDeclaration' || n.type === 'ClassExpression') {
      unsafe = true;
      return;
    }
    for (const [k, v] of Object.entries(n)) {
      if (SKIP_KEYS.has(k)) continue;
      if (Array.isArray(v)) v.forEach(check);
      else if (v && typeof v === 'object' && typeof v.type === 'string') check(v);
    }
  };
  check(node);
  return unsafe;
}

export function isPureRef(node) {
  const n = unwrap(node);
  if (!n) return false;
  if (n.type === 'Identifier') return true;
  if (n.type === 'Literal' && (typeof n.value === 'number' || typeof n.value === 'string' || typeof n.value === 'boolean')) return true;
  if (n.type === 'ThisExpression') return true;
  if (n.type === 'MemberExpression' && !n.computed && !n.optional && isPureRef(n.object) && n.property?.type === 'Identifier') return true;
  return false;
}

const BIN_OPS = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b,
  '**': (a, b) => a ** b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b,
};

export function evalConst(node, info, seen = new Set(), loopValues = null) {
  if (!node) return undefined;
  const n = unwrap(node);
  if (!n) return undefined;
  if (n.type === 'Literal' && typeof n.value === 'number') return n.value;
  if (n.type === 'UnaryExpression') {
    const v = evalConst(n.argument, info, seen, loopValues);
    if (v === undefined) return undefined;
    if (n.operator === '-') return -v;
    if (n.operator === '+') return +v;
    return undefined;
  }
  if (n.type === 'BinaryExpression' && BIN_OPS[n.operator]) {
    const a = evalConst(n.left, info, seen, loopValues);
    const b = evalConst(n.right, info, seen, loopValues);
    return a === undefined || b === undefined ? undefined : BIN_OPS[n.operator](a, b);
  }
  if (n.type === 'Identifier') {
    if (loopValues && n.name in loopValues) return loopValues[n.name];
    if (seen.has(n.name + '@' + n.start)) return undefined;
    const b = findBinding(info, n.name, n.start);
    if (!b || b.kind !== 'const' || !b.value || b.patternPath?.length) return undefined;
    seen.add(n.name + '@' + n.start);
    const out = evalConst(b.value, info, seen, loopValues);
    seen.delete(n.name + '@' + n.start);
    return out;
  }
  if (n.type === 'MemberExpression' && !n.computed && n.object?.type === 'Identifier' && n.property?.type === 'Identifier') {
    if (n.object.name === 'Math') {
      const m = Math[n.property.name];
      return typeof m === 'number' ? m : undefined;
    }
  }
  if (n.type === 'CallExpression' && n.callee?.type === 'MemberExpression' && n.callee.object?.type === 'Identifier' && n.callee.object.name === 'Math' && !n.callee.computed) {
    const fn = Math[n.callee.property.name];
    if (typeof fn !== 'function') return undefined;
    const args = n.arguments.map(a => evalConst(a, info, seen, loopValues));
    if (args.some(a => a === undefined)) return undefined;
    try { return fn(...args); } catch { return undefined; }
  }
  return undefined;
}
