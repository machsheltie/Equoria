/**
 * Breed color batch 4 against the real database (Equoria-7ffk9 American Warmblood, Equoria-tt8bz Zangersheide,
 * Equoria-fxaht Spotted Saddle horse, Equoria-mkas3 Selale, Equoria-gkjln Westphalian horse, Equoria-gxyf1 Zaniskari).
 *
 * The six rows equal their seed files, and the data-only migration 20261222930000_breed_color_batch_4 turns the six prior
 * rows into those seeds, twice over, without touching any other row or key. The old values below were read from the seed
 * files before this batch and are typed here, never derived from today's seed.
 *
 * Rulings: Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760, Q-DESK-969 A. Rabicano waits where Q-DESK-1091 is open.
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
  '../../../../packages/database/prisma/migrations/20261222930000_breed_color_batch_4/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const three = { light: 0.3, standard: 0.4, dark: 0.3 };

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'American Warmblood': {
    allowedAlleles: { W_DominantWhite: ['w/w', 'W4/w', 'W20/w', 'W20/W20', 'W22/w'] },
    alleleWeights: { W_DominantWhite: { 'w/w': 0.988, 'W4/w': 0.004, 'W20/w': 0.004, 'W22/w': 0.004 } },
  },
  Zangersheide: {
    allowedAlleles: { Cr_Cream: ['n/n'], SB1_Sabino1: ['n/n', 'SB1/n'] },
    alleleWeights: { Cr_Cream: { 'n/n': 1 }, SB1_Sabino1: { 'n/n': 0.97, 'SB1/n': 0.03 } },
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
  'Spotted Saddle horse': {
    allowedAlleles: { Ch_Champagne: ['n/n'] },
    alleleWeights: { Ch_Champagne: { 'n/n': 1 } },
  },
  Selale: {
    allowedAlleles: { TO_Tobiano: ['to/to', 'TO/to'] },
    alleleWeights: {
      TO_Tobiano: { 'to/to': 0.96, 'TO/to': 0.04 },
      SB1_Sabino1: { 'n/n': 0.92, 'SB1/n': 0.08 },
    },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Westphalian horse': {
    allowedAlleles: { TO_Tobiano: ['to/to'] },
    alleleWeights: { TO_Tobiano: { 'to/to': 1 } },
  },
  Zaniskari: {
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
};

// Shade tables the rows did not have.
const listA = {
  Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
  Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
  'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
  'Smoky Black': { standard: 1 },
  'Smoky Cream': { standard: 0.5, dark: 0.5 },
  Cremello: three,
  Perlino: three,
  'Seal Perlino': three,
  'Wild Buckskin': three,
  'Wild Perlino': three,
};
const listB = {
  'Amber Champagne': { light: 0.3, standard: 0.7 },
  'Gold Champagne': three,
  'Classic Champagne': three,
  'Sable Champagne': three,
  'Ivory Champagne': three,
  'Gold Cream Champagne': three,
  'Amber Cream Champagne': three,
  'Classic Cream Champagne': three,
  'Sable Cream Champagne': three,
  'Wild Amber Champagne': three,
  'Wild Amber Cream Champagne': three,
};
const newShadeTables = { Zangersheide: listA, 'Spotted Saddle horse': listB };

// New contract, typed: the values the rulings approved.
const rare = { 'n/n': 0.995, 'n/Cr': 0.005 };
const approved = {
  'American Warmblood': {
    allowedAlleles: { W_DominantWhite: ['w/w', 'W20/w', 'W20/W20', 'W22/w'] },
    alleleWeights: { W_DominantWhite: { 'w/w': 0.992, 'W20/w': 0.004, 'W22/w': 0.004 } },
    disallowedCombinations: { W_DominantWhite: ['W4/W4', 'W22/W22'] },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  Zangersheide: {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'], SB1_Sabino1: ['n/n'] },
    alleleWeights: {
      Cr_Cream: rare,
      SB1_Sabino1: { 'n/n': 1 },
      TO_Tobiano: { 'to/to': 0.98, 'TO/to': 0.02 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Spotted Saddle horse': {
    allowedAlleles: { Ch_Champagne: ['n/n', 'Ch/n'] },
    alleleWeights: { Ch_Champagne: { 'n/n': 0.995, 'Ch/n': 0.005 } },
    // Held: rabicano stays until the owner answers Q-DESK-1091.
    booleanModifiersPrevalence: { rabicano: 0.06 },
  },
  Selale: {
    allowedAlleles: { TO_Tobiano: ['to/to'], SB1_Sabino1: ['n/n', 'SB1/n'] },
    alleleWeights: {
      TO_Tobiano: { 'to/to': 1 },
      SB1_Sabino1: { 'n/n': 0.97, 'SB1/n': 0.03 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Westphalian horse': {
    allowedAlleles: { TO_Tobiano: ['to/to', 'TO/to'] },
    alleleWeights: { TO_Tobiano: { 'to/to': 0.995, 'TO/to': 0.005 } },
    // Held: rabicano stays until the owner answers Q-DESK-1091.
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
  Zaniskari: {
    // Dun stays: the research gives no direction.
    alleleWeights: { D_Dun: { 'D/nd1': 0.1, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.65 } },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile(breed) {
  const previous = replayed(breed);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  for (const color of Object.keys(newShadeTables[breed] ?? {})) {
    delete previous.shadeBias[color];
  }
  return previous;
}

// Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise changing this test). Old
// contract: Seal Buckskin rolled four even shades, one of them Sealskin, and this migration leaves today's seed file. New
// contract: the live row has three even shades, because a later migration removed Sealskin; this one still writes the
// table recorded here.
// Equoria-983tc (owner rulings Q-DESK-682 B and 760, which authorise changing this test). Old contract: this migration
// leaves today's Selale seed. New contract: batch 6 later removed Selale sabino, so this one still writes the values
// recorded here. The live row is checked in breedColorBatch6.integration.test.mjs.
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors, which authorizes changing this test). Old
// contract: a new horse of these breeds has at most one Cream, as this migration writes it. New contract: a later migration
// (double_creams_part_two) lets a new horse have two; this one still writes the values recorded here.
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  if (breed === 'American Warmblood') {
    // The same ruling: a later migration sells two W20 copies, and this one still writes one copy only.
    profile.alleleWeights.W_DominantWhite = { 'w/w': 0.992, 'W20/w': 0.004, 'W22/w': 0.004 };
  }
  if (breed === 'Zangersheide') {
    profile.allowedAlleles.Cr_Cream = ['n/n', 'n/Cr'];
    profile.alleleWeights.Cr_Cream = { 'n/n': 0.995, 'n/Cr': 0.005 };
  }
  if (breed === 'Selale') {
    profile.allowedAlleles.SB1_Sabino1 = ['n/n', 'SB1/n'];
    profile.alleleWeights.SB1_Sabino1 = { 'n/n': 0.97, 'SB1/n': 0.03 };
  }
  if (newShadeTables[breed]?.['Seal Buckskin']) {
    profile.shadeBias['Seal Buckskin'] = { light: 0.25, standard: 0.25, dark: 0.25, sealskin: 0.25 };
  }
  return profile;
};

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 4 in the real database', () => {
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

  it('has one committed statement, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved values', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, values] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(values)) {
        expect([section, key, replayed(breed)[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it.each(Object.entries(newShadeTables))('%s: every new shade table holds the ruled shares', (breed, tables) => {
    const { shadeBias } = rows.find(({ name }) => name === breed).breedGeneticProfile;
    for (const [color, shares] of Object.entries(tables)) {
      expect([color, shadeBias[color]]).toEqual([color, shares]);
    }
  });

  it('American Warmblood keeps the shade table its living white horses use', () => {
    const { shadeBias } = rows.find(({ name }) => name === 'American Warmblood').breedGeneticProfile;
    expect(shadeBias['Dominant White']).toEqual({ white: 1 });
  });

  it('turns the six old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('Zangersheide')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Zangersheide') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
      }
    });
  }, 60000);

  it('leaves rows without a profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Zangersheide', NULL), (2, 'Zangersheide', 'null'::jsonb), (3, 'Zangersheide', '[]'::jsonb), (4, 'Zangersheide', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
