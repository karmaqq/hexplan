import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  ancestorsOf, evalConst, exactNode, findBinding, fnNameOf, isFn, lineColOf, nodeAtOffset, parseFile, unwrap, walkNodes,
} from './ast-core.mjs';

const LOOP_TYPES = new Set(['ForStatement', 'ForOfStatement', 'ForInStatement', 'WhileStatement', 'DoWhileStatement']);
const fnCache = new WeakMap();
const chainCache = new Map();

export function toRel(file) {
  return String(file).replaceAll('\\', '/').replace(/^.*?\/(?=Src\/)/, '').replace(/^\/+/, '');
}

export function formatNumber(v) {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 100000) / 100000;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

export function formatRadian(v) {
  const pi = Math.PI;
  const steps = [[1, 'Math.PI'], [1 / 2, 'Math.PI / 2'], [1 / 3, 'Math.PI / 3'], [1 / 4, 'Math.PI / 4'], [1 / 6, 'Math.PI / 6'], [1 / 12, 'Math.PI / 12'],
    [3 / 4, 'Math.PI * 3 / 4'], [2 / 3, 'Math.PI * 2 / 3'], [3 / 2, 'Math.PI * 3 / 2'], [2, 'Math.PI * 2'], [3, 'Math.PI * 3'], [1 / 8, 'Math.PI / 8'], [3 / 8, 'Math.PI * 3 / 8']];
  if (Math.abs(v) < 1e-7) return '0';
  for (const [factor, text] of steps) {
    if (Math.abs(Math.abs(v) - pi * factor) < 1e-4) return (v < 0 ? '-' : '') + text;
  }
  return formatNumber(v);
}

export function formatValue(value, kind = 'number', quote = "'") {
  if (kind === 'string') {
    const q = quote === '"' ? '"' : "'";
    return q + String(value).replaceAll('\\', '\\\\').replaceAll(q, '\\' + q).replaceAll('\n', '\\n') + q;
  }
  if (kind === 'color') {
    const s = String(value).trim();
    if (s.startsWith('#')) return formatValue(s, 'string', quote);
    if (/^0x[0-9a-f]+$/i.test(s)) return '0x' + s.slice(2).toLowerCase();
    if (/^\d+$/.test(s)) return '0x' + Number(s).toString(16).padStart(6, '0');
    return formatValue(s, 'string', quote);
  }
  if (kind === 'radian') return formatRadian(Number(value));
  return formatNumber(Number(value));
}

function memo(info, key, compute) {
  let m = fnCache.get(info);
  if (!m) { m = new Map(); fnCache.set(info, m); }
  if (m.has(key)) return m.get(key);
  const out = compute();
  m.set(key, out);
  return out;
}

export function resolveModulePath(fromRel, spec, rootDir = process.cwd()) {
  if (!spec || !spec.startsWith('.')) return null;
  const base = resolve(rootDir, dirname(fromRel), spec);
  const candidates = [base + '.ts', base + '/index.ts', base];
  for (const c of candidates) {
    if (c.endsWith('.ts') && existsSync(c)) return toRel(c);
  }
  return null;
}

function findClassMethod(info, node, propName) {
  for (const at of ancestorsOf(info, node)) {
    if (at.type === 'ClassBody') {
      for (const member of at.body) {
        const name = member.computed ? '' : member.key?.name ?? String(member.key?.value ?? '');
        if (name === propName) {
          if (member.type === 'MethodDefinition' && member.value) return member.value;
          if (member.type === 'PropertyDefinition' && isFn(member.value)) return member.value;
        }
      }
      return null;
    }
  }
  return null;
}

function objectPropFn(info, objName, propName, pos, getSource, depth = 0) {
  if (depth > 8) return null;
  const b = findBinding(info, objName, pos);
  if (!b) return null;
  const pickFromObjExpr = (exprInfo, objExpr) => {
    if (objExpr?.type !== 'ObjectExpression') return null;
    for (const prop of objExpr.properties) {
      if (prop.type !== 'Property' || prop.computed) continue;
      const key = prop.key.name ?? String(prop.key.value ?? '');
      if (key !== propName) continue;
      const val = unwrap(prop.value);
      if (isFn(val)) return { fnFile: exprInfo.file, fnStart: val.start, fnNode: val };
      if (val?.type === 'Identifier') {
        const pb = findBinding(exprInfo, val.name, val.start);
        const init = pb && (pb.kind === 'const' || pb.kind === 'param') ? (pb.value ?? pb.defaultNode) : pb?.fnNode;
        if (isFn(init)) return { fnFile: exprInfo.file, fnStart: init.start, fnNode: init };
        if (pb?.kind === 'fn' && pb.fnNode) return { fnFile: exprInfo.file, fnStart: pb.fnNode.start, fnNode: pb.fnNode };
      }
    }
    return null;
  };
  if (b.kind === 'const' && b.value) {
    const v = unwrap(b.value);
    if (v?.type === 'ObjectExpression') return pickFromObjExpr(info, v);
    if (v?.type === 'CallExpression') {
      const callee = calleeFnIn(info, v, getSource, depth + 1);
      if (callee) return fnReturnObjectFn(callee.fnFile, callee.fnStart, propName, getSource, depth + 1);
    }
  }
  return null;
}

function ownReturns(fn) {
  const out = [];
  const visit = n => {
    if (!n || typeof n !== 'object' || typeof n.type !== 'string') return;
    if (n !== fn && isFn(n)) return;
    if (n.type === 'ReturnStatement' && n.argument) out.push(n.argument);
    for (const [k, v] of Object.entries(n)) {
      if (['start', 'end', 'loc', 'typeAnnotation', 'typeParameters', 'returnType', 'typeArguments', 'decorators'].includes(k)) continue;
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === 'object' && typeof v.type === 'string') visit(v);
    }
  };
  visit(fn.body);
  return out;
}

function propExprOf(objExpr, key) {
  for (const prop of objExpr.properties ?? []) {
    if (prop.type !== 'Property' || prop.computed) continue;
    const k = prop.key.name ?? String(prop.key.value ?? '');
    if (k === key) return unwrap(prop.value);
  }
  return null;
}

function resolveExprToObject(info, expr, getSource, depth) {
  const v = unwrap(expr);
  if (!v || depth > 8) return null;
  if (v.type === 'ObjectExpression') return { info, obj: v };
  if (v.type === 'Identifier') {
    const b = findBinding(info, v.name, v.start);
    if (b?.kind === 'const' && b.value && b.value !== expr) return resolveExprToObject(info, b.value, getSource, depth + 1);
    if (b?.kind === 'import' && b.importSource) {
      const targetRel = resolveModulePath(info.file, b.importSource);
      if (targetRel) {
        const code = getSource(targetRel);
        if (code != null) {
          const ti = parseFile(targetRel, code);
          for (const stmt of ti.program.body) {
            if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration?.type === 'VariableDeclaration') {
              for (const d of stmt.declaration.declarations) {
                if (d.id?.type === 'Identifier' && d.id.name === b.imported && d.init) return resolveExprToObject(ti, d.init, getSource, depth + 1);
              }
            }
          }
        }
      }
    }
    return null;
  }
  if (v.type === 'CallExpression') {
    const callee = calleeFnIn(info, v, getSource, depth + 1);
    if (!callee || callee.fnStart < 0) return null;
    const code = getSource(callee.fnFile);
    if (code == null) return null;
    const fi = callee.fnFile === info.file ? info : parseFile(callee.fnFile, code);
    const fn = findFnAtStart(fi, callee.fnStart);
    if (!isFn(fn)) return null;
    const rets = ownReturns(fn);
    if (rets.length) return resolveExprToObject(fi, rets[0], getSource, depth + 1);
    if (fn.body && fn.body.type !== 'BlockStatement') return resolveExprToObject(fi, fn.body, getSource, depth + 1);
    return null;
  }
  return null;
}

function fnReturnObjectFn(fnFile, fnStart, pathOrName, getSource, depth) {
  const path = Array.isArray(pathOrName) ? pathOrName : [pathOrName];
  const code = getSource(fnFile);
  if (code == null) return null;
  const info = parseFile(fnFile, code);
  const fn = findFnAtStart(info, fnStart);
  if (!isFn(fn)) return null;
  const retExprs = ownReturns(fn);
  if (!retExprs.length && fn.body && fn.body.type !== 'BlockStatement') retExprs.push(fn.body);
  for (const retExpr of retExprs) {
    const rObj = resolveExprToObject(info, retExpr, getSource, depth + 1);
    if (!rObj) continue;
    let curInfo = rObj.info, curObj = rObj.obj, resolved = null;
    for (let i = 0; i < path.length; i++) {
      const expr = propExprOf(curObj, path[i]);
      if (!expr) { resolved = null; break; }
      if (i === path.length - 1) {
        if (isFn(expr)) { resolved = { fnFile: curInfo.file, fnStart: expr.start, fnNode: expr }; break; }
        if (expr.type === 'Identifier') {
          const pb = findBinding(curInfo, expr.name, expr.start);
          if (pb?.kind === 'const' && isFn(unwrap(pb.value))) { resolved = { fnFile: curInfo.file, fnStart: unwrap(pb.value).start, fnNode: unwrap(pb.value) }; break; }
          if (pb?.kind === 'fn' && pb.fnNode) { resolved = { fnFile: curInfo.file, fnStart: pb.fnNode.start, fnNode: pb.fnNode }; break; }
          if (pb?.kind === 'const' && pb.patternPath?.length) {
            const target = traceDestructuredFn(curInfo, pb, getSource, depth + 1);
            if (target) { resolved = target; break; }
          }
        }
        resolved = null;
      } else {
        const nextObj = resolveExprToObject(curInfo, expr, getSource, depth + 1);
        if (!nextObj) { resolved = null; break; }
        curInfo = nextObj.info;
        curObj = nextObj.obj;
      }
    }
    if (resolved) return resolved;
  }
  return null;
}

function traceDestructuredFn(info, b, getSource, depth) {
  if (depth > 8 || !b.value) return null;
  const init = unwrap(b.value);
  if (init?.type !== 'CallExpression') return null;
  const callee = calleeFnIn(info, init, getSource, depth + 1);
  if (!callee || callee.fnStart < 0) return null;
  return fnReturnObjectFn(callee.fnFile, callee.fnStart, b.patternPath, getSource, depth + 1);
}

function findFnAtStart(info, start) {
  const list = info.byStart.get(start) ?? [];
  return list.find(n => isFn(n)) ?? null;
}

export function calleeFnIn(info, callNode, getSource, depth = 0) {
  if (!callNode || callNode.type !== 'CallExpression' || depth > 8) return null;
  return memo(info, `callee:${callNode.start}:${callNode.end}:${depth}`, () => {
    const callee = callNode.callee;
    if (callee?.type === 'Identifier') {
      const b = findBinding(info, callee.name, callee.start);
      if (!b) return { name: callee.name, fnFile: info.file, fnStart: -1 };
      if (b.patternPath?.length && b.value) {
        const target = traceDestructuredFn(info, b, getSource, depth + 1);
        if (target) return { name: callee.name, fnFile: target.fnFile, fnStart: target.fnStart, fnNode: target.fnNode };
      }
      if (b.kind === 'fn' && b.fnNode) return { name: callee.name, fnFile: info.file, fnStart: b.fnNode.start };
      if (b.kind === 'const' && isFn(unwrap(b.value))) return { name: callee.name, fnFile: info.file, fnStart: unwrap(b.value).start };
      if (b.kind === 'import' && b.importSource) {
        const targetRel = resolveModulePath(info.file, b.importSource);
        if (targetRel) {
          const code = getSource(targetRel);
          if (code != null) {
            const ti = parseFile(targetRel, code);
            const exported = findExportedFn(ti, b.imported, getSource, depth + 1);
            if (exported) return { name: b.imported || callee.name, fnFile: targetRel, fnStart: exported.start, fnNode: exported };
          }
        }
      }
      return { name: callee.name, fnFile: info.file, fnStart: -1 };
    }
    if (callee?.type === 'MemberExpression' && !callee.computed && !callee.optional && callee.property?.type === 'Identifier') {
      const prop = callee.property.name;
      if (callee.object.type === 'ThisExpression') {
        const m = findClassMethod(info, callNode, prop);
        return m ? { name: prop, fnFile: info.file, fnStart: m.start } : { name: prop, fnFile: info.file, fnStart: -1 };
      }
      if (callee.object.type === 'Identifier') {
        const obj = callee.object.name;
        return objectPropFn(info, obj, prop, callNode.start, getSource, depth + 1) ?? { name: prop, fnFile: info.file, fnStart: -1 };
      }
      if (callee.object.type === 'CallExpression') {
        const inner = calleeFnIn(info, callee.object, getSource, depth + 1);
        if (inner && inner.fnStart >= 0) {
          const hit = fnReturnObjectFn(inner.fnFile, inner.fnStart, prop, getSource, depth + 1);
          if (hit) return { name: prop, fnFile: hit.fnFile, fnStart: hit.fnStart };
        }
        return { name: prop, fnFile: info.file, fnStart: -1 };
      }
    }
    return null;
  });
}

function findExportedFn(ti, name, getSource, depth) {
  for (const stmt of ti.program.body) {
    if (stmt.type === 'ExportNamedDeclaration') {
      if (stmt.declaration) {
        if (stmt.declaration.type === 'FunctionDeclaration' && stmt.declaration.id?.name === name) return stmt.declaration;
        if (stmt.declaration.type === 'VariableDeclaration') {
          for (const d of stmt.declaration.declarations) if (d.id?.type === 'Identifier' && d.id.name === name && isFn(unwrap(d.init))) return unwrap(d.init);
        }
      }
      for (const spec of stmt.specifiers ?? []) {
        const exported = spec.exported?.name ?? spec.exported?.value;
        if (exported !== name) continue;
        if (spec.local?.name) {
          const b = findBinding(ti, spec.local.name, spec.local.start);
          if (b?.kind === 'fn') return b.fnNode;
          if (b?.kind === 'const' && isFn(unwrap(b.value))) return unwrap(b.value);
          if (b?.kind === 'import' && b.importSource && stmt.source) {
            const targetRel = resolveModulePath(ti.file, stmt.source.value);
            if (targetRel) {
              const code = getSource(targetRel);
              if (code != null) return findExportedFn(parseFile(targetRel, code), b.imported, getSource, depth + 1);
            }
          }
        }
      }
    } else if (stmt.type === 'ExportDefaultDeclaration' && name === 'default') {
      if (isFn(stmt.declaration)) return stmt.declaration;
    }
  }
  return null;
}

function isRepeatedNode(info, node) {
  let child = node;
  for (const at of ancestorsOf(info, child)) {
    if (LOOP_TYPES.has(at.type)) {
      if (at.body && node.start >= at.body.start && node.end <= at.body.end) return true;
      if (at.type === 'ForStatement' && ((at.update && node.start >= at.update.start && node.end <= at.update.end) || (at.init && node.start >= at.init.start && node.end <= at.init.end && at.init.type !== 'VariableDeclaration'))) return true;
    }
    if (isFn(at) && at !== node) {
      const p = info.parents.get(at);
      if (p?.type === 'CallExpression' && p.callee?.type === 'MemberExpression' && !p.callee.computed) {
        const m = p.callee.property?.name;
        if (m === 'forEach' || m === 'map' || m === 'filter' || m === 'flatMap') return true;
      }
    }
    child = at;
  }
  return false;
}

function expandCallArgExprs(callNode) {
  const out = [];
  for (const arg of callNode.arguments) {
    if (arg.type === 'SpreadElement') {
      const inner = unwrap(arg.argument);
      if (inner?.type === 'ArrayExpression') {
        for (const el of inner.elements) out.push(el ? { expr: el, spread: true } : { opaque: true });
      } else out.push({ opaque: true });
    } else out.push({ expr: arg });
  }
  return out;
}

function propValueExpr(objNode, key) {
  for (const prop of objNode.properties ?? []) {
    if (prop.type !== 'Property' || prop.computed) continue;
    const k = prop.key.name ?? String(prop.key.value ?? '');
    if (k === key) return unwrap(prop.value);
  }
  return null;
}

function propOfTarget(res, key) {
  if (!res) return null;
  if (res.kind === 'object' && res.props?.[key]) return res.props[key];
  if (typeof key === 'number' && res.kind === 'array' && res.items?.[key]) return res.items[key];
  return null;
}

function spanOf(file, node) {
  return { f: file, s: node.start, e: node.end };
}

function sliceOf(file, s, e, getSource) {
  return (getSource(file) ?? '').slice(s, e);
}

export function resolveChain(chain, getSource) {
  const clean = (Array.isArray(chain) ? chain : []).slice(0, 24).map(f => ({ f: toRel(f?.d?.f ?? f?.f ?? ''), s: f?.d?.s ?? f?.s, e: f?.d?.e ?? f?.e, name: f?.d?.name ?? f?.name }));
  if (!clean.length) return [];
  const stamp = clean.map(d => {
    const c = getSource(d.f) ?? '';
    let h = 2166136261;
    for (let i = 0; i < c.length; i += 7) h = Math.imul(h ^ c.charCodeAt(i), 16777619);
    return `${c.length}:${h >>> 0}`;
  }).join('|');
  const key = JSON.stringify(clean) + '#' + stamp;
  if (chainCache.has(key)) return chainCache.get(key);
  const resolved = clean.map(d => {
    const code = getSource(d.f);
    if (code == null || typeof d.s !== 'number' || typeof d.e !== 'number') return { d, fnFile: '', fnStart: -1 };
    const info = parseFile(d.f, code);
    let call = exactNode(info, d.s, d.e);
    if (!call || call.type !== 'CallExpression') call = nodeAtOffset(info, d.s + 1, d.s + 1);
    if (call?.type !== 'CallExpression') return { d, fnFile: '', fnStart: -1 };
    const fn = calleeFnIn(info, call, getSource);
    const callFile = d.f;
    return { d, fnFile: fn?.fnFile ?? '', fnStart: fn?.fnStart ?? -1, name: fn?.name ?? d.name, callFile };
  });
  if (chainCache.size > 400) chainCache.delete(chainCache.keys().next().value);
  chainCache.set(key, resolved);
  return resolved;
}

function findFrameForFn(resolvedChain, fnFile, fnStart, fallbackName) {
  for (let i = 0; i < resolvedChain.length; i++) {
    const r = resolvedChain[i];
    if (r.fnStart === fnStart && r.fnFile === fnFile) return { index: i, frame: r };
  }
  if (fallbackName) {
    for (let i = 0; i < resolvedChain.length; i++) {
      const r = resolvedChain[i];
      if (r.name && r.name === fallbackName && r.d.s !== undefined) return { index: i, frame: r };
    }
  }
  return null;
}

function loopEntryFor(loops, loopFile, loopRightStart) {
  if (!Array.isArray(loops)) return null;
  for (let i = loops.length - 1; i >= 0; i--) {
    const entry = loops[i];
    const d = entry?.d ?? entry;
    if (d && d.s === loopRightStart && toRel(d.f ?? loopFile) === loopFile) return { index: entry.index, d };
  }
  return null;
}

export function resolveValue(relFile, s, e, chain, loops, getSource, depth = 0, seen = null) {
  const file = toRel(relFile);
  const code = getSource(file);
  if (code == null) return { kind: 'none', reason: 'Dosya okunamadı.' };
  if (depth > 14) return { kind: 'readonly', exprSpan: { f: file, s, e }, reason: 'Çözümleme derinliği aşıldı.' };
  const seenSet = seen ?? new Set();
  const info = parseFile(file, code);
  const node = exactNode(info, s, e) ?? nodeAtOffset(info, s, s);
  const expr = unwrap(node);
  if (!expr || expr.start < s - 2 || expr.end > e + 2) {
    return { kind: 'readonly', exprSpan: { f: file, s, e }, reason: 'İfade sınırı eşleşmedi.' };
  }
  const span = spanOf(file, expr);
  const repeated = isRepeatedNode(info, expr);
  const baseText = code.slice(expr.start, expr.end);
  const resolvedChain = resolveChain(chain, getSource);

  if (expr.type === 'Literal' && typeof expr.value === 'number') {
    return {
      kind: 'number', value: expr.value, text: baseText, target: span, shared: repeated,
      sharedReason: repeated ? 'Döngü gövdesindeki sabit — tüm örnekler etkilenir' : '',
      label: repeated ? 'Döngü içi sabit' : 'Sabit değer',
    };
  }
  if (expr.type === 'Literal' && typeof expr.value === 'string') {
    return {
      kind: 'string', value: expr.value, text: baseText, target: span, quote: baseText[0] === '"' ? '"' : "'",
      shared: repeated, sharedReason: repeated ? 'Döngü gövdesindeki sabit — tüm örnekler etkilenir' : '', label: 'Metin sabiti',
    };
  }
  if (expr.type === 'UnaryExpression' && (expr.operator === '-' || expr.operator === '+')) {
    const inner = unwrap(expr.argument);
    if (inner?.type === 'Literal' && typeof inner.value === 'number') {
      const v = expr.operator === '-' ? -inner.value : inner.value;
      return {
        kind: 'number', value: v, text: baseText, target: span, shared: repeated,
        sharedReason: repeated ? 'Döngü gövdesindeki sabit — tüm örnekler etkilenir' : '', label: 'Sabit değer',
      };
    }
  }
  if (expr.type === 'ArrayExpression') {
    const items = [];
    for (const el of expr.elements) {
      if (!el) { items.push(null); continue; }
      if (el.type === 'SpreadElement') {
        const innerRes = resolveValue(file, el.argument.start, el.argument.end, chain, loops, getSource, depth + 1, seenSet);
        if (innerRes?.kind === 'array' && innerRes.items) items.push(...innerRes.items);
        else items.push(null);
      } else items.push(resolveValue(file, el.start, el.end, chain, loops, getSource, depth + 1, seenSet));
    }
    return { kind: 'array', items, target: span, text: baseText, shared: repeated };
  }
  if (expr.type === 'ObjectExpression') {
    const props = {};
    for (const p of expr.properties) {
      if (p.type === 'Property' && !p.computed) {
        const k = p.key.name ?? String(p.key.value ?? '');
        props[k] = resolveValue(file, p.value.start, p.value.end, chain, loops, getSource, depth + 1, seenSet);
      }
    }
    return { kind: 'object', props, target: span, text: baseText };
  }

  if (expr.type === 'Identifier') {
    const b = findBinding(info, expr.name, expr.start);
    const key = `${file}:${expr.name}:${expr.start}:${b?.kind}`;
    if (seenSet.has(key)) return { kind: 'expr', value: evalConst(expr, info), exprSpan: span, target: span, shared: true, label: `Kendi kendine başvuru (${expr.name})` };
    seenSet.add(key);
    try {
      if (!b) {
        return { kind: 'readonly', exprSpan: span, target: null, text: baseText, value: evalConst(expr, info), reason: `${expr.name} bağlamı bulunamadı (modül dışı veya global).` };
      }
      if (b.kind === 'const' && b.value) {
        const inner = resolveValue(file, b.value.start, b.value.end, chain, loops, getSource, depth + 1, seenSet);
        const constLiteral = inner.target && (inner.kind === 'number' || inner.kind === 'string') ? { ...inner.target, label: `Sabit ${expr.name}` } : null;
        const usageShared = repeated;
        const isNumberOrString = typeof inner.value === 'number' || typeof inner.value === 'string';
        return {
          kind: inner.kind === 'array' ? 'array' : isNumberOrString ? inner.kind : 'expr',
          value: inner.value, items: inner.items, props: inner.props,
          text: baseText,
          target: inner.kind === 'array' ? (inner.target ?? span) : span,
          targetLabel: `Kullanım yerine sabit yaz (${expr.name} yerine)`,
          shared: usageShared,
          sharedReason: repeated ? 'Bu kullanım döngü içinde — sabit yazılırsa tüm örnekler değişir' : inner.sharedReason,
          constTarget: constLiteral ? { span: { f: constLiteral.f, s: constLiteral.s, e: constLiteral.e }, label: `Sabit ${expr.name} tanımını değiştir` } : null,
          altConst: inner.constTarget ?? null,
          exprSpan: span, label: `Sabit ${expr.name}`,
        };
      }
      if (b.kind === 'param') {
        const fnName = fnNameOf(b.fnNode, info) || expr.name;
        const frame = findFrameForFn(resolvedChain, file, b.fnNode.start, fnName);
        if (frame) {
          const callFile = frame.frame.d.f;
          const callCode = getSource(callFile);
          const cInfo = parseFile(callFile, callCode ?? '');
          const callNode = exactNode(cInfo, frame.frame.d.s, frame.frame.d.e) ?? nodeAtOffset(cInfo, frame.frame.d.s + 1, frame.frame.d.s + 1);
          const outerChain = (chain ?? []).slice(frame.index + 1);
          if (callNode?.type === 'CallExpression') {
            const expanded = expandCallArgExprs(callNode);
            if (b.paramPath?.length) {
              const argEntry = expanded[b.paramIndex];
              const arrayRes = argEntry?.expr ? resolveValue(callFile, argEntry.expr.start, argEntry.expr.end, outerChain, loops, getSource, depth + 1, seenSet)
                : b.defaultNode ? resolveValue(file, b.defaultNode.start, b.defaultNode.end, outerChain, loops, getSource, depth + 1, seenSet) : null;
              let cur = arrayRes;
              for (const k of b.paramPath) cur = propOfTarget(cur, k);
              if (cur) return withContextLabel(cur, `Parametre ${expr.name} ← çağrı #${b.paramIndex + 1}`);
            } else {
              const argEntry = expanded[b.paramIndex];
              if (argEntry?.expr && !argEntry.opaque) {
                const argNode = unwrap(argEntry.expr);
                const res = resolveValue(callFile, argNode.start, argNode.end, outerChain, loops, getSource, depth + 1, seenSet);
                if (res) return withContextLabel(res, `Argüman #${b.paramIndex + 1} (${expr.name})`);
              } else if (!argEntry && b.defaultNode) {
                const res = resolveValue(file, b.defaultNode.start, b.defaultNode.end, outerChain, loops, getSource, depth + 1, seenSet);
                if (res) {
                  const hasSpread = callNode.arguments.some(a => a.type === 'SpreadElement');
                  const insertInfo = hasSpread ? null : { file: callFile, s: callNode.start, e: callNode.end, paramIndex: b.paramIndex, fnFile: file, fnStart: b.fnNode.start };
                  const tagDefaultItem = (item, itemIndex) => {
                    if (!item) return item;
                    if (item.kind === 'array' && Array.isArray(item.items)) {
                      return { ...item, items: item.items.map((it, ii) => tagDefaultItem(it, ii)) };
                    }
                    return {
                      ...item,
                      target: item.kind === 'number' || item.kind === 'string' ? item.target : null,
                      shared: true,
                      sharedReason: 'Varsayılan parametre değeri — değişiklik bu çağrıya özel argüman ekleyerek yapılır',
                      fromDefault: true,
                      defaultArraySpan: insertInfo ? { f: file, s: b.defaultNode.start, e: b.defaultNode.end } : null,
                      defaultItemIndex: itemIndex,
                      callInsert: item.kind === 'number' || item.kind === 'string' ? insertInfo : null,
                      label: `Varsayılan parametre ${expr.name} (çağrıda eksik)`,
                    };
                  };
                  if (res.kind === 'array') {
                    return { ...res, items: res.items.map((it, ii) => tagDefaultItem(it, ii)) };
                  }
                  return {
                    ...res, shared: true, sharedReason: 'Çağrıda bu argüman verilmemiş — varsayılan yerine bu çağrıya özel argüman eklenir',
                    callInsert: insertInfo,
                    label: `Varsayılan parametre ${expr.name} (çağrıda eksik)`,
                  };
                }
              }
            }
          }
        }
        const val = b.defaultNode ? evalConst(b.defaultNode, info) : undefined;
        return {
          kind: b.defaultNode ? 'expr' : 'readonly', value: val, target: b.defaultNode ? spanOf(file, b.defaultNode) : null,
          exprSpan: span, shared: true, sharedReason: 'Çağrı noktası belirlenemedi; parametre varsayılanı düzenlenir', label: `Parametre ${expr.name}`,
        };
      }
      if (b.kind === 'loopOf') {
        const loopNode = b.loopNode;
        const right = loopNode.right;
        const entry = loopEntryFor(loops, file, right.start);
        if (entry) {
          const iterRes = resolveValue(file, right.start, right.end, chain, loops, getSource, depth + 1, seenSet);
          let item = iterRes?.kind === 'array' && iterRes.items?.length ? iterRes.items[entry.index % iterRes.items.length] : null;
          for (const k of b.patternPath) item = propOfTarget(item, k);
          if (item) return withContextLabel(item, `Döngü [${entry.index}] · ${expr.name}`);
        }
        return {
          kind: 'expr', value: evalConst(expr, info), target: span, exprSpan: span, text: baseText, shared: true,
          sharedReason: 'Döngü değişkeni — üzerine sabit yazılırsa döngüdeki tüm örnekler aynı değeri alır', label: `Döngü değişkeni ${expr.name}`,
        };
      }
      if (b.kind === 'counter') {
        return {
          kind: 'expr', value: undefined, target: span, exprSpan: span, text: baseText, shared: true,
          sharedReason: `Döngü sayacı ${expr.name} — üzerine yazılırsa tüm örnekler etkilenir`, label: `Döngü sayacı ${expr.name}`,
        };
      }
      if (b.kind === 'import' && b.importSource) {
        const targetRel = resolveModulePath(file, b.importSource);
        if (targetRel) {
          const tCode = getSource(targetRel);
          if (tCode != null) {
            const ti = parseFile(targetRel, tCode);
            for (const stmt of ti.program.body) {
              if (stmt.type !== 'ExportNamedDeclaration' || stmt.declaration?.type !== 'VariableDeclaration') continue;
              for (const d of stmt.declaration.declarations) {
                if (d.id?.type === 'Identifier' && d.id.name === b.imported && d.init) {
                  const res = resolveValue(targetRel, d.init.start, d.init.end, chain, loops, getSource, depth + 1, seenSet);
                  if (res) return { ...res, label: `Dışa aktarılan sabit ${expr.name} (${targetRel})` };
                }
              }
            }
          }
        }
      }
      const v = evalConst(expr, info);
      return { kind: 'expr', value: v, target: span, exprSpan: span, text: baseText, shared: true, sharedReason: `Sabit olmayan ${b.kind} bağlaması (${expr.name})`, label: expr.name };
    } finally {
      seenSet.delete(key);
    }
  }

  const value = evalConst(expr, info);
  const nonLoopExpr = !repeated;
  return {
    kind: value !== undefined ? 'expr' : 'readonly', value, text: baseText, target: span, exprSpan: span,
    shared: !nonLoopExpr,
    sharedReason: nonLoopExpr ? '' : 'Döngü içindeki ifade — değiştirmek tüm örnekleri etkiler',
    label: value !== undefined ? 'Sabit ifade' : 'Kod ifadesi',
  };
}

function withContextLabel(res, label) {
  return { ...res, contextLabel: res.contextLabel ? `${label} → ${res.contextLabel}` : label };
}

export function navigateTarget(res, path) {
  let cur = res;
  for (const k of path) cur = propOfTarget(cur, k);
  return cur;
}

export function buildCallInsert(info, callNode, wantedMap, getSource) {
  if (callNode.arguments.some(a => a.type === 'SpreadElement')) return null;
  let closePos = callNode.end - 1;
  while (closePos > callNode.start && info.code[closePos] !== ')') closePos--;
  if (info.code[closePos] !== ')') return null;
  const argCount = callNode.arguments.length;
  let maxIndex = -1;
  for (const idx of wantedMap.keys()) if (idx >= argCount && idx > maxIndex) maxIndex = idx;
  if (maxIndex < 0) return null;
  const defaults = paramDefaultsForCall(info, callNode, maxIndex, getSource);
  const parts = [];
  for (let i = argCount; i <= maxIndex; i++) parts.push(wantedMap.get(i) ?? defaults?.[i] ?? 'undefined');
  let lastNonWs = closePos - 1;
  while (lastNonWs > callNode.start && /\s/.test(info.code[lastNonWs])) lastNonWs--;
  const trailingComma = info.code[lastNonWs] === ',';
  const prefix = argCount === 0 && !trailingComma ? '' : trailingComma ? ' ' : ', ';
  return { start: closePos, end: closePos, text: prefix + parts.join(', ') };
}

function paramDefaultsForCall(info, callNode, paramIndex, getSource) {
  const fn = calleeFnIn(info, callNode, getSource);
  if (!fn || fn.fnStart < 0) return null;
  const fCode = fn.fnFile === info.file ? info.code : getSource(fn.fnFile);
  if (fCode == null) return null;
  const fInfo = fn.fnFile === info.file ? info : parseFile(fn.fnFile, fCode);
  const fNode = findFnAtStart(fInfo, fn.fnStart);
  if (!fNode) return null;
  return fNode.params.map(p => {
    const d = p.type === 'AssignmentPattern' ? p.right : null;
    return d ? fInfo.code.slice(d.start, d.end) : 'undefined';
  });
}

export function findCallNode(info, s, e) {
  return exactNode(info, s, e) ?? nodeAtOffset(info, s + 1, s + 1);
}
