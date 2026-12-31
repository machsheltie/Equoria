/**
 * Every listed breed correction turns the row its insert migration wrote into the seed row
 * (Codex round 1214a, round 2, finding 2).
 *
 * breedMigrationSeedParity.test.mjs reads the migration files; the list of corrected breeds is in
 * breedMigrationCorrections.mjs. The test and lane databases are reloaded from the seed files
 * after the migrations run, so a listed breed's row already equals its seed there and cannot show
 * whether the correcting migration is complete. Here, inside one transaction that is rolled back,
 * every listed breed's row is set back to exactly what its insert migration wrote (profile and
 * default discipline), the listed correcting migrations' own SQL runs in order, and each row is
 * compared with its seed file. A correction that fixes only part of a breed fails here.
 *
 * Real DB, real migration files, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { correctingMigrations, breedInsertsIn, correctionsByBreed, sortKeys } from './breedMigrationCorrections.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');
// The migration files wrap themselves in BEGIN/COMMIT; the test's own transaction replaces that.
const withoutTransactionControl = sql => sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gm, '');
// A prepared statement takes one command, and a migration may hold several (Equoria-j6cg4 has two): run them in order.
// A semicolon inside a $$ block does not end the statement (Equoria-0nmvf: its check is one DO block).
const statementsOf = sql => {
  const statements = [''];
  for (const piece of withoutTransactionControl(sql).split(/;[ \t]*\r?$/m)) {
    const statement = statements.pop() + piece;
    const insideBlock = statement.split('$$').length % 2 === 0;
    statements.push(...(insideBlock ? [`${statement};`] : [statement, '']));
  }
  return statements.filter(statement => statement.replace(/^\s*--.*$/gm, '').trim() !== '');
};
const readMigration = dir => readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8');

const setRowSql = 'UPDATE "breeds" SET "breedGeneticProfile" = $1::jsonb, "defaultTrait" = $2 WHERE "name" = $3';
const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;

class Rollback extends Error {}

describe('listed breed corrections turn the insert-migration row into the seed row', () => {
  let seedRows;
  let insertRows;
  let rowsBefore;
  const listed = correctionsByBreed();

  beforeAll(async () => {
    seedRows = await loadBreedSourceRows();
    const found = new Map();
    for (const dir of readdirSync(migrationsDir).filter(d => /^\d+_/.test(d))) {
      for (const insert of breedInsertsIn(readMigration(dir))) {
        if (listed.has(insert.name)) {
          found.set(insert.name, insert);
        }
      }
    }
    insertRows = found;
    rowsBefore = await prisma.breed.findMany({
      where: { name: { in: [...listed.keys()] } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
      orderBy: { name: 'asc' },
    });
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has an insert migration and a database row for every listed breed', () => {
    expect([...listed.keys()].filter(name => !insertRows.has(name))).toEqual([]);
    const present = new Set(rowsBefore.map(row => row.name));
    expect([...listed.keys()].filter(name => !present.has(name))).toEqual([]);
  });

  it('starts every listed breed from a row that differs from its seed', () => {
    const same = [...listed.keys()].filter(name => {
      const insert = insertRows.get(name);
      const seed = seedRows.get(name);
      return (
        JSON.stringify(sortKeys(JSON.parse(insert.profileText))) === JSON.stringify(sortKeys(seed.profile)) &&
        insert.defaultTrait === seed.defaultTrait
      );
    });
    expect(same).toEqual([]);
  });

  it('turns each insert-migration row into its seed row, and leaves the database as it was', async () => {
    const result = new Map();
    await expect(
      prisma.$transaction(
        async tx => {
          for (const [name, insert] of insertRows) {
            const updated = await tx.$executeRawUnsafe(setRowSql, insert.profileText, insert.defaultTrait, name);
            if (updated !== 1) {
              throw new Error(`breed ${name} not found to reset`);
            }
          }
          for (const dir of Object.keys(correctingMigrations).sort()) {
            for (const statement of statementsOf(readMigration(dir))) {
              await tx.$executeRawUnsafe(statement);
            }
          }
          for (const name of listed.keys()) {
            const row = await tx.breed.findUnique({
              where: { name },
              select: { defaultTrait: true, breedGeneticProfile: true },
            });
            result.set(name, row);
          }
          throw new Rollback('roll back the rows');
        },
        { timeout: 120000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    const wrong = [];
    for (const name of listed.keys()) {
      const seed = seedRows.get(name);
      const row = result.get(name);
      if (JSON.stringify(sortKeys(row.breedGeneticProfile)) !== JSON.stringify(sortKeys(seed.profile))) {
        wrong.push(`${name}: profile after ${listed.get(name).join(' + ')} differs from its seed file`);
      }
      if (row.defaultTrait !== seed.defaultTrait) {
        wrong.push(`${name}: default discipline ${row.defaultTrait} != ${seed.defaultTrait}`);
      }
    }
    expect(wrong).toEqual([]);

    const after = await prisma.breed.findMany({
      where: { name: { in: [...listed.keys()] } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
      orderBy: { name: 'asc' },
    });
    expect(after).toEqual(rowsBefore);
    expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
  }, 180000);
});
// Named for one wide run, never to land (Equoria-dklvd.2).
