import fs from 'node:fs';
import path from 'node:path';

const SOURCE_EXT = new Set(['.ts', '.tsx', '.mts', '.cts']);
const SKIP = new Set(['node_modules', 'dist', 'build', 'coverage', 'target', 'src-tauri', 'src_target']);
const posix = (p) => p.split(path.sep).join('/');
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

function findFiles(root, targets, extensions, warnings) {
  const files = new Set();
  function visit(full) {
    const st = fs.lstatSync(full);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || SKIP.has(entry.name) || entry.isSymbolicLink()) continue;
        visit(path.join(full, entry.name));
      }
    } else if (st.isFile() && extensions.has(path.extname(full).toLowerCase())) files.add(full);
  }
  for (const target of targets) {
    try {
      const full = fs.realpathSync(path.resolve(root, target));
      if (!inside(root, full)) throw Error('Proje dışındaki konum atlandı');
      visit(full);
    } catch (error) {
      warnings.push({ file: String(target), message: error.code === 'ENOENT' ? 'Tarama konumu bulunamadı' : error.message });
    }
  }
  return [...files].sort((a, b) => a.localeCompare(b, 'tr'));
}

export function commentPlan({ root = process.cwd(), targets = ['Src', 'index.html'], all = false, compact = false }, cleanText, extensions) {
  root = fs.realpathSync(root);
  const warnings = [], items = [];
  const files = findFiles(root, targets, extensions, warnings);
  for (const full of files) {
    const file = posix(path.relative(root, full));
    try {
      const before = fs.readFileSync(full, 'utf8');
      const result = cleanText(before, path.extname(full).toLowerCase(), { all, keepLayout: !compact });
      if (result.error) { warnings.push({ file, message: result.error }); continue; }
      if (!result.count || result.text === before) continue;
      items.push({ file, before, after: result.text, count: result.count, details: [] });
    } catch (error) { warnings.push({ file, message: error.message }); }
  }
  return { scanned: files.length, warnings, items };
}

function actualTarget(base) {
  const known = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'];
  const ext = path.extname(base).toLowerCase();
  const mapped = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }[ext] || [];
  const possible = [base, ...mapped.map((x) => base.slice(0, -ext.length) + x)];
  if (!known.includes(ext)) possible.push(...known.map((x) => base + x), ...known.map((x) => path.join(base, 'index' + x)));
  for (const name of possible) {
    try {
      // Existing directories or assets may have a custom resolver; leave intact.
      if (fs.existsSync(name)) return name;
    } catch {}
  }
  return null;
}

function specFor(file, target, oldSpec, normalize) {
  let rel = posix(path.relative(path.dirname(file), target));
  const ext = path.extname(rel).toLowerCase(), oldExt = path.extname(oldSpec).toLowerCase();
  if (SOURCE_EXT.has(ext)) {
    if (![...SOURCE_EXT, '.js', '.jsx', '.mjs', '.cjs'].includes(oldExt) || (normalize && ['.ts', '.tsx'].includes(oldExt))) rel = rel.slice(0, -ext.length);
    else if (['.js', '.jsx', '.mjs', '.cjs'].includes(oldExt)) rel = rel.slice(0, -ext.length) + oldExt;
  }
  return rel.startsWith('.') ? rel : './' + rel;
}

// TypeScript's native compiler releases can expose only version metadata.
// Conservative lexical fallback: accept actual import/export forms, never strings
// or comments containing lookalike import text.
export function scanImportLiterals(source) {
  const tokens = [], n = source.length;
  const id = (c) => !!c && /[A-Za-z0-9_$]/.test(c);
  function quoted(i) {
    const q = source[i]; let j = i + 1;
    while (j < n) {
      if (source[j] === '\\') { j += 2; continue; }
      if (source[j] === q) return j + 1;
      if (source[j] === '\n' || source[j] === '\r') return j;
      j++;
    }
    return n;
  }
  function commentEnd(i) {
    if (source[i + 1] === '/') { const end = source.indexOf('\n', i + 2); return end < 0 ? n : end; }
    const end = source.indexOf('*/', i + 2); return end < 0 ? n : end + 2;
  }
  function template(i) {
    let j = i + 1;
    while (j < n) {
      if (source[j] === '\\') { j += 2; continue; }
      if (source[j] === '`') return j + 1;
      if (source[j] === '$' && source[j + 1] === '{') {
        j += 2; let depth = 1;
        while (j < n && depth) {
          const c = source[j];
          if (c === '"' || c === "'") { j = quoted(j); continue; }
          if (c === '`') { j = template(j); continue; }
          if (c === '/' && ['/', '*'].includes(source[j + 1])) { j = commentEnd(j); continue; }
          if (c === '{') depth++; else if (c === '}') depth--;
          j++;
        }
      } else j++;
    }
    return n;
  }
  for (let i = 0; i < n;) {
    const c = source[i], next = source[i + 1], prev = tokens.at(-1)?.value;
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && (next === '/' || next === '*')) { i = commentEnd(i); continue; }
    if (c === '"' || c === "'") {
      const end = quoted(i), closed = source[end - 1] === c;
      const raw = source.slice(i + 1, end - 1);
      // Escaped or multiline specifiers need a full parser; leave them alone.
      tokens.push({ kind: closed && !raw.includes('\\') ? 'string' : 'opaque', value: raw, start: i, end });
      i = Math.max(i + 1, end); continue;
    }
    if (c === '`') { const end = template(i); tokens.push({kind:'opaque',value:'template'}); i = end; continue; }
    if (c === '/' && (!prev || ['=','(', '[','{',',',':',';','return','throw','=>','!','?','&&','||'].includes(prev))) {
      let j = i + 1, inClass = false, closed = false;
      while (j < n && !/[\r\n]/.test(source[j])) {
        if (source[j] === '\\') { j += 2; continue; }
        if (source[j] === '[') inClass = true; else if (source[j] === ']') inClass = false;
        else if (source[j] === '/' && !inClass) { j++; while (id(source[j])) j++; closed = true; break; }
        j++;
      }
      if (closed) { tokens.push({kind:'opaque',value:'regex'}); i = j; continue; }
    }
    if (id(c)) { let j = i + 1; while (id(source[j])) j++; tokens.push({kind:'id',value:source.slice(i,j),start:i,end:j});i=j;continue; }
    const two = source.slice(i,i+2);if(['=>','?.','&&','||'].includes(two)){tokens.push({kind:'symbol',value:two});i+=2;continue;}
    tokens.push({kind:'symbol',value:c,start:i,end:i+1});i++;
  }
  const found = [], seen = new Set();
  const add = (t) => { if(t?.kind==='string'&&!seen.has(t.start)){seen.add(t.start);found.push({text:t.value,start:t.start,end:t.end,line:source.slice(0,t.start).split('\n').length});} };
  let depth = 0;
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i],v=t.value,prev=tokens[i-1]?.value,next=tokens[i+1];
    if(t.kind==='symbol'){if(v==='{')depth++;else if(v==='}')depth=Math.max(0,depth-1);continue;}
    if(t.kind!=='id'||(v!=='import'&&v!=='export')||prev==='.'||prev==='?.')continue;
    if(v==='import'&&next?.value==='('){if([')',','].includes(tokens[i+3]?.value))add(tokens[i+2]);continue;}
    if(depth!==0)continue;
    if(v==='import'&&next?.kind==='string'){add(next);continue;}
    if(v==='export'&&(!['{','*','type'].includes(next?.value)||(next.value==='type'&&!['{','*'].includes(tokens[i+2]?.value))))continue;
    let braces=0;
    for(let j=i+1;j<Math.min(tokens.length,i+200);j++){
      const q=tokens[j],value=q.value;
      if(q.kind==='symbol'){if(value==='{')braces++;else if(value==='}')braces--;if(value===';'&&braces===0)break;}
      if(braces===0&&q.kind==='id'&&value==='from'){add(tokens[j+1]);break;}
      if(braces===0&&v==='import'&&value==='require'&&tokens[j+1]?.value==='('){if(tokens[j+3]?.value===')')add(tokens[j+2]);break;}
      if(braces===0&&q.kind==='id'&&['import','export','const','let','function','class'].includes(value))break;
    }
  }
  return found;
}

export async function importPlan({ root = process.cwd(), targets = ['Src', 'dev'], aliases = true, normalize = false } = {}) {
  root = fs.realpathSync(root);
  const module = await import('typescript');
  const ts = module.default || module;
  const astAvailable = typeof ts.createSourceFile === 'function' && !!ts.ScriptTarget;
  const warnings = [], items = [];
  const files = findFiles(root, targets, SOURCE_EXT, warnings);
  const pool = new Set([...files, ...findFiles(root, ['Src', 'dev'].filter((d) => fs.existsSync(path.join(root, d))), SOURCE_EXT, [])]);
  const names = new Map();
  const fold = (s) => process.platform === 'win32' ? s.toLowerCase() : s;
  for (const f of pool) {
    const name = path.basename(f, path.extname(f));
    for (const key of new Set([name, ...(name === 'index' ? [path.basename(path.dirname(f))] : [])])) {
      const k = fold(key);
      if (!names.has(k)) names.set(k, []);
      names.get(k).push(f);
    }
  }
  const alias = { TestArena: 'RoomOverrides' };
  for (const full of files) {
    const file = posix(path.relative(root, full));
    try {
      const before = fs.readFileSync(full, 'utf8');
      const changes = [];
      function inspect(literal) {
        if (!literal || !/^\.{1,2}[\\/]/.test(literal.text)) return;
        const source = literal.text, match = /^(.*?)([?#].*)?$/.exec(source), spec = match[1], suffix = match[2] || '';
        const {start,line,end} = literal;
        const current = actualTarget(path.resolve(path.dirname(full), spec));
        let target = current;
        if (current && !(normalize && /\.tsx?$/i.test(spec))) return;
        if (!current) {
          const name = path.basename(spec).replace(/\.(?:tsx?|mts|cts|jsx?|mjs|cjs)$/i, '');
          const direct = names.get(fold(name)) || [];
          const alternatives = direct.length ? direct : aliases && alias[name] ? names.get(fold(alias[name])) || [] : [];
          if (alternatives.length !== 1) {
            warnings.push({ file, line, message: alternatives.length ? 'Birden fazla aday: ' + source : 'Bulunamadı: ' + source, candidates: alternatives.map((x) => posix(path.relative(root, x))) });
            return;
          }
          target = alternatives[0];
        }
        if (!inside(root, target) || target === full) return;
        const to = specFor(full, target, spec, normalize) + suffix;
        if (to === source) return;
        const q = before[start], escaped = to.replace(/\\/g, '\\\\').split(q).join('\\' + q);
        changes.push({ start: start + 1, end: end - 1, replacement: escaped, line, from: source, to, target: posix(path.relative(root, target)) });
      }
      if (astAvailable) {
        const ast = ts.createSourceFile(full, before, ts.ScriptTarget.Latest, true);
        function fromNode(node) {
          if(!node || !ts.isStringLiteralLike(node))return;
          const start=node.getStart(ast);
          inspect({text:node.text,start,end:node.getEnd(),line:ast.getLineAndCharacterOfPosition(start).line+1});
        }
        function visit(node) {
          if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) fromNode(node.moduleSpecifier);
          else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) fromNode(node.arguments[0]);
          else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) fromNode(node.moduleReference.expression);
          ts.forEachChild(node, visit);
        }
        visit(ast);
      } else for (const literal of scanImportLiterals(before)) inspect(literal);
      if (!changes.length) continue;
      let after = before;
      for (const change of [...changes].sort((a, b) => b.start - a.start)) after = after.slice(0, change.start) + change.replacement + after.slice(change.end);
      items.push({ file, before, after, count: changes.length, details: changes.map(({ line, from, to, target }) => ({ line, from, to, target })) });
    } catch (error) { warnings.push({ file, message: error.message }); }
  }
  return { scanned: files.length, items, warnings };
}
