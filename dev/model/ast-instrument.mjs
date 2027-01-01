import { parseFile, hasUnsafeExpr, walkNodes, isPureRef } from './ast-core.mjs';

const PROP_GROUPS = new Set(['position', 'rotation', 'scale', 'color', 'emissive']);
const SET_METHODS = new Set(['set', 'setScalar', 'setHex', 'setRGB', 'setHSL', 'setStyle']);
const GEO_METHODS = new Set(['rotateX', 'rotateY', 'rotateZ', 'translate', 'scale', 'applyMatrix4']);
const M4_METHODS = new Set(['makeTranslation', 'makeScale', 'makeRotationX', 'makeRotationY', 'makeRotationZ', 'compose', 'setPosition']);
const SKIP_NEW_NAMES = new Set(['Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Date', 'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'Array', 'Object', 'String', 'Number', 'Boolean', 'ArrayBuffer', 'DataView']);
const MAT_SCALAR_PROPS = new Set(['roughness', 'metalness', 'emissiveIntensity', 'opacity', 'reflectivity', 'shininess', 'clearcoat', 'ior', 'aoMapIntensity', 'lightMapIntensity', 'envMapIntensity', 'bumpScale', 'displacementScale', 'size']);
const AXIS_PROPS = new Set(['x', 'y', 'z']);
const SKIP_CALL_RECEIVERS = new Set(['Math', 'Object', 'Array', 'JSON', 'console', 'Number', 'String', 'Promise', 'globalThis', 'window', 'document', 'localStorage', 'performance']);
const SKIP_KEYS = ['start', 'end', 'loc', 'typeAnnotation', 'typeParameters', 'returnType', 'typeArguments', 'decorators'];

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function vlq(num) {
  let v = num < 0 ? ((-num) << 1) | 1 : num << 1;
  let out = '';
  do {
    let d = v & 31;
    v >>>= 5;
    if (v > 0) d |= 32;
    out += B64[d];
  } while (v > 0);
  return out;
}

function buildTree(items) {
  const sorted = [...items].sort((a, b) => (a.s - b.s) || (b.e - a.e));
  const root = [];
  const stack = [];
  for (const raw of sorted) {
    const w = { ...raw, children: [] };
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (w.s >= top.s && w.e <= top.e) break;
      stack.pop();
    }
    if (stack.length) stack[stack.length - 1].children.push(w);
    else root.push(w);
    stack.push(w);
  }
  return root;
}

function renderAll(code, tree, relFile, preludePos, preludeText) {
  const origLineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) origLineStarts.push(i + 1);
  const lineAt = offset => {
    let lo = 0, hi = origLineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (origLineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  let out = '';
  let preludeDone = false;
  const mapRows = [[]];
  let curLine = 0, curCol = 0;
  const pushSeg = (line, col, oLine, oCol) => {
    const row = mapRows[line] || (mapRows[line] = []);
    const last = row[row.length - 1];
    if (last && last[0] === col) {
      last[1] = oLine;
      last[2] = oCol;
    } else row.push([col, oLine, oCol]);
  };
  pushSeg(0, 0, 0, 0);

  const writeRaw = text => {
    out += text;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') {
        curLine++;
        curCol = 0;
        while (mapRows.length <= curLine) mapRows.push([]);
      } else curCol++;
    }
  };

  const emitOrig = (a, b) => {
    if (!preludeDone && preludePos >= a && preludePos <= b) {
      if (preludePos > a) emitOrigPlain(a, preludePos);
      writeRaw(preludeText);
      preludeDone = true;
      a = preludePos;
    }
    emitOrigPlain(a, b);
  };

  const emitOrigPlain = (a, b) => {
    if (a >= b) return;
    pushSeg(curLine, curCol, lineAt(a), a - origLineStarts[lineAt(a)]);
    const text = code.slice(a, b);
    out += text;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') {
        curLine++;
        curCol = 0;
        while (mapRows.length <= curLine) mapRows.push([]);
        const nextOffset = a + i + 1;
        pushSeg(curLine, 0, lineAt(nextOffset), nextOffset - origLineStarts[lineAt(nextOffset)]);
      } else curCol++;
    }
  };

  const renderNode = w => {
    writeRaw(w.pre);
    renderRange(w.s, w.e, w.children);
    writeRaw(w.post);
  };

  const renderRange = (a, b, children) => {
    let pos = a;
    const sorted = [...children].sort((x, y) => x.s - y.s);
    for (const c of sorted) {
      if (c.s < pos || c.e > b || c.s < a) continue;
      emitOrig(pos, c.s);
      renderNode(c);
      pos = c.e;
    }
    emitOrig(pos, b);
  };

  renderRange(0, code.length, tree);
  if (!preludeDone) {
    writeRaw(preludeText);
    preludeDone = true;
  }

  let pGenCol = 0, pOrigL = 0, pOrigC = 0;
  const mappings = mapRows.map(row => {
    pGenCol = 0;
    return row.map(([gc, ol, oc]) => {
      const seg = [gc - pGenCol, 0, ol - pOrigL, oc - pOrigC].map(vlq).join('');
      pGenCol = gc;
      pOrigL = ol;
      pOrigC = oc;
      return seg;
    }).join(',');
  }).join(';');

  return {
    code: out,
    map: { version: 3, sources: [relFile], sourcesContent: [code], names: [], mappings },
  };
}

function hasChain(node) {
  if (!node) return false;
  let cur = node;
  while (cur) {
    if (cur.type === 'ChainExpression' || cur.optional === true) return true;
    if (cur.type === 'MemberExpression') cur = cur.object;
    else if (cur.type === 'CallExpression') cur = cur.callee;
    else break;
  }
  return false;
}

function keyNameOf(prop) {
  if (!prop || prop.computed || prop.type !== 'Property') return null;
  if (prop.key.type === 'Identifier') return prop.key.name;
  if (prop.key.type === 'Literal') return String(prop.key.value);
  return null;
}

function calleeLabel(callee) {
  if (callee?.type === 'Identifier') return callee.name;
  if (callee?.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier') return callee.property.name;
  return '';
}

function argSpans(args) {
  return args.map(a => a.type === 'SpreadElement' ? [a.argument.start, a.argument.end] : [a.start, a.end]);
}

function spreadMeta(args) {
  return args.some(a => a.type === 'SpreadElement') ? { sp: args.map(a => a.type === 'SpreadElement' ? 1 : 0) } : {};
}

export function instrumentCode(relFile, code) {
  if (typeof code !== 'string' || code.includes('globalThis.__hexplanTrace')) return null;
  if (!relFile.startsWith('Src/') || !relFile.endsWith('.ts')) return null;
  const info = parseFile(relFile, code);
  if (info.errors.length) return null;

  const descs = [];
  const descId = d => {
    descs.push(d);
    return `__hpD${descs.length - 1}`;
  };
  const wrappers = [];
  const addW = w => wrappers.push(w);

  const simpleValueWrap = (node, kind, descObj) => {
    const d = descId(descObj);
    addW({
      s: node.start, e: node.end,
      pre: `((__hpV)=>{globalThis.__hexplanTrace?.(__hpV,${JSON.stringify(kind)},${d});return __hpV;})(`,
      post: `)`,
    });
  };

  const wrapNew = node => {
    const name = calleeLabel(node.callee);
    if (!name || !/^[A-Z]/.test(name) || SKIP_NEW_NAMES.has(name)) return;
    if (hasUnsafeExpr(node) || hasChain(node.callee)) return;
    const o = {};
    for (const a of node.arguments) {
      const obj = a.type === 'ObjectExpression' ? a : null;
      if (!obj) continue;
      for (const p of obj.properties) {
        const k = keyNameOf(p);
        if (k && !p.method) o[k] = [p.value.start, p.value.end];
      }
    }
    simpleValueWrap(node, 'new', { f: relFile, s: node.start, e: node.end, c: name, a: argSpans(node.arguments), ...spreadMeta(node.arguments), ...(Object.keys(o).length ? { o } : {}) });
  };

  const wrapCall = node => {
    if (hasUnsafeExpr(node) || hasChain(node.callee)) return;
    const callee = node.callee;
    if (callee?.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier') {
      const method = callee.property.name;
      const obj = callee.object;
      if (obj?.type === 'MemberExpression' && !obj.computed && !obj.optional && PROP_GROUPS.has(obj.property?.name) && SET_METHODS.has(method)) {
        if (hasUnsafeExpr(obj.object) || hasChain(obj.object) || !isPureRef(obj.object)) return;
        const group = obj.property.name;
        const ownerText = code.slice(obj.object.start, obj.object.end);
        const d = descId({ f: relFile, s: node.start, e: node.end, m: `${group}.${method}`, p: group, a: argSpans(node.arguments), ...spreadMeta(node.arguments) });
        addW({
          s: node.start, e: node.end,
          pre: `(()=>{const __hpR=(`,
          post: `);const __hpO=(${ownerText});globalThis.__hexplanTrace?.(__hpO.${group},'vec',${d},[__hpO]);return __hpR;})()`,
        });
        return;
      }
      if ((method === 'setMatrixAt' || method === 'setColorAt') && node.arguments.length === 2 && isPureRef(obj)) {
        const a0 = node.arguments[0];
        let indexExpr = null;
        if (a0.type === 'Identifier' || a0.type === 'Literal') indexExpr = code.slice(a0.start, a0.end);
        else if (a0.type === 'UpdateExpression' && !a0.prefix && a0.argument?.type === 'Identifier') indexExpr = `(${a0.argument.name}-1)`;
        if (!indexExpr) return;
        const ownerText = code.slice(obj.start, obj.end);
        const d = descId({ f: relFile, s: node.start, e: node.end, m: method, a: argSpans(node.arguments) });
        addW({
          s: node.start, e: node.end,
          pre: `(()=>{const __hpR=(`,
          post: `);globalThis.__hexplanTrace?.((${ownerText}),'instance',${d},[(${indexExpr})]);return __hpR;})()`,
        });
        return;
      }
      if (GEO_METHODS.has(method)) {
        simpleValueWrap(node, 'geo', { f: relFile, s: node.start, e: node.end, m: method, a: argSpans(node.arguments), ...spreadMeta(node.arguments) });
        return;
      }
      if (M4_METHODS.has(method)) {
        simpleValueWrap(node, 'm4', { f: relFile, s: node.start, e: node.end, m: method, a: argSpans(node.arguments), ...spreadMeta(node.arguments) });
        return;
      }
      if (method === 'updateMatrix' && node.arguments.length === 0 && isPureRef(obj)) {
        simpleValueWrap(node, 'objmatrix', { f: relFile, s: node.start, e: node.end, m: method, a: [] });
        return;
      }
      if (obj.type === 'Identifier' && obj.name === 'Object' && method === 'assign' && node.arguments.length >= 2 && !hasUnsafeExpr(node.arguments[0])) {
        const props = {};
        for (let i = 1; i < node.arguments.length; i++) {
          const src = node.arguments[i];
          if (src.type !== 'ObjectExpression') continue;
          for (const p of src.properties) {
            const k = keyNameOf(p);
            if (k && !p.method) props[k] = [p.value.start, p.value.end];
          }
        }
        if (Object.keys(props).length) {
          simpleValueWrap(node, 'assign', { f: relFile, s: node.start, e: node.end, m: 'Object.assign', o: props });
          return;
        }
      }
      if (obj.type === 'Identifier' && (SKIP_CALL_RECEIVERS.has(obj.name) || PROP_GROUPS.has(obj.name))) return;
      if (obj.type !== 'Identifier' && obj.type !== 'ThisExpression') return;
    } else if (callee?.type !== 'Identifier') {
      return;
    }
    const label = calleeLabel(callee);
    if (!label || label === 'require' || label === 'fetch') return;
    const d = descId({ f: relFile, s: node.start, e: node.end, name: label, a: argSpans(node.arguments), ...spreadMeta(node.arguments) });
    addW({
      s: node.start, e: node.end,
      pre: `(()=>{const __hpS=globalThis.__hpL?globalThis.__hpL.length:0;if(globalThis.__hpL)globalThis.__hpL.push(${d});try{return `,
      post: `;}finally{if(globalThis.__hpL)globalThis.__hpL.length=__hpS;}})()`,
    });
  };

  const wrapAssign = node => {
    if (node.operator !== '=' || hasUnsafeExpr(node) || hasChain(node.left)) return;
    const left = node.left;
    if (left.type !== 'MemberExpression' || left.computed || left.optional || left.property?.type !== 'Identifier') return;
    const leaf = left.property.name;
    const owner = left.object;
    if (MAT_SCALAR_PROPS.has(leaf) && isPureRef(owner)) {
      const ownerText = code.slice(owner.start, owner.end);
      const d = descId({ f: relFile, s: node.start, e: node.end, p: leaf, a: [[node.right.start, node.right.end]], assign: 1 });
      addW({
        s: node.start, e: node.end,
        pre: `(()=>{const __hpRhs=(`,
        post: `);const __hpO=(${ownerText});__hpO.${leaf}=__hpRhs;globalThis.__hexplanTrace?.(__hpO,'prop',${d});return __hpRhs;})()`,
      });
      return;
    }
    if (AXIS_PROPS.has(leaf) && owner.type === 'MemberExpression' && !owner.computed && !owner.optional && (owner.property?.name === 'position' || owner.property?.name === 'scale' || owner.property?.name === 'rotation') && isPureRef(owner.object)) {
      const group = owner.property.name;
      const ownerText = code.slice(owner.object.start, owner.object.end);
      const d = descId({ f: relFile, s: node.start, e: node.end, p: `${group}.${leaf}`, a: [[node.right.start, node.right.end]], assign: 1 });
      addW({
        s: node.start, e: node.end,
        pre: `(()=>{const __hpRhs=(`,
        post: `);const __hpO=(${ownerText});__hpO.${group}.${leaf}=__hpRhs;globalThis.__hexplanTrace?.(__hpO,'axis',${d});return __hpRhs;})()`,
      });
      return;
    }
  };

  const wrapForOf = node => {
    if (node.await || hasUnsafeExpr(node.right) || hasChain(node.right)) return;
    const right = node.right;
    const d = descId({ f: relFile, s: right.start, e: right.end, loop: node.start });
    addW({
      s: right.start, e: right.end,
      pre: `((globalThis.__hpLoop||((__hpI)=>__hpI))(`,
      post: `,${d}))`,
    });
  };

  const visit = node => {
    if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
    if (node.type === 'NewExpression') wrapNew(node);
    else if (node.type === 'CallExpression') wrapCall(node);
    else if (node.type === 'AssignmentExpression') wrapAssign(node);
    else if (node.type === 'ForOfStatement') wrapForOf(node);
    for (const [k, v] of Object.entries(node)) {
      if (SKIP_KEYS.includes(k)) continue;
      if (Array.isArray(v)) v.forEach(c => visit(c));
      else if (v && typeof v === 'object' && typeof v.type === 'string') visit(v);
    }
  };
  visit(info.program);

  if (!wrappers.length) return { code, map: null, instrumented: false };

  const prelude = descs.map((d, i) => `const __hpD${i}=Object.freeze(${JSON.stringify(d)});`).join('');

  let headerPos = 0;
  for (const stmt of info.program.body) {
    if (stmt.type === 'ImportDeclaration') headerPos = Math.max(headerPos, stmt.end);
    else if (stmt.type === 'ExpressionStatement' && stmt.expression?.type === 'Literal' && typeof stmt.expression.value === 'string') headerPos = Math.max(headerPos, stmt.end);
    else break;
  }

  const tree = buildTree(wrappers);
  const rendered = renderAll(code, tree, relFile, headerPos, prelude);
  return { code: rendered.code, map: rendered.map, instrumented: true, descCount: descs.length };
}
