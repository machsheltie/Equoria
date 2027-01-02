/**
 * Breed color batch 2 against the real database (Equoria-5npvh South German Coldblood, Equoria-drutd Standardbred,
 * Equoria-mf18a Ukrainian Riding, Equoria-60j2b Wielkopolski, Equoria-dd3o3 Spanish Trotter, Equoria-tk0zq Tuva horse).
 *
 * The six rows equal their seed files, and the data-only migration 20261222910000_breed_color_batch_2 turns the six prior
 * rows into those seeds, twice over, without touching any other row or key. The old values below were read from the seed
 * files on master before this batch and are typed here, never derived from today's seed.
 *
 * Rulings: Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760, Q-DESK-781 A and 785 A, Q-DESK-783 A, Q-DESK-969 A.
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
  '../../../../packages/database/prisma/migrations/20261222910000_breed_color_batch_2/migration.sql',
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
const old = {
  'South German Coldblood': {
    allowedAlleles: { Rn_Roan: ['rn/rn', 'Rn/rn'] },
    alleleWeights: {
      A_Agouti: agouti(0.3, 0.3564, 0.1584, 0.08, 0.01, 0.09, 0.0016, 0.0036),
      Rn_Roan: { 'rn/rn': 0.97, 'Rn/rn': 0.03 },
      LP_LeopardComplex: { 'lp/lp': 0.94, 'LP/lp': 0.05, 'LP/LP': 0.01 },
    },
    booleanModifiersPrevalence: { rabicano: 0.05, flaxen: 0.4 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(543), flaxen: mean(475) },
  },
  Standardbred: {
    allowedAlleles: { Cr_Cream: ['n/n'], W_DominantWhite: ['w/w'] },
    alleleWeights: {
      E_Extension: extension(0.2, 0.45, 0.35),
      Cr_Cream: { 'n/n': 1 },
      W_DominantWhite: { 'w/w': 1 },
    },
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
  'Ukrainian Riding': {
    alleleWeights: { A_Agouti: agouti(0.2, 0.396, 0.1901, 0.096, 0.012, 0.1, 0.0019, 0.004) },
    booleanModifiersPrevalence: { rabicano: 0.04 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(540) },
  },
  Wielkopolski: {
    allowedAlleles: { Cr_Cream: ['n/n'] },
    alleleWeights: {
      E_Extension: extension(0.3, 0.45, 0.25),
      A_Agouti: agouti(0.2, 0.396, 0.1901, 0.096, 0.012, 0.1, 0.0019, 0.004),
      Cr_Cream: { 'n/n': 1 },
    },
    booleanModifiersPrevalence: { rabicano: 0.04 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(540) },
  },
  'Spanish Trotter': {
    alleleWeights: {
      E_Extension: extension(0.5, 0.38, 0.12),
      A_Agouti: agouti(0.3, 0.3564, 0.1584, 0.08, 0.01, 0.09, 0.0016, 0.0036),
    },
    markingBias: { face: face(0.35, 0.24, 0.16, 0.13, 0.12), legsGeneralProbability: 0.35 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(543) },
  },
  'Tuva horse': {
    allowedAlleles: { Cr_Cream: ['n/n'] },
    alleleWeights: {
      E_Extension: extension(0.25, 0.45, 0.3),
      A_Agouti: agouti(0.3, 0.3564, 0.1584, 0.08, 0.01, 0.09, 0.0016, 0.0036),
      Cr_Cream: { 'n/n': 1 },
    },
    markingBias: { face: face(0.55, 0.22, 0.12, 0.04, 0.07), legsGeneralProbability: 0.2 },
    booleanModifiersPrevalence: { rabicano: 0.04 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(543) },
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
const threeOf = names => Object.fromEntries(names.map(name => [name, three]));
const newShadeTables = {
  Standardbred: { ...listA, ...threeOf(['Palomino Roan', 'Buckskin Roan', 'Perlino Roan']) },
  Wielkopolski: listA,
  'Tuva horse': {
    ...listA,
    ...threeOf([
      'Dunalino',
      'Cremello Dun',
      'Smoky Grulla',
      'Smoky Cream Dun',
      'Dunskin',
      'Perlino Dun',
      'Seal Brown Dunskin',
    ]),
  },
};
// Old contract: the roan shade tables that leave the South German Coldblood.
const droppedShadeTables = {
  'South German Coldblood': {
    'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
    'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
    'Bay Roan': three,
    'Seal Brown Roan': three,
  },
};

// New contract, typed: the values the rulings approved.
const rare = { 'n/n': 0.995, 'n/Cr': 0.005 };
const approved = {
  'South German Coldblood': {
    allowedAlleles: {
      Rn_Roan: ['rn/rn'],
      LP_LeopardComplex: ['lp/lp', 'LP/lp', 'LP/LP'],
      Cr_Cream: ['n/n'],
    },
    alleleWeights: {
      A_Agouti: agouti(0.22, 0.4198, 0.1584, 0.08, 0.01, 0.106, 0.0016, 0.0042),
      Rn_Roan: { 'rn/rn': 1 },
      LP_LeopardComplex: { 'lp/lp': 0.99, 'LP/lp': 0.01 },
    },
    booleanModifiersPrevalence: { rabicano: 0, flaxen: 0.44 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(541), flaxen: mean(485) },
  },
  Standardbred: {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'], W_DominantWhite: ['w/w', 'W20/w'] },
    alleleWeights: {
      E_Extension: extension(0.15, 0.45, 0.4),
      Cr_Cream: rare,
      W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
    },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Ukrainian Riding': {
    alleleWeights: { A_Agouti: agouti(0.1334, 0.429, 0.2059, 0.104, 0.013, 0.1083, 0.0021, 0.0043) },
    booleanModifiersPrevalence: { rabicano: 0 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(537) },
  },
  Wielkopolski: {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'] },
    alleleWeights: {
      E_Extension: extension(0.25, 0.482, 0.268),
      A_Agouti: agouti(0.1867, 0.4025, 0.1932, 0.0976, 0.0122, 0.1017, 0.002, 0.0041),
      Cr_Cream: rare,
    },
    booleanModifiersPrevalence: { rabicano: 0 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(539) },
  },
  'Spanish Trotter': {
    alleleWeights: {
      E_Extension: extension(0.45, 0.418, 0.132),
      A_Agouti: agouti(0.2728, 0.3703, 0.1645, 0.0831, 0.0104, 0.0935, 0.0017, 0.0037),
    },
    markingBias: { face: face(0.4, 0.24, 0.14, 0.1, 0.12), legsGeneralProbability: 0.3 },
    // Held: rabicano stays until the owner answers Q-DESK-1091.
    booleanModifiersPrevalence: { rabicano: 0.04 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(542) },
  },
  'Tuva horse': {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'] },
    alleleWeights: {
      E_Extension: extension(0.3, 0.42, 0.28),
      A_Agouti: agouti(0.25, 0.396, 0.1584, 0.08, 0.01, 0.1, 0.0016, 0.004),
      Cr_Cream: rare,
    },
    markingBias: { face: face(0.6, 0.17, 0.12, 0.04, 0.07), legsGeneralProbability: 0.15 },
    booleanModifiersPrevalence: { rabicano: 0 },
    appearanceTendencyMeans: { bayBlackDistribution: mean(542) },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile(breed) {
  const previous = copyOf(seeds[breed].profile);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  for (const color of Object.keys(newShadeTables[breed] ?? {})) {
    delete previous.shadeBias[color];
  }
  Object.assign(previous.shadeBias, copyOf(droppedShadeTables[breed] ?? {}));
  return previous;
}

// Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise changing this test). Old
// contract: Seal Buckskin rolled four even shades, one of them Sealskin, and this migration leaves today's seed file. New
// contract: the live row has three even shades, because a later migration removed Sealskin; this one still writes the
// table recorded here.
// Equoria-wk6vq (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: the live Standardbred row
// holds this batch's Extension weights. New contract: batch 11 lowered chestnut again, so this migration still writes the
// weights recorded here, and breedColorWk6vq.integration.test.mjs takes them on to the seed.
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors, which authorizes changing this test). Old
// contract: a new horse of these breeds has at most one Cream, as this migration writes it. New contract: a later migration
// (double_creams_part_two) lets a new horse have two; this one still writes the values recorded here.
// The same ruling for the South German Coldblood. Old contract: at most one leopard copy. New contract: a later migration
// (double_pearls_and_leopards) lets a new horse have two.
// And for the Standardbred. Old contract: at most one Cream and one W20 copy. New contract: a later migration
// (double_w20_in_the_other_breeds) lets a new horse have two of each.
const movedAgain = {
  'South German Coldblood': ['LP_LeopardComplex'],
  Standardbred: ['E_Extension', 'Cr_Cream', 'W_DominantWhite'],
  'Tuva horse': ['Cr_Cream'],
  Wielkopolski: ['Cr_Cream'],
};
const wasMoved = (breed, section, key) =>
  ['allowedAlleles', 'alleleWeights'].includes(section) && movedAgain[breed]?.includes(key);
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  for (const locus of movedAgain[breed] ?? []) {
    for (const section of ['allowedAlleles', 'alleleWeights']) {
      if (approved[breed][section]?.[locus]) {
        profile[section][locus] = copyOf(approved[breed][section][locus]);
      }
    }
  }
  if (newShadeTables[breed]?.['Seal Buckskin']) {
    profile.shadeBias['Seal Buckskin'] = { light: 0.25, standard: 0.25, dark: 0.25, sealskin: 0.25 };
  }
  return profile;
};

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 2 in the real database', () => {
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

  it.each(breeds)('%s: the database row is the seed file, with the approved values no later batch moved', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, values] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(values)) {
        if (!wasMoved(breed, section, key)) {
          expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
        }
      }
    }
  });

  it.each(Object.entries(newShadeTables))('%s: every new shade table holds the ruled shares', (breed, tables) => {
    const { shadeBias } = rows.find(({ name }) => name === breed).breedGeneticProfile;
    for (const [color, shares] of Object.entries(tables)) {
      expect([color, shadeBias[color]]).toEqual([color, shares]);
    }
  });

  it('South German Coldblood: the four roan shade tables are gone and every leopard table stays', () => {
    const { shadeBias } = rows.find(({ name }) => name === 'South German Coldblood').breedGeneticProfile;
    expect(Object.keys(shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Blanket',
      'Chestnut',
      'Fewspot Leopard',
      'Heavy Frost Roan Varnish',
      'Heavy Snowflake Leopard',
      'Leopard',
      'Light Frost Roan Varnish',
      'Light Snowflake Leopard',
      'Moderate Frost Roan Varnish',
      'Moderate Snowflake Leopard',
      'Seal Brown',
      'Snowcap',
      'Varnish Roan',
    ]);
  });

  it('turns the six old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('South German Coldblood')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('South German Coldblood') },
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
        (1, 'Standardbred', NULL), (2, 'Standardbred', 'null'::jsonb), (3, 'Standardbred', '[]'::jsonb), (4, 'Standardbred', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
