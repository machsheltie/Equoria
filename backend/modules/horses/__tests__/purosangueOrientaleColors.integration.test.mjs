/**
 * Purosangue Orientale Sabino1 against the real database (Equoria-y1fgr, Q-DESK-760): the database row equals the seed, and the
 * data-only migration 20261222430000_purosangue_orientale_no_sabino1 turns the prior row (SB1_Sabino1 founders n/n 0.97 and SB1/n 0.03,
 * SB1/n an allowed pair) into that seed without touching other rows or other profile keys. No typed Sabino1 result or count exists for the
 * breed and the Arabian 0/186 result does not transfer, so the colour comes out of the founder draw and out of the allowed pairs.
 * Existing horses keep their genomes: the migration reads and writes only the breeds table, and a foal bred from SB1/n parents in this breed
 * is written n/n at the locus while the parents' genotypes stay exactly as they were.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Purosangue Orientale';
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
  '20261222430000_purosangue_orientale_no_sabino1',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationFile = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : null;
const migrationSql = migrationFile ? migrationFile.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Purosangue Orientale.txt'), 'utf8'),
  'Purosangue Orientale.txt',
);

// The Sabino1 entries as they were before the migration (old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.SB1_Sabino1 = ['n/n', 'SB1/n'];
  previous.alleleWeights.SB1_Sabino1 = { 'n/n': 0.97, 'SB1/n': 0.03 };
  return previous;
};
const crossRow = {
  allowedAlleles: { SB1_Sabino1: ['n/n', 'SB1/n'] },
  alleleWeights: { SB1_Sabino1: { 'n/n': 0.97, 'SB1/n': 0.03 } },
};

describe('Purosangue Orientale Sabino1 in the real database (Equoria-y1fgr)', () => {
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

  it('stores no Sabino1 in the founders or the allowed pairs, and leaves the rest of the profile alone', () => {
    const { alleleWeights, allowedAlleles, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.55, 'G/g': 0.38, 'G/G': 0.07 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.22, 'E/e': 0.4, 'E/E': 0.38 });
    expect(markingBias.legsGeneralProbability).toBe(0.35);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('Purosangue Orientale Cross', ${JSON.stringify(crossRow)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'Purosangue Orientale Cross', breedGeneticProfile: crossRow },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves profiles without allowedAlleles and alleleWeights objects untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights":[]}'::jsonb), (${breedName}, '{"allowedAlleles":{}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('reads and writes only the breeds table, so no existing horse genome is rewritten', () => {
    const statements = migrationFile.match(/\b(UPDATE|DELETE|INSERT|ALTER|TRUNCATE)\b[^;]*/gi) ?? [];
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^UPDATE "breeds"/);
    expect(migrationFile).not.toMatch(/"horses"/i);
    expect(migrationFile).not.toMatch(/colorGenotype/);
  });

  it('keeps an existing SB1/n horse as it is and breeds only n/n foals from SB1/n parents in this breed (1000 foals)', () => {
    const rng = seededRng(20262433);
    const sire = { ...generateGenotype(profile, rng), SB1_Sabino1: 'SB1/n' };
    const dam = { ...generateGenotype(profile, rng), SB1_Sabino1: 'SB1/n' };
    const sireBefore = JSON.stringify(sire);
    const damBefore = JSON.stringify(dam);
    let carriers = 0;
    for (let i = 0; i < 1000; i++) {
      if (inheritColorGenotype(sire, dam, profile, rng).SB1_Sabino1 !== 'n/n') {
        carriers++;
      }
    }
    expect(carriers).toBe(0);
    expect(JSON.stringify(sire)).toBe(sireBefore);
    expect(JSON.stringify(dam)).toBe(damBefore);
    expect(sire.SB1_Sabino1).toBe('SB1/n');
  });

  it('is in the public breed list with no private odds exposed', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
