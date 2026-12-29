#!/usr/bin/env node
// Doctrine: a migration that removes or reshapes something the running server
// reads ships in its own deploy, AFTER the deploy that stopped reading it
// (expand/contract; Equoria-2yb2b.2 Codex round-1208c).
//
// WHY. Railway runs `prisma migrate deploy` inside the NEW deployment's start
// command (.railway/railway.ts), while the OLD deployment is still serving. The
// old deployment is stopped only after the new one passes its /health check. On
// 2026-12-08 the skillLevel drop (cd006ada3, deployment 40270f3f) applied its
// migration at 15:31:06.6Z and the old deployment 7e76264c stopped at 15:31:25.7Z:
// about 19 seconds in which the old server's Prisma client still selected
// trainers."skillLevel", a column that no longer existed. No request arrived in
// that window, but any trainer read would have failed with "column does not
// exist". The same overlap exists for every deploy.
//
// RULE. A migration that is not in destructive-migration-baseline.json and that
// contains DROP COLUMN, DROP TABLE, RENAME COLUMN, ALTER TABLE ... RENAME TO, or
// ALTER COLUMN ... [SET DATA] TYPE must carry, in its leading comment block,
//
//   -- readersRemovedIn: <commit sha>
//
// naming the earlier commit that removed every reader and writer of what it
// drops. That commit must
//   1. exist in this repository;
//   2. be an ancestor of origin/master, i.e. already pushed (and so already
//      deployed: Railway deploys master), not part of the push that carries the
//      migration; and
//   3. when the migration file is committed, be a strict ancestor of the commit
//      that added it.
// SQL comments and data string literals are ignored when looking for destructive
// statements, so a header that explains a drop does not count as one. The body of a
// DO block and the first string given to EXECUTE (or EXECUTE format(), whether
// '...', E'...' or $tag$...$tag$) are code and are scanned.
//
// LIMITS (read before trusting this as a guarantee):
//   - Condition 2 is decisive where origin/master is the remote state before the
//     push: the pre-push hook and a manual run. On the Doctrine Gate for a push
//     to master, origin/master IS the pushed head, so a reader-removal commit
//     pushed together with the migration passes there; the pre-push run is the
//     one that stops it. On a pull request, origin/master is the base branch, so
//     the rule holds.
//   - The marker is a claim by the author. The check proves the order of the two
//     commits, not that the named commit really removed every reader.
//   - Dynamic SQL is scanned only where the statement text is a literal right after
//     EXECUTE (or EXECUTE format(). SQL built by concatenation (EXECUTE 'DROP ' || x),
//     a variable, or a format() argument other than the first is not seen. Review such
//     a migration by hand.
//   - DROP INDEX and DROP CONSTRAINT are not detected, though dropping a unique index
//     that an upsert or ON CONFLICT relies on has the same overlap hazard.
//   - Other breaking changes (SET NOT NULL on a column old code leaves empty, an
//     enum value removed, a new CHECK constraint) are not detected.
//
// HISTORY. The Doctrine Gate checks out the full history (`fetch-depth: 0` in
// .github/workflows/doctrine-gate.yml; the avatar asset ledger needs it too). A
// shallow checkout elsewhere is still handled: only when a new destructive
// migration is present does this check fetch the history it needs
// (`git fetch --unshallow`, plus origin/master when that ref is missing). A
// failed fetch or git call is a failure, never a pass.
//
// Auto-runs via scripts/doctrine-checks/run-all.sh by file-name pattern.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainScript } from '../preflight/isMainScript.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(scriptDir, '..', '..');

export const migrationsRelDir = 'packages/database/prisma/migrations';
export const baselineFile = path.join(scriptDir, 'destructive-migration-baseline.json');
export const defaultUpstreamRef = 'origin/master';

// Column names may be bare or double-quoted; COLUMN is optional in PostgreSQL
// (`ALTER TABLE t DROP "c"`, `ALTER TABLE t ALTER "c" TYPE ...`). DROP CONSTRAINT,
// DROP DEFAULT, DROP NOT NULL, DROP IDENTITY and DROP EXPRESSION are not column drops.
const identifier = String.raw`(?:"[^"]+"|\w+)`;
const destructivePatterns = [
  {
    kind: 'dropColumn',
    regex: new RegExp(
      String.raw`\bDROP\s+COLUMN\b|\bALTER\s+TABLE\b[^;]*?\bDROP\s+(?:IF\s+EXISTS\s+)?(?!(?:CONSTRAINT|DEFAULT|NOT|IDENTITY|EXPRESSION)\b)${identifier}`,
      'i'
    ),
  },
  { kind: 'dropTable', regex: /\bDROP\s+TABLE\b/i },
  { kind: 'renameColumn', regex: /\bRENAME\s+COLUMN\b/i },
  {
    kind: 'renameTable',
    regex:
      /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:"[^"]+"|[\w.]+)(?:\s*\.\s*(?:"[^"]+"|\w+))?\s+RENAME\s+TO\b/i,
  },
  {
    kind: 'alterColumnType',
    regex: new RegExp(
      String.raw`\bALTER\s+COLUMN\s+${identifier}\s+(?:SET\s+DATA\s+)?TYPE\b|\bALTER\s+TABLE\b[^;]*?\bALTER\s+${identifier}\s+(?:SET\s+DATA\s+)?TYPE\b`,
      'i'
    ),
  },
];

const markerRegex = /^--\s*readersRemovedIn:\s*([0-9a-fA-F]{7,40})\s*$/;

/**
 * The SQL with comments removed and the contents of data string literals blanked,
 * newlines kept so line numbers hold. Code is kept: double-quoted identifiers
 * (`DROP COLUMN "shade"`), the body of a `DO $$ ... $$` block (or an `AS $$` body),
 * and the first string passed to `EXECUTE` (or `EXECUTE format(`) in any of its forms:
 * single-quoted, escape-string `E'...'` (backslash escapes and doubled quotes), or
 * dollar-quoted with any tag, because those run as SQL. Any other single-quoted or dollar-quoted string is data.
 */
export function codeOnlySql(sql) {
  let out = '';
  let i = 0;
  let quote = null;
  let keep = false;
  let escapes = false;
  // Index just past the last closed quote: a `$` there starts a new token.
  let closedAt = -1;
  const blank = (ch) => (ch === '\n' ? '\n' : ' ');
  const runsAsSql = {
    dollar: /\b(?:DO|AS)\s*(?:LANGUAGE\s+\w+\s*)?$|\bEXECUTE\s*(?:format\s*\(\s*)?$/i,
    // `EXECUTE E'...'` and `EXECUTE format(E'...'` too; the E prefix is already in `out`.
    single: /\bEXECUTE\s*(?:format\s*\(\s*)?[eE]?$/i,
  };
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (quote) {
      if (escapes && ch === '\\' && quote === "'") {
        out += keep ? ch + (next ?? '') : blank(ch) + blank(next ?? '');
        i += 2;
      } else if (sql.startsWith(quote, i)) {
        if (quote === "'" && next === "'") {
          // A doubled quote is an escaped quote inside the string.
          out += keep ? "''" : '  ';
          i += 2;
        } else {
          out += quote;
          i += quote.length;
          quote = null;
          closedAt = i;
        }
      } else {
        out += quote === '"' || keep ? ch : blank(ch);
        i += 1;
      }
      continue;
    }
    // PostgreSQL tag grammar: empty, or an identifier (letter or underscore first, then digits allowed).
    // PostgreSQL's lexer reads `$` after an identifier character as part of that identifier
    // (`x$a$` is one identifier), so a tag only opens a quote when the previous character
    // cannot continue an identifier.
    const glued = i > 0 && i !== closedAt && /[A-Za-z0-9_$\u0080-\uFFFF]/.test(sql[i - 1]);
    const dollarTag =
      ch === '$' && !glued
        ? /^\$(?:[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*)?\$/.exec(sql.slice(i))
        : null;
    if (dollarTag) {
      quote = dollarTag[0];
      keep = runsAsSql.dollar.test(out);
      escapes = false;
      out += quote;
      i += quote.length;
      if (keep) {
        // The body is code: scan it with the same rules, up to the closing tag.
        const end = sql.indexOf(quote, i);
        const body = end === -1 ? sql.slice(i) : sql.slice(i, end);
        out += codeOnlySql(body);
        i += body.length;
        if (end !== -1) {
          out += quote;
          i += quote.length;
        }
        quote = null;
        closedAt = i;
      }
    } else if (ch === "'" || ch === '"') {
      keep = ch === "'" && runsAsSql.single.test(out);
      escapes = ch === "'" && /(?:^|[^\w])[eE]$/.test(out);
      if (keep) {
        // The string is SQL text: undo its quoting (doubled quotes; backslash
        // escapes in an E string), then scan it with the same rules as plain SQL so
        // comments and data literals inside it are ignored too.
        let body = '';
        let j = i + 1;
        while (j < sql.length) {
          if (escapes && sql[j] === '\\') {
            const escaped = sql[j + 1] ?? '';
            body += escaped === 'n' ? '\n' : /[tr]/.test(escaped) ? ' ' : escaped;
            j += 2;
          } else if (sql[j] === "'" && sql[j + 1] === "'") {
            body += "'";
            j += 2;
          } else if (sql[j] === "'") {
            break;
          } else {
            body += sql[j];
            j += 1;
          }
        }
        out += "'" + codeOnlySql(body) + "'";
        i = j + 1;
        keep = false;
        escapes = false;
        continue;
      }
      quote = ch;
      out += ch;
      i += 1;
    } else if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        if (sql[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Destructive statements outside comments and string literals: [{ kind, line, snippet }]. */
export function destructiveStatements(sql) {
  const lines = codeOnlySql(sql).split('\n');
  const found = [];
  // Statements may wrap; match per statement, report the statement's first line.
  let statement = '';
  let startLine = 0;
  lines.forEach((text, index) => {
    if (statement.trim() === '') startLine = index + 1;
    statement += `${text}\n`;
    if (!text.includes(';') && index !== lines.length - 1) return;
    for (const { kind, regex } of destructivePatterns) {
      if (regex.test(statement)) {
        found.push({
          kind,
          line: startLine,
          snippet: statement.trim().split('\n')[0].slice(0, 160),
        });
      }
    }
    statement = '';
  });
  return found;
}

/** The sha named by `-- readersRemovedIn:` in the leading comment block, or null. */
export function readersRemovedMarker(sql) {
  for (const raw of sql.split('\n')) {
    const text = raw.trim();
    if (text === '') continue;
    if (!text.startsWith('--')) return null;
    const match = markerRegex.exec(text);
    if (match) return match[1];
  }
  return null;
}

function cleanGitEnv() {
  // A git hook exports GIT_DIR / GIT_INDEX_FILE etc.; they would point a child
  // git at the wrong repository (vault: equoria-hook-git-env-leaks-into-tests).
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

function git(root, args) {
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    env: cleanGitEnv(),
    timeout: 120000,
    windowsHide: true,
  });
  return {
    status: result.status ?? 1,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || result.error?.message || '').trim(),
  };
}

/**
 * Makes the history the ancestry checks need available. Returns an error string
 * or null. Runs only when a new destructive migration exists.
 */
export function ensureHistory(root, upstreamRef) {
  const shallow = git(root, ['rev-parse', '--is-shallow-repository']);
  if (shallow.status !== 0) return `git rev-parse failed: ${shallow.stderr}`;
  const refExists = () =>
    git(root, ['rev-parse', '--verify', '--quiet', `${upstreamRef}^{commit}`]).status === 0;
  const branch = upstreamRef.startsWith('origin/') ? upstreamRef.slice('origin/'.length) : null;
  if (shallow.stdout === 'true') {
    const args = ['fetch', '--quiet', '--unshallow', 'origin'];
    if (branch) args.push(`+refs/heads/${branch}:refs/remotes/origin/${branch}`);
    const fetched = git(root, args);
    if (fetched.status !== 0)
      return `could not fetch full history (git fetch --unshallow): ${fetched.stderr}`;
  }
  if (!refExists() && branch) {
    const fetched = git(root, [
      'fetch',
      '--quiet',
      'origin',
      `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
    ]);
    if (fetched.status !== 0) return `could not fetch ${upstreamRef}: ${fetched.stderr}`;
  }
  if (!refExists()) return `${upstreamRef} does not resolve to a commit`;
  return null;
}

function loadBaseline(file) {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed.grandfathered) || parsed.grandfathered.length === 0) {
    throw new Error(`${file}: "grandfathered" must be a non-empty array`);
  }
  return new Set(parsed.grandfathered);
}

/** Every migration directory with its destructive statements. */
export function listDestructiveMigrations(root) {
  const dir = path.join(root, migrationsRelDir);
  if (!fs.existsSync(dir)) return null;
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'migration.sql');
    if (!fs.existsSync(file)) continue;
    const sql = fs.readFileSync(file, 'utf8');
    const statements = destructiveStatements(sql);
    if (statements.length > 0) out.push({ name, file, sql, statements });
  }
  return out;
}

/**
 * Returns violations: [{ kind, migration, line, detail }]. An empty array is a
 * pass. `grandfathered` is a Set of migration directory names.
 */
export function scanDestructiveMigrations(
  root,
  { grandfathered, upstreamRef = defaultUpstreamRef } = {}
) {
  const migrations = listDestructiveMigrations(root);
  if (migrations === null) {
    return [
      {
        kind: 'noMigrationsDir',
        migration: migrationsRelDir,
        line: 0,
        detail: 'directory not found',
      },
    ];
  }
  const fresh = migrations.filter((m) => !grandfathered.has(m.name));
  if (fresh.length === 0) return [];

  const violations = [];
  const unmarked = fresh.filter((m) => readersRemovedMarker(m.sql) === null);
  for (const m of unmarked) {
    for (const s of m.statements) {
      violations.push({
        kind: 'noMarker',
        migration: m.name,
        line: s.line,
        detail: `${s.kind} without a "-- readersRemovedIn: <sha>" header: ${s.snippet}`,
      });
    }
  }
  const marked = fresh.filter((m) => readersRemovedMarker(m.sql) !== null);
  if (marked.length === 0) return violations;

  const historyError = ensureHistory(root, upstreamRef);
  if (historyError) {
    for (const m of marked) {
      violations.push({
        kind: 'historyUnavailable',
        migration: m.name,
        line: 1,
        detail: historyError,
      });
    }
    return violations;
  }

  for (const m of marked) {
    const marker = readersRemovedMarker(m.sql);
    const resolved = git(root, ['rev-parse', '--verify', '--quiet', `${marker}^{commit}`]);
    if (resolved.status !== 0 || !resolved.stdout) {
      violations.push({
        kind: 'markerUnknown',
        migration: m.name,
        line: 1,
        detail: `commit ${marker} not found`,
      });
      continue;
    }
    const markerSha = resolved.stdout;
    const pushed = git(root, ['merge-base', '--is-ancestor', markerSha, upstreamRef]);
    if (pushed.status !== 0) {
      violations.push({
        kind: 'markerNotPushed',
        migration: m.name,
        line: 1,
        detail:
          pushed.status === 1
            ? `commit ${marker} is not on ${upstreamRef}; push and deploy the reader removal first, then the migration (after a fresh push, run git fetch origin first)`
            : `git merge-base failed: ${pushed.stderr}`,
      });
      continue;
    }
    const relFile = path.relative(root, m.file).split(path.sep).join('/');
    const added = git(root, ['log', '--diff-filter=A', '--format=%H', '--', relFile]);
    if (added.status !== 0) {
      violations.push({
        kind: 'historyUnavailable',
        migration: m.name,
        line: 1,
        detail: added.stderr,
      });
      continue;
    }
    const addCommits = added.stdout.split('\n').filter(Boolean);
    if (addCommits.length === 0) continue; // not committed yet: the pushed check above is the rule
    const addCommit = addCommits[addCommits.length - 1];
    const before =
      addCommit !== markerSha &&
      git(root, ['merge-base', '--is-ancestor', markerSha, addCommit]).status === 0;
    if (!before) {
      violations.push({
        kind: 'markerNotEarlier',
        migration: m.name,
        line: 1,
        detail: `commit ${marker} is not strictly before ${addCommit.slice(0, 9)}, the commit that added the migration`,
      });
    }
  }
  return violations;
}

function main() {
  let grandfathered;
  try {
    grandfathered = loadBaseline(baselineFile);
  } catch (error) {
    process.stderr.write(
      `[destructive-migration-two-deploys] FAIL — baseline unreadable: ${error.message}\n`
    );
    process.exit(1);
  }
  const upstreamRef = process.env.DESTRUCTIVE_MIGRATION_UPSTREAM || defaultUpstreamRef;
  const violations = scanDestructiveMigrations(defaultRepoRoot, { grandfathered, upstreamRef });
  if (violations.length === 0) return;
  process.stderr.write(
    `[destructive-migration-two-deploys] FAIL — ${violations.length} violation(s).\n` +
      '  A migration that drops, renames or retypes something the server reads must ship in a later\n' +
      '  deploy than the code that stopped reading it: Railway migrates while the old deployment is\n' +
      '  still serving. Push the reader removal first, then add the migration with a header line\n' +
      '  "-- readersRemovedIn: <sha of that pushed commit>". See docs/migration-deploy-checklist.md\n' +
      '  (Two deploys for anything the server reads).\n\n'
  );
  for (const v of violations) {
    process.stderr.write(
      `  [${v.kind}] ${migrationsRelDir}/${v.migration}/migration.sql:${v.line}  ${v.detail}\n`
    );
  }
  process.exit(1);
}

if (isMainScript(import.meta.url)) {
  main();
}
