/**
 * Vyatka horse colors against the real database (Equoria-dqf5d): the database row equals the seed, and the data-only migration
 * 20261222140000_vyatka_horse_rare_cream_w20_roan_step turns the prior row (no Cream, W20 or D/D, Roan 10%) into that seed
 * without touching other rows or other profile keys. One-copy Cream and W20 at 0.005 (Q-DESK-681 A), Roan -5 and D/D +5
 * (Q-DESK-682 B). Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Vyatka horse';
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
  '20261222140000_vyatka_horse_rare_cream_w20_roan_step',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Vyatka horse.txt'), 'utf8'),
  'Vyatka horse.txt',
);

// The weight maps and allowed pairs the migration writes, as they were before it (old contract).
const oldWeights = {
  Cr_Cream: { 'n/n': 1 },
  D_Dun: { 'D/nd1': 0.4, 'D/nd2': 0.22, 'nd1/nd1': 0.1, 'nd1/nd2': 0.13, 'nd2/nd2': 0.15 },
  Rn_Roan: { 'rn/rn': 0.9, 'Rn/rn': 0.1 },
  W_DominantWhite: { 'w/w': 1 },
};
const oldAllowed = {
  Cr_Cream: ['n/n'],
  D_Dun: ['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  W_DominantWhite: ['w/w'],
};
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
const written = {
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: ['n/n', 'n/Cr'], W_DominantWhite: ['w/w', 'W20/w'] },
  alleleWeights: {
    ...profile.alleleWeights,
    Cr_Cream: { 'n/n': 0.995, 'n/Cr': 0.005 },
    W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
  },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldWeights)));
  Object.assign(previous.allowedAlleles, JSON.parse(JSON.stringify(oldAllowed)));
  return previous;
};

describe('Vyatka horse colors in the real database (Equoria-dqf5d)', () => {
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
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(alleleWeights.D_Dun).toEqual({
      'D/D': 0.05,
      'D/nd1': 0.4,
      'D/nd2': 0.22,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.1,
    });
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(allowedAlleles.D_Dun).toEqual(['D/D', 'D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.12, 'E/e': 0.45, 'E/E': 0.43 });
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

  it('replays the migration twice on the old contract, reaches the values of its own time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Vyatka Native', '{"alleleWeights":{"Rn_Roan":{"rn/rn":0.9,"Rn/rn":0.1}},"allowedAlleles":{"Cr_Cream":["n/n"]}}'::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          {
            name: 'Vyatka Native',
            breedGeneticProfile: {
              alleleWeights: { Rn_Roan: oldWeights.Rn_Roan },
              allowedAlleles: { Cr_Cream: ['n/n'] },
            },
          },
          { name: breedName, breedGeneticProfile: written },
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
