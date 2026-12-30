const SCRIPT_EXT = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const REGEX_TOKENS = new Set(['(', '[', '{', ',', ';', ':', '=', '!', '&', '|', '?', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_KEYWORDS = new Set(['return', 'throw', 'case', 'typeof', 'in', 'of', 'new', 'delete', 'void', 'await', 'yield', 'else', 'do', 'instanceof']);
const FUNCTION_DECL = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*[A-Za-z_$][\w$]*\s*\(/gm;
const FUNCTION_ASSIGN = /^(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*(?:\s*:[^=]+)?\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/gm;
const BLOOD_FN = /^\s*(?:(?:pub|static|extern|inline|unsafe)\s+)*fn\s+[A-Za-z_]\w*\s*\(/gm;

export const isScript = (ext) => SCRIPT_EXT.has(ext);
export const isBlood = (ext) => ext === '.blood';

const blank = (text, from, to) => text.slice(from, to).replace(/[^\n]/g, ' ');

function scanRegex(text, start) {
  let j = start + 1;
  let inClass = false;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) { j++; break; }
    else if (ch === '\n') return start;
    j++;
  }
  if (text[j - 1] !== '/') return start;
  while (j < text.length && /[a-z]/i.test(text[j])) j++;
  return j;
}

export function stripLiterals(text) {
  let out = '';
  let i = 0;
  let last = '';
  let word = '';
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      out += blank(text, i, j);
      i = j;
      continue;
    }
    if (c === '/' && next === '*') {
      let j = text.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      out += blank(text, i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === c) { j++; break; }
        j++;
      }
      j = Math.min(j, n);
      out += blank(text, i, j);
      i = j;
      last = c;
      word = '';
      continue;
    }
    if (c === '/' && (REGEX_TOKENS.has(last) || REGEX_KEYWORDS.has(word))) {
      const j = scanRegex(text, i);
      if (j > i + 1) {
        out += blank(text, i, j);
        i = j;
        last = '/';
        word = '';
        continue;
      }
    }
    out += c;
    if (/[A-Za-z_$0-9]/.test(c)) word += c;
    else if (!/\s/.test(c)) { last = c; word = ''; }
    i++;
  }
  return out;
}

function scriptParts(text) {
  const parts = [text];
  for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(match[1])) parts.push(match[2]);
  }
  return parts;
}

export function countMainFunctions(text) {
  let count = 0;
  for (const part of scriptParts(text)) {
    const code = stripLiterals(part);
    count += (code.match(FUNCTION_DECL) || []).length;
    count += (code.match(FUNCTION_ASSIGN) || []).length;
  }
  return count;
}

export function countBloodFunctions(text) {
  return (stripLiterals(text).match(BLOOD_FN) || []).length;
}
