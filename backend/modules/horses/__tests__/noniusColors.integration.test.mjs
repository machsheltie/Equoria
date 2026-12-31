/**
 * Nonius colours against the real database (Equoria-widr9, Q-DESK-760, Q-DESK-682 B): the database row equals the seed, and the
 * data-only migration 20261222470000_nonius_colors turns the prior row (E_Extension e/e 0.02, E/e 0.25, E/E 0.73; Pangare 0.05,
 * Rabicano 0.04, Flaxen 0.04) into that seed (only Chestnut and Rabicano move) without touching other rows or other
 * profile keys. The Mezohegyes stud lists only black, bay and dark bay; no pure-breed source names a Chestnut or Rabicano horse.
 * Pangare and Flaxen are ordinary shading and stay (Q-DESK-650). e/e stays an allowed pair, so red carriers (E/e 0.25) can still foal a Chestnut. Existing horses keep their
 * genomes: the migration reads and writes only the breeds table.
 * Real database (equoria_test or its private lane), real SQL, no mocks.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1309 B; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: this migration ends at the seed. New contract: a later migration sells the rare Chestnut (e/e 0.005), so this
 * one ends at the values of its own time (e/e 0, E/e 0.25), typed here, and the row holds the new ones.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Nonius';
const migrationPath = join(
  here,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'database',
  'prisma',
  'migrations',
  '20261222470000_nonius_colors',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationFile = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : null;
const migrationSql = migrationFile ? migrationFile.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Nonius.txt'), 'utf8'),
  'Nonius.txt',
);

// The entries this migration ends at.
const profileOfItsTime = JSON.parse(JSON.stringify(profile));
profileOfItsTime.alleleWeights.E_Extension = { 'e/e': 0, 'E/e': 0.25, 'E/E': 0.75 };

// The entries as they were before the migration (old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profileOfItsTime));
  previous.alleleWeights.E_Extension = { 'e/e': 0.02, 'E/e': 0.25, 'E/E': 0.73 };
  previous.booleanModifiersPrevalence = { sooty: 0.18, flaxen: 0.04, pangare: 0.05, rabicano: 0.04 };
  return previous;
};
const crossRow = {
  alleleWeights: { E_Extension: { 'e/e': 0.5, 'E/e': 0.25, 'E/E': 0.25 } },
  booleanModifiersPrevalence: { pangare: 0.5 },
};

describe('Nonius colours in the real database (Equoria-widr9)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
    await invalidateCachePattern('breeds:*');
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the committed migration is present', () => {
    expect(migrationSql).not.toBe('SELECT 1;');
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores the rare founder Chestnut, keeps the red carrier and the e/e pair, drops Rabicano and keeps the ordinary shading', () => {
    const { alleleWeights, allowedAlleles, booleanModifiersPrevalence, appearanceTendencyMeans } =
      row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.245, 'E/E': 0.75 });
    expect(allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.04, pangare: 0.05, rabicano: 0 });
    expect(appearanceTendencyMeans.pangare).toEqual({ value: 336, status: 'derived' });
    expect(appearanceTendencyMeans.flaxen).toEqual({ value: 325, status: 'derived' });
    expect(appearanceTendencyMeans.sooty).toEqual({ value: 408, status: 'derived' });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 552, status: 'derived' });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.6);
  });

  it('replays the migration twice on the old contract, reaches the values of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Nonius Cross', ${JSON.stringify(crossRow)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileOfItsTime },
          { name: 'Nonius Cross', breedGeneticProfile: crossRow },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves profiles without an alleleWeights object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights":[]}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('reads and writes only the breeds table, so no existing horse genome is rewritten', () => {
    const statements = migrationFile.match(/\b(UPDATE|DELETE|INSERT|ALTER|TRUNCATE)\b[^;]*/gi) ?? [];
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^UPDATE "breeds"/);
    expect(migrationFile).not.toMatch(/"horses"/i);
    expect(migrationFile).not.toMatch(/colorGenotype/);
  });

  it('is in the public breed list with no private odds exposed', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
