/**
 * Nokota horse against the real database (Equoria-0j9ot, Q-DESK-682 B; Equoria-zzaox, Q-DESK-763): one breed data set. The
 * database row is the seed file; migrations 20261217590000 and 20261217660000 turn the prior row into the seed, run twice.
 * Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Nokota horse';
const migrationPath = dir =>
  join(here, '..', '..', '..', '..', 'packages', 'database', 'prisma', 'migrations', dir, 'migration.sql');
const migrationSqls = [
  readFileSync(migrationPath('20261217590000_nokota_horse_black_step'), 'utf8'),
  readFileSync(migrationPath('20261217660000_nokota_horse_frame_overo'), 'utf8'),
];
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Nokota horse.txt'), 'utf8'),
  'Nokota horse.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.4,
    'A/a': 0.32,
    'A/A': 0.128,
    'A/At': 0.064,
    'At/At': 0.008,
    'At/a': 0.08,
  };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 546, status: 'derived' };
  // Before Equoria-zzaox: no Frame Overo (Q-DESK-763 admits it).
  previous.allowedAlleles.O_FrameOvero = ['n/n'];
  previous.alleleWeights.O_FrameOvero = { 'n/n': 1 };
  previous.disallowedCombinations = {};
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.45, 'A/a': 0.2934, 'A/A': 0.1173, 'A/At': 0.0587, 'At/At': 0.0073, 'At/a': 0.0733 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 549, status: 'derived' },
  },
};

describe('Nokota horse in the real database (Equoria-0j9ot)', () => {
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

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Endurance');
  });

  it('stores the stepped Agouti weights and the derived mean', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.45);
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 547, status: 'derived' });
  });

  it('stores Frame Overo as one copy only, with the lethal double copy disallowed (Q-DESK-763)', () => {
    const { allowedAlleles, alleleWeights, disallowedCombinations } = row.breedGeneticProfile;
    expect(allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.95, 'O/n': 0.05 });
    expect(disallowedCombinations.O_FrameOvero).toEqual(['O/O']);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        for (const sql of migrationSqls) {
          await tx.$executeRawUnsafe(sql);
        }
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, appearanceTendencyMeans: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      for (const sql of migrationSqls) {
        await tx.$executeRawUnsafe(sql);
      }
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.A_Agouti).toEqual(replayed.alleleWeights.A_Agouti);
      expect(result.breedGeneticProfile.alleleWeights.O_FrameOvero).toEqual(replayed.alleleWeights.O_FrameOvero);
      expect(result.breedGeneticProfile.allowedAlleles.O_FrameOvero).toEqual(replayed.allowedAlleles.O_FrameOvero);
      expect(result.breedGeneticProfile.disallowedCombinations).toEqual(replayed.disallowedCombinations);
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      for (const sql of migrationSqls) {
        expect(await tx.$executeRawUnsafe(sql)).toBe(0);
      }
    });
  });

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
