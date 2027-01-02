/**
 * American Indian Horse colors against the real database (Equoria-eawdh): the database row equals the seed, and the
 * data-only migration 20261222770000_american_indian_horse_colors turns the prior row (W4 listed and weighted,
 * rabicano 0.06) into that seed without touching other rows or other profile keys.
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
const breedName = 'American Indian Horse';
const migrationPath = join(
  here,
  '../../../../packages/database/prisma/migrations/20261222770000_american_indian_horse_colors/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps
// itself in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const statements = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^(BEGIN|COMMIT);$/gm, '')
      .split(/;$/m)
      .filter(statement => statement.includes('UPDATE "breeds"'))
  : ['SELECT 1'];
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Indian Horse.txt'), 'utf8'),
  'American Indian Horse.txt',
);

// What the migration writes, as it was before it (old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.W_DominantWhite = ['w/w', 'W4/w', 'W20/w', 'W20/W20'];
  previous.alleleWeights.W_DominantWhite = { 'w/w': 0.99, 'W4/w': 0.005, 'W20/w': 0.005 };
  previous.booleanModifiersPrevalence.rabicano = 0.06;
  return previous;
};

// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
const replayed = {
  ...profile,
  alleleWeights: { ...profile.alleleWeights, W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 } },
};

describe('American Indian Horse colors in the real database (Equoria-eawdh)', () => {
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
    expect(statements).toHaveLength(1);
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores the approved weights, with W4 and rabicano gone', () => {
    const { alleleWeights, allowedAlleles, booleanModifiersPrevalence } = row.breedGeneticProfile;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.12, pangare: 0.1, rabicano: 0 });
  });

  it('replays the migration twice on the old contract, reaches the values of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb),
        ('otherBreed', ${JSON.stringify(priorProfile())}::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        for (const statement of statements) {
          await tx.$executeRawUnsafe(statement);
        }
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: priorProfile() },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      for (const statement of statements) {
        expect(await tx.$executeRawUnsafe(statement)).toBe(0);
      }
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
