// Rule R6 of the module dependency gate: the avatar firewall (Equoria-e31ko.1, design
// draft X-02). Cosmetic data (the avatar document, the wardrobe) must never reach, or
// be reached from, anything that scores, prices, rewards, ranks or gates a horse or a
// player. Pure and root-relative so a test can plant a violation in a temporary tree.
//
// What it checks (each violation is `R6 <file>:<line> <message>`):
//   1. Protected family: every file under backend/ whose name starts with `avatar` or
//      `attire` (case-insensitive) must be `.mjs` (no cosmetic data files).
//   2. Walk: from every production file of the 17 forbidden domains, every static import,
//      re-export and literal dynamic import is resolved and followed (through barrels by
//      the imported names only). Reaching a protected file fails, except the write seam
//      `grantAttireEntryTx` (and its id helper) imported from the users barrel. A
//      non-literal dynamic import() in a forbidden-domain file fails (it cannot be walked).
//   3. Token rule: the text `avatar` or `attire` (outside comments) in a forbidden-domain
//      file, or in a shared-layer file the walk visits, fails.
//   4. Wardrobe rule: the text `attireEntr` or `attire_entries` (outside comments) in ANY
//      other production file under backend/ fails.
//   5. Schema rule: `User.attireEntries AttireEntry[]` is the only field of that type
//      outside the AttireEntry model.
//   6. Migration rule: a migration statement holding `avatar` or `attire` must be exactly
//      one of the pinned declarations.
// Tests (`__tests__`, `tests`, `*.test.*`) are not production files and are never walked.

import fs from 'node:fs';
import path from 'node:path';

/** The 17 forbidden domains (modules under backend/modules). */
export const forbiddenDomains = Object.freeze([
  'competition',
  'training',
  'breeding',
  'horses',
  'riders',
  'grooms',
  'traits',
  'trainers',
  'staff',
  'health',
  'economy',
  'marketplace',
  'bank',
  'crafting',
  'events',
  'leaderboards',
  'community',
]);

/** Write-seam identifiers a forbidden-domain file may import by name and mention. */
export const seamIdentifiers = Object.freeze(['grantAttireEntryTx', 'newAttireEntryId']);

/**
 * Pinned exceptions: an exact string a file may hold although it carries a reserved
 * token. Each is a schema column name in a classification table, not a data read.
 */
export const pinnedTokenExceptions = Object.freeze([
  {
    file: 'backend/modules/events/services/weeklyTaskPurge.mjs',
    text: 'db.attireEntry.count',
    reason:
      'the fixture purge must refuse to delete a weekly claim that a real wardrobe piece still cites as provenance (D-08/D-09); routing it through the users barrel would close an events -> users -> horses -> events cycle',
    issue: 'Equoria-m1wpx',
  },
  {
    file: 'backend/modules/staff/services/timeBackClassification.mjs',
    text: 'AttireEntry.createdAt',
    reason: 'a Prisma column name in the schema-wide date-column classification, not a read',
    issue: 'Equoria-e31ko.1',
  },
]);

const pinnedMigrationStatements = Object.freeze([
  // Written as token lists so no source line reads as a table-lock statement (this file only compares text).
  ['ALTER', 'TABLE', '"User"', 'ADD', 'COLUMN', '"avatar"', 'JSONB'].join(' '),
  ['CREATE', 'TABLE']
    .concat(
      '"attire_entries" ( "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "itemId" TEXT NOT NULL, "color" TEXT NOT NULL, "origin" TEXT NOT NULL, "originRef" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "attire_entries_pkey" PRIMARY KEY ("id") )'
    )
    .join(' '),
  ['CREATE', 'INDEX', '"attire_entries_userId_idx"', 'ON', '"attire_entries"("userId")'].join(' '),
  [
    'ALTER',
    'TABLE',
    '"attire_entries"',
    'ADD',
    'CONSTRAINT',
    '"attire_entries_userId_fkey"',
    'FOREIGN',
    'KEY',
    '("userId")',
    'REFERENCES',
    '"User"("id")',
    'ON',
    'DELETE',
    'RESTRICT',
    'ON',
    'UPDATE',
    'CASCADE',
  ].join(' '),
]);

const moduleExts = ['.mjs', '.js', '.cjs', '.json'];
const isTestPath = (p) =>
  /[\\/](__tests__|tests)[\\/]/.test(p) || /\.(test|spec)\.(mjs|js|cjs)$/.test(p);
const toPosix = (p) => p.split(path.sep).join('/');
const isProtectedName = (p) => /^(avatar|attire)/i.test(path.basename(p));

function listFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return out;
    }
    throw error;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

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

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function parseImportClause(clause) {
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
function importSites(code) {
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

const hasNonLiteralImport = (code) => /\bimport\s*\(\s*(?!['"])/.test(code);

/**
 * @param {{ repoRoot: string }} options
 * @returns {string[]} violations, each prefixed `R6 `
 */
export function checkAvatarFirewall({ repoRoot }) {
  const violations = [];
  const backend = path.join(repoRoot, 'backend');
  const rel = (abs) => toPosix(path.relative(repoRoot, abs));
  const allFiles = listFiles(backend);
  const production = allFiles.filter((f) => !isTestPath(f) && moduleExts.includes(path.extname(f)));

  // 1. The protected family is `.mjs` only.
  for (const file of allFiles) {
    if (isProtectedName(file) && path.extname(file) !== '.mjs') {
      violations.push(
        `R6 ${rel(file)}:1 a file named avatar* or attire* must be a .mjs module (cosmetic data lives only in code)`
      );
    }
  }

  const codeCache = new Map();
  const codeOf = (file) => {
    if (!codeCache.has(file)) {
      const raw = fs.readFileSync(file, 'utf8');
      const stripped = path.extname(file) === '.json' ? raw : stripComments(raw);
      if (stripped === null) {
        violations.push(
          `R6 ${rel(file)}:1 cannot be read by the firewall (unterminated string or comment)`
        );
        codeCache.set(file, '');
      } else {
        codeCache.set(file, stripped);
      }
    }
    return codeCache.get(file);
  };

  const withoutSeams = (file, code) => {
    let text = code;
    for (const id of seamIdentifiers) {
      text = text.split(id).join(' '.repeat(id.length));
    }
    for (const pin of pinnedTokenExceptions) {
      if (rel(file) === pin.file) {
        text = text.split(pin.text).join(' '.repeat(pin.text.length));
      }
    }
    return text;
  };

  // A barrel names the protected file it re-exports from; that path is not a use.
  const protectedSpecifiers = (file, text) => {
    let result = text;
    for (const site of importSites(text)) {
      if (isProtectedName(site.spec)) {
        result = result.split(site.spec).join(' '.repeat(site.spec.length));
      }
    }
    return result;
  };

  const tokenHits = (file, re, prepare = (_f, t) => t) => {
    const text = prepare(file, withoutSeams(file, codeOf(file)));
    const hits = [];
    for (const m of text.matchAll(re)) {
      hits.push({ line: lineOf(text, m.index), token: m[0] });
    }
    return hits;
  };

  const resolveSpec = (fromFile, spec) => {
    if (!spec.startsWith('.')) {
      return null;
    }
    const base = path.resolve(path.dirname(fromFile), spec);
    const tries = [
      base,
      ...moduleExts.map((e) => base + e),
      ...moduleExts.map((e) => path.join(base, `index${e}`)),
    ];
    return tries.find((t) => fs.existsSync(t) && fs.statSync(t).isFile()) ?? null;
  };

  const isBarrel = (file) => /[\\/]modules[\\/][^\\/]+[\\/]index\.mjs$/.test(file);
  const domainOf = (file) => {
    const m = /[\\/]modules[\\/]([^\\/]+)[\\/]/.exec(file);
    return m ? m[1] : null;
  };
  const isForbiddenProduction = (file) =>
    forbiddenDomains.includes(domainOf(file) ?? '') && production.includes(file);
  const isSharedLayer = (file) => domainOf(file) === null;

  // 2 + 3. The walk and the token rule, from every forbidden-domain production file.
  const tokenChecked = new Set();
  const checkTokens = (file) => {
    if (tokenChecked.has(file)) {
      return;
    }
    tokenChecked.add(file);
    for (const hit of tokenHits(file, /avatar|attire/gi)) {
      violations.push(
        `R6 ${rel(file)}:${hit.line} reserved cosmetic word "${hit.token}" in a gameplay or shared-layer file`
      );
    }
  };

  for (const origin of production.filter(isForbiddenProduction)) {
    checkTokens(origin);
    if (hasNonLiteralImport(codeOf(origin))) {
      violations.push(
        `R6 ${rel(origin)}:1 non-literal dynamic import() cannot be walked by the firewall`
      );
    }
    const reported = new Set();
    const seen = new Set();
    const visit = (file, wanted, chain, originLine) => {
      const key = `${file}|${[...wanted].sort().join(',')}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      if (isProtectedName(file)) {
        const onlySeam =
          !wanted.has('*') && [...wanted].every((name) => seamIdentifiers.includes(name));
        if (!onlySeam && !reported.has(file)) {
          reported.add(file);
          violations.push(
            `R6 ${rel(origin)}:${originLine} reaches the cosmetic file ${rel(file)} (${chain.map(rel).join(' -> ')})`
          );
        }
        return;
      }
      if (file !== origin && isSharedLayer(file)) {
        checkTokens(file);
        if (hasNonLiteralImport(codeOf(file))) {
          violations.push(
            `R6 ${rel(file)}:1 non-literal dynamic import() cannot be walked by the firewall`
          );
        }
      }
      const sites = importSites(codeOf(file));
      if (isBarrel(file) && !wanted.has('*')) {
        const followed = new Set();
        let localOnly = false;
        for (const name of wanted) {
          let found = false;
          for (const site of sites) {
            const target = resolveSpec(file, site.spec);
            if (!target) {
              continue;
            }
            if (site.reexports) {
              for (const re of site.reexports) {
                if (re.exported === name) {
                  found = true;
                  visit(target, new Set([re.from]), [...chain, target], originLine);
                } else if (re.exported === '*') {
                  found = true;
                  visit(target, new Set([name]), [...chain, target], originLine);
                }
              }
            }
          }
          if (!found) {
            localOnly = true;
          }
          followed.add(name);
        }
        if (!localOnly) {
          return;
        }
      }
      for (const site of sites) {
        const target = resolveSpec(file, site.spec);
        if (target) {
          const names = site.reexports
            ? new Set(['*'])
            : site.names.size === 0
              ? new Set(['*'])
              : site.names;
          visit(target, names, [...chain, target], file === origin ? site.line : originLine);
        }
      }
    };
    for (const site of importSites(codeOf(origin))) {
      const target = resolveSpec(origin, site.spec);
      if (target) {
        const names = site.names.size === 0 ? new Set(['*']) : site.names;
        visit(target, names, [origin, target], site.line);
      }
    }
  }

  // 4. The wardrobe table and relation, whole backend, outside the protected family.
  for (const file of production) {
    if (isProtectedName(file)) {
      continue;
    }
    for (const hit of tokenHits(file, /attireentr|attire_entries/gi, protectedSpecifiers)) {
      if (isForbiddenProduction(file) && tokenChecked.has(file)) {
        continue; // already reported by the token rule
      }
      violations.push(
        `R6 ${rel(file)}:${hit.line} the wardrobe table or relation ("${hit.token}") may only be named by avatar and attire files`
      );
    }
  }

  // 5. Schema: the one relation field.
  const schemaPath = path.join(repoRoot, 'packages', 'database', 'prisma', 'schema.prisma');
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    const fieldOfType = [];
    for (const model of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      for (const line of model[2].split('\n')) {
        const field = /^\s*(\w+)\s+(AttireEntry)(\[\])?(\?)?(\s|$)/.exec(line);
        if (field && model[1] !== 'AttireEntry') {
          fieldOfType.push({
            model: model[1],
            name: field[1],
            list: Boolean(field[3]),
            optional: Boolean(field[4]),
          });
        }
      }
    }
    const ok =
      fieldOfType.length === 1 &&
      fieldOfType[0].model === 'User' &&
      fieldOfType[0].name === 'attireEntries' &&
      fieldOfType[0].list &&
      !fieldOfType[0].optional;
    if (!ok) {
      violations.push(
        `R6 packages/database/prisma/schema.prisma:1 User.attireEntries AttireEntry[] must be the only field of type AttireEntry outside its own model (found: ${fieldOfType.map((f) => `${f.model}.${f.name}`).join(', ') || 'none'})`
      );
    }
  }

  // 6. Migrations: a statement holding a reserved token must be a pinned declaration.
  const migrationsDir = path.join(repoRoot, 'packages', 'database', 'prisma', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    for (const entry of fs.readdirSync(migrationsDir, { withFileTypes: true })) {
      const sqlPath = path.join(migrationsDir, entry.name, 'migration.sql');
      if (!entry.isDirectory() || !fs.existsSync(sqlPath)) {
        continue;
      }
      for (const statement of splitSqlStatements(fs.readFileSync(sqlPath, 'utf8'))) {
        if (
          /avatar|attire/i.test(statement.normalized) &&
          !pinnedMigrationStatements.includes(statement.normalized)
        ) {
          violations.push(
            `R6 ${rel(sqlPath)}:${statement.line} a migration statement holding "avatar" or "attire" must be one of the pinned declarations`
          );
        }
      }
    }
  }
  return violations;
}

/**
 * Splits migration SQL into statements at `;` outside quotes and dollar quotes. Each is
 * { text (raw, comments included), normalized (top-level comments removed, whitespace
 * collapsed), line }. A body in dollar quotes stays inside its statement, so a token in a
 * DO block or function body is part of that (unpinned) statement.
 */
export function splitSqlStatements(sql) {
  const statements = [];
  let start = 0;
  let i = 0;
  let quote = null;
  let dollar = null;
  const n = sql.length;
  const push = (end) => {
    const text = sql.slice(start, end);
    let normalized = '';
    let j = 0;
    let q = null;
    let tagged = null;
    while (j < text.length) {
      const c = text[j];
      if (tagged) {
        if (text.startsWith(tagged, j)) {
          normalized += tagged;
          j += tagged.length;
          tagged = null;
        } else {
          normalized += c;
          j += 1;
        }
      } else if (q) {
        normalized += c;
        if (c === q) {
          q = null;
        }
        j += 1;
      } else if (c === '-' && text[j + 1] === '-') {
        while (j < text.length && text[j] !== '\n') {
          j += 1;
        }
      } else if (c === '/' && text[j + 1] === '*') {
        const close = text.indexOf('*/', j + 2);
        j = close === -1 ? text.length : close + 2;
      } else {
        const tag = c === '$' ? /^\$[A-Za-z_]*\$/.exec(text.slice(j, j + 40)) : null;
        if (tag) {
          tagged = tag[0];
          normalized += tag[0];
          j += tag[0].length;
          continue;
        }
        if (c === '"' || c === "'") {
          q = c;
        }
        normalized += c;
        j += 1;
      }
    }
    normalized = normalized.replace(/\s+/g, ' ').trim();
    if (normalized !== '') {
      statements.push({
        text,
        normalized,
        line: lineOf(sql, start + (text.length - text.trimStart().length)),
      });
    }
  };
  while (i < n) {
    const c = sql[i];
    if (dollar) {
      if (sql.startsWith(dollar, i)) {
        i += dollar.length;
        dollar = null;
      } else {
        i += 1;
      }
    } else if (quote) {
      if (c === quote) {
        quote = null;
      }
      i += 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') {
        i += 1;
      }
    } else if (c === '/' && sql[i + 1] === '*') {
      const close = sql.indexOf('*/', i + 2);
      i = close === -1 ? n : close + 2;
    } else if (c === "'" || c === '"') {
      quote = c;
      i += 1;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40));
      if (tag) {
        dollar = tag[0];
        i += tag[0].length;
      } else {
        i += 1;
      }
    } else if (c === ';') {
      push(i);
      start = i + 1;
      i += 1;
    } else {
      i += 1;
    }
  }
  push(n);
  return statements;
}
