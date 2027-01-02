/**
 * Breed color batch 1 against the real database (Equoria-25hex Hackney Pony, Equoria-rpdov Shetland pony, Equoria-x5irg
 * Skyros Pony, Equoria-xs9v1 Pony Of The Americas, Equoria-swxqo Racking, Equoria-a44iv Tennessee Walking Horse).
 *
 * The six rows equal their seed files, and the data-only migration 20261222900000_breed_color_batch_1 turns the six prior
 * rows into those seeds, twice over, without touching any other row or key. The old values below were read from the seed
 * files on master before this batch and are typed here, never derived from today's seed.
 *
 * Rulings: owner 2026-12-22 (Hackney Pony sabino), Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760, Q-DESK-783 A, Q-DESK-969 A.
 * Real database (equoria_test or a private lane), real SQL, no mocks.
 *
 * Equoria-ohvry (owner ruling Q-DESK-1089 B, 2026-12-23; it authorises changing this test). Old contract: the Shetland
 * replay ends at today's seed file, and the live row holds mushroom N/N only. New contract: the replay ends at this
 * migration's own Shetland values, typed below, because batch 8 adds mushroom later; breedColorBatch8.integration.test.mjs
 * checks mushroom in the live row.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261222900000_breed_color_batch_1/migration.sql',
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
  'Hackney Pony': {
    allowedAlleles: { SB1_Sabino1: ['n/n'] },
    alleleWeights: { SB1_Sabino1: { 'n/n': 1 } },
  },
  'Shetland pony': {
    allowedAlleles: {
      Cr_Cream: ['n/n', 'n/Cr'],
      W_DominantWhite: ['w/w'],
      O_FrameOvero: ['n/n'],
      SB1_Sabino1: ['n/n'],
      SW_SplashWhite: ['n/n'],
    },
    alleleWeights: {
      Cr_Cream: { 'n/n': 0.854, 'n/Cr': 0.146 },
      W_DominantWhite: { 'w/w': 1 },
      O_FrameOvero: { 'n/n': 1 },
      SB1_Sabino1: { 'n/n': 1 },
      SW_SplashWhite: { 'n/n': 1 },
    },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Skyros Pony': {
    markingBias: {
      face: { none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 },
      legsGeneralProbability: 0.25,
    },
    booleanModifiersPrevalence: { pangare: 0.15, rabicano: 0.05 },
    appearanceTendencyMeans: { pangare: { value: 396, status: 'derived' } },
  },
  'Pony Of The Americas': {
    allowedAlleles: { Z_Silver: ['n/n'], W_DominantWhite: ['w/w'] },
    alleleWeights: { Z_Silver: { 'n/n': 1 }, W_DominantWhite: { 'w/w': 1 } },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  Racking: {
    allowedAlleles: { Ch_Champagne: ['n/n'], SW_SplashWhite: ['n/n', 'SW1/n', 'SW1/SW1'] },
    alleleWeights: { Ch_Champagne: { 'n/n': 1 }, SW_SplashWhite: { 'n/n': 0.96, 'SW1/n': 0.04 } },
    booleanModifiersPrevalence: { rabicano: 0.06 },
  },
  'Tennessee Walking Horse': {
    allowedAlleles: {
      Z_Silver: ['n/n'],
      W_DominantWhite: ['w/w'],
      O_FrameOvero: ['n/n'],
      SW_SplashWhite: ['n/n', 'SW1/n', 'SW1/SW1'],
    },
    alleleWeights: {
      Z_Silver: { 'n/n': 1 },
      W_DominantWhite: { 'w/w': 1 },
      O_FrameOvero: { 'n/n': 1 },
      SW_SplashWhite: { 'n/n': 0.95, 'SW1/n': 0.05 },
    },
    booleanModifiersPrevalence: { rabicano: 0.06 },
  },
};
// Shade tables the old rows did not have.
const newShadeTables = {
  'Pony Of The Americas': [
    'Silver Grulla',
    'Silver Black',
    'Silver Dapple Grulla',
    'Silver Smoky Black',
    'Silver Smoky Cream',
    'Silver Bay Dun',
    'Silver Bay',
    'Silver Dunskin',
    'Silver Buckskin',
    'Silver Perlino',
    'Silver Seal Brown Dun',
    'Silver Seal',
  ],
  Racking: [
    'Gold Champagne Dun',
    'Gold Champagne',
    'Gold Cream Dun Champagne',
    'Gold Cream Champagne',
    'Ivory Dun Champagne',
    'Ivory Champagne',
    'Classic Champagne Dun',
    'Classic Champagne',
    'Classic Champagne Roan',
    'Classic Cream Dun Champagne',
    'Classic Cream Champagne',
    'Amber Champagne Dun',
    'Amber Champagne',
    'Amber Cream Dun Champagne',
    'Amber Cream Champagne',
    'Sable Champagne Dun',
    'Sable Champagne',
    'Sable Cream Dun Champagne',
    'Sable Cream Champagne',
    'Wild Amber Champagne',
    'Wild Amber Cream Champagne',
  ],
  'Tennessee Walking Horse': [
    'Silver Grulla',
    'Silver Classic Dun Champagne',
    'Silver Black',
    'Silver Blue Roan',
    'Silver Classic Champagne',
    'Silver Dapple Grulla',
    'Silver Classic Cream Dun Champagne',
    'Silver Smoky Black',
    'Silver Classic Cream Champagne',
    'Silver Smoky Cream',
    'Silver Ivory Dun Champagne',
    'Silver Ivory Champagne',
    'Silver Bay Dun',
    'Silver Amber Dun Champagne',
    'Silver Bay',
    'Silver Bay Roan',
    'Silver Amber Champagne',
    'Silver Dunskin',
    'Silver Amber Cream Dun Champagne',
    'Silver Buckskin',
    'Silver Amber Cream Champagne',
    'Silver Perlino',
    'Silver Seal Brown Dun',
    'Silver Sable Dun Champagne',
    'Silver Seal',
    'Silver Sable Champagne',
    'Silver Sable Cream Dun Champagne',
    'Silver Sable Cream Champagne',
  ],
};

// New contract, typed: the values the rulings approved.
const rare = { 'n/n': 0.995 };
const approved = {
  'Hackney Pony': {
    allowedAlleles: { SB1_Sabino1: ['n/n', 'SB1/n'], Rn_Roan: ['rn/rn'] },
    alleleWeights: { SB1_Sabino1: { ...rare, 'SB1/n': 0.005 } },
    booleanModifiersPrevalence: { rabicano: 0.08 },
  },
  'Shetland pony': {
    allowedAlleles: {
      Cr_Cream: ['n/n', 'n/Cr', 'Cr/Cr'],
      W_DominantWhite: ['w/w', 'W20/w', 'W20/W20'],
      O_FrameOvero: ['n/n', 'O/n'],
      SB1_Sabino1: ['n/n', 'SB1/n'],
      SW_SplashWhite: ['n/n', 'SW1/n', 'SW1/SW1'],
    },
    alleleWeights: {
      Cr_Cream: { 'n/n': 0.849, 'n/Cr': 0.146, 'Cr/Cr': 0.005 },
      W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 },
      O_FrameOvero: { ...rare, 'O/n': 0.005 },
      SB1_Sabino1: { ...rare, 'SB1/n': 0.005 },
      SW_SplashWhite: { ...rare, 'SW1/n': 0.004, 'SW1/SW1': 0.001 },
    },
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Skyros Pony': {
    markingBias: {
      face: { none: 0.6, star: 0.2, strip: 0.07, blaze: 0.05, snip: 0.08 },
      legsGeneralProbability: 0.2,
      legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
      maxLegsMarked: 4,
    },
    booleanModifiersPrevalence: { sooty: 0.25, flaxen: 0.08, pangare: 0.2, rabicano: 0 },
    appearanceTendencyMeans: { pangare: { value: 416, status: 'derived' } },
  },
  'Pony Of The Americas': {
    allowedAlleles: {
      Z_Silver: ['n/n', 'Z/n'],
      W_DominantWhite: ['w/w', 'W20/w', 'W20/W20'],
      SB1_Sabino1: ['n/n'],
      SW_SplashWhite: ['n/n'],
    },
    alleleWeights: {
      Z_Silver: { ...rare, 'Z/n': 0.005 },
      W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  Racking: {
    allowedAlleles: { Ch_Champagne: ['n/n', 'Ch/n'], SW_SplashWhite: ['n/n'] },
    alleleWeights: { Ch_Champagne: { ...rare, 'Ch/n': 0.005 }, SW_SplashWhite: { 'n/n': 1 } },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Tennessee Walking Horse': {
    allowedAlleles: {
      Z_Silver: ['n/n', 'Z/n'],
      W_DominantWhite: ['w/w', 'W20/w', 'W20/W20'],
      O_FrameOvero: ['n/n', 'O/n'],
      SW_SplashWhite: ['n/n'],
      LP_LeopardComplex: ['lp/lp'],
    },
    alleleWeights: {
      Z_Silver: { ...rare, 'Z/n': 0.005 },
      W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 },
      O_FrameOvero: { ...rare, 'O/n': 0.005 },
      SW_SplashWhite: { 'n/n': 1 },
    },
    booleanModifiersPrevalence: { rabicano: 0.06 },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

const copyOf = value => JSON.parse(JSON.stringify(value));

// What this migration left: today's seed without the later batch 8 mushroom.
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// these W20 and splash entries are what the live rows hold. New contract: a later migration (double_w20_in_the_other_breeds) sells
// two copies, so the live rows hold the values above and this migration still writes these.
const oneW20 = {
  allowedAlleles: { W_DominantWhite: ['w/w', 'W20/w'] },
  alleleWeights: { W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 } },
};
const beforeDoubleW20 = {
  'Shetland pony': {
    allowedAlleles: { ...oneW20.allowedAlleles, SW_SplashWhite: ['n/n', 'SW1/n'] },
    alleleWeights: { ...oneW20.alleleWeights, SW_SplashWhite: { ...rare, 'SW1/n': 0.005 } },
  },
  'Pony Of The Americas': oneW20,
  'Tennessee Walking Horse': oneW20,
};

function replayed(breed) {
  const profile = copyOf(seeds[breed].profile);
  for (const [section, values] of Object.entries(beforeDoubleW20[breed] ?? {})) {
    Object.assign(profile[section], copyOf(values));
  }
  if (breed === 'Shetland pony') {
    profile.allowedAlleles.MFSD12_Mushroom = ['N/N'];
    profile.alleleWeights.MFSD12_Mushroom = { 'N/N': 1 };
    for (const color of [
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
    ]) {
      delete profile.shadeBias[color];
    }
  }
  return profile;
}

function priorProfile(breed) {
  const previous = replayed(breed);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  for (const color of newShadeTables[breed] ?? []) {
    delete previous.shadeBias[color];
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 1 in the real database', () => {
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
        expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it.each(Object.entries(newShadeTables))('%s: every new shade table holds the ruled shares', (breed, colors) => {
    const { shadeBias } = rows.find(({ name }) => name === breed).breedGeneticProfile;
    for (const color of colors) {
      const shares =
        color === 'Amber Champagne' ? { light: 0.3, standard: 0.7 } : { light: 0.3, standard: 0.4, dark: 0.3 };
      expect([color, shadeBias[color]]).toEqual([color, shares]);
    }
  });

  it('turns the six old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Hackney Horse', priorProfile('Hackney Pony')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Hackney Horse', breedGeneticProfile: priorProfile('Hackney Pony') },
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
        (1, 'Racking', NULL), (2, 'Racking', 'null'::jsonb), (3, 'Racking', '[]'::jsonb), (4, 'Racking', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
