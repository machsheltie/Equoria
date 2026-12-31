/**
 * Tori horse against the real database (Equoria-3i8kk): the database row equals the seed, and the data-only migration
 * 20261222510000 turns the prior row (chestnut e/e 0.55, no splash, rabicano 0.04) into that seed without touching other
 * rows or any other key. A later migration sells two Creams and two splash genes (Equoria-dklvd.1; owner ruling 2026-12-30,
 * chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: this migration reaches today's seed, with
 * at most one splash gene. New contract: the database holds two as well, and the replay still writes the splash weights of
 * its own time. Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Tori horse';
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
  '20261222510000_tori_colors',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Tori horse.txt'), 'utf8'),
  'Tori horse.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.55, 'E/e': 0.32, 'E/E': 0.13 };
  previous.allowedAlleles.SW_SplashWhite = ['n/n'];
  previous.alleleWeights.SW_SplashWhite = { 'n/n': 1 };
  previous.booleanModifiersPrevalence.rabicano = 0.04;
  return previous;
};

const profileAfterMigration = () => {
  const written = JSON.parse(JSON.stringify(profile));
  written.allowedAlleles.SW_SplashWhite = ['n/n', 'SW1/n'];
  written.alleleWeights.SW_SplashWhite = { 'n/n': 0.995, 'SW1/n': 0.005 };
  return written;
};

describe('Tori horse in the real database (Equoria-3i8kk)', () => {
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

  it('stores the chestnut step, rare Splash White 1 and rabicano 0, and no Grey', () => {
    const { allowedAlleles, alleleWeights, booleanModifiersPrevalence } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.6, 'E/e': 0.29, 'E/E': 0.11 });
    expect(allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.93, 'n/Cr': 0.0687, 'Cr/Cr': 0.0013 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.2, pangare: 0.06, rabicano: 0 });
  });

  it('only ever updates the breeds table: no horse row is rewritten', () => {
    const statements = migrationSql
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map(statement => statement.trim())
      .filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^UPDATE "breeds"\s/);
    expect(statements[0]).not.toMatch(/"horses"|INSERT|DELETE/i);
  });

  it('replays the migration twice on the old contract, reaches the seed of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves incomplete and non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights": {}, "allowedAlleles": {}}'::jsonb)`;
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
