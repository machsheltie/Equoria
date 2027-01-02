/**
 * American Warmblood against the real database (Equoria-emkrd, Q-DESK-681 A): one breed data set. The
 * database row is the seed file; migration 20261217730000 turns the prior row into the seed, run twice.
 * Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'American Warmblood';
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217730000_american_warmblood_champagne',
    'migration.sql',
  ),
  'utf8',
);
const leopardSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217760000_american_warmblood_rare_leopard',
    'migration.sql',
  ),
  'utf8',
);
const patn1Sql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261222240000_american_warmblood_rare_pattern1',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Warmblood.txt'), 'utf8'),
  'American Warmblood.txt',
);

// The row as it stood before this bead (the old contract): Champagne locked out, no Champagne shade sets.
// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). The sixteen sets this migration wrote, by name: a later
// migration added the dun, roan and wild ones, which the replay leaves alone.
const addedShades = [
  'Gold Champagne',
  'Amber Champagne',
  'Classic Champagne',
  'Gold Cream Champagne',
  'Amber Cream Champagne',
  'Classic Cream Champagne',
  'Sable Champagne',
  'Sable Cream Champagne',
  'Ivory Champagne',
  'Silver Amber Champagne',
  'Silver Classic Champagne',
  'Silver Sable Champagne',
  'Silver Amber Cream Champagne',
  'Silver Classic Cream Champagne',
  'Silver Sable Cream Champagne',
  'Silver Ivory Champagne',
];
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Ch_Champagne = ['n/n'];
  previous.alleleWeights.Ch_Champagne = { 'n/n': 1.0 };
  for (const name of addedShades) {
    delete previous.shadeBias[name];
  }
  return previous;
};

// This breed migration predates the shade names of Equoria-rm07z: it writes the earlier labels below (for the colors its
// SQL names), and migration 20261221820000 renames them to the seed's. The seed is the end state, so the row right after
// this migration is the seed with those earlier labels.
const earlierShadeLabels = {
  'Smoky Black': { faded: 0.5, 'rich chocolate': 0.5 },
  Grulla: { 'silver grey': 0.3, standard: 0.4, burnished: 0.3 },
  'Red Dun': { strawberry: 0.4, medium: 0.3, 'dark red': 0.3 },
  Cremello: { ice: 0.5, peachy: 0.5 },
  Perlino: { cream: 0.5, peachy: 0.5 },
  'Smoky Cream': { 'light cream': 0.5, 'dark cream': 0.5 },
  'Silver Bay': { light: 0.3, 'brushed bronze': 0.4, burnished: 0.3 },
  'Silver Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Buckskin': { frosted: 0.3, golden: 0.4, burnished: 0.3 },
  'Blue Roan': { steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 },
  'Red Roan': { rose: 0.25, cherry: 0.15, rust: 0.1, pinkish: 0.2, amber: 0.2, wine: 0.1 },
  'Gold Champagne': { pale: 0.333, golden: 0.333, dark: 0.333 },
  'Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Gold Cream Champagne': { pale: 0.333, golden: 0.333, burnished: 0.333 },
  'Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  // Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: the
  // words this migration wrote for the colors below are today's seed. New contract: migration 20261223180000 renames them
  // later, so this one still writes the older words recorded here.
  'Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Ivory Champagne': { ice: 0.5, peachy: 0.5 },
  'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Silver Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  'Silver Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Ivory Champagne': { ice: 0.5, peachy: 0.5 },
};
// Equoria-2x8b5 (owner rulings Q-DESK-1080 and Q-DESK-1105 B; they authorise changing this test). Old contract:
// the Varnish Roan words the Leopard migration wrote are today's seed. New contract: migration 20261223200000 renames
// them later, so the two migrations replayed below still leave the older words.
const withEarlierVarnishRoan = () => ({
  ...profile,
  shadeBias: { ...profile.shadeBias, 'Varnish Roan': { 'roan wash': 0.4, peppered: 0.4, faded: 0.2 } },
});
// Right after the Leopard migration (20261217760000) Pattern 1 stood at 0.5; the Pattern 1 migration moves it to the seed.
const afterLeopardMigration = () => ({
  ...withEarlierVarnishRoan(),
  // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
  // this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
  allowedAlleles: { ...profile.allowedAlleles, LP_LeopardComplex: ['lp/lp', 'LP/lp'] },
  alleleWeights: {
    ...profile.alleleWeights,
    LP_LeopardComplex: { 'lp/lp': 0.995, 'LP/lp': 0.005 },
    PATN1_Pattern1: { 'patn1/patn1': 0.5, 'PATN1/patn1': 0.5 },
  },
});
// The Pattern 1 migration touches only that locus: Leopard keeps the values of its own time.
const afterPattern1Migration = () => {
  const after = afterLeopardMigration();
  after.alleleWeights.PATN1_Pattern1 = { 'patn1/patn1': 0.995, 'PATN1/patn1': 0.005 };
  return after;
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: {
    ...profile.shadeBias,
    ...Object.fromEntries(Object.entries(earlierShadeLabels).filter(([color]) => migrationSql.includes(`"${color}"`))),
  },
});

describe('American Warmblood in the real database (Equoria-emkrd)', () => {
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

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Show Jumping');
  });

  it('stores single Champagne at 1 in 200, the Champagne shade sets and nothing else new', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
    expect(addedShades.length).toBe(16);
    for (const name of addedShades) {
      expect(shadeBias[name]).toBeDefined();
    }
    expect(allowedAlleles.Prl_Pearl).toEqual(['n/n']);
  });

  it('stores Leopard Complex at 1 in 200 with its three shade sets (Q-DESK-784 A)', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp', 'LP/lp', 'LP/LP']);
    expect(alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.995, 'LP/lp': 0.004, 'LP/LP': 0.001 });
    expect(shadeBias['Fewspot Leopard']).toEqual({ porcelain: 0.6, frosted: 0.4 });
    expect(allowedAlleles.PATN1_Pattern1).toEqual(['patn1/patn1', 'PATN1/patn1']);
    expect(alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.995, 'PATN1/patn1': 0.005 });
    expect(row.breedGeneticProfile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1.0);
    expect(row.breedGeneticProfile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(1.0);
    expect(shadeBias.Leopard).toEqual({ 'light spotted': 0.4, freckled: 0.4, 'bold spotted': 0.2 });
    expect(shadeBias.Snowcap).toEqual({ cream: 0.4, porcelain: 0.4, ivory: 0.2 });
    expect(shadeBias['Varnish Roan']).toEqual({ standard: 0.4, dark: 0.4, light: 0.2 });
  });

  it('replays the Leopard migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.allowedAlleles.LP_LeopardComplex = ['lp/lp'];
    previous.alleleWeights.LP_LeopardComplex = { 'lp/lp': 1.0 };
    previous.allowedAlleles.PATN1_Pattern1 = ['patn1/patn1'];
    previous.alleleWeights.PATN1_Pattern1 = { 'patn1/patn1': 1.0 };
    previous.advancedMarkingsBias.snowflakeProbabilityMultiplier = 0.0;
    previous.advancedMarkingsBias.frostProbabilityMultiplier = 0.0;
    for (const name of [
      'Fewspot Leopard',
      'Snowcap',
      'Varnish Roan',
      'Blanket',
      'Leopard',
      'Light Snowflake Leopard',
      'Moderate Snowflake Leopard',
      'Heavy Snowflake Leopard',
      'Light Frost Roan Varnish',
      'Moderate Frost Roan Varnish',
      'Heavy Frost Roan Varnish',
    ]) {
      delete previous.shadeBias[name];
    }
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(leopardSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: afterLeopardMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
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
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('replays the Pattern 1 migration twice from half-of-founders (0.5) to its seed weight, touching only that locus (Q-DESK-790 A)', async () => {
    const previous = afterLeopardMigration();
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(patn1Sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: afterPattern1Migration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null, shadeBias: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.Ch_Champagne).toEqual(profile.alleleWeights.Ch_Champagne);
      expect(result.breedGeneticProfile.shadeBias['Classic Champagne']).toEqual(
        profileAfterMigration().shadeBias['Classic Champagne'],
      );
      expect(result.breedGeneticProfile.allowedAlleles.Ch_Champagne).toEqual(profile.allowedAlleles.Ch_Champagne);
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
      expect(await tx.$executeRawUnsafe(leopardSql)).toBe(0);
      expect(await tx.$executeRawUnsafe(patn1Sql)).toBe(0);
    });
  });

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
