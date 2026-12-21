/**
 * Walkaloosa colours against the real database (Equoria-437zc, Q-DESK-680, Q-DESK-682, Q-DESK-760): the database row
 * equals the seed, and the data-only migration turns the prior row (rabicano 0.06; lp/lp 0.10, LP/lp 0.55) into that
 * seed without touching other rows or any other key. Real equoria_test (lane) database, real SQL, no mocks.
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
const breedName = 'Walkaloosa';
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
  '20261222520000_walkaloosa_colors',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Walkaloosa.txt'), 'utf8'),
  'Walkaloosa.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.booleanModifiersPrevalence = { sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0.06 };
  previous.alleleWeights.LP_LeopardComplex = { 'lp/lp': 0.1, 'LP/lp': 0.55, 'LP/LP': 0.35 };
  return previous;
};

describe('Walkaloosa in the real database (Equoria-437zc)', () => {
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

  it('stores the new leopard weights and rabicano 0.01, leaving sooty, flaxen, pangare and the derived means alone', () => {
    const stored = row.breedGeneticProfile;
    expect(stored.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0.01 });
    expect(stored.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.05, 'LP/lp': 0.6, 'LP/LP': 0.35 });
    expect(stored.appearanceTendencyMeans.sooty).toEqual({ value: 396, status: 'derived' });
    expect(stored.appearanceTendencyMeans.pangare).toEqual({ value: 345, status: 'derived' });
    expect(stored.appearanceTendencyMeans.flaxen).toEqual({ value: 372, status: 'derived' });
  });

  it('only ever updates the breeds table: no horse row, and so no existing horse genome, is rewritten', () => {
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

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('is in the public breed list with no private odds exposed', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(JSON.stringify(listed)).not.toMatch(/booleanModifiersPrevalence|alleleWeights|rabicano/i);
  });
});
