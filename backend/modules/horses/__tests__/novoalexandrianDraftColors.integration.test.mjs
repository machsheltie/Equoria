/**
 * Novoalexandrian Draft colors against the real database (Equoria-yvlru): the database row equals the seed, and the data-only migration
 * 20261222090000_novoalexandrian_draft_colour_step turns the prior row (the old Chestnut and Agouti weights) into that seed
 * without touching other rows or other profile keys. One 5-point step per colour (Q-DESK-682 B): Chestnut +5, Black -5, Bay family unchanged.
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
const breedName = 'Novoalexandrian Draft';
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
  '20261222090000_novoalexandrian_draft_colour_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Novoalexandrian Draft.txt'), 'utf8'),
  'Novoalexandrian Draft.txt',
);

// The two weight maps the migration writes, as they were before it (old contract).
const oldWeights = {
  E_Extension: { 'e/e': 0.5, 'E/e': 0.35, 'E/E': 0.15 },
  A_Agouti: { 'a/a': 0.3, 'A/a': 0.36, 'A/A': 0.16, 'A/At': 0.08, 'At/At': 0.01, 'At/a': 0.09 },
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
    A_Agouti: { 'a/a': 0.2222, 'A/a': 0.4, 'A/A': 0.1778, 'A/At': 0.0889, 'At/At': 0.0111, 'At/a': 0.1 },
  },
};

describe('Novoalexandrian Draft colors in the real database (Equoria-yvlru)', () => {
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

  it('stores the two stepped weight maps and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.315, 'E/E': 0.135 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2222,
      'A/a': 0.396,
      'A/A': 0.176,
      'A/At': 0.0889,
      'At/At': 0.0111,
      'At/a': 0.1,
      'A+/A': 0.0018,
      'A+/a': 0.004,
    });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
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
    expect(markingBias.legsGeneralProbability).toBe(0.2);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Novoalexandrian Native', '{"alleleWeights":{"E_Extension":{"e/e":0.5,"E/e":0.35,"E/E":0.15}}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          {
            name: 'Novoalexandrian Native',
            breedGeneticProfile: { alleleWeights: { E_Extension: oldWeights.E_Extension } },
          },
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
