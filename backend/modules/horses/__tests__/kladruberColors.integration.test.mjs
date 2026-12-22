/**
 * Kladruber colors against the real database (Equoria-ifax2): the database row equals the seed, and the data-only migration
 * 20261222360000_kladruber_bay_to_black_step turns the prior row (Agouti a/a 0.70, A/a 0.16, A/A 0.064, A/At 0.032, At/At 0.004,
 * At/a 0.04) into that seed without touching other rows or other profile keys. Q-DESK-682 B, one 5-point step toward Black:
 * a/a 0.70 -> 0.75, the other five weights scaled by 0.25/0.30 (Q-DESK-672 splits kept). Real database (equoria_test or its private
 * lane), real SQL, no mocks.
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
const breedName = 'Kladruber';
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
  '20261222360000_kladruber_bay_to_black_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Kladruber.txt'), 'utf8'),
  'Kladruber.txt',
);

// Agouti as it was before the step (old contract).
const oldAgouti = { 'a/a': 0.7, 'A/a': 0.16, 'A/A': 0.064, 'A/At': 0.032, 'At/At': 0.004, 'At/a': 0.04 };
// Today's weights: the step, then one part in a hundred of plain bay to wild bay (Equoria-j6cg4).
const newAgouti = {
  'a/a': 0.75,
  'A/a': 0.132034,
  'A/A': 0.052833,
  'A/At': 0.026667,
  'At/At': 0.003333,
  'At/a': 0.033333,
  'A+/A': 0.0005,
  'A+/a': 0.0013,
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = JSON.parse(JSON.stringify(oldAgouti));
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.75, 'A/a': 0.133334, 'A/A': 0.053333, 'A/At': 0.026667, 'At/At': 0.003333, 'At/a': 0.033333 },
  },
};

describe('Kladruber colors in the real database (Equoria-ifax2)', () => {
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

  it('stores the stepped Agouti weights, Bay still allowed, and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias, shadeBias } = row.breedGeneticProfile;
    expect(alleleWeights.A_Agouti).toEqual(newAgouti);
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
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.5, 'G/g': 0.35, 'G/G': 0.15 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.02, 'E/e': 0.3, 'E/E': 0.68 });
    expect(shadeBias.Black).toEqual({ standard: 0.6, faded: 0.4 });
    expect(markingBias.legsGeneralProbability).toBe(0.03);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Kladruber Cross', ${JSON.stringify({ alleleWeights: { A_Agouti: oldAgouti } })}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'Kladruber Cross', breedGeneticProfile: { alleleWeights: { A_Agouti: oldAgouti } } },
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
