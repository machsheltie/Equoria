/**
 * Nivernais colors against the real database (Equoria-v23qv): the database row equals the seed, and the data-only migration
 * 20261222420000_nivernais_black_step turns the prior row (E_Extension e/e 0.02, E/E 0.78; Agouti a/a 0.96, A/a 0.024, A/A 0.0064,
 * A/At 0.0032, At/At 0.0004, At/a 0.006) into that seed without touching other rows or other profile keys. One 5-point step toward Black
 * (Q-DESK-682 B): e/e 0.02 -> 0, E/E 0.78 -> 0.80, E/e 0.20 stays, a/a 0.96 -> 0.99, the other agouti weights scaled by 0.25.
 * Round r62 (Codex): the stepped weights give a bay/black tendency mean of 559.85, so 20261222460000_nivernais_tendency moves the stored
 * derived mean 559 -> 560 (appearanceTendencyMeans.bayBlackDistribution.value only); the replay runs both migrations in order.
 *
 * Black only (Equoria-dklvd.4; owner ruling 2026-12-30, Q-DESK-1319; it authorises changing this test). Old contract: the database
 * holds the stepped weights, and the two migrations end at today's breed file. New contract: a later migration takes every pair
 * but E/E and a/a out, so the database holds those, and the two migrations end at the values of their own time, written out here.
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
const breedName = 'Nivernais';
const migrationDir = join(here, '..', '..', '..', '..', 'packages', 'database', 'prisma', 'migrations');
const migrationPaths = [
  join(migrationDir, '20261222420000_nivernais_black_step', 'migration.sql'),
  join(migrationDir, '20261222460000_nivernais_tendency', 'migration.sql'),
];
// Before the production migrations exist, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// Each file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command,
// so the two files run one after the other, in migration order.
const migrationSqls = migrationPaths.map(path =>
  existsSync(path)
    ? readFileSync(path, 'utf8')
        .replace(/^BEGIN;$/m, '')
        .replace(/^COMMIT;$/m, '')
    : 'SELECT 1;',
);
const runMigrations = tx =>
  migrationSqls.reduce((chain, sql) => chain.then(() => tx.$executeRawUnsafe(sql)), Promise.resolve());
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Nivernais.txt'), 'utf8'),
  'Nivernais.txt',
);

// The weight maps the migration writes, as they were before it (old contract).
const oldWeights = {
  E_Extension: { 'e/e': 0.02, 'E/e': 0.2, 'E/E': 0.78 },
  A_Agouti: { 'a/a': 0.96, 'A/a': 0.024, 'A/A': 0.0064, 'A/At': 0.0032, 'At/At': 0.0004, 'At/a': 0.006 },
};
// Q-DESK-1319. Old contract: E/e 0.2 and E/E 0.8, a/a 0.99 and seven rarer Agouti pairs.
const newWeights = { E_Extension: { 'E/E': 1 }, A_Agouti: { 'a/a': 1 } };
// The pairs the breed allowed when the two migrations were written (Q-DESK-1319 leaves one of each).
const atThatTime = {
  ...profile,
  allowedAlleles: {
    ...profile.allowedAlleles,
    E_Extension: ['e/e', 'E/e', 'E/E'],
    A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
  },
};
// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...atThatTime,
  alleleWeights: {
    ...profile.alleleWeights,
    E_Extension: { 'e/e': 0, 'E/e': 0.2, 'E/E': 0.8 },
    A_Agouti: { 'a/a': 0.99, 'A/a': 0.006, 'A/A': 0.0016, 'A/At': 0.0008, 'At/At': 0.0001, 'At/a': 0.0015 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 560, status: 'derived' },
  },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(atThatTime));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 559, status: 'derived' };
  return previous;
};

describe('Nivernais colors in the real database (Equoria-v23qv)', () => {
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

  it('the committed migrations are present', () => {
    expect(migrationSqls).not.toContain('SELECT 1;');
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  // Old contract: the stepped weights, with e/e and ten Agouti pairs allowed (Q-DESK-1319).
  it('stores E/E and a/a only, allowed and weighed, and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual(newWeights.E_Extension);
    expect(alleleWeights.A_Agouti).toEqual(newWeights.A_Agouti);
    expect(allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(allowedAlleles.A_Agouti).toEqual(['a/a']);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(markingBias.legsGeneralProbability).toBe(0.2);
  });

  it('replays the migration twice on the old contract, reaches the values of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Nivernais Cross', ${JSON.stringify({ alleleWeights: oldWeights })}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await runMigrations(tx);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'Nivernais Cross', breedGeneticProfile: { alleleWeights: oldWeights } },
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
      for (const sql of migrationSqls) {
        expect(await tx.$executeRawUnsafe(sql)).toBe(0);
      }
    });
  });

  // Old contract: 555, the value its few bays gave. Q-DESK-1319: no new horse is bay, so the mean is the neutral midpoint.
  it('stores the neutral bay/black tendency mean 500 of a breed without bay', () => {
    expect(row.breedGeneticProfile.appearanceTendencyMeans.bayBlackDistribution).toEqual({
      value: 500,
      status: 'derived',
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
