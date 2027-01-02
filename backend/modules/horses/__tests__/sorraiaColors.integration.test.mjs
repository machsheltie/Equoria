/**
 * Sorraia colors against the real database (Equoria-ze3fx): the database row equals the seed, and the data-only migration
 * 20261222180000_sorraia_red_dun_step turns the prior row (the old Extension weights, 5% Chestnut) into that seed
 * without touching other rows or other profile keys. One 5-point step (Q-DESK-682 B): visible Red Dun (e/e 0.05) removed, hidden e kept in carriers (E/e 0.35), the 5 points go to E/E.
 * Since Equoria-dklvd.2 (owner ruling 2026-12-30, Q-DESK-1327; authorises changing this test) a later migration sells Red Dun very
 * rarely. Old contract: the replay ends at the seed. New contract: it ends at the Extension weights of its own time.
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
const breedName = 'Sorraia';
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
  '20261222180000_sorraia_red_dun_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Sorraia.txt'), 'utf8'),
  'Sorraia.txt',
);

// The weight map the migration writes, as it was before it (old contract).
const oldWeights = {
  E_Extension: { 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 },
};
// The weight map this migration writes. A later one moves it again.
const steppedWeights = {
  E_Extension: { 'e/e': 0, 'E/e': 0.35, 'E/E': 0.65 },
};
const profileWith = weights => {
  const changed = JSON.parse(JSON.stringify(profile));
  Object.assign(changed.alleleWeights, JSON.parse(JSON.stringify(weights)));
  return changed;
};
const priorProfile = () => profileWith(oldWeights);

describe('Sorraia colors in the real database (Equoria-ze3fx)', () => {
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

  it('stores the stepped Extension weights and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.345, 'E/E': 0.65 });
    expect(allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.3168,
      'A/A': 0.0317,
      'A/At': 0.016,
      'At/At': 0.002,
      'At/a': 0.08,
      'A+/A': 0.0003,
      'A+/a': 0.0032,
    });
    expect(alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.45, 'D/nd2': 0.25, 'D/D': 0.3 });
    expect(markingBias.legsGeneralProbability).toBe(0.04);
  });

  it('replays the migration twice on the old contract, reaches the weights of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Sorraia Cross', '{"alleleWeights":{"E_Extension":{"e/e":0.05,"E/e":0.35,"E/E":0.6}}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileWith(steppedWeights) },
          {
            name: 'Sorraia Cross',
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
