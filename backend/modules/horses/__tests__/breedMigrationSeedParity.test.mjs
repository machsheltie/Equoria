/**
 * A breed's insert migration carries the same data as its seed file (Codex 1214a, finding 1;
 * round 2, finding 2).
 *
 * Equoria has one breed data set (owner ruling 2026-10-22): the seed files in backend/data/breeds
 * and the rows a migration inserts must agree. The database-against-seed checks cannot see a
 * difference here: the test and lane databases are built by the migrations and then reloaded from
 * the seed files, so a migration that stored different numbers is overwritten before any test
 * reads it (the Part-Arabian migration stored rounded Agouti weights and its integration test
 * still passed). A database built only from the migrations, which is how production gets a new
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
 * with the seed (partArabianMigrationRepair.integration.test.mjs adds hand-edit and re-run cases
 * for the Part-Arabian).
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
  const listed = correctionsByBreed();

  beforeAll(async () => {
    seedRows = await loadBreedSourceRows();
    migrations = readdirSync(migrationsDir)
      .filter(dir => /^\d+_/.test(dir))
      .sort()
      .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }));
    inserts = migrations.flatMap(({ dir, sql }) => breedInsertsIn(sql).map(insert => ({ ...insert, dir })));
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
    // The guard against a parser that silently checks nothing: the breeds added after the seal
    // brown migration are all in this set.
    expect(uncorrected.length).toBeGreaterThan(15);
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

  it('catches the Part-Arabian defect: the insert migration alone differs from the seed in three Agouti weights', () => {
    const insert = inserts.find(({ name }) => name === 'Part-Arabian');
    const stored = JSON.parse(insert.profileText).alleleWeights.A_Agouti;
    const seed = seedRows.get('Part-Arabian').profile.alleleWeights.A_Agouti;
    expect(stored).toEqual({ 'a/a': 0.21, 'A/a': 0.32, 'A/A': 0.2496, 'A/At': 0.1248, 'At/At': 0.0156, 'At/a': 0.08 });
    expect(seed).toEqual({
      'a/a': 0.2135,
      'A/a': 0.3172,
      'A/A': 0.2496,
      'A/At': 0.1248,
      'At/At': 0.0156,
      'At/a': 0.0793,
    });
    // The repair is a listed correction, so the rule above skips the static comparison and the
    // replay test compares the repaired row with the seed.
    expect(listed.get('Part-Arabian')).toEqual(['20261214490000_codex_1214a_breed_data_fixes']);
  });
});
