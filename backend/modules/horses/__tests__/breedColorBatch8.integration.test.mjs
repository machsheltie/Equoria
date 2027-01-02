/**
 * Breed color batch 8 against the real database (Equoria-ohvry Shetland pony, Equoria-hu3w2 Gypsy horse, Equoria-39078
 * Morgan, Equoria-tfe47 American Saddlebred).
 *
 * The four rows equal their seed files, and the data-only migration 20261223130000_breed_color_batch_8 turns the four
 * prior rows into those seeds, twice over, without touching any other row or key. The old values below were read from the
 * seed files before this batch and are typed here, never derived from today's seed.
 *
 * Rulings: Q-DESK-1089 B (mushroom and Snowdrop now), q322, q324, Q-DESK-810 (shade shares), Q-DESK-1098 (Morgan Wild Bay),
 * Q-DESK-1106 A (Saddlebred Wild Bay), Q-DESK-1091 A (rabicano stays).
 * Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261223130000_breed_color_batch_8/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Shetland pony': {
    allowedAlleles: { MFSD12_Mushroom: ['N/N'] },
    alleleWeights: { MFSD12_Mushroom: { 'N/N': 1 } },
  },
  'Gypsy horse': {},
  Morgan: {
    shadeBias: { Bay: { light: 0.1, standard: 0.2, dark: 0.2, blood: 0.2, copper: 0.1, honey: 0.1, wild: 0.1 } },
  },
  'American Saddlebred': {
    shadeBias: {
      Bay: { light: 0.143, standard: 0.143, dark: 0.143, blood: 0.143, copper: 0.143, wild: 0.143, honey: 0.143 },
    },
  },
};
// The Gypsy horse had no Snowdrop gene at all.
const newLoci = { 'Gypsy horse': ['Sdp_Snowdrop'] };
// Shade tables the rows did not have.
const newShadeTables = {
  'Shetland pony': [
    'Mushroom Red Dun',
    'Mushroom Chestnut',
    'Mushroom Red Roan',
    'Mushroom Palomino',
    'Mushroom Black',
    'Mushroom Smoky Black',
    'Mushroom Bay Dun',
    'Mushroom Bay',
    'Mushroom Bay Roan',
    'Mushroom Buckskin',
    'Mushroom Seal Brown',
  ],
  'Gypsy horse': [
    'Snowdrop Chestnut',
    'Snowdrop Bay',
    'Snowdrop Wild Bay',
    'Snowdrop Seal',
    'Snowdrop Black',
    'Snowdrop Palomino',
    'Snowdrop Buckskin',
    'Snowdrop Wild Buckskin',
    'Snowdrop Seal Buckskin',
    'Snowdrop Smoky Black',
  ],
};
// Equoria-m17cc (owner ruling Q-DESK-969 A, 2026-12-21; it authorizes changing this test). Old contract: the Gypsy horse has no
// Pearl, so these ten are all its Snowdrop tables. New contract: a later migration gave it Pearl, and Snowdrop with two Pearls
// has a table for each base.
const addedLater = {
  'Gypsy horse': [
    'Snowdrop Chestnut Pearl',
    'Snowdrop Bay Pearl',
    'Snowdrop Wild Bay Pearl',
    'Snowdrop Seal Pearl',
    'Snowdrop Black Pearl',
  ],
};

// New contract, typed: the values the rulings approved.
const approved = {
  'Shetland pony': {
    allowedAlleles: { MFSD12_Mushroom: ['N/N', 'M/N'] },
    alleleWeights: { MFSD12_Mushroom: { 'N/N': 0.995, 'M/N': 0.005 } },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Gypsy horse': {
    allowedAlleles: { Sdp_Snowdrop: ['n/n', 'sdp/n', 'sdp/sdp'], MFSD12_Mushroom: ['N/N'] },
    alleleWeights: { Sdp_Snowdrop: { 'n/n': 0.995, 'sdp/sdp': 0.005 } },
  },
  Morgan: {
    shadeBias: {
      Bay: { light: 0.1, standard: 0.2501, dark: 0.2, blood: 0.2, copper: 0.1, honey: 0.1, wild: 0.0499 },
    },
  },
  'American Saddlebred': {
    shadeBias: {
      Bay: {
        light: 0.1584,
        standard: 0.1584,
        dark: 0.1584,
        blood: 0.1584,
        copper: 0.1584,
        wild: 0.0496,
        honey: 0.1584,
      },
    },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

const copyOf = value => JSON.parse(JSON.stringify(value));

// Equoria-jjeol (owner ruling Q-DESK-1098 B, 2026-12-24; authorises changing this test). Old contract: this migration
// leaves today's seed file. New contract: a later migration replaced the Morgan and Saddlebred Bay tables, so this one
// still writes the two recorded here. The live rows are checked in wildBayRarityMigration.integration.test.mjs.
const replacedLater = (breed, section, key) => section === 'shadeBias' && key === 'Bay' && approved[breed][section];
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  Object.assign(profile.shadeBias, copyOf(approved[breed].shadeBias ?? {}));
  return profile;
};

function priorProfile(breed) {
  const previous = replayed(breed);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  for (const locus of newLoci[breed] ?? []) {
    delete previous.allowedAlleles[locus];
    delete previous.alleleWeights[locus];
  }
  for (const color of newShadeTables[breed] ?? []) {
    delete previous.shadeBias[color];
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 8 in the real database', () => {
  let rows;

  beforeAll(async () => {
    rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has one committed statement, and no line of it names the horses table', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved values', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, values] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(values)) {
        if (!replacedLater(breed, section, key)) {
          expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
        }
      }
    }
  });

  it.each(Object.entries(newShadeTables))('%s: every new shade table holds the ruled shares', (breed, colors) => {
    const { shadeBias } = rows.find(({ name }) => name === breed).breedGeneticProfile;
    const word = colors[0].split(' ')[0];
    const all = [...colors, ...(addedLater[breed] ?? [])];
    expect(
      Object.keys(shadeBias)
        .filter(color => color.startsWith(word))
        .sort(),
    ).toEqual([...all].sort());
    for (const color of all) {
      expect([color, shadeBias[color]]).toEqual([color, { light: 0.3, standard: 0.4, dark: 0.3 }]);
    }
  });

  it('turns the four old rows into the seeds, changes nothing on a second run, and leaves other rows and horses alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "breedId" int, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
      const horse = {
        id: 1,
        breedId: 2,
        colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a' },
        phenotype: { colorName: 'Wild Bay', shade: 'standard' },
      };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${horse.breedId}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['American Shetland Pony', priorProfile('Shetland pony')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'American Shetland Pony', breedGeneticProfile: priorProfile('Shetland pony') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('leaves rows without a full profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Morgan', NULL), (2, 'Morgan', 'null'::jsonb), (3, 'Morgan', '[]'::jsonb), (4, 'Morgan', '"legacy"'::jsonb),
        (5, 'Morgan', '{"allowedAlleles": {}, "alleleWeights": {}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
