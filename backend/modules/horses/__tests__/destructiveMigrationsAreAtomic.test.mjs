/**
 * A migration that drops more than one column or table wraps all of those statements in one
 * BEGIN/COMMIT, so a failure part-way cannot leave one drop applied and the next not
 * (Codex final-gate round 32, Equoria-3z7ew; same rule as the breed migrations of Equoria-rm07z).
 *
 * Scope: migrations dated firstCheckedMigration or later. Older migrations were applied to
 * production before this rule and several of them have more than one unwrapped drop; they are
 * not edited here.
 *
 * Reads the real migration files; no database.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');

const firstCheckedMigration = '20261221960000';
const destructiveStatement = /\bDROP\s+(COLUMN|TABLE)\b/i;

// Blank the "-- ..." comments but keep every newline, so line numbers still match the file.
const withoutComments = sql => sql.replace(/--[^\n]*/g, '');

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Returns the reasons a migration's destructive statements are not one transaction (empty = fine). */
const transactionProblems = rawSql => {
  const sql = withoutComments(rawSql);
  const destructiveLines = [];
  let offset = 0;
  for (const statement of sql.split(';')) {
    if (destructiveStatement.test(statement)) {
      const leading = statement.length - statement.trimStart().length;
      destructiveLines.push(lineAt(sql, offset + leading));
    }
    offset += statement.length + 1;
  }
  if (destructiveLines.length < 2) {
    return [];
  }

  const problems = [];
  const begin = /^\s*BEGIN;\s*$/m.exec(sql);
  const commit = /^\s*COMMIT;\s*$/m.exec(sql);
  const beginLine = begin ? lineAt(sql, begin.index) : -1;
  const commitLine = commit ? lineAt(sql, commit.index) : -1;
  if (beginLine < 0) {
    problems.push('no BEGIN; line');
  } else if (beginLine > destructiveLines[0]) {
    problems.push('BEGIN; comes after the first drop');
  }
  if (commitLine < 0) {
    problems.push('no COMMIT; line');
  } else if (commitLine < destructiveLines[destructiveLines.length - 1]) {
    problems.push('COMMIT; comes before the last drop');
  }
  return problems;
};

const checkedMigrations = readdirSync(migrationsDir)
  .filter(dir => /^\d+_/.test(dir) && dir.split('_')[0] >= firstCheckedMigration)
  .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }));

describe('migrations that drop more than one column or table are one transaction', () => {
  it('finds the migrations to check, including the endurance/boldness drop', () => {
    expect(checkedMigrations.map(m => m.dir)).toContain('20261221960000_drop_horse_endurance_boldness');
  });

  it('flags two unwrapped drops (the shape the endurance/boldness migration had before this fix; the real file is checked below)', () => {
    const unwrapped = [
      '-- readersRemovedIn: abc',
      'DROP COLUMN IF EXISTS "first";',
      'DROP COLUMN IF EXISTS "second";',
      '',
    ].join('\n');
    expect(transactionProblems(unwrapped)).toEqual(['no BEGIN; line', 'no COMMIT; line']);
  });

  it('flags a BEGIN or COMMIT that sits inside the drops, and ignores BEGIN or COMMIT in comments', () => {
    const misplaced = ['-- BEGIN;', 'DROP COLUMN "a";', 'BEGIN;', 'DROP COLUMN "b";', 'COMMIT;', ''].join('\n');
    expect(transactionProblems(misplaced)).toEqual(['BEGIN; comes after the first drop']);
    const early = ['BEGIN;', 'DROP COLUMN "x";', 'COMMIT;', 'DROP COLUMN "y";', ''].join('\n');
    expect(transactionProblems(early)).toEqual(['COMMIT; comes before the last drop']);
  });

  it('accepts two drops inside one BEGIN/COMMIT, and a single drop with no wrapper', () => {
    const wrapped = ['BEGIN;', 'DROP COLUMN "x";', 'DROP COLUMN "y";', 'COMMIT;', ''].join('\n');
    expect(transactionProblems(wrapped)).toEqual([]);
    expect(transactionProblems('DROP COLUMN "a";\n')).toEqual([]);
  });

  it.each(checkedMigrations.map(m => [m.dir, m.sql]))(
    '%s opens BEGIN before its first drop and commits after its last',
    (_dir, sql) => {
      expect(transactionProblems(sql)).toEqual([]);
    },
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
