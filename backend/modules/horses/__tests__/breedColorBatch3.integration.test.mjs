/**
 * Breed color batch 3 against the real database (Equoria-tdkbo Rocky Mountain, Equoria-s10kg Senner, Equoria-hea6s
 * Warlander, Equoria-718a9 Spiti Horse, Equoria-3kb0q American Saddlebred, Equoria-r1hmx Spanish Jennet).
 *
 * The six rows equal their seed files, and the data-only migration 20261222920000_breed_color_batch_3 turns the six prior
 * rows into those seeds, twice over, without touching any other row or key. The old values below were read from the seed
 * files on master before this batch and are typed here, never derived from today's seed.
 *
 * Rulings: Q-DESK-681 A, Q-DESK-682 B, Q-DESK-684, Q-DESK-760, Q-DESK-783 A, Q-DESK-969 A. Rabicano of Warlander and
 * Spanish Jennet is held for Q-DESK-1091.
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
  '../../../../packages/database/prisma/migrations/20261222920000_breed_color_batch_3/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const agouti = (aa, Aa, AA, AAt, AtAt, Ata, wildA, wilda) => ({
  'a/a': aa,
  'A/a': Aa,
  'A/A': AA,
  'A/At': AAt,
  'At/At': AtAt,
  'At/a': Ata,
  'A+/A': wildA,
  'A+/a': wilda,
});
const extension = (ee, Ee, EE) => ({ 'e/e': ee, 'E/e': Ee, 'E/E': EE });
const face = (none, star, strip, blaze, snip) => ({ none, star, strip, blaze, snip });
const mean = value => ({ value, status: 'derived' });
const three = { light: 0.3, standard: 0.4, dark: 0.3 };

// Old contract, only the keys this batch changes: what each row held before the migration.
const oldDun = {
  allowed: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  weights: { 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 },
};
const old = {
  'Rocky Mountain': {
    allowedAlleles: {
      Cr_Cream: ['n/n', 'n/Cr'],
      D_Dun: oldDun.allowed,
      Ch_Champagne: ['n/n'],
      W_DominantWhite: ['w/w'],
    },
    alleleWeights: {
      Cr_Cream: { 'n/n': 0.92, 'n/Cr': 0.08 },
      D_Dun: oldDun.weights,
      Z_Silver: { 'n/n': 0.55, 'Z/n': 0.45 },
      Ch_Champagne: { 'n/n': 1 },
      W_DominantWhite: { 'w/w': 1 },
    },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  Senner: {
    allowedAlleles: { D_Dun: ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'] },
    alleleWeights: {
      E_Extension: extension(0.1, 0.42, 0.48),
      A_Agouti: agouti(0.3, 0.3564, 0.1584, 0.08, 0.01, 0.09, 0.0016, 0.0036),
      D_Dun: { 'D/nd1': 0.05, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.7 },
    },
    booleanModifiersPrevalence: { rabicano: 0.04 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(543) },
  },
  Warlander: {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'], D_Dun: oldDun.allowed },
    alleleWeights: {
      E_Extension: extension(0.1, 0.4, 0.5),
      Cr_Cream: { 'n/n': 0.96, 'n/Cr': 0.04 },
      D_Dun: oldDun.weights,
    },
  },
  'Spiti Horse': {
    alleleWeights: { E_Extension: extension(0.2, 0.45, 0.35) },
    markingBias: { face: face(0.55, 0.22, 0.12, 0.04, 0.07) },
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
  'American Saddlebred': {
    alleleWeights: { W_DominantWhite: { 'w/w': 0.985, 'W20/w': 0.01, 'W22/w': 0.005 } },
  },
  'Spanish Jennet': {
    allowedAlleles: { D_Dun: oldDun.allowed },
    alleleWeights: {
      D_Dun: oldDun.weights,
      O_FrameOvero: { 'n/n': 0.88, 'O/n': 0.12 },
      SB1_Sabino1: { 'n/n': 0.85, 'SB1/n': 0.15 },
    },
  },
};

// Shade tables the rows did not have. Red Dun, Grulla and Amber Champagne have their own shares; the rest are "three".
const threeOf = names => Object.fromEntries(names.map(name => [name, three]));
const redDun = { light: 0.4, standard: 0.3, dark: 0.3 };
const grulla = { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 };
const dunTables = {
  'Red Dun': redDun,
  Grulla: grulla,
  ...threeOf([
    'Bay Dun',
    'Seal Dun',
    'Dunalino',
    'Dunskin',
    'Smoky Grulla',
    'Seal Brown Dunskin',
    'Cremello Dun',
    'Perlino Dun',
    'Smoky Cream Dun',
  ]),
};
const newShadeTables = {
  'Rocky Mountain': {
    ...dunTables,
    'Amber Champagne': { light: 0.3, standard: 0.7 },
    ...threeOf([
      'Red Dun Roan',
      'Bay Dun Roan',
      'Grulla Roan',
      'Silver Grulla',
      'Silver Bay Dun',
      'Silver Seal Brown Dun',
      'Silver Dunskin',
      'Silver Dapple Grulla',
      'Gold Champagne',
      'Classic Champagne',
      'Sable Champagne',
      'Ivory Champagne',
      'Classic Champagne Roan',
      'Gold Champagne Dun',
      'Amber Champagne Dun',
      'Classic Champagne Dun',
      'Sable Champagne Dun',
      'Ivory Dun Champagne',
      'Gold Cream Champagne',
      'Amber Cream Champagne',
      'Classic Cream Champagne',
      'Sable Cream Champagne',
      'Gold Cream Dun Champagne',
      'Amber Cream Dun Champagne',
      'Classic Cream Dun Champagne',
      'Sable Cream Dun Champagne',
      'Silver Amber Champagne',
      'Silver Classic Champagne',
      'Silver Sable Champagne',
      'Silver Amber Dun Champagne',
      'Silver Classic Dun Champagne',
      'Silver Sable Dun Champagne',
      'Silver Amber Cream Champagne',
      'Silver Classic Cream Champagne',
      'Silver Sable Cream Champagne',
      'Silver Amber Cream Dun Champagne',
      'Silver Classic Cream Dun Champagne',
      'Silver Sable Cream Dun Champagne',
      'Silver Ivory Champagne',
      'Silver Ivory Dun Champagne',
      'Wild Amber Champagne',
      'Wild Amber Cream Champagne',
    ]),
  },
  Warlander: {
    ...dunTables,
    ...threeOf(['Chestnut Pearl Dun', 'Bay Pearl Dun', 'Black Pearl Dun', 'Seal Pearl Dun']),
  },
  'Spanish Jennet': dunTables,
};
// Old contract: the dun shade tables that leave the Senner.
const droppedShadeTables = {
  Senner: { Grulla: grulla, 'Red Dun': redDun, 'Bay Dun': three, 'Seal Dun': three },
};

// New contract, typed: the values the rulings approved.
const rareDun = {
  allowed: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2', 'D/nd2'],
  weights: { 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.745, 'D/nd2': 0.005 },
};
const approved = {
  'Rocky Mountain': {
    allowedAlleles: {
      Cr_Cream: ['n/n', 'n/Cr', 'Cr/Cr'],
      D_Dun: rareDun.allowed,
      Ch_Champagne: ['n/n', 'Ch/n'],
      W_DominantWhite: ['w/w', 'W20/w'],
    },
    alleleWeights: {
      Cr_Cream: { 'n/n': 0.915, 'n/Cr': 0.08, 'Cr/Cr': 0.005 },
      D_Dun: rareDun.weights,
      Z_Silver: { 'n/n': 0.5, 'Z/n': 0.5 },
      Ch_Champagne: { 'n/n': 0.995, 'Ch/n': 0.005 },
      W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
    appearanceTendencyMeans: { flaxen: { value: 372, status: 'unknown' } },
  },
  Senner: {
    allowedAlleles: { D_Dun: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'] },
    alleleWeights: {
      E_Extension: extension(0.15, 0.42, 0.43),
      A_Agouti: agouti(0.2589, 0.3773, 0.1677, 0.0847, 0.0106, 0.0953, 0.0017, 0.0038),
      D_Dun: { 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 },
      // Held: the gray step waits for a later round.
      G_Gray: { 'g/g': 0.65, 'G/g': 0.35 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(542) },
  },
  Warlander: {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr', 'Cr/Cr'], D_Dun: rareDun.allowed },
    alleleWeights: {
      E_Extension: extension(0.05, 0.45, 0.5),
      Cr_Cream: { 'n/n': 0.905, 'n/Cr': 0.09, 'Cr/Cr': 0.005 },
      D_Dun: rareDun.weights,
    },
    // Held: rabicano stays until the owner answers Q-DESK-1091.
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
  'Spiti Horse': {
    alleleWeights: {
      E_Extension: extension(0.15, 0.5, 0.35),
      // Dun stays: no direction in the research (Q-DESK-682).
      D_Dun: { 'D/nd1': 0.18, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.57 },
    },
    markingBias: { face: face(0.6, 0.2, 0.1, 0.03, 0.07), legsGeneralProbability: 0.2 },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'American Saddlebred': {
    // W22/w stays allowed, so a carrier still passes it on.
    allowedAlleles: { W_DominantWhite: ['w/w', 'W20/w', 'W20/W20', 'W22/w'] },
    alleleWeights: { W_DominantWhite: { 'w/w': 0.99, 'W20/w': 0.01 } },
    booleanModifiersPrevalence: { rabicano: 0.07 },
  },
  'Spanish Jennet': {
    allowedAlleles: { D_Dun: rareDun.allowed },
    alleleWeights: {
      D_Dun: rareDun.weights,
      O_FrameOvero: { 'n/n': 0.93, 'O/n': 0.07 },
      SB1_Sabino1: { 'n/n': 0.9, 'SB1/n': 0.1 },
    },
    // Held: rabicano stays until the owner answers Q-DESK-1091.
    booleanModifiersPrevalence: { rabicano: 0.05 },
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
  Object.assign(previous.shadeBias, copyOf(droppedShadeTables[breed] ?? {}));
  return previous;
}

// Equoria-m2q36 (owner rulings Q-DESK-682 B and 684, which authorise changing this test). Old contract: this migration
// leaves today's seed file. New contract: batch 6 later lowered Senner gray and Spanish Jennet sabino, so this one
// still writes the weights recorded here. The live rows are checked in breedColorBatch6.integration.test.mjs.
const beforeBatchSix = {
  Senner: { G_Gray: { 'g/g': 0.65, 'G/g': 0.35 } },
  'Spanish Jennet': { SB1_Sabino1: { 'n/n': 0.9, 'SB1/n': 0.1 } },
};
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: the
// W20 entries of these two breeds are today's seed. New contract: a later migration sells two copies, so this one still writes
// the values of its own time. The live rows are checked in foalColorsAreSold.integration.test.mjs.
const beforeDoubleW20 = {
  'Rocky Mountain': {
    allowedAlleles: { W_DominantWhite: ['w/w', 'W20/w'] },
    alleleWeights: { W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 } },
  },
  'American Saddlebred': { alleleWeights: { W_DominantWhite: { 'w/w': 0.99, 'W20/w': 0.01 } } },
};
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  Object.assign(profile.alleleWeights, copyOf(beforeBatchSix[breed] ?? {}));
  Object.assign(profile.alleleWeights, copyOf(beforeDoubleW20[breed]?.alleleWeights ?? {}));
  Object.assign(profile.allowedAlleles, copyOf(beforeDoubleW20[breed]?.allowedAlleles ?? {}));
  return profile;
};

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 3 in the real database', () => {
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

  it('Senner: the four dun shade tables are gone and the others stay', () => {
    const { shadeBias } = rows.find(({ name }) => name === 'Senner').breedGeneticProfile;
    expect(Object.keys(shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });

  it('turns the six old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Breed', priorProfile('Senner')]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Senner') },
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
        (1, 'Senner', NULL), (2, 'Senner', 'null'::jsonb), (3, 'Senner', '[]'::jsonb), (4, 'Senner', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
