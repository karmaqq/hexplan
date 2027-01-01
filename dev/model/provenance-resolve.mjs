import { parseFile, lineColOf } from './ast-core.mjs';
import { resolveValue, formatValue, buildCallInsert, toRel } from './ast-query.mjs';

const AXIS_INDEX = { x: 0, y: 1, z: 2 };
const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

function safeDesc(d) {
  if (!d || typeof d !== 'object') return null;
  if (typeof d.f !== 'string' || !d.f.startsWith('Src/')) return null;
  return d;
}

function eventContext(ev) {
  const chain = Array.isArray(ev?.c) ? ev.c.map(item => ({
    f: item?.f, s: item?.s, e: item?.e, name: item?.name,
  })).filter(i => typeof i.f === 'string') : [];
  const loops = Array.isArray(ev?.l) ? ev.l.map(item => ({
    f: item?.d?.f ?? item?.f, s: item?.d?.s ?? item?.s, e: item?.d?.e ?? item?.e, index: item?.index ?? 0,
  })).filter(i => typeof i.f === 'string') : [];
  return { chain, loops };
}

function resolveSpan(d, span, ctx, getSource) {
  if (!Array.isArray(span) || span.length < 2) return { kind: 'none' };
  const file = toRel(d.f);
  return resolveValue(file, span[0], span[1], ctx.chain, ctx.loops, getSource);
}

function expandArgs(d, ctx, getSource) {
  const out = [];
  const a = d.a ?? [];
  const sp = d.sp ?? [];
  for (let i = 0; i < a.length; i++) {
    const res = resolveSpan(d, a[i], ctx, getSource);
    if (sp[i]) {
      if (res?.kind === 'array' && Array.isArray(res.items)) {
        for (const item of res.items) out.push(item ?? { kind: 'readonly', value: undefined });
      } else {
        out.push({ kind: 'readonly', value: undefined, reason: 'Yayılmış dizi sabit dizi olarak çözümlenemedi.' });
      }
    } else out.push(res);
  }
  return out;
}

function fieldFromResolved(res, opts) {
  const { key, label, value, live, kind, allowTargetOverride } = opts;
  const base = {
    key, label, kind,
    value: live !== undefined ? live : (res?.value ?? value),
    live: live !== undefined ? live : (res?.value ?? value),
    editable: false,
    shared: false,
    badge: 'Bağlı değil',
    reason: 'Bu değer için kaynak kod bağı bulunamadı.',
  };
  if (!res || res.kind === 'none' || !res.target && !res.callInsert) {
    return base;
  }
  const target = res.target ? { f: res.target.f, s: res.target.s, e: res.target.e } : null;
  const editableKinds = kind === 'color' ? (res.kind === 'string' || res.kind === 'number') : (res.kind === 'number');
  const out = {
    ...base,
    target,
    constTarget: res.constTarget ?? null,
    contextLabel: res.contextLabel ?? '',
    targetLabel: res.targetLabel ?? '',
    callInsert: res.callInsert ? {
      file: res.callInsert.file, s: res.callInsert.s, e: res.callInsert.e, paramIndex: res.callInsert.paramIndex,
      ...(res.defaultArraySpan && res.defaultItemIndex !== undefined ? { arraySpan: res.defaultArraySpan, itemIndex: res.defaultItemIndex } : {}),
    } : null,
    exprText: res.text ?? '',
    exprSpan: res.exprSpan ? { f: res.exprSpan.f, s: res.exprSpan.s, e: res.exprSpan.e } : target,
    shared: !!res.shared,
    reason: res.sharedReason || res.reason || '',
  };

  if (res.kind === 'expr' || res.kind === 'readonly' || (!editableKinds && kind !== 'color')) {
    out.kind = 'readonly';
    out.badge = res.label && res.label.startsWith('Döngü') ? 'Döngü değişkeni' : 'İfade';
    out.reason = res.sharedReason || res.reason || 'Kod ifadesi — düz sabitle ezilmez; "Kodda aç" ile düzenleyebilirsiniz.';
    return out;
  }

  out.editable = !!(target || out.callInsert);
  if (out.callInsert) {
    out.badge = 'Varsayılan';
    out.shared = false;
    out.reason = 'Çağrıda bu argüman verilmemiş. Değiştirirseniz bu çağrıya argüman olarak eklenir (diğer çağrılar etkilenmez).';
  } else if (res.label?.startsWith('Sabit ') && res.constTarget) {
    out.badge = res.shared ? 'Döngüde sabit' : 'Sabit';
    out.reason = res.constTarget.label + ' — varsayılan olarak bu kullanım yerine sabit yazılır.';
  } else if (res.shared) {
    out.badge = 'Paylaşılan';
    out.reason = res.sharedReason || 'Döngü içindeki sabit — değişiklik tüm örnekleri etkiler.';
  } else {
    out.badge = 'Kodda bağlı';
    out.reason = '';
  }
  void allowTargetOverride;
  return out;
}

export function resolveProvenance(payload, getSource) {
  const live = payload.live ?? {};
  const out = { objectFields: [], materialFields: [], geometryFields: [], notes: [] };

  const slots = { position: [null, null, null], rotation: [null, null, null], scale: [null, null, null] };
  const setAll = (group, res) => { for (let i = 0; i < 3; i++) slots[group][i] = res; };
  const applyArgsToGroup = (group, args) => {
    if (args.length === 1 && args[0]?.kind === 'array' && Array.isArray(args[0].items)) {
      const items = args[0].items;
      for (let i = 0; i < 3; i++) if (items[i]) slots[group][i] = items[i];
      return;
    }
    for (let i = 0; i < Math.min(3, args.length); i++) slots[group][i] = args[i];
  };

  if (payload.instanced) {
    const events = Array.isArray(payload.instanceEvents) ? payload.instanceEvents : [];
    for (const ev of events) {
      const d = safeDesc(ev?.d);
      if (!d || typeof d.m !== 'string') continue;
      const ctx = eventContext(ev);
      if (d.m === 'makeTranslation' || d.m === 'setPosition') {
        applyArgsToGroup('position', expandArgs(d, ctx, getSource));
      } else if (d.m === 'makeRotationX' || d.m === 'makeRotationY' || d.m === 'makeRotationZ') {
        const ax = { makeRotationX: 'x', makeRotationY: 'y', makeRotationZ: 'z' }[d.m];
        const res = resolveSpan(d, d.a?.[0], ctx, getSource);
        if (res && res.kind !== 'none') { res.radKind = true; slots.rotation[AXIS_INDEX[ax]] = res; }
      } else if (d.m === 'makeScale') {
        applyArgsToGroup('scale', expandArgs(d, ctx, getSource));
      }
    }
  } else {
    const events = Array.isArray(payload.objectOps) ? payload.objectOps : [];
    for (const ev of events) {
      const d = safeDesc(ev?.d);
      if (!d) continue;
      const ctx = eventContext(ev);
      if (ev.k === 'vec' && (d.p === 'position' || d.p === 'rotation' || d.p === 'scale')) {
        const args = expandArgs(d, ctx, getSource);
        if (d.m?.endsWith('setScalar')) setAll(d.p, args[0] ?? null);
        else applyArgsToGroup(d.p, args);
      } else if (ev.k === 'axis' && typeof d.p === 'string') {
        const [group, axis] = d.p.split('.');
        if (slots[group] && axis in AXIS_INDEX) {
          const res = resolveSpan(d, d.a?.[0], ctx, getSource);
          slots[group][AXIS_INDEX[axis]] = res;
        }
      }
    }
  }
  const groupLabels = { position: 'Konum', rotation: 'Açı', scale: 'Ölçek' };
  for (const group of ['position', 'rotation', 'scale']) {
    const liveArr = group === 'position' ? live.pos : group === 'rotation' ? live.rot : live.scale;
    for (const axis of ['x', 'y', 'z']) {
      const idx = AXIS_INDEX[axis];
      const isRot = group === 'rotation';
      const kind = isRot ? 'radian' : 'number';
      let displayVal = liveArr?.[idx];
      if (isRot && displayVal !== undefined) displayVal = Math.round(displayVal * RAD2DEG * 100) / 100;
      const f = fieldFromResolved(slots[group][idx], {
        key: `${group}.${axis}`, label: `${groupLabels[group]} ${axis.toUpperCase()}`,
        value: displayVal, live: displayVal, kind,
      });
      f.group = group;
      f.axis = axis;
      out.objectFields.push(f);
    }
  }

  const mat = payload.material;
  if (mat && Array.isArray(mat.ops)) {
    const mSlots = {};
    const noteMat = (key, res) => { mSlots[key] = res; };
    for (const ev of mat.ops) {
      const d = safeDesc(ev?.d);
      if (!d) continue;
      const ctx = eventContext(ev);
      if ((ev.k === 'new' || ev.k === 'assign') && d.o) {
        for (const [prop, span] of Object.entries(d.o)) {
          noteMat(prop, resolveSpan(d, span, ctx, getSource));
        }
      } else if (ev.k === 'prop' && d.p) {
        noteMat(d.p, resolveSpan(d, d.a?.[0], ctx, getSource));
      } else if (ev.k === 'vec' && (d.p === 'color' || d.p === 'emissive')) {
        const method = d.m?.split('.')[1];
        if (method === 'set' || method === 'setHex' || method === 'setStyle') {
          const args = expandArgs(d, ctx, getSource);
          noteMat(d.p, args[0] ?? null);
        }
      }
    }
    const hexOf = (liveHex, res) => {
      if (liveHex) return liveHex;
      if (res?.value !== undefined) {
        if (typeof res.value === 'string') return res.value.startsWith('#') ? res.value : '#' + Number.parseInt(res.value, 10).toString(16).padStart(6, '0');
        if (typeof res.value === 'number') return '#' + res.value.toString(16).padStart(6, '0');
      }
      return '#ffffff';
    };
    for (const [key, label] of [['color', 'Renk'], ['emissive', 'Işıma rengi']]) {
      const r = mSlots[key];
      const f = fieldFromResolved(r, { key: `mat.${key}`, label, value: hexOf(live[key], r), live: live[key] ?? null, kind: 'color' });
      f.group = 'material';
      f.rawKind = r?.kind;
      if (r && r.kind === 'string') f.editable = true;
      else if (r && r.kind === 'number') f.editable = true;
      out.materialFields.push(f);
    }
    for (const [key, label] of [['roughness', 'Pürüz'], ['metalness', 'Metalik'], ['emissiveIntensity', 'Işıma'], ['opacity', 'Opaklık']]) {
      if (live[key] === undefined && !mSlots[key]) continue;
      const f = fieldFromResolved(mSlots[key], { key: `mat.${key}`, label, value: live[key], live: live[key], kind: 'number' });
      f.group = 'material';
      out.materialFields.push(f);
    }
    if (mat.sharedMaterial) out.notes.push('Malzeme birden fazla parçayla paylaşılıyor — değişiklik aynı malzemeyi kullanan tüm parçaları etkiler.');
  }

  const geo = payload.geometry;
  if (geo && live.geoParams && typeof live.geoParams === 'object') {
    const createEv = Array.isArray(geo.ops) ? [...geo.ops].reverse().find(e => e?.k === 'new') : null;
    const d = createEv ? safeDesc(createEv.d) : null;
    const allKeys = Object.keys(live.geoParams);
    const keys = allKeys.filter(k => typeof live.geoParams[k] === 'number');
    if (d) {
      const ctx = eventContext(createEv);
      const expanded = expandArgs(d, ctx, getSource);
      keys.forEach(paramKey => {
        const idx = allKeys.indexOf(paramKey);
        const liveVal = live.geoParams[paramKey];
        const f = fieldFromResolved(expanded[idx] ?? null, { key: `geo.${paramKey}`, label: paramKey, value: liveVal, live: liveVal, kind: 'number' });
        f.group = 'geometry';
        f.paramIndex = idx;
        out.geometryFields.push(f);
      });
    } else {
      for (const paramKey of keys) {
        out.geometryFields.push({
          key: `geo.${paramKey}`, label: paramKey, value: live.geoParams[paramKey], live: live.geoParams[paramKey],
          kind: 'readonly', editable: false, shared: true, badge: 'Parametre yok',
          reason: 'Geometrinin new ile kurulduğu çağrı izlenemedi (birleştirilmiş veya klonlanmış geometri).', group: 'geometry',
        });
      }
    }
    if (geo.opsCount > 1) out.notes.push(`Geometri üzerinde ${geo.opsCount - 1} ek dönüştürme çağrısı var (rotate/translate vb.).`);
  }

  return out;
}

function colorLiteral(value, existingText) {
  const s = String(value).trim();
  const quote = existingText && existingText.startsWith('"') ? '"' : "'";
  return formatValue(s, 'string', quote);
}

export function computePatchEdits(edits, getSource) {
  const perFile = new Map();
  const errors = [];
  const resolveSource = file => getSource(file);

  for (const raw of Array.isArray(edits) ? edits : []) {
    const file = toRel(raw.file);
    if (!file.startsWith('Src/') || file.includes('..') || !file.endsWith('.ts')) {
      errors.push(`Geçersiz dosya: ${file}`);
      continue;
    }
    const code = resolveSource(file);
    if (code == null) {
      errors.push(`Dosya okunamadı: ${file}`);
      continue;
    }
    const info = parseFile(file, code);
    let text = '';
    let start = 0, end = 0;

    if (raw.useConstTarget && raw.constTarget && typeof raw.constTarget.s === 'number') {
      start = raw.constTarget.s;
      end = raw.constTarget.e;
    } else if (raw.callInsert && raw.callInsert.paramIndex !== undefined && !raw.useTargetInstead) {
      const ci = raw.callInsert;
      start = ci.s;
      end = ci.e;
      const callNode = findCallableNode(info, ci.s, ci.e);
      if (!callNode) {
        errors.push(`Çağrı bulunamadı (${file} @${ci.s}).`);
        continue;
      }
      let literalText = makeLiteral(raw, info, -1, -1);
      if (ci.arraySpan && ci.itemIndex !== undefined) {
        const arrFile = toRel(ci.arraySpan.f);
        const arrCode = resolveSource(arrFile);
        const arrInfo = arrCode == null ? null : (arrFile === file ? info : parseFile(arrFile, arrCode));
        const arrNode = arrInfo ? exactNodeSafe(arrInfo, ci.arraySpan.s, ci.arraySpan.e) : null;
        const el = arrNode?.type === 'ArrayExpression' ? arrNode.elements?.[ci.itemIndex] : null;
        if (!arrNode || !el) {
          errors.push('Varsayılan dizi elemanı bulunamadı.');
          continue;
        }
        const base = arrCode.slice(ci.arraySpan.s, ci.arraySpan.e);
        literalText = base.slice(0, el.start - ci.arraySpan.s) + literalText + base.slice(el.end - ci.arraySpan.s);
      }
      const built = buildCallInsert(info, callNode, new Map([[ci.paramIndex, literalText]]), resolveSource);
      if (!built) {
        errors.push('Çağrıya argüman eklenemedi (spread kullanımı olabilir).');
        continue;
      }
      start = built.start;
      end = built.end;
      text = built.text;
    } else {
      start = raw.s;
      end = raw.e;
      text = makeLiteral(raw, info, start, end);
    }

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > code.length) {
      errors.push(`Geçersiz aralık (${file}:${start}-${end}).`);
      continue;
    }
    if (!text && start === end && !raw.callInsert) {
      errors.push('Boş düzenleme.');
      continue;
    }
    if (start !== end) {
      const node = exactNodeSafe(info, start, end);
      if (!node || /Statement$/.test(node.type) || ['Program', 'ClassBody', 'Property', 'VariableDeclarator'].includes(node.type)) {
        errors.push(`Hedef ifade aralığı doğrulanamadı (${file}:${start}-${end}).`);
        continue;
      }
    }
    perFile.set(file, [...(perFile.get(file) ?? []), { start, end, text, label: raw.label ?? '' }]);
  }

  if (errors.length) return { errors, files: [] };

  const results = [];
  for (const [file, list] of perFile) {
    const code = resolveSource(file);
    const sorted = [...list].sort((a, b) => (b.start - a.start) || (b.end - a.end));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1], cur = sorted[i];
      if (cur.end > prev.start && !(cur.start === cur.end && cur.start >= prev.start && cur.start <= prev.end)) {
        return { errors: [`Çakışan düzenlemeler (${file}:${cur.start}-${cur.end}).`], files: [] };
      }
    }
    let next = code;
    for (const edit of sorted) {
      next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
    }
    const check = parseFile(file, next);
    if (check.errors.length) {
      const err = check.errors[0];
      const labelStart = err.labels?.[0]?.start ?? 0;
      const { line, column } = lineColOf(check.lineStarts, labelStart);
      return { errors: [`Sözdizimi doğrulaması başarısız (${file}:${line}:${column}): ${err.message}`], files: [] };
    }
    results.push({ file, before: code, code: next, count: sorted.length });
  }
  return { errors: [], files: results };
}

function makeLiteral(raw, info, start, end) {
  const existing = info && start >= 0 ? info.code.slice(start, end) : '';
  if (raw.kind === 'color') return colorLiteral(raw.value, existing);
  if (raw.kind === 'string') return formatValue(raw.value, 'string', existing.startsWith('"') ? '"' : "'");
  if (raw.kind === 'radian') {
    const rad = Number(raw.value) * DEG2RAD;
    return formatValue(rad, 'radian');
  }
  return formatValue(Number(raw.value), 'number');
}

function findCallableNode(info, s, e) {
  const list = info.byStart.get(s) ?? [];
  return list.find(n => (n.type === 'CallExpression' || n.type === 'NewExpression') && n.end === e)
    ?? list.find(n => n.type === 'CallExpression' || n.type === 'NewExpression')
    ?? null;
}

function exactNodeSafe(info, s, e) {
  const list = info.byStart.get(s) ?? [];
  const exact = list.find(n => n.end === e);
  if (exact) return exact;
  for (const n of list) {
    if (n.end >= e && (n.type === 'Literal' || n.type === 'Identifier' || n.type === 'UnaryExpression')) return n;
  }
  return null;
}
