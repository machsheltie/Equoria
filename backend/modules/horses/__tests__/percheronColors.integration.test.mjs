/**
 * Percheron colors against the real database (Equoria-ans1c): the database row equals the seed, and the data-only migration
 * 20261222300000_percheron_chestnut_roan_out turns the prior row (old Extension weights with 5% Chestnut, classic Roan 3%) into that seed
 * without touching other rows or other profile keys. Round 1 (Q-DESK-680 A, Q-DESK-760, Q-DESK-682 B): Chestnut (e/e 0.05) and classic Roan (Rn/rn 0.03) out, hidden e kept in carriers (E/e 0.30), the 5 points go to E/E.
 * Round 2 (Q-DESK-682 B, one 5-point step): migration 20261222350000_percheron_bay_toward_black_step moves Agouti a/a 0.55 -> 0.60 and the A_ group
 * A/A 0.096 -> 0.064, A/At 0.048 -> 0.032, At/At 0.006 -> 0.004 (Bay family toward Black; A/a and At/a stay), nothing else, and is replayed here on the round-1 row.
 *
 * Round 3 (Equoria-dklvd.4; owner rulings 2026-12-30, Q-DESK-1318 and Q-DESK-1329 A, with Q-DESK-682 B; they authorise changing
 * this test). Old contract: the database holds the round 2 weights without a chestnut founder, and round 1 ends at today's breed
 * file. New contract: the database holds the round 3 weights with a very rare chestnut, and rounds 1 and 2 end at the values of
 * their own time, written out here.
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
const breedName = 'Percheron';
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
  '20261222300000_percheron_chestnut_roan_out',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Percheron.txt'), 'utf8'),
  'Percheron.txt',
);

const stepMigrationPath = join(
  here,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'database',
  'prisma',
  'migrations',
  '20261222350000_percheron_bay_toward_black_step',
  'migration.sql',
);
const stepMigrationSql = existsSync(stepMigrationPath)
  ? readFileSync(stepMigrationPath, 'utf8')
      .replace(/^BEGIN;$/m, '')
      .replace(/^COMMIT;$/m, '')
  : 'SELECT 1;';
// Agouti as it was after round 1 (before the round-2 step).
const round1Agouti = { 'a/a': 0.55, 'A/a': 0.24, 'A/A': 0.096, 'A/At': 0.048, 'At/At': 0.006, 'At/a': 0.06 };

// The values of that time for the genes round 3 changes later: Extension as round 1 left it, the white gene as round 2 had it.
const atThatTime = {
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, W_DominantWhite: ['w/w', 'W20/w'] },
  alleleWeights: {
    ...profile.alleleWeights,
    E_Extension: { 'e/e': 0, 'E/e': 0.3, 'E/E': 0.7 },
    W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 551, status: 'derived' },
  },
};

// Today's Agouti weights, round 3 (Q-DESK-1318, Q-DESK-682 B). Old contract: round 2's, a/a 0.6.
const round3Agouti = {
  'a/a': 0.72,
  'A/a': 0.1901,
  'A/A': 0.0253,
  'A/At': 0.0128,
  'At/At': 0.0016,
  'At/a': 0.048,
  'A+/A': 0.0003,
  'A+/a': 0.0019,
};

// The weight map the migration writes, as it was before it (old contract).
const oldWeights = {
  E_Extension: { 'e/e': 0.05, 'E/e': 0.3, 'E/E': 0.65 },
  Rn_Roan: { 'rn/rn': 0.97, 'Rn/rn': 0.03 },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(atThatTime));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...atThatTime,
  alleleWeights: {
    ...atThatTime.alleleWeights,
    A_Agouti: { 'a/a': 0.6, 'A/a': 0.24, 'A/A': 0.064, 'A/At': 0.032, 'At/At': 0.004, 'At/a': 0.06 },
  },
};

describe('Percheron colors in the real database (Equoria-ans1c)', () => {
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

  // Old contract: no chestnut founder, E/e 0.3 (Q-DESK-1329 A sells chestnut, very rarely).
  it('stores the round 3 Extension, Agouti and white weights and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.0125, 'E/e': 0.2875, 'E/E': 0.7 });
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
    expect(allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(alleleWeights.A_Agouti).toEqual(round3Agouti);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.4, 'G/g': 0.5, 'G/G': 0.1 });
    expect(markingBias.legsGeneralProbability).toBe(0.2);
  });

  // Old contract: round 1 ends at today's breed file. Now it ends at the values of its time (Q-DESK-1329 A).
  it('replays the migration twice on the old contract, reaches the values of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Percheron Cross', '{"alleleWeights":{"E_Extension":{"e/e":0.05,"E/e":0.3,"E/E":0.65},"Rn_Roan":{"rn/rn":0.97,"Rn/rn":0.03}}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: atThatTime },
          {
            name: 'Percheron Cross',
            breedGeneticProfile: { alleleWeights: oldWeights },
          },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  // Old contract: the database holds the round 2 Agouti weights (Q-DESK-1318, Q-DESK-682 B).
  it('round 2: the committed step migration is present; the database holds round 3 now, Bay still allowed', () => {
    expect(stepMigrationSql).not.toBe('SELECT 1;');
    expect(row.breedGeneticProfile.alleleWeights.A_Agouti).toEqual(round3Agouti);
    expect(row.breedGeneticProfile.allowedAlleles.A_Agouti).toEqual([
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
  });

  it('round 2: replays the step migration twice on the round-1 row, reaches the values of its time and leaves other rows alone', async () => {
    const roundOne = JSON.parse(JSON.stringify(atThatTime));
    roundOne.alleleWeights.A_Agouti = round1Agouti;
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(roundOne)}::jsonb), ('Percheron Cross', ${JSON.stringify({ alleleWeights: { A_Agouti: round1Agouti } })}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(stepMigrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'Percheron Cross', breedGeneticProfile: { alleleWeights: { A_Agouti: round1Agouti } } },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('round 2: leaves profiles without a weights object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights":[]}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(stepMigrationSql)).toBe(0);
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
