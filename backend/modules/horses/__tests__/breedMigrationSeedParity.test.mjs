/**
 * A breed's insert migration carries the same data as its seed file (Codex 1214a, finding 1).
 *
 * Equoria has one breed data set (owner ruling 2026-10-22): the seed files in backend/data/breeds
 * and the rows a migration inserts must agree. The database-against-seed checks cannot see a
 * difference here: the test and lane databases are built by the migrations and then reloaded from
 * the seed files, so a migration that stored different numbers is overwritten before any test
 * reads it (the Part-Arabian migration stored rounded Agouti weights and its integration test
 * still passed). A database built only from the migrations, which is how production gets a new
 * breed, keeps the migration's numbers. This suite reads the migration files themselves.
 *
 * Rule: a breed whose insert migration is not named by any later migration must hold the seed
 * profile and default discipline exactly. A later migration that names the breed is a reviewed
 * correction (its own replay test checks the result), and the cross-breed seal brown migration
 * names every breed it changes, so those breeds drop out of the rule honestly rather than by a
 * date cut-off.
 *
 * Reads the real migration and seed files; no database, nothing mocked.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');

/** Every INSERT INTO "breeds" ... VALUES ('<name>', '<default trait>', '<json>') in one migration's SQL. */
function breedInsertsIn(sql) {
  const found = [];
  const pattern =
    /INSERT INTO "breeds"[^]*?VALUES\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/g;
  let match;
  while ((match = pattern.exec(sql)) !== null) {
    found.push({
      name: match[1].replace(/''/g, "'"),
      defaultTrait: match[2].replace(/''/g, "'"),
      profileText: match[3].replace(/''/g, "'"),
    });
  }
  return found;
}

describe('breed insert migrations carry the seed data (Codex 1214a, finding 1)', () => {
  let seedRows;
  let migrations;
  let inserts;

  beforeAll(async () => {
    seedRows = await loadBreedSourceRows();
    migrations = readdirSync(migrationsDir)
      .filter(dir => /^\d+_/.test(dir))
      .sort()
      .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }));
    inserts = migrations.flatMap(({ dir, sql }) => breedInsertsIn(sql).map(insert => ({ ...insert, dir })));
  });

  const namedLater = (insert, migration) =>
    migration.dir > insert.dir && migration.sql.includes(`'${insert.name.replace(/'/g, "''")}'`);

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

  it('a breed no later migration names holds its seed profile and default discipline exactly', () => {
    const untouched = inserts.filter(insert => !migrations.some(migration => namedLater(insert, migration)));
    // The guard against a parser that silently checks nothing: the breeds added after the seal
    // brown migration are all in this set.
    expect(untouched.length).toBeGreaterThan(15);
    const mismatches = [];
    for (const insert of untouched) {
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
    // The repair is a later migration that names the breed, which is why the rule above skips it;
    // partArabianMigrationRepair.integration.test.mjs runs that migration and compares the row.
    expect(migrations.some(migration => namedLater(insert, migration))).toBe(true);
  });
});

function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, sortKeys(value[key])]),
    );
  }
  return value;
}
