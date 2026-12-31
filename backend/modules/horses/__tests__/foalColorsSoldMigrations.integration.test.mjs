/**
 * The migrations that let the store sell the colors only foals could have, against the real database (Equoria-dklvd; owner
 * ruling 2026-12-30, chat-1230-no-foal-only-colors). Each landing adds its migration and its rows below.
 *
 * A migration turns the old row of each breed into its seed row, twice over, touches no other row and no horse, and stops
 * with nothing written when a row cannot take the change. Old and new weights are typed here, never derived from the seed.
 * A landing can also give a breed pairs that none of its foals may have (Equoria-dklvd.2).
 * Real SQL in the real database, on temporary tables that hide the real ones. No mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const oneCream = ['n/n', 'n/Cr'];
const twoCreams = ['n/n', 'n/Cr', 'Cr/Cr'];

/** The old and new Cream of breeds with these shares of no copy, one copy before, one copy now, and two copies now. */
const cream = (none, oneBefore, oneNow, two, breeds) =>
  breeds.map(breed => [
    breed,
    {
      Cr_Cream: {
        before: { allowed: oneCream, weights: { 'n/n': none, 'n/Cr': oneBefore } },
        after: { allowed: twoCreams, weights: { 'n/n': none, 'n/Cr': oneNow, 'Cr/Cr': two } },
      },
    },
  ]);

const doubleCreamsPartOne = Object.fromEntries([
  ...cream(0.998, 0.002, 0.0016, 0.0004, ['Ardennais']),
  ...cream(0.995, 0.005, 0.004, 0.001, [
    'Anglo-Arabian',
    'Barb horse',
    'British Warmblood',
    'Estonian Native',
    'Galiceno',
  ]),
  ...cream(0.99, 0.01, 0.009, 0.001, ['Canadian horse', 'Hungarian Warmblood']),
  ...cream(0.9875, 0.0125, 0.0115, 0.001, ['Belarusian Harness Horse']),
  ...cream(0.98, 0.02, 0.019, 0.001, ['Canadian Sport Horse', 'Irish Sport (Hunter)', 'Karabakh (Azer At)']),
  ...cream(0.97, 0.03, 0.029, 0.001, ['Azerbaijan', 'Bidet horse']),
  ...cream(0.96, 0.04, 0.039, 0.001, [
    'Banker horse',
    'Bhirum Pony',
    'Chinese Mongolian',
    'Dutch Harness',
    'Karabair',
    'Kathiawari horse',
    'Kisber Felver',
    'Kiso horse',
  ]),
  ...cream(0.95, 0.05, 0.049, 0.001, [
    'Carolina Marsh Tacky',
    'Cumberland Island',
    'Dosanko',
    'Florida Cracker Horse',
    'Henson horse',
    'Jeju horse',
  ]),
]);
const splashPairs = ['n/n', 'SW1/n', 'SW1/SW1'];
doubleCreamsPartOne['Banker horse'].SW_SplashWhite = {
  before: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.03 } },
  after: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 } },
};

const doubleCreamsPartTwo = Object.fromEntries([
  ...cream(0.995, 0.005, 0.004, 0.001, [
    'Mecklenburger',
    'Novokirghiz',
    'Orlov Trotter',
    'Tuva horse',
    'Venezuelan Criollo horse',
    'Wielkopolski',
    'Zangersheide',
    'Zweibrücker',
  ]),
  ...cream(0.98, 0.02, 0.019, 0.001, ['Qatgani', 'Swiss Warmblood', 'Waler', 'Westphalian horse']),
  ...cream(0.974, 0.026, 0.025, 0.001, ['Mezen horse', 'Spanish Sport Horse']),
  ...cream(0.97, 0.03, 0.029, 0.001, ['Swedish Warmblood']),
  ...cream(0.966, 0.034, 0.033, 0.001, ['New Forest pony']),
  ...cream(0.96, 0.04, 0.039, 0.001, ['Marwari horse', 'Nokota horse', 'Yushu Horse']),
  ...cream(0.9546, 0.0454, 0.0444, 0.001, ['North Swedish Horse']),
  ...cream(0.953, 0.047, 0.046, 0.001, ['Timor Pony']),
  ...cream(0.95, 0.05, 0.049, 0.001, [
    'Kurdish horse',
    'Nooitgedachter',
    'Pintabian',
    'Pryor Mountain Mustang',
    'Sindhi horse',
  ]),
  ...cream(0.949, 0.051, 0.05, 0.001, ['Pónei da Terceira']),
  ...cream(0.94, 0.06, 0.059, 0.001, ['Morab']),
]);
// The Waler listed two Creams for its foals already, with weight 0 for new horses.
doubleCreamsPartTwo.Waler.Cr_Cream.before = {
  allowed: twoCreams,
  weights: { 'n/n': 0.98, 'n/Cr': 0.02, 'Cr/Cr': 0 },
};

/** One gene of one breed: the allowed pairs and the weights before, and now. */
const gene = (allowedBefore, weightsBefore, allowedNow, weightsNow) => ({
  before: { allowed: allowedBefore, weights: weightsBefore },
  after: { allowed: allowedNow, weights: weightsNow },
});
const splash = (allowedBefore, none, oneBefore, oneNow) => ({
  SW_SplashWhite: gene(allowedBefore, { 'n/n': none, 'SW1/n': oneBefore }, splashPairs, {
    'n/n': none,
    'SW1/n': oneNow,
    'SW1/SW1': 0.001,
  }),
});
const angevinAgouti = ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'];
const skyrosAgouti = ['A/a', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'];
const extensionPairs = ['e/e', 'E/e', 'E/E'];
const rareBaseColors = {
  'Angevin horse': {
    A_Agouti: gene(
      angevinAgouti,
      { 'A/a': 0.396, 'A/A': 0.3168, 'A/At': 0.16, 'At/At': 0.02, 'At/a': 0.1, 'A+/A': 0.0032, 'A+/a': 0.004 },
      [...angevinAgouti, 'a/a'],
      {
        'A/a': 0.394,
        'A/A': 0.3152,
        'A/At': 0.1592,
        'At/At': 0.0199,
        'At/a': 0.0995,
        'A+/A': 0.0032,
        'A+/a': 0.004,
        'a/a': 0.005,
      },
    ),
  },
  'Camarillo White Horse': {
    W_DominantWhite: gene(['W4/w'], { 'W4/w': 1 }, ['W4/w', 'w/w'], { 'W4/w': 0.995, 'w/w': 0.005 }),
  },
  Nonius: {
    E_Extension: gene(extensionPairs, { 'e/e': 0, 'E/e': 0.25, 'E/E': 0.75 }, extensionPairs, {
      'e/e': 0.005,
      'E/e': 0.245,
      'E/E': 0.75,
    }),
  },
  'Orlov-Rostopchin': {
    E_Extension: gene(['E/E', 'E/e'], { 'E/E': 0.95, 'E/e': 0.05 }, ['E/E', 'E/e', 'e/e'], {
      'E/E': 0.95,
      'E/e': 0.045,
      'e/e': 0.005,
    }),
  },
  'Skyros Pony': {
    A_Agouti: gene(skyrosAgouti, { 'A/a': 0.792, 'At/a': 0.2, 'A+/a': 0.008 }, [...skyrosAgouti, 'a/a'], {
      'A/a': 0.788,
      'At/a': 0.199,
      'A+/a': 0.008,
      'a/a': 0.005,
    }),
  },
  Aegidienberger: splash(splashPairs, 0.97, 0.03, 0.029),
  Falabella: splash(splashPairs, 0.98, 0.02, 0.019),
  'Icelandic horse': splash(splashPairs, 0.95, 0.05, 0.049),
  Trakehner: splash(['n/n', 'SW1/n'], 0.995, 0.005, 0.004),
};

/** A gene whose allowed pairs and weights stay, and that no foal of the breed may have in these pairs any more. */
const ban = banned => ({ before: { banned: null }, after: { banned } });
const noDun = ban(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
const foalsKeepDunAndGrey = {
  'Fjord horse': {
    ...Object.fromEntries(cream(0.92, 0.08, 0.0783, 0.0017, ['Fjord horse']))['Fjord horse'],
    D_Dun: noDun,
  },
  'Heck horse': { D_Dun: noDun },
  'Camargue horse': { G_Gray: ban(['g/g']) },
};

/** Migration directory, how many breeds it changes, and what it changes. */
const landings = [
  ['20261231100000_double_creams_part_one', 28, doubleCreamsPartOne],
  ['20261231110000_double_creams_part_two', 28, doubleCreamsPartTwo],
  ['20261231170000_rare_base_colors', 9, rareBaseColors],
  ['20261231180000_foals_keep_dun_and_grey', 3, foalsKeepDunAndGrey],
];

/** Where a profile holds each typed value of a gene. A value that is null is not in the profile. */
const sections = { allowed: 'allowedAlleles', weights: 'alleleWeights', banned: 'disallowedCombinations' };
const hasBans = changes =>
  Object.values(changes).some(genes => Object.values(genes).some(({ after }) => 'banned' in after));

const copyOf = value => JSON.parse(JSON.stringify(value));

/** The breed's seed profile with one side ('before' or 'after') of the typed values in it. */
function profileWith(changes, breedName, side) {
  const profile = copyOf(readBreed(breedName).profile);
  for (const [locus, values] of Object.entries(changes[breedName])) {
    for (const [part, value] of Object.entries(values[side])) {
      const section = profile[sections[part]];
      if (value === null) {
        delete section[locus];
      } else {
        section[locus] = copyOf(value);
      }
    }
  }
  return profile;
}

class Rollback extends Error {}

const makeBreedsTable = tx =>
  tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;

/** Runs `check` on empty temporary tables named like the real ones, and leaves nothing behind. */
async function onTemporaryTables(check) {
  await expect(
    prisma.$transaction(
      async tx => {
        await makeBreedsTable(tx);
        await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
        await check(tx);
        throw new Rollback();
      },
      { timeout: 60000 },
    ),
  ).rejects.toThrow(Rollback);
}

const addBreed = (tx, id, name, profile) =>
  tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
const breedRows = tx => tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "id"`;

describe.each(landings)('the migration %s', (dir, breedCount, changes) => {
  const breedNames = Object.keys(changes);
  const before = breedName => profileWith(changes, breedName, 'before');
  const after = breedName => profileWith(changes, breedName, 'after');
  let sql;

  beforeAll(() => {
    const file = `../../../../packages/database/prisma/migrations/${dir}/migration.sql`;
    sql = readFileSync(new URL(file, import.meta.url), 'utf8');
  });

  /**
   * What the migration says when the table holds these [name, profile] rows. Read from the error itself: Jest's toThrow does
   * not take the database client's error class for an Error.
   */
  const answerTo = rows =>
    prisma
      .$transaction(async tx => {
        await makeBreedsTable(tx);
        for (const [id, [name, profile]] of rows.entries()) {
          await addBreed(tx, id, name, profile);
        }
        await tx.$executeRawUnsafe(sql);
      })
      .then(
        () => 'the migration ran',
        error => error.message,
      );

  it('names no horses table, and its breeds are listed here', () => {
    expect(sql).not.toContain('"horses"');
    expect(breedNames).toHaveLength(breedCount);
  });

  it('has the new values in every seed file and in every database row', async () => {
    const rows = await prisma.breed.findMany({ where: { name: { in: breedNames } } });
    const inDatabase = new Map(rows.map(row => [row.name, row.breedGeneticProfile]));
    for (const breedName of breedNames) {
      const { profile } = readBreed(breedName);
      expect([breedName, profile]).toEqual([breedName, after(breedName)]);
      expect([breedName, inDatabase.get(breedName)]).toEqual([breedName, profile]);
    }
  });

  it('turns the old rows into the new rows, changes nothing the second time, and leaves other rows and horses alone', async () => {
    await onTemporaryTables(async tx => {
      const horse = { id: 1, colorGenotype: { E_Extension: 'E/e' }, phenotype: { colorName: 'Standard Bay' } };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      const wanted = [];
      for (const [i, breedName] of breedNames.entries()) {
        const other = `Another ${breedName}`;
        await addBreed(tx, i * 2, breedName, before(breedName));
        await addBreed(tx, i * 2 + 1, other, before(breedName));
        wanted.push({ id: i * 2, name: breedName, breedGeneticProfile: after(breedName) });
        wanted.push({ id: i * 2 + 1, name: other, breedGeneticProfile: before(breedName) });
      }
      for (let run = 0; run < 2; run++) {
        await tx.$executeRawUnsafe(sql);
        expect(await breedRows(tx)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('gives the ruled values to a row that holds other ones, and keeps every other gene of that row', async () => {
    await onTemporaryTables(async tx => {
      const wanted = [];
      for (const [id, breedName] of breedNames.entries()) {
        const row = before(breedName);
        const right = after(breedName);
        for (const [locus, values] of Object.entries(changes[breedName])) {
          for (const part of Object.keys(values.after)) {
            row[sections[part]][locus] = part === 'weights' ? { 'n/n': 1 } : ['n/n'];
          }
        }
        // Genes no landing changes in this breed: the Camargue's own change is in G_Gray.
        const [other, plain, single] =
          'G_Gray' in changes[breedName] ? ['Rn_Roan', 'rn/rn', 'Rn/rn'] : ['G_Gray', 'g/g', 'G/g'];
        for (const profile of [row, right]) {
          profile.alleleWeights[other] = { [plain]: 0.123, [single]: 0.877 };
          profile.disallowedCombinations = { ...profile.disallowedCombinations, LP_LeopardComplex: ['LP/LP'] };
          profile.note = 'kept';
        }
        await addBreed(tx, id, breedName, row);
        wanted.push({ id, name: breedName, breedGeneticProfile: right });
      }
      await tx.$executeRawUnsafe(sql);
      expect(await breedRows(tx)).toEqual(wanted);
    });
  }, 60000);

  it('passes over a breed that is not there yet: the seed load brings it with the right values', async () => {
    await onTemporaryTables(async tx => {
      await tx.$executeRawUnsafe(sql);
      expect(await breedRows(tx)).toEqual([]);
    });
  }, 60000);

  it.each([
    ['no profile', () => null],
    ['a list', () => []],
    ['a text', () => 'legacy'],
    ['no sections', () => ({})],
    ['no allowed pairs', profile => ({ ...profile, allowedAlleles: undefined })],
    ['allowed pairs that are null', profile => ({ ...profile, allowedAlleles: null })],
    ['allowed pairs that are empty', profile => ({ ...profile, allowedAlleles: {} })],
    ['weights that are a list', profile => ({ ...profile, alleleWeights: [] })],
    ['weights that are a text', profile => ({ ...profile, alleleWeights: 'legacy' })],
    ['weights that are empty', profile => ({ ...profile, alleleWeights: {} })],
    // An empty list of forbidden pairs is right: every row this landing changes had one.
    ...(hasBans(changes)
      ? [
          ['no forbidden pairs', profile => ({ ...profile, disallowedCombinations: undefined })],
          ['forbidden pairs that are null', profile => ({ ...profile, disallowedCombinations: null })],
          ['forbidden pairs that are a list', profile => ({ ...profile, disallowedCombinations: [] })],
          ['forbidden pairs that are a text', profile => ({ ...profile, disallowedCombinations: 'legacy' })],
        ]
      : []),
  ])(
    'stops and names the breed when its row holds %s',
    async (_label, broken) => {
      for (const breedName of breedNames) {
        const answer = await answerTo([[breedName, broken(before(breedName))]]);
        expect(answer).toContain(`cannot take the change: ${breedName}`);
      }
    },
    60000,
  );

  it('names every broken breed at once, and no healthy one', async () => {
    const [first, healthy, last] = [...breedNames].sort();
    const answer = await answerTo([
      [last, {}],
      [healthy, before(healthy)],
      [first, null],
    ]);
    expect(answer).toContain(`cannot take the change: ${first}, ${last}`);
    expect(answer).not.toContain(healthy);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
