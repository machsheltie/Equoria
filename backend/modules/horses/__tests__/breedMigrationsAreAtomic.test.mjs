/**
 * A breed migration that changes the "breeds" table in more than one statement wraps all of them
 * in one BEGIN/COMMIT, so a failure part-way cannot leave one breed corrected and another not
 * (Codex final-gate round 15, Equoria-rm07z).
 *
 * Reads the real migration files; no database.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');

const breedStatement = /^\s*(UPDATE|INSERT INTO|DELETE FROM) "breeds"/gm;
const lineOf = (sql, pattern) => {
  const match = pattern.exec(sql);
  return match ? sql.slice(0, match.index).split('\n').length : -1;
};

const multiStatementBreedMigrations = readdirSync(migrationsDir)
  .filter(dir => /^\d+_/.test(dir))
  .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }))
  .filter(({ sql }) => (sql.match(breedStatement) ?? []).length > 1);

describe('breed migrations with more than one statement on "breeds" are one transaction', () => {
  it('finds the multi-statement breed migrations to check', () => {
    expect(multiStatementBreedMigrations.length).toBeGreaterThanOrEqual(4);
    expect(multiStatementBreedMigrations.map(m => m.dir)).toContain(
      '20261221810000_saddlebred_morgan_adaev_wild_bay_and_shades',
    );
  });

  it.each(multiStatementBreedMigrations.map(m => [m.dir, m.sql]))(
    '%s opens BEGIN before its first breeds statement and commits after its last',
    (_dir, sql) => {
      const begin = lineOf(sql, /^\s*BEGIN;\s*$/m);
      const commit = lineOf(sql, /^\s*COMMIT;\s*$/m);
      const statements = [...sql.matchAll(breedStatement)].map(m => sql.slice(0, m.index).split('\n').length);
      expect(begin).toBeGreaterThan(0);
      expect(commit).toBeGreaterThan(0);
      expect(begin).toBeLessThan(statements[0]);
      expect(commit).toBeGreaterThan(statements[statements.length - 1]);
    },
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
