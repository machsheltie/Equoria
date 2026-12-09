/**
 * The two-deploys doctrine check (Equoria-2yb2b.2, Codex round-1208c): a migration
 * that drops, renames or retypes something the running server reads must ship
 * after the pushed commit that removed every reader, because Railway migrates
 * while the old deployment is still serving.
 *
 * The clean-tree case scans the real repository with the real baseline. Every
 * planted case builds a throwaway tree, and where ancestry matters a throwaway
 * git repository, in an OS temp directory (never inside the repo), and removes
 * it afterwards.
 *
 * The SQL in this file is text for the scanner and is never run; its lines are
 * pinned in game-wide-lock-allowlist.json (tableLockTextNotExecuted).
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  scanDestructiveMigrations,
  destructiveStatements,
  readersRemovedMarker,
  baselineFile,
  migrationsRelDir,
} from '../../scripts/doctrine-checks/check-destructive-migration-two-deploys.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempRoots = [];

const grandfatheredName = '20250101000000_old_drop';
const freshName = '20991231000000_new_drop';
const dropColumnSql = 'ALTER TABLE "trainers" DROP COLUMN "oldLevel";\n';

function makeTempDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'twoDeploysDoctrine-'));
  tempRoots.push(root);
  return root;
}

function writeMigration(root, name, sql) {
  const dir = path.join(root, migrationsRelDir, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'migration.sql'), sql);
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

function git(cwd, ...args) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: cleanEnv(), windowsHide: true });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function initRepo() {
  const root = makeTempDir();
  git(root, 'init', '--quiet', '--initial-branch=master');
  git(root, 'config', 'user.name', 'Doctrine Test');
  git(root, 'config', 'user.email', 'doctrine@example.invalid');
  writeFile(root, 'README.md', 'base\n');
  writeMigration(root, '20250101000000_init', 'CREATE TABLE "trainers" ("id" SERIAL PRIMARY KEY);\n');
  return { root, base: commitAll(root, 'base') };
}

function commitAll(root, message) {
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

function setUpstream(root, sha) {
  git(root, 'update-ref', 'refs/remotes/origin/master', sha);
}

function readerRemovalCommit(root) {
  writeFile(root, 'backend/trainerReader.mjs', 'export const level = t => t.starLevel;\n');
  return commitAll(root, 'stop reading oldLevel');
}

const markedSql = sha => `-- Retire trainers.oldLevel.\n-- readersRemovedIn: ${sha}\n\n${dropColumnSql}`;

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
  expect(tempRoots).toHaveLength(0);
});

describe('two-deploys check: what counts as destructive', () => {
  it('passes on the clean repository tree with the real baseline', () => {
    const grandfathered = new Set(JSON.parse(fs.readFileSync(baselineFile, 'utf8')).grandfathered);
    expect(grandfathered.has('20261208120000_trainers_retire_skill_level')).toBe(true);
    expect(scanDestructiveMigrations(repoRoot, { grandfathered })).toEqual([]);
  });

  it.each([
    ['dropColumn', 'ALTER TABLE "horses" DROP COLUMN "shade";'],
    ['dropColumn', 'ALTER TABLE "horses"\n  DROP COLUMN IF EXISTS "shade";'],
    ['dropTable', 'DROP TABLE "stables";'],
    ['renameColumn', 'ALTER TABLE "riders" RENAME COLUMN "skill" TO "starLevel";'],
    ['renameTable', 'ALTER TABLE "stables" RENAME TO "barns";'],
    ['alterColumnType', 'ALTER TABLE "horses" ALTER COLUMN "age" TYPE TEXT;'],
    ['alterColumnType', 'ALTER TABLE "horses" ALTER COLUMN "age" SET DATA TYPE BIGINT;'],
  ])('detects %s in %j', (kind, sql) => {
    expect(destructiveStatements(`-- header\n${sql}\n`).map(s => s.kind)).toEqual([kind]);
  });

  it.each([
    ['dropColumn', 'ALTER TABLE "horses" DROP "shade";'],
    ['dropColumn', 'ALTER TABLE "horses" DROP IF EXISTS "shade";'],
    ['dropColumn', 'ALTER TABLE "horses" DROP shade CASCADE;'],
    ['alterColumnType', 'ALTER TABLE "horses" ALTER "age" TYPE TEXT;'],
    ['alterColumnType', 'ALTER TABLE "horses" ALTER age SET DATA TYPE BIGINT;'],
  ])('detects %s written without the COLUMN keyword in %j', (kind, sql) => {
    expect(destructiveStatements(`-- header\n${sql}\n`).map(s => s.kind)).toEqual([kind]);
  });

  it.each([
    'ALTER TABLE "horses" DROP CONSTRAINT "horses_a_fkey";',
    'ALTER TABLE "horses" DROP CONSTRAINT IF EXISTS "horses_a_fkey";',
    'ALTER TABLE "horses" ALTER COLUMN "age" DROP DEFAULT;',
    'ALTER TABLE "horses" ALTER COLUMN "age" DROP NOT NULL;',
    'ALTER TABLE "horses" ALTER "age" DROP NOT NULL;',
    'DROP INDEX "horses_a_idx";',
  ])('leaves %j out of scope', sql => {
    expect(destructiveStatements(`${sql}\n`)).toEqual([]);
  });

  it.each([
    ['dropColumn', 'DO $$ BEGIN ALTER TABLE "horses" DROP COLUMN "shade"; END $$;'],
    ['dropTable', 'DO $b$ BEGIN DROP TABLE "stables"; END $b$;'],
    ['dropColumn', 'DO LANGUAGE plpgsql $$ BEGIN\n  ALTER TABLE "horses" DROP "shade";\nEND $$;'],
    ['dropColumn', "DO $$ BEGIN EXECUTE 'ALTER TABLE horses DROP COLUMN shade'; END $$;"],
    ['dropColumn', "EXECUTE 'ALTER TABLE horses DROP COLUMN shade';"],
    ['dropTable', "EXECUTE format('DROP TABLE %I', 'stables');\n-- EXECUTE 'DROP COLUMN x';"],
    ['dropColumn', "EXECUTE 'ALTER TABLE horses DROP COLUMN ''shade''';"],
  ])('finds %s inside a DO block or EXECUTE string in %j', (kind, sql) => {
    expect(destructiveStatements(`-- header\n${sql}\n`).map(s => s.kind)).toEqual([kind]);
  });

  it.each([
    ['dropColumn', 'EXECUTE $q$ALTER TABLE horses DROP COLUMN shade$q$;'],
    ['dropTable', 'DO $$ BEGIN EXECUTE $sql$\n  DROP TABLE stables;\n$sql$; END $$;'],
    ['dropColumn', "EXECUTE format($f$ALTER TABLE %I DROP COLUMN shade$f$, 'horses');"],
    ['dropColumn', 'EXECUTE $q$ALTER TABLE horses DROP COLUMN shade; SELECT $$x$$$q$;'],
    // A dollar tag may contain digits after its first character (PostgreSQL identifier rule).
    ['dropTable', 'EXECUTE $q1$DROP TABLE x$q1$;'],
    ['dropTable', 'DO $b1$ BEGIN DROP TABLE "stables"; END $b1$;'],
    ['dropColumn', 'EXECUTE $q1$ALTER TABLE horses DROP COLUMN shade; SELECT $a2$x$a2$$q1$;'],
    ['dropTable', 'EXECUTE $q_1$SELECT $d2$ok$d2$; DROP TABLE x$q_1$;'],
    // A digit tag must not be misread as code, or its neighbours swallow the real DROP.
    ['dropTable', 'SELECT $n1$ok$n1$ || $$a$$;\nDROP TABLE x;'],
    ['dropTable', 'SELECT $a1$ $$ $a1$;\nDROP TABLE x;'],
    ['dropTable', "EXECUTE E'DROP TABLE stables';"],
    ['dropColumn', "EXECUTE E'ALTER TABLE horses DROP COLUMN \\'shade\\'';"],
    ['dropColumn', "EXECUTE E'SELECT \\'x\\'; ALTER TABLE horses DROP COLUMN shade';"],
    ['dropTable', "EXECUTE format(E'DROP TABLE %I', 'stables');"],
    ['dropColumn', "EXECUTE E'SELECT 1 -- it''s\\n; ALTER TABLE horses DROP COLUMN shade';"],
  ])('finds %s inside an EXECUTE dollar-quoted or E string in %j', (kind, sql) => {
    expect(destructiveStatements(`-- header\n${sql}\n`).map(s => s.kind)).toEqual([kind]);
  });

  it('does not flag an innocent EXECUTE body or the data strings around one', () => {
    const sql = [
      "EXECUTE $q$SELECT 'DROP COLUMN is only text' FROM horses$q$;",
      "EXECUTE E'UPDATE horses SET note = \\'DROP TABLE x\\' WHERE id = 1';",
      "EXECUTE format($f$UPDATE %I SET age = age + 1$f$, 'horses');",
      'SELECT $d$DROP TABLE stables$d$;',
      'SELECT $note1$DROP TABLE x$note1$;',
      'EXECUTE $q1$SELECT $d2$DROP TABLE x$d2$ FROM horses$q1$;',
      'INSERT INTO "breeds" ("profile") VALUES ($j9$DROP COLUMN y$j9$);',
      "SELECT E'DROP TABLE stables';",
    ].join('\n');
    expect(destructiveStatements(sql)).toEqual([]);
  });

  it('still ignores comments inside a DO block and ordinary strings next to it', () => {
    const sql = [
      'DO $$ BEGIN',
      '  -- ALTER TABLE "horses" DROP COLUMN "shade";',
      "  RAISE NOTICE 'we DROP COLUMN nothing';",
      'END $$;',
    ].join('\n');
    expect(destructiveStatements(sql)).toEqual([]);
  });

  it('reads past a backslash-escaped quote in an E string', () => {
    const sql = 'UPDATE "x" SET "a" = E\'it\\\'s fine\';\nDROP TABLE "stables";\n';
    expect(destructiveStatements(sql).map(s => s.kind)).toEqual(['dropTable']);
  });

  it('ignores destructive words inside comments, string literals and additive statements', () => {
    const sql = [
      '-- ALTER TABLE "shows" DROP COLUMN "hostPlayer";',
      '/* DROP TABLE "stables"; */',
      'ALTER TABLE "horses" ADD COLUMN "starLevel" TEXT;',
      'ALTER INDEX "horses_a_idx" RENAME TO "horses_b_idx";',
      'ALTER TABLE "horses" ALTER COLUMN "age" SET DEFAULT 3;',
      'UPDATE "newsPosts" SET "body" = \'we DROP COLUMN nothing\';',
      'INSERT INTO "breeds" ("profile") VALUES ($json${"note": "DROP TABLE x; it\'s fine"}$json$);',
    ].join('\n');
    expect(destructiveStatements(sql)).toEqual([]);
  });

  it('reads the marker only from the leading comment block', () => {
    expect(readersRemovedMarker('-- why\n-- readersRemovedIn: abc1234\nDROP TABLE "x";\n')).toBe('abc1234');
    expect(readersRemovedMarker('DROP TABLE "x";\n-- readersRemovedIn: abc1234\n')).toBeNull();
    expect(readersRemovedMarker('-- readersRemovedIn: not-a-sha\nDROP TABLE "x";\n')).toBeNull();
  });
});

describe('two-deploys check: a dollar tag glued to an identifier is not a quote', () => {
  it('still finds a DROP after an identifier like x$a$ (no quote opens)', () => {
    const sql = 'SELECT 1 AS x$a$;\nDROP TABLE stables;\n';
    expect(destructiveStatements(`-- header\n${sql}`).map(s => s.kind)).toEqual(['dropTable']);
  });

  it('does not flag data text that a glued x$a$ would have mis-closed', () => {
    const sql = 'SELECT x$a$;\nSELECT $a$DROP COLUMN shade$a$;\n';
    expect(destructiveStatements(`-- header\n${sql}`)).toEqual([]);
  });

  it('still opens a quote for a tag right after a closed quote', () => {
    const sql = 'SELECT $a$x$a$$b$DROP COLUMN y$b$;\n';
    expect(destructiveStatements(`-- header\n${sql}`)).toEqual([]);
  });
});

describe('two-deploys check: grandfathering and unmarked migrations', () => {
  it('passes a destructive migration named in the baseline, without any git history', () => {
    const root = makeTempDir();
    writeMigration(root, grandfatheredName, dropColumnSql);
    expect(scanDestructiveMigrations(root, { grandfathered: new Set([grandfatheredName]) })).toEqual([]);
  });

  it('passes a new additive migration without a marker', () => {
    const root = makeTempDir();
    writeMigration(root, freshName, 'ALTER TABLE "trainers" ADD COLUMN "starLevel" TEXT;\n');
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() })).toEqual([]);
  });

  it('fails a new destructive migration that has no readersRemovedIn header, naming each statement', () => {
    const root = makeTempDir();
    writeMigration(root, grandfatheredName, dropColumnSql);
    writeMigration(
      root,
      freshName,
      '-- Retire two things.\nALTER TABLE "trainers" DROP COLUMN "oldLevel";\nDROP TABLE "stables";\n',
    );
    const violations = scanDestructiveMigrations(root, { grandfathered: new Set([grandfatheredName]) });
    expect(violations.map(v => [v.kind, v.migration, v.line])).toEqual([
      ['noMarker', freshName, 2],
      ['noMarker', freshName, 3],
    ]);
  });
});

describe('two-deploys check: the readersRemovedIn commit must be pushed and earlier', () => {
  it('passes when the reader removal is on origin/master and precedes the commit adding the migration', () => {
    const { root } = initRepo();
    const removal = readerRemovalCommit(root);
    setUpstream(root, removal);
    writeMigration(root, freshName, markedSql(removal.slice(0, 9)));
    commitAll(root, 'drop oldLevel');
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() })).toEqual([]);
  });

  it('passes an uncommitted migration whose reader removal is already on origin/master', () => {
    const { root } = initRepo();
    const removal = readerRemovalCommit(root);
    setUpstream(root, removal);
    writeMigration(root, freshName, markedSql(removal));
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() })).toEqual([]);
  });

  it('fails when the reader removal is still unpushed (same push as the migration)', () => {
    const { root, base } = initRepo();
    setUpstream(root, base);
    const removal = readerRemovalCommit(root);
    writeMigration(root, freshName, markedSql(removal));
    commitAll(root, 'drop oldLevel');
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() }).map(v => v.kind)).toEqual(['markerNotPushed']);
  });

  it('fails when the marker names the very commit that adds the migration', () => {
    const { root } = initRepo();
    writeFile(root, 'backend/trainerReader.mjs', 'export const level = t => t.starLevel;\n');
    writeMigration(root, freshName, dropColumnSql);
    const together = commitAll(root, 'reader removal and drop together');
    fs.writeFileSync(path.join(root, migrationsRelDir, freshName, 'migration.sql'), markedSql(together));
    commitAll(root, 'add marker afterwards');
    setUpstream(root, git(root, 'rev-parse', 'HEAD'));
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() }).map(v => v.kind)).toEqual([
      'markerNotEarlier',
    ]);
  });

  it('fails when the marker is on origin/master but on a branch the migration does not descend from', () => {
    const { root } = initRepo();
    git(root, 'checkout', '--quiet', '-b', 'side');
    const sideRemoval = readerRemovalCommit(root);
    git(root, 'checkout', '--quiet', 'master');
    writeMigration(root, freshName, markedSql(sideRemoval));
    commitAll(root, 'drop oldLevel');
    git(root, 'merge', '--quiet', '--no-edit', 'side');
    setUpstream(root, git(root, 'rev-parse', 'HEAD'));
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() }).map(v => v.kind)).toEqual([
      'markerNotEarlier',
    ]);
  });

  it('fails when the marker names a commit that does not exist', () => {
    const { root, base } = initRepo();
    setUpstream(root, base);
    writeMigration(root, freshName, markedSql('deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'));
    expect(scanDestructiveMigrations(root, { grandfathered: new Set() }).map(v => v.kind)).toEqual(['markerUnknown']);
  });
});

describe('two-deploys check: shallow CI checkout', () => {
  function shallowCloneOf(source) {
    const clone = makeTempDir();
    fs.rmSync(clone, { recursive: true, force: true });
    const url = pathToFileURL(source).href;
    const result = spawnSync('git', ['clone', '--quiet', '--depth', '1', '--branch', 'master', url, clone], {
      encoding: 'utf8',
      env: cleanEnv(),
      windowsHide: true,
    });
    if (result.status !== 0) {
      throw new Error(`clone failed: ${result.stderr}`);
    }
    return clone;
  }

  it('fetches the history it needs from a depth-1 clone (origin/master missing) and passes', () => {
    const { root } = initRepo();
    const removal = readerRemovalCommit(root);
    writeMigration(root, freshName, markedSql(removal));
    commitAll(root, 'drop oldLevel');
    const clone = shallowCloneOf(root);
    expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('true');
    git(clone, 'update-ref', '-d', 'refs/remotes/origin/master');
    expect(scanDestructiveMigrations(clone, { grandfathered: new Set() })).toEqual([]);
    expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('false');
  });

  it('fails closed when a depth-1 clone cannot reach its remote', () => {
    const { root } = initRepo();
    const removal = readerRemovalCommit(root);
    writeMigration(root, freshName, markedSql(removal));
    commitAll(root, 'drop oldLevel');
    const clone = shallowCloneOf(root);
    git(clone, 'remote', 'set-url', 'origin', pathToFileURL(path.join(root, 'missing')).href);
    expect(scanDestructiveMigrations(clone, { grandfathered: new Set() }).map(v => v.kind)).toEqual([
      'historyUnavailable',
    ]);
  });

  it('runs no git at all when every destructive migration is grandfathered', () => {
    const root = makeTempDir();
    writeMigration(root, grandfatheredName, dropColumnSql);
    writeMigration(root, freshName, 'ALTER TABLE "trainers" ADD COLUMN "starLevel" TEXT;\n');
    // Not a git repository: any git call would fail and surface as a violation.
    expect(scanDestructiveMigrations(root, { grandfathered: new Set([grandfatheredName]) })).toEqual([]);
  });
});
