#!/usr/bin/env node
/**
 * Equoria-bumpp doctrine check: a test's deleteMany/updateMany must never be
 * filtered by a value that can be undefined.
 *
 * Prisma treats an undefined filter value as "no filter". So
 *   prisma.user.deleteMany({ where: { id: entrant?.id } })
 * deletes EVERY user when the fixture create failed and `entrant` is undefined.
 * In a shared or per-shard test database that wipes rows other test files are
 * using while they run, turning one setup failure into a cascade of unrelated
 * failures. updateMany has the same hazard (it rewrites every row).
 *
 * Flagged inside the `where` object of a deleteMany/updateMany call in backend
 * test files:
 *   1. any optional chain `?.` (the value is undefined when the base is missing);
 *   2. a bare identifier declared in the same file with `let name;` (no
 *      initializer) used as a filter value.
 *
 * Accepted (guarded):
 *   - an `in: [ ... ].filter(Boolean)` array;
 *   - a value with a literal fallback, `user?.id ?? 'none'` or `horse?.id ?? -1`,
 *     which matches no row when the fixture is missing;
 *   - a value passed through a `requireX(value, 'label')` helper that throws on undefined;
 *   - a use within the same line or the 6 lines above that sit under an
 *     `if (... name ...)`, `name && ...` or `name ? ... : ...` guard;
 *   - a `let name;` that the file only ever assigns `new Date(...)` or a literal
 *     (an assignment that cannot throw, so the value is always set by cleanup time);
 *   - a `let name;` filter guarded inside the where itself: `...(name ? [{ name }] : [])`;
 *   - a `let name;` filter that is assigned within the 12 lines above the call
 *     with no hook or test boundary between them (a cleanup registered right
 *     after the fixture create, so it only exists when the create succeeded).
 * Fix by guarding the call (`if (entrant) { ... entrant.id ... }`), by
 * `{ id: { in: ids.filter(Boolean) } }`, or by the file's cleanup tracker.
 *
 * Run: `node scripts/doctrine-checks/check-no-unguarded-undefined-test-cleanup.mjs`
 * Auto-runs via `scripts/doctrine-checks/run-all.sh`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainScript } from '../preflight/isMainScript.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');
const scanRoot = 'backend';
const testFileRe = /\.(test|spec)\.(m?js|tsx?|jsx?)$/;
const skipDirs = new Set(['node_modules', '.git', 'dist', 'coverage']);

const callRe = /\b(deleteMany|updateMany)\s*\(/g;

/** Index of the bracket closing the one at `open`, or -1. Skips quoted strings. */
function matchClose(src, open) {
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const stack = [];
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === ')' || ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function lineOf(src, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (src.charCodeAt(i) === 10) n++;
  return n;
}

/** Names declared `let a, b;` with no initializer anywhere in the file. */
function uninitialisedLets(src) {
  const names = new Set();
  const re = /\blet\s+([^=;\n(){}]+);/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    for (const part of m[1].split(',')) {
      const name = part.trim().replace(/:.*$/, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  return names;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when `root` appears in an if-condition or `root &&` on the call line or 3 lines above. */
function isGuarded(src, callIndex, root) {
  const lineStart = src.lastIndexOf('\n', callIndex) + 1;
  let from = lineStart;
  for (let k = 0; k < 6 && from > 0; k++) from = src.lastIndexOf('\n', from - 2) + 1;
  const window = src.slice(from, callIndex);
  const r = escapeRe(root);
  return (
    new RegExp(`\\bif\\s*\\([^\\n]*\\b${r}\\b`).test(window) ||
    new RegExp(`\\b${r}\\s*&&`).test(window) ||
    new RegExp(`\\b${r}\\s*\\?[^.?]`).test(window)
  );
}

/** True when every `name = rhs` in the file assigns `new Date(` or a literal (cannot throw). */
function onlyAssignedSafeValues(src, name) {
  const re = new RegExp(`(?<![\\w$.])${escapeRe(name)}\\s*=(?![=>])\\s*([^;\\n]*)`, 'g');
  let a;
  let seen = 0;
  while ((a = re.exec(src)) !== null) {
    if (/^let\s/.test(src.slice(Math.max(0, a.index - 4), a.index))) continue;
    seen++;
    if (!/^(?:new Date\(|-?\d|'|"|true\b|false\b)/.test(a[1].trim())) return false;
  }
  return seen > 0;
}

/** True when `name = ...` appears shortly above the call with no hook/test boundary after it. */
function assignedJustBefore(src, callIndex, name) {
  let from = src.lastIndexOf('\n', callIndex) + 1;
  for (let k = 0; k < 12 && from > 0; k++) from = src.lastIndexOf('\n', from - 2) + 1;
  const window = src.slice(from, callIndex);
  const assignRe = new RegExp(`\\b${escapeRe(name)}\\s*=[^=>]`, 'g');
  let last = -1;
  let a;
  while ((a = assignRe.exec(window)) !== null) last = a.index;
  if (last < 0) return false;
  return !/\b(?:afterAll|afterEach|beforeAll|beforeEach|describe|it|test)\s*\(/.test(
    window.slice(last)
  );
}

export function findUnsafeCleanup(src) {
  const hits = [];
  const lets = uninitialisedLets(src);
  callRe.lastIndex = 0;
  let m;
  while ((m = callRe.exec(src)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = matchClose(src, open);
    if (close < 0) continue;
    const args = src.slice(open, close + 1);
    const w = /\bwhere\s*:\s*\{/.exec(args);
    if (!w) continue;
    const wOpen = open + w.index + w[0].length - 1;
    const wClose = matchClose(src, wOpen);
    if (wClose < 0) continue;
    // Drop `in: [...].filter(Boolean)` arrays: the guarded form.
    let where = src.slice(wOpen, wClose + 1);
    where = where.replace(/\[[^\]]*\]\s*\.filter\(\s*Boolean\s*\)/g, '[]');
    // Drop values wrapped in a throwing `requireFixtureId(x?.id, 'label')` helper.
    where = where.replace(/\brequire[A-Za-z]*\([^()]*\)/g, 'SAFE');
    // Drop values that carry a literal fallback: `x?.id ?? -1`, `x ?? 'none'`.
    where = where.replace(/[\w$.?]+\s*\?\?\s*(?:-?\d+|'[^'\n]*'|"[^"\n]*")/g, 'SAFE');
    // `in: name` of a bare `let name;` is normally assigned [] before cleanup is registered.
    const whereForLets = where.replace(/\bin\s*:\s*[A-Za-z_$][\w$]*/g, 'in: SAFE');
    const problems = [];
    const chainRe = /([A-Za-z_$][\w$]*)(?:\??\.[A-Za-z_$][\w$]*)*\?\./g;
    let c;
    while ((c = chainRe.exec(where)) !== null) {
      if (!isGuarded(src, m.index, c[1])) problems.push(`optional chain "${c[0]}"`);
    }
    for (const name of lets) {
      const useRe = new RegExp(`(?:[:\\[,{]\\s*|^\\s*)${escapeRe(name)}\\s*(?=[,}\\]])`, 'g');
      if (
        useRe.test(whereForLets) &&
        !isGuarded(src, m.index, name) &&
        !assignedJustBefore(src, m.index, name) &&
        !onlyAssignedSafeValues(src, name) &&
        !new RegExp(`\\b${escapeRe(name)}\\s*(?:&&|\\?[^.?])`).test(where)
      ) {
        problems.push(`"${name}" is declared with no value (let ${name};)`);
      }
    }
    if (problems.length > 0) {
      hits.push({ line: lineOf(src, m.index), call: m[1], problems });
    }
  }
  return hits;
}

function walk(dir, acc) {
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!skipDirs.has(e.name)) walk(full, acc);
    } else if (e.isFile() && testFileRe.test(e.name)) {
      acc.push(full);
    }
  }
}

export function scanRepo(root = repoRoot) {
  const files = [];
  walk(path.join(root, scanRoot), files);
  const violations = [];
  for (const f of files) {
    let src;
    try {
      src = fs.readFileSync(f, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    if (!/\b(?:deleteMany|updateMany)\s*\(/.test(src)) continue;
    const rel = path.relative(root, f).split(path.sep).join('/');
    for (const h of findUnsafeCleanup(src)) violations.push({ file: rel, ...h });
  }
  return { scanned: files.length, violations };
}

function main() {
  const { scanned, violations } = scanRepo();
  if (violations.length > 0) {
    console.error(
      '[no-unguarded-undefined-test-cleanup] FAIL — a possibly-undefined value filters a deleteMany/updateMany (Prisma then matches EVERY row):'
    );
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line}  ${v.call}: ${v.problems.join('; ')}`);
    }
    console.error('');
    console.error('Fix: guard the call (if (x) { ... x.id ... }), filter with');
    console.error('{ id: { in: ids.filter(Boolean) } }, or use the file cleanup tracker.');
    process.exit(1);
  }
  console.log(
    `[no-unguarded-undefined-test-cleanup] OK — scanned ${scanned} test files, 0 violations`
  );
}

if (isMainScript(import.meta.url)) {
  main();
}
