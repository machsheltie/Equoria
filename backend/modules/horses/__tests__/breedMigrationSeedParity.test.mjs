/**
 * A breed's insert migration carries the same data as its seed file (Codex 1214a, finding 1;
 * round 2, finding 2).
 *
 * Equoria has one breed data set (owner ruling 2026-10-22): the seed files in backend/data/breeds
 * and the rows a migration inserts must agree. The database-against-seed checks cannot see a
 * difference here: the test and lane databases are built by the migrations and then reloaded from
 * the seed files, so a migration that stored different numbers is overwritten before any test
 * reads it (a migration once stored rounded Agouti weights and its integration test still
 * passed). A database built only from the migrations, which is how production gets a new
 * breed, keeps the migration's numbers. This suite reads the migration files themselves.
 *
 * What is checked, statically:
 *  1. A breed whose insert migration is on no correction list holds the seed profile and default
 *     discipline exactly.
 *  2. The reviewed list in breedMigrationCorrections.mjs names, for each corrected breed, exactly
 *     the later migrations that name it. A later migration that merely mentions an inserted breed
 *     (a comment, a partial update) and is not listed fails here, so it cannot exempt the breed;
 *     a listed migration that does not exist or does not name its breed fails too.
 * What is checked elsewhere: breedMigrationReplay.integration.test.mjs puts every listed breed
 * back to what its insert migration wrote, runs the listed migrations, and compares the result
 * with the seed. A breed an owner ruling removed (removedBreeds) is checked for its guarded delete
 * here and replayed in removePartArabianBreed.integration.test.mjs.
 *
 * Reads the real migration and seed files; no database, nothing mocked.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import {
  correctingMigrations,
  removedBreeds,
  breedInsertsIn,
  correctionsByBreed,
  sortKeys,
  sqlNamesBreed,
} from './breedMigrationCorrections.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');

describe('breed insert migrations carry the seed data (Codex 1214a)', () => {
  let seedRows;
  let migrations;
  let inserts;
  let allInserts;
  const listed = correctionsByBreed();

  beforeAll(async () => {
    seedRows = await loadBreedSourceRows();
    migrations = readdirSync(migrationsDir)
      .filter(dir => /^\d+_/.test(dir))
      .sort()
      .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }));
    allInserts = migrations.flatMap(({ dir, sql }) => breedInsertsIn(sql).map(insert => ({ ...insert, dir })));
    // A breed an owner ruling removed has no seed file; the removal checks below cover it.
    inserts = allInserts.filter(insert => !(insert.name in removedBreeds));
  });

  it('finds the breed insert migrations and reads every profile as JSON', () => {
    expect(inserts.length).toBeGreaterThan(60);
    const unreadable = inserts.filter(insert => {
      try {
        JSON.parse(insert.profileText);
        return false;
      } catch {
        return true;
      }
    });
    expect(unreadable.map(insert => `${insert.dir}: ${insert.name}`)).toEqual([]);
  });

  it('every inserted breed has a seed file, and no breed is inserted twice', () => {
    expect(inserts.filter(insert => !seedRows.has(insert.name)).map(insert => insert.name)).toEqual([]);
    const names = inserts.map(insert => insert.name);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it('a later migration names an inserted breed only when it is listed as correcting it', () => {
    const unlisted = [];
    for (const insert of inserts) {
      for (const migration of migrations) {
        if (migration.dir > insert.dir && sqlNamesBreed(migration.sql, insert.name)) {
          if (!(listed.get(insert.name) ?? []).includes(migration.dir)) {
            unlisted.push(`${migration.dir} names ${insert.name} but is not on its correction list`);
          }
        }
      }
    }
    expect(unlisted).toEqual([]);
  });

  it('every listed correction is a real later migration that names its breed', () => {
    const problems = [];
    for (const [dir, names] of Object.entries(correctingMigrations)) {
      const migration = migrations.find(candidate => candidate.dir === dir);
      if (!migration) {
        problems.push(`${dir} is listed but does not exist`);
        continue;
      }
      for (const name of names) {
        const insert = inserts.find(candidate => candidate.name === name);
        if (!insert) {
          problems.push(`${dir} lists ${name}, which no migration inserts`);
        } else if (insert.dir >= dir) {
          problems.push(`${dir} lists ${name}, but it is not later than the insert ${insert.dir}`);
        }
        if (!sqlNamesBreed(migration.sql, name)) {
          problems.push(`${dir} is listed for ${name} but does not name it`);
        }
      }
      if (new Set(names).size !== names.length) {
        problems.push(`${dir} lists a breed twice`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('a breed no listed migration corrects holds its seed profile and default discipline exactly', () => {
    const uncorrected = inserts.filter(insert => !listed.has(insert.name));
    // The guard against a parser that silently checks nothing: every insert is read, and at least
    // one has no correction. Old contract: more than 15 uncorrected. The every-shade migration
    // (Equoria-j6cg4, owner ruling 2026-12-22) corrects almost all of them; the replay test proves
    // each corrected breed equals its seed.
    expect(inserts.length).toBeGreaterThan(140);
    expect(uncorrected.length).toBeGreaterThan(0);
    const mismatches = [];
    for (const insert of uncorrected) {
      const seed = seedRows.get(insert.name);
      const profile = JSON.parse(insert.profileText);
      if (JSON.stringify(sortKeys(profile)) !== JSON.stringify(sortKeys(seed.profile))) {
        mismatches.push(`${insert.dir}: ${insert.name} profile differs from its seed file`);
      }
      if (insert.defaultTrait !== seed.defaultTrait) {
        mismatches.push(
          `${insert.dir}: ${insert.name} default discipline ${insert.defaultTrait} != ${seed.defaultTrait}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('a removed breed has no seed file, an earlier insert, and a later guarded delete (Q-DESK-943, Q-DESK-945)', () => {
    const problems = [];
    // Breeds whose row came from the base seed load, not from an insert migration, so there is no
    // insert to order the removal after (Oberlander Horse, Equoria-ibzte).
    const createdBySeedLoad = new Set(['Oberlander Horse']);
    expect(Object.keys(removedBreeds).length).toBeGreaterThan(0);
    for (const [name, removalDir] of Object.entries(removedBreeds)) {
      if (seedRows.has(name)) {
        problems.push(`${name} is removed but still has a seed file`);
      }
      const insert = allInserts.find(candidate => candidate.name === name);
      if (!insert && !createdBySeedLoad.has(name)) {
        problems.push(`${name} has no insert migration`);
      }
      const removal = migrations.find(candidate => candidate.dir === removalDir);
      if (!removal) {
        problems.push(`${removalDir} does not exist`);
        continue;
      }
      if (insert && insert.dir >= removalDir) {
        problems.push(`${removalDir} is not later than the insert ${insert.dir}`);
      }
      const quoted = name.replace(/'/g, "''");
      if (!removal.sql.includes('DELETE FROM "breeds"') || !removal.sql.includes(`'${quoted}'`)) {
        problems.push(`${removalDir} does not delete the ${name} row by name`);
      }
      if (!/NOT EXISTS\s*\(\s*SELECT 1 FROM "horses"/.test(removal.sql)) {
        problems.push(`${removalDir} does not keep the row while a horse still uses it`);
      }
      const reinserted = migrations.filter(m => m.dir > removalDir && breedInsertsIn(m.sql).some(b => b.name === name));
      if (reinserted.length > 0) {
        problems.push(`${name} is inserted again after its removal`);
      }
    }
    expect(problems).toEqual([]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
