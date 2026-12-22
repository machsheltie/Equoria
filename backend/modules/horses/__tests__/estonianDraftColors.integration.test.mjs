/**
 * Estonian Draft colors against the real database (Equoria-iuxp5): the database row equals the seed, and the data-only migration
 * 20261222030000_estonian_draft_colors_correction turns the prior row (the old Chestnut, Agouti and Roan weights) into that seed
 * without touching other rows or other profile keys. One 5-point step (Q-DESK-682 B): Chestnut +5, Black -5, Roan -5, Bay family kept.
 * Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Estonian Draft';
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
  '20261222030000_estonian_draft_colors_correction',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationSql = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^BEGIN;$/m, '')
      .replace(/^COMMIT;$/m, '')
  : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Estonian Draft.txt'), 'utf8'),
  'Estonian Draft.txt',
);

// The three weight maps the migration writes, as they were before it (old contract).
const oldWeights = {
  E_Extension: { 'e/e': 0.45, 'E/e': 0.38, 'E/E': 0.17 },
  A_Agouti: { 'a/a': 0.25, 'A/a': 0.36, 'A/A': 0.192, 'A/At': 0.096, 'At/At': 0.012, 'At/a': 0.09 },
  Rn_Roan: { 'rn/rn': 0.92, 'Rn/rn': 0.08 },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.175, 'A/a': 0.396, 'A/A': 0.2112, 'A/At': 0.1056, 'At/At': 0.0132, 'At/a': 0.099 },
  },
};

describe('Estonian Draft colors in the real database (Equoria-iuxp5)', () => {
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

  it('stores the three stepped weight maps and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.5, 'E/e': 0.345, 'E/E': 0.155 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.175,
      'A/a': 0.392,
      'A/A': 0.2091,
      'A/At': 0.1056,
      'At/At': 0.0132,
      'At/a': 0.099,
      'A+/A': 0.0021,
      'A+/a': 0.004,
    });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.97, 'Rn/rn': 0.03 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(markingBias.legsGeneralProbability).toBe(0.4);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Estonian Native', '{"alleleWeights":{"E_Extension":{"e/e":0.45,"E/e":0.38,"E/E":0.17}}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'Estonian Native', breedGeneticProfile: { alleleWeights: { E_Extension: oldWeights.E_Extension } } },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves profiles without a weights object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights":[]}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('is in the public breed list with no private odds exposed', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
