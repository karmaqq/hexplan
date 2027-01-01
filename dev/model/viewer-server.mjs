import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { parseSync } from 'vite';
import { instrumentCode } from './ast-instrument.mjs';
import { computePatchEdits, resolveProvenance } from './provenance-resolve.mjs';
import { resolveModulePath } from './ast-query.mjs';

const hash = text => createHash('sha1').update(text).digest('hex');
const REL_FILE = /^Src\/(?:[\w-]+\/)*[\w-]+\.ts$/;
const SKIP_HP = new Set([
  'Src/Core/World.ts', 'Src/Core/CoreBridge.ts', 'Src/Core/Rules.ts', 'Src/Core/Audio.ts',
  'Src/Tools.ts', 'Src/UI/UI.ts', 'Src/Player/Controller.ts',
]);

function lineColAt(code, pos) {
  let line = 1, lineStart = 0;
  const limit = Math.max(0, Math.min(code.length, pos));
  for (let i = 0; i < limit; i++) {
    if (code.charCodeAt(i) === 10) { line++; lineStart = i + 1; }
  }
  return { line, column: limit - lineStart + 1 };
}

function lineStartsOf(code) {
  const starts = [0];
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function syntaxErrors(code) {
  const parsed = parseSync('draft.ts', code);
  if (!parsed.errors.length) return [];
  const starts = lineStartsOf(code);
  return parsed.errors.map(err => {
    const at = err.labels?.[0]?.start ?? 0;
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return { message: err.message, line: lo + 1, column: at - starts[lo] + 1, start: at, end: err.labels?.[0]?.end ?? at };
  });
}

function withHpQueries(rel, code, hp) {
  const parsed = parseSync(rel, code);
  if (parsed.errors.length) return code;
  const edits = [];
  const seen = new Set();
  const consider = node => {
    if (!node || node.type !== 'Literal' || typeof node.value !== 'string') return;
    const spec = node.value;
    if (!spec.startsWith('.') || seen.has(spec + ':' + node.start)) return;
    if (/[?&](raw|url)(?:&|$)/.test(spec) || /\.(?:css|json|blood|wasm)(?:\?|$)/.test(spec)) return;
    seen.add(spec + ':' + node.start);
    const target = resolveModulePath(rel, spec);
    if (!target || SKIP_HP.has(target) || !existsSync(resolve(target))) return;
    const text = spec + (spec.includes('?') ? '&' : '?') + 'hp=' + encodeURIComponent(hp);
    const endQuote = node.end - 1;
    if (code[endQuote] !== "'" && code[endQuote] !== '"') return;
    edits.push({ at: endQuote, text: text.slice(spec.length) });
  };
  for (const stmt of parsed.program.body) {
    if (stmt.type === 'ImportDeclaration' && stmt.importKind !== 'type') consider(stmt.source);
    else if ((stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportAllDeclaration') && stmt.exportKind !== 'type') consider(stmt.source);
  }
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'ImportExpression') consider(node.source);
    for (const [k, v] of Object.entries(node)) {
      if (k === 'loc' || k === 'typeAnnotation' || k === 'typeParameters' || k === 'returnType') continue;
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && typeof v.type === 'string') walk(v);
    }
  };
  walk(parsed.program);
  if (!edits.length) return code;
  let out = code;
  for (const e of edits.sort((a, b) => b.at - a.at)) out = out.slice(0, e.at) + e.text + out.slice(e.at);
  return out;
}

function atomicWrite(absPath, text) {
  const tmp = absPath + '.hexplan-tmp';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, absPath);
}

export function viewerServer() {
  const rootDir = process.cwd();
  const drafts = new Map();
  const backups = new Map();
  const undoStack = [];
  const diskCache = new Map();
  const instCache = new Map();
  let lastToolWrite = 0;
  let version = 1;

  const toRel = id => {
    const clean = String(id ?? '').split('?')[0].split('#')[0].replaceAll('\\', '/');
    const abs = isAbsolute(clean) ? resolve(clean) : resolve(rootDir, clean);
    return relative(rootDir, abs).replaceAll('\\', '/');
  };

  const checkRel = file => {
    const rel = String(file ?? '');
    if (!REL_FILE.test(rel)) throw Error('Yalnız Src altındaki TypeScript dosyaları düzenlenir: ' + rel);
    const abs = resolve(rootDir, rel);
    if (!existsSync(abs)) throw Error('Dosya bulunamadı: ' + rel);
    return rel;
  };

  const absPath = rel => resolve(rootDir, rel);

  const readDisk = rel => {
    const p = absPath(rel);
    const mtime = statSync(p).mtimeMs;
    const hit = diskCache.get(rel);
    if (hit && hit.mtime === mtime) return hit.code;
    const code = readFileSync(p, 'utf8');
    diskCache.set(rel, { mtime, code });
    return code;
  };

  const codeFor = rel => drafts.has(rel) ? drafts.get(rel) : readDisk(rel);

  const draftList = () => [...drafts.keys()].map(file => {
    const code = drafts.get(file);
    const disk = readDisk(file);
    return { file, hash: hash(code), base: hash(disk), backup: backups.has(file) };
  });

  const invalidateDeep = (server, rel) => {
    const target = absPath(rel).replaceAll('\\', '/').toLowerCase();
    const mods = [];
    for (const mod of server.moduleGraph.idToModuleMap?.values?.() ?? []) {
      const f = String(mod.file ?? '').replaceAll('\\', '/').toLowerCase();
      if (f && f === target) mods.push(mod);
    }
    for (const mod of server.moduleGraph.getModulesByFile?.(absPath(rel)) ?? []) mods.push(mod);
    for (const mod of new Set(mods)) {
      try { server.moduleGraph.invalidateModule(mod); } catch { void 0; }
    }
  };

  const invalidateAllDrafts = server => {
    for (const rel of drafts.keys()) invalidateDeep(server, rel);
  };

  const touch = server => {
    lastToolWrite = Date.now();
    version++;
    if (server) invalidateAllDrafts(server);
  };

  const pushUndo = changes => {
    undoStack.push({ changes });
    if (undoStack.length > 60) undoStack.shift();
  };

  const applyDraftMap = (rel, code) => {
    if (code === readDisk(rel)) drafts.delete(rel);
    else drafts.set(rel, code);
  };

  const enrichField = f => {
    for (const span of [f.target, f.exprSpan, f.constTarget?.span]) {
      if (span && typeof span.s === 'number') {
        const code = codeFor(span.f);
        const lc = lineColAt(code, span.s);
        span.line = lc.line;
        span.column = lc.column;
      }
    }
    return f;
  };

  const readBody = async req => {
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) if ((raw += chunk).length > 6e6) throw Error('İstek gövdesi çok büyük.');
    return raw ? JSON.parse(raw) : {};
  };

  return {
    name: 'hexplan-viewer-editor',
    apply: 'serve',
    enforce: 'pre',
    transform(code, id) {
      if (!id || id.startsWith('\0')) return undefined;
      const rel = toRel(id);
      if (!rel.startsWith('Src/') || !rel.endsWith('.ts') || rel.includes('..')) return undefined;
      const src = codeFor(rel);
      const qIndex = id.indexOf('?');
      const hp = qIndex >= 0 ? new URLSearchParams(id.slice(qIndex + 1)).get('hp') : null;
      const cacheKey = rel + '|' + hash(src) + '|' + (hp ?? '');
      const hit = instCache.get(cacheKey);
      if (hit) return hit;
      let outCode = src;
      let map = null;
      try {
        const inst = instrumentCode(rel, src);
        if (inst) {
          outCode = inst.code;
          map = inst.map;
        }
        if (hp !== null && /^\d+$/.test(hp)) outCode = withHpQueries(rel, outCode, hp);
      } catch (error) {
        console.warn('[hexplan-viewer] enstrümantasyon atlandı:', rel, error?.message);
        outCode = src;
        map = null;
      }
      const result = (outCode !== code || map) ? { code: outCode, map } : undefined;
      instCache.set(cacheKey, result);
      if (instCache.size > 120) instCache.delete(instCache.keys().next().value);
      return result;
    },
    configureServer(server) {
      const origSend = server.ws.send.bind(server.ws);
      server.ws.send = (...args) => {
        try {
          if (Date.now() - lastToolWrite < 2200) {
            const raw = args[0];
            const payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (payload && (payload.type === 'full-reload' || payload.type === 'js-update')) return;
          }
        } catch { void 0; }
        return origSend(...args);
      };

      server.middlewares.use((req, res, next) => {
        if (req.method === 'POST' && req.url?.startsWith('/__hexplan/shot?') && req.headers['x-hexplan-dev'] === '1') {
          const name = new URL(req.url, 'http://x').searchParams.get('ad') ?? '';
          const parts = [];
          let size = 0;
          req.on('data', chunk => { size += chunk.length; if (size > 30e6) req.destroy(); else parts.push(chunk); });
          req.on('end', () => {
            const ok = /^[\p{L}\p{N}-]+\.png$/u.test(name);
            if (ok) {
              mkdirSync(resolve('dev/model/shots'), { recursive: true });
              writeFileSync(resolve('dev/model/shots', name), Buffer.concat(parts));
            }
            res.writeHead(ok ? 204 : 400);
            res.end();
          });
          return;
        }
        next();
      });

      server.middlewares.use('/__hexplan/provenance', async (req, res) => {
        const reply = (status, body) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (req.headers['x-hexplan-dev'] !== '1') return reply(403, {});
        if (req.method !== 'POST') return reply(405, { ok: false, error: 'POST gerekli.' });
        try {
          const { payload } = await readBody(req);
          const result = resolveProvenance(payload ?? {}, codeFor);
          for (const list of [result.objectFields, result.materialFields, result.geometryFields]) {
            if (Array.isArray(list)) list.forEach(enrichField);
          }
          return reply(200, { ok: true, ...result, version });
        } catch (error) {
          return reply(200, { ok: false, error: error?.message ?? String(error) });
        }
      });

      server.middlewares.use('/__hexplan/code', async (req, res) => {
        const reply = (status, body) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        try {
          if (req.headers['x-hexplan-dev'] !== '1') return reply(403, { ok: false, error: 'Yetkisiz.' });
          if (req.method === 'GET') {
            const rel = checkRel(new URL(req.url, 'http://x').searchParams.get('file'));
            const disk = readDisk(rel);
            return reply(200, {
              ok: true, file: rel, code: codeFor(rel), diskCode: disk, hash: hash(disk), base: hash(disk),
              draft: drafts.has(rel), drafts: draftList(), version, backup: backups.has(rel),
            });
          }
          const body = await readBody(req);
          const action = body.action;

          if (action === 'discard-all') {
            const all = [...drafts.keys()];
            drafts.clear();
            touch(server);
            for (const rel of all) invalidateDeep(server, rel);
            return reply(200, { ok: true, drafts: draftList(), version, hashes: {} });
          }

          if (action === 'undo') {
            const entry = undoStack.pop();
            if (!entry) return reply(200, { ok: false, error: 'Geri alınacak taslak değişikliği yok.', drafts: draftList(), version });
            const changed = [];
            for (const ch of [...entry.changes].reverse()) {
              if (ch.prevDraft === null) drafts.delete(ch.file);
              else drafts.set(ch.file, ch.prevDraft);
              invalidateDeep(server, ch.file);
              changed.push(ch.file);
            }
            touch(server);
            return reply(200, { ok: true, changed, drafts: draftList(), version, hashes: Object.fromEntries(changed.map(f => [f, hash(codeFor(f))])) });
          }

          if (action === 'patch') {
            const { errors, files } = computePatchEdits(body.edits, codeFor);
            if (errors.length) return reply(200, { ok: false, errors, drafts: draftList(), version });
            pushUndo(files.map(f => ({ file: f.file, prevDraft: drafts.has(f.file) ? drafts.get(f.file) : null })));
            const changed = [];
            for (const f of files) {
              applyDraftMap(f.file, f.code);
              invalidateDeep(server, f.file);
              changed.push(f.file);
            }
            touch(server);
            return reply(200, {
              ok: true, changed, drafts: draftList(), version,
              count: files.reduce((sum, f) => sum + f.count, 0),
              files: files.map(f => ({ file: f.file, hash: hash(f.code), base: hash(readDisk(f.file)) })),
            });
          }

          if (action === 'discard') {
            const rel = checkRel(body.file);
            drafts.delete(rel);
            invalidateDeep(server, rel);
            version++;
            return reply(200, { ok: true, drafts: draftList(), version, hash: hash(codeFor(rel)), base: hash(readDisk(rel)), draft: drafts.has(rel) });
          }

          if (action === 'save') {
            const targets = new Map();
            if (typeof body.file === 'string') {
              const rel = checkRel(body.file);
              const nextCode = typeof body.code === 'string' ? body.code : codeFor(rel);
              if (typeof body.base === 'string' && hash(readDisk(rel)) !== body.base) {
                return reply(200, { ok: false, error: 'Dosya diskte dışarıdan değişmiş. Yenileyip tekrar deneyin.', base: hash(readDisk(rel)), drafts: draftList() });
              }
              targets.set(rel, nextCode);
            }
            if (body.all || (!body.file && body.all !== false)) {
              for (const [rel, code] of drafts) targets.set(rel, code);
            }
            for (const [rel, nextCode] of targets) {
              const errs = syntaxErrors(nextCode);
              if (errs.length) return reply(200, { ok: false, error: `${rel}:${errs[0].line}: ${errs[0].message}`, syntax: errs, drafts: draftList() });
            }
            const saved = [];
            const hashes = {};
            lastToolWrite = Date.now();
            for (const [rel, nextCode] of targets) {
              const p = absPath(rel);
              const disk = readFileSync(p, 'utf8');
              mkdirSync(resolve(rootDir, 'dev/model/backups'), { recursive: true });
              writeFileSync(resolve(rootDir, 'dev/model/backups', `${Date.now()}-${basename(rel)}.bak`), disk);
              backups.set(rel, { before: disk, after: hash(nextCode) });
              if (disk !== nextCode) atomicWrite(p, nextCode);
              diskCache.delete(rel);
              drafts.delete(rel);
              invalidateDeep(server, rel);
              saved.push(rel);
              hashes[rel] = hash(nextCode);
            }
            version++;
            return reply(200, { ok: true, saved, drafts: draftList(), version, hashes, base: saved.length === 1 ? hashes[saved[0]] : undefined });
          }

          if (action === 'revert') {
            const rels = typeof body.file === 'string' ? [checkRel(body.file)] : [...backups.keys()];
            const reverted = [];
            const skipped = [];
            const hashes = {};
            lastToolWrite = Date.now();
            for (const rel of rels) {
              const b = backups.get(rel);
              if (!b) { drafts.delete(rel); invalidateDeep(server, rel); continue; }
              const p = absPath(rel);
              const diskNow = readFileSync(p, 'utf8');
              if (hash(diskNow) !== b.after) {
                skipped.push(rel);
                continue;
              }
              atomicWrite(p, b.before);
              backups.delete(rel);
              drafts.delete(rel);
              diskCache.delete(rel);
              invalidateDeep(server, rel);
              reverted.push(rel);
              hashes[rel] = hash(b.before);
            }
            version++;
            return reply(200, {
              ok: skipped.length === 0, reverted, saved: reverted, skipped, hashes, drafts: draftList(), version,
              base: rels.length === 1 && hashes[rels[0]] ? hashes[rels[0]] : undefined,
              error: skipped.length ? 'Kayıttan sonra dışarıda değişen dosyalar geri alınmadı: ' + skipped.join(', ') : undefined,
            });
          }

          const rel = checkRel(body.file);
          const code = String(body.code ?? '');
          if (action === 'draft') {
            const errs = syntaxErrors(code);
            if (errs.length) {
              return reply(200, {
                ok: false, kind: 'syntax', errors: errs, syntax: errs, message: `${rel}:${errs[0].line}:${errs[0].column} ${errs[0].message}`,
                hash: hash(codeFor(rel)), base: hash(readDisk(rel)), draft: drafts.has(rel), drafts: draftList(), version,
              });
            }
            if (hash(readDisk(rel)) !== body.base && typeof body.base === 'string') {
              return reply(200, { ok: false, kind: 'conflict', error: 'Dosya dışarıda değişmiş. Yenile ve tekrar dene.', hash: hash(readDisk(rel)), base: hash(readDisk(rel)), drafts: draftList(), version });
            }
            pushUndo([{ file: rel, prevDraft: drafts.has(rel) ? drafts.get(rel) : null }]);
            applyDraftMap(rel, code);
            touch(server);
            return reply(200, { ok: true, hash: hash(codeFor(rel)), base: hash(readDisk(rel)), draft: drafts.has(rel), drafts: draftList(), version });
          }
          return reply(200, { ok: false, error: 'Bilinmeyen işlem: ' + action });
        } catch (error) {
          reply(200, { ok: false, error: error?.message ?? String(error) });
        }
      });
    },
  };
}
