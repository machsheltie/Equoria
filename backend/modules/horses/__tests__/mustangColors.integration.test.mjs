/**
 * Mustang W20 against the real database (Equoria-u3dwe): the database row equals the seed, and the data-only migration
 * 20261222410000_mustang_w20 turns the prior row (W_DominantWhite w/w only) into that seed without touching other rows
 * or other profile keys. Old contract: W_DominantWhite allowed [w/w], weight w/w 1. New contract (Q-DESK-681 A, a gene
 * known from a few horses is about 1 in 200 founders; Avila et al. 2022 Table 2 found W20 in 14 of 44 Mustang-labelled
 * horses, presence evidence only): allowed [w/w, W20/w], weights w/w 0.995 and W20/w 0.005. Champagne and Pearl stay at
 * 0.01 (0 of 44 in Avila, no counted Mustang source). Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Mustang';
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
  '20261222410000_mustang_w20',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationSql = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^BEGIN;$/m, '')
      .replace(/^COMMIT;$/m, '')
  : 'SELECT 1;';
const {
  name: parsedName,
  profile,
  defaultTrait,
} = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Mustang.txt'), 'utf8'),
  'Mustang.txt',
);

// The weight map and allowed pairs the migration writes, as they were before it (old contract).
const oldWeights = { W_DominantWhite: { 'w/w': 1 } };
const oldAllowed = { W_DominantWhite: ['w/w'] };
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
const written = {
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, W_DominantWhite: ['w/w', 'W20/w'] },
  alleleWeights: { ...profile.alleleWeights, W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 } },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  Object.assign(previous.allowedAlleles, JSON.parse(JSON.stringify(oldAllowed)));
  return previous;
};

describe('Mustang W20 in the real database (Equoria-u3dwe)', () => {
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

  it('the committed migration is present and written with LF line endings', () => {
    expect(migrationSql).not.toBe('SELECT 1;');
    expect(readFileSync(migrationPath, 'utf8')).not.toContain('\r');
  });

  it('reads its own seed file and the database row is exactly the seed profile and default discipline', () => {
    expect(parsedName).toBe(breedName);
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores W20 on 0.005 of founders and Pearl on 0.01, some with two copies, and leaves Champagne and the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.99, 'Ch/n': 0.01 });
    expect(alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.99, 'n/prl': 0.009, 'prl/prl': 0.001 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.4, 'E/E': 0.3 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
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
    expect(markingBias.legsGeneralProbability).toBe(0.35);
    expect(markingBias.face.none).toBe(0.35);
  });

  it('replays the migration twice on the old contract, reaches the values of its own time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Spanish Mustang', '{"alleleWeights":{"W_DominantWhite":{"w/w":1}},"allowedAlleles":{"W_DominantWhite":["w/w"]}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: written },
          {
            name: 'Spanish Mustang',
            breedGeneticProfile: {
              alleleWeights: { W_DominantWhite: oldWeights.W_DominantWhite },
              allowedAlleles: { W_DominantWhite: oldAllowed.W_DominantWhite },
            },
          },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves profiles without a weights or allowed-pairs object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights":[]}'::jsonb), (${breedName}, '{"alleleWeights":{}}'::jsonb)`;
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
