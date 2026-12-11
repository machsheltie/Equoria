// Source reading for the R6 avatar firewall (Equoria-e31ko.1): comments stripped with
// strings, templates and regex kept, and the import sites of a stripped source.

const regexPrefixChars = new Set('(,=:[!&|?{};+-*%<>~^'.split(''));
const regexPrefixWords = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'delete',
  'void',
  'throw',
  'new',
  'instanceof',
  'yield',
  'await',
]);

/**
 * Source text with comments replaced by spaces (newlines kept so line numbers hold).
 * Strings, template literals (with nested `${}` expressions) and regex literals are kept
 * verbatim. Returns null when a string, template, regex or block comment is unterminated
 * (the caller fails closed).
 */
export function stripComments(src) {
  const n = src.length;
  const stack = []; // 'b' = code brace, 't' = template expression brace
  let out = '';
  let i = 0;
  let lastSig = '';
  let lastWord = '';
  let inTemplate = false;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (inTemplate) {
      if (c === '\\') {
        out += src.slice(i, i + 2);
        i += 2;
      } else if (c === '`') {
        out += c;
        i += 1;
        inTemplate = false;
        lastSig = '`';
        lastWord = '';
      } else if (c === '$' && d === '{') {
        out += '${';
        i += 2;
        stack.push('t');
        inTemplate = false;
        lastSig = '{';
        lastWord = '';
      } else {
        out += c;
        i += 1;
      }
      continue;
    }
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') {
        i += 1;
      }
    } else if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end === -1) {
        return null;
      }
      out += src.slice(i, end + 2).replace(/[^\n]/g, ' ');
      i = end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') {
          j += 1;
        } else if (src[j] === '\n') {
          return null;
        }
        j += 1;
      }
      if (j >= n) {
        return null;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSig = c;
      lastWord = '';
    } else if (c === '`') {
      out += c;
      i += 1;
      inTemplate = true;
    } else if (
      c === '/' &&
      (lastSig === '' || regexPrefixChars.has(lastSig) || regexPrefixWords.has(lastWord))
    ) {
      let j = i + 1;
      let inClass = false;
      while (j < n && (src[j] !== '/' || inClass)) {
        if (src[j] === '\\') {
          j += 1;
        } else if (src[j] === '[') {
          inClass = true;
        } else if (src[j] === ']') {
          inClass = false;
        } else if (src[j] === '\n') {
          return null;
        }
        j += 1;
      }
      if (j >= n) {
        return null;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSig = ')';
      lastWord = '';
    } else {
      if (c === '{') {
        stack.push('b');
      } else if (c === '}') {
        if (stack.pop() === 't') {
          out += c;
          i += 1;
          inTemplate = true;
          continue;
        }
      }
      out += c;
      i += 1;
      if (/\s/.test(c)) {
        continue;
      }
      if (/[\w$]/.test(c)) {
        lastWord = /[\w$]/.test(src[i - 2] ?? '') ? lastWord + c : c;
        lastSig = c;
      } else {
        lastSig = c;
        lastWord = '';
      }
    }
  }
  return inTemplate || stack.includes('t') ? null : out;
}

export function parseImportClause(clause) {
  const names = new Set();
  const text = clause.trim();
  if (text === '') {
    return names;
  }
  if (/\*\s*as\s+/.test(text)) {
    names.add('*');
    return names;
  }
  const braced = /\{([\s\S]*)\}/.exec(text);
  const head = braced ? text.slice(0, braced.index).replace(/,\s*$/, '').trim() : text;
  if (head !== '') {
    names.add('default');
  }
  if (braced) {
    for (const part of braced[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)[0]
        .trim();
      if (name !== '') {
        names.add(name);
      }
    }
  }
  return names;
}

/**
 * Import sites of a comment-stripped source: static imports, `export … from`, literal
 * dynamic imports. Each is { spec, line, names: Set, reexports: [{ exported, from }]|null }.
 */
export function importSites(code) {
  const sites = [];
  const staticRe = /(^|[\n;}])\s*import\s+(?:([^'";]*?)\s*from\s*)?(['"])([^'"\n]+)\3/g;
  for (const m of code.matchAll(staticRe)) {
    sites.push({
      spec: m[4],
      line: lineOf(code, m.index + m[1].length),
      names: m[2] === undefined ? new Set() : parseImportClause(m[2]),
      reexports: null,
    });
  }
  const exportRe =
    /(^|[\n;}])\s*export\s+(\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*(['"])([^'"\n]+)\3/g;
  for (const m of code.matchAll(exportRe)) {
    const reexports = [];
    if (m[2].startsWith('*')) {
      reexports.push({ exported: '*', from: '*' });
    } else {
      for (const part of m[2].slice(1, -1).split(',')) {
        const [from, exported] = part.trim().split(/\s+as\s+/);
        if (from) {
          reexports.push({ exported: (exported ?? from).trim(), from: from.trim() });
        }
      }
    }
    sites.push({
      spec: m[4],
      line: lineOf(code, m.index + m[1].length),
      names: new Set(),
      reexports,
    });
  }
  for (const m of code.matchAll(/\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g)) {
    sites.push({ spec: m[2], line: lineOf(code, m.index), names: new Set(['*']), reexports: null });
  }
  return sites;
}

export const hasNonLiteralImport = (code) => /\bimport\s*\(\s*(?!['"])/.test(code);
export const lineOf = (text, index) => text.slice(0, index).split('\n').length;
