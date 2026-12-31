/**
 * Estonian Native colors against the real database (Equoria-yc3bp): the database row equals the seed, and the data-only migration
 * 20261222200000_estonian_native_silver_cream_roan_step turns the prior row (no Silver or Cream, Roan 10%) into that seed without
 * touching other rows or other profile keys. One-copy Silver and Cream at 0.005 (Q-DESK-681 A), Roan -5 (Q-DESK-682 B).
 * Real database (equoria_test or its private lane), real SQL, no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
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
const breedName = 'Estonian Native';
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
  '20261222200000_estonian_native_silver_cream_roan_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Estonian Native.txt'), 'utf8'),
  'Estonian Native.txt',
);

// The weight maps and allowed pairs the migration writes, as they were before it (old contract).
const oldWeights = {
  Cr_Cream: { 'n/n': 1 },
  Z_Silver: { 'n/n': 1 },
  Rn_Roan: { 'rn/rn': 0.9, 'Rn/rn': 0.1 },
};
const oldAllowed = {
  Cr_Cream: ['n/n'],
  Z_Silver: ['n/n'],
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  Object.assign(previous.allowedAlleles, JSON.parse(JSON.stringify(oldAllowed)));
  return previous;
};

// What this older migration leaves: the seed, with Cream as it writes it. Two Creams came later (Equoria-dklvd.1).
const profileAfterMigration = () => ({
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: ['n/n', 'n/Cr'] },
  alleleWeights: { ...profile.alleleWeights, Cr_Cream: { 'n/n': 0.995, 'n/Cr': 0.005 } },
});

describe('Estonian Native colors in the real database (Equoria-yc3bp)', () => {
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

  it('stores the stepped weight maps and allowed pairs and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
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
    expect(markingBias.legsGeneralProbability).toBe(0.3);
  });

  it('replays the migration twice on the old contract, reaches the seed of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Estonian Draft', '{"alleleWeights":{"Rn_Roan":{"rn/rn":0.9,"Rn/rn":0.1}},"allowedAlleles":{"Cr_Cream":["n/n"]}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          {
            name: 'Estonian Draft',
            breedGeneticProfile: {
              alleleWeights: { Rn_Roan: oldWeights.Rn_Roan },
              allowedAlleles: { Cr_Cream: ['n/n'] },
            },
          },
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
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
