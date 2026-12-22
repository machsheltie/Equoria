/**
 * Hispano-Arabe colors against the real database (Equoria-tx3gr): the database row equals the seed, and the data-only migration
 * 20261222400000_hispano_arabe_chestnut_step turns the prior row (the old E_Extension weights) into that seed without touching other rows
 * or other profile keys. One 5-point step (Q-DESK-682 B): visible Chestnut e/e 0.32 -> 0.37, E/E 0.26 -> 0.21, hidden carriers E/e stay 0.42.
 * Evidence: UEGHa Catalogo de Reproductores Hispano-Arabes 2025, n=188 registered stallions, chestnut 36.2%.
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
const breedName = 'Hispano-Árabe';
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
  '20261222400000_hispano_arabe_chestnut_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Hispano-Árabe.txt'), 'utf8'),
  'Hispano-Árabe.txt',
);

// The weight map the migration writes, as it was before it (old contract).
const oldWeights = { E_Extension: { 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 } };
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  return previous;
};

describe('Hispano-Arabe colors in the real database (Equoria-tx3gr)', () => {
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

  it('the stored profile JSON is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores the stepped E_Extension weights (visible chestnut 37 percent, E/E 21) and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.37, 'E/e': 0.42, 'E/E': 0.21 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3564,
      'A/A': 0.1711,
      'A/At': 0.0864,
      'At/At': 0.0108,
      'At/a': 0.09,
      'A+/A': 0.0017,
      'A+/a': 0.0036,
    });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.65, 'G/g': 0.28, 'G/G': 0.07 });
    expect(alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(markingBias.legsGeneralProbability).toBe(0.4);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Hispano-Árabe pony', '{"alleleWeights":{"E_Extension":{"e/e":0.32}}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'Hispano-Árabe pony', breedGeneticProfile: { alleleWeights: { E_Extension: { 'e/e': 0.32 } } } },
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
