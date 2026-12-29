/**
 * The list by which a migration tells a new database from a partly filled one is complete (Equoria-0nmvf, Equoria-nmnbp).
 *
 * A new database holds only the breeds that migrations insert. Any other breed proves that the seed load has begun, and then a
 * migration may insist that the breeds it needs are there. SQL cannot read the other migrations, so such a migration carries
 * the names in "addedByMigrations". This suite reads the migration files and compares the two, for every migration with such a
 * list, whenever it was written:
 *   - a breed that is inserted earlier in the order and is not listed would stop the deploy of every new database;
 *   - a listed breed that no earlier migration inserts would hide a partly filled one.
 * Only earlier migrations count. One that sorts after the list runs after it on every database, so its breed is never there
 * when the list is read. A migration that is added to the repository later but sorts before the list does count.
 *
 * Reads the real migration files; no database, nothing mocked.
 */
import { describe, it, expect } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addedByMigrationsListIn,
  breedInsertCount,
  breedInsertsIn,
  breedsAddedBefore,
} from './breedMigrationCorrections.mjs';

const migrationsDir = fileURLToPath(new URL('../../../../packages/database/prisma/migrations/', import.meta.url));
const migrations = readdirSync(migrationsDir)
  .filter(dir => /^\d+_/.test(dir))
  .sort()
  .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }));
const check = '20261228210000_ruled_breed_genes_are_complete';

/** What is wrong with the lists in these migrations; empty when each names exactly the breeds inserted before it. */
const listProblems = all =>
  all.flatMap(({ dir, sql }) => {
    const listed = addedByMigrationsListIn(sql);
    if (listed === null) {
      return sql.includes('"addedByMigrations"') ? [`${dir}: its list cannot be read`] : [];
    }
    const added = breedsAddedBefore(all, dir);
    return [
      ...added
        .filter(name => !listed.includes(name))
        .map(name => `${dir}: ${name} is inserted before it and not listed`),
      ...listed
        .filter(name => !added.includes(name))
        .map(name => `${dir}: ${name} is listed, but not inserted before it`),
      ...listed.filter((name, at) => listed.indexOf(name) !== at).map(name => `${dir}: ${name} is listed twice`),
    ];
  });
const insertOf = name =>
  `INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile") VALUES ('${name}', 'Dressage', '{}');`;

describe('the breeds a migration knows to come from earlier migrations', () => {
  it('reads every INSERT into the breeds table, so none can escape the comparison', () => {
    const unread = migrations.filter(({ sql }) => breedInsertCount(sql) !== breedInsertsIn(sql).length);
    expect(unread.map(({ dir }) => dir)).toEqual([]);
    expect(breedsAddedBefore(migrations, check).length).toBeGreaterThan(140);
  });

  it('counts an INSERT however it is written', () => {
    for (const table of ['"breeds"', 'breeds', 'public.breeds', '"public"."breeds"']) {
      expect([table, breedInsertCount(`insert into ${table} (name) select 'x';`)]).toEqual([table, 1]);
    }
    expect(breedInsertCount('-- INSERT INTO "breeds"\nINSERT INTO "breedsOther" VALUES (1);')).toBe(0);
  });

  it('the check of the ruled genes carries a list, and every list is complete', () => {
    const { sql } = migrations.find(({ dir }) => dir === check) ?? { sql: '' };
    expect(addedByMigrationsListIn(sql)).toEqual(breedsAddedBefore(migrations, check));
    expect(listProblems(migrations)).toEqual([]);
  });

  it('fails when a migration that runs before the list inserts a breed the list misses', () => {
    const planted = { dir: '20261228190000_another_breed', sql: insertOf('Planted Horse') };
    expect(listProblems([...migrations, planted])).toEqual([
      `${check}: Planted Horse is inserted before it and not listed`,
    ]);
  });

  it('fails for a later migration that copies the list and misses a breed inserted since', () => {
    const { sql } = migrations.find(({ dir }) => dir === check) ?? { sql: '' };
    const later = [
      { dir: '20270101000000_another_breed', sql: insertOf('Planted Horse') },
      { dir: '20270102000000_another_check', sql },
    ];
    // The first list stays right: where the new breed is inserted, that check has already run.
    expect(listProblems([...migrations, ...later])).toEqual([
      '20270102000000_another_check: Planted Horse is inserted before it and not listed',
    ]);
  });

  it('fails when a listed breed is inserted by no earlier migration', () => {
    const without = migrations.filter(({ sql }) => !breedInsertsIn(sql).some(({ name }) => name === 'Guoxia'));
    expect(listProblems(without)).toEqual([`${check}: Guoxia is listed, but not inserted before it`]);
  });
});
