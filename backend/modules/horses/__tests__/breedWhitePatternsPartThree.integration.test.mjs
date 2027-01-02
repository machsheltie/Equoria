/**
 * White pattern genes, part three, in the real database (Equoria-bbxnj; old and new contract in
 * breedWhitePatternsContract.mjs). The data-only migration turns the older rows of six breeds into the seed files. It touches
 * no other gene, no other breed and no horse. When a breed did not get its genes it stops the deploy, names the breed and the
 * fault, and writes nothing. A new database, which holds only the breeds that migrations insert, passes; as soon as it holds
 * any other breed, all six must be there.
 *
 * Q-DESK-1301 A (2026-12-30; it authorises changing this test) took one gene of one breed back. Old contract: part three gave
 * the Arabian frame and a later migration took it out, so between the two the Arabian row differed from its file. New
 * contract: part three never gives it, and after part three all six rows equal their files. The later migration stays for
 * databases that ran the first version (whitePatternTakenBack.integration.test.mjs).
 *
 * Equoria-dklvd.1 (chat-1230-no-foal-only-colors, 2026-12-30; it authorises changing this test). Old contract: after part three
 * all six rows equal their files. New contract: a later migration sells two copies of W20 in the Thoroughbred and of Splash
 * White 1 in the other four, so part three leaves these five at its own `after`; the Arabian still equals its file.
 * Real database (equoria_test or its private lane), the real migration files, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { buildDisallowedMap, isDisallowedCombination } from '../services/allelePairRules.mjs';
import { coreLoci, generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { loadBreedSourceRows, syncBreedGeneticProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { breedsAddedBefore } from './breedMigrationCorrections.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import {
  whitePatternCheckedState,
  whitePatternPartFour,
  whitePatternPartThree,
  whitePatternSeedState,
} from './breedWhitePatternsContract.mjs';
import { isRead } from './pairsTheGameReads.mjs';

const partThree = '20261229120000_breed_white_patterns_part_three';
const earlierCheck = '20261228210000_ruled_breed_genes_are_complete';
const migrationsDir = fileURLToPath(new URL('../../../../packages/database/prisma/migrations/', import.meta.url));
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const sqlOf = dir => {
  const path = join(migrationsDir, dir, 'migration.sql');
  return existsSync(path) ? readFileSync(path, 'utf8') : 'SELECT 1;';
};
const breedNames = Object.keys(whitePatternPartThree);
const seeds = new Map(breedNames.map(name => [name, readBreed(name)]));
const addedByMigrations = breedsAddedBefore(
  readdirSync(migrationsDir)
    .filter(dir => /^\d+_/.test(dir))
    .map(dir => ({ dir, sql: sqlOf(dir) })),
  partThree,
);
const ruledAndAdded = ['American Miniature Horse', 'Gypsy horse'];
const copyOf = value => JSON.parse(JSON.stringify(value));

/** The breed's profile with these genes as before part three, as part three leaves them ('after'), or as in the seed today. */
const profileAt = (name, moment, base = seeds.get(name).profile) => {
  const profile = copyOf(base);
  for (const [locus, contract] of Object.entries(whitePatternPartThree[name])) {
    const { pairs, weights } = moment === 'seed' ? whitePatternSeedState(name, locus) : contract[moment];
    profile.allowedAlleles[locus] = copyOf(pairs);
    profile.alleleWeights[locus] = copyOf(weights);
  }
  return profile;
};
const rowsAt = (moment, names = breedNames) => new Map(names.map(name => [name, profileAt(name, moment)]));
/** What a new database holds before the seed load; the genes of the other breeds do not matter here. */
const newDatabase = moment =>
  new Map(
    addedByMigrations.map(name => [
      name,
      seeds.has(name) ? profileAt(name, moment) : { allowedAlleles: {}, alleleWeights: {} },
    ]),
  );

class RollBack extends Error {}

const readRows = async tx => {
  const rows = await tx.$queryRaw`SELECT "name", "breedGeneticProfile" AS "profile" FROM "breeds"`;
  return new Map(rows.map(({ name, profile }) => [name, profile]));
};
/** Where each row version sits: a row that is written again, even with the same values, moves. */
const rowVersions = async tx =>
  JSON.stringify(await tx.$queryRaw`SELECT "name", "ctid"::text AS "at" FROM "breeds" ORDER BY "name"`);

/** Runs the migration twice on a temporary breeds table that holds `rows`; `first` runs before it. */
const migrate = (rows, first = []) =>
  prisma.$transaction(
    async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" (
        "id" int GENERATED ALWAYS AS IDENTITY, "name" text UNIQUE, "breedGeneticProfile" jsonb
      ) ON COMMIT DROP`;
      const input = JSON.stringify([...rows].map(([name, profile]) => ({ name, text: JSON.stringify(profile) })));
      await tx.$executeRaw`INSERT INTO "breeds" ("name", "breedGeneticProfile")
        SELECT "row" ->> 'name', ("row" ->> 'text')::jsonb FROM jsonb_array_elements(${input}::jsonb) AS "row"`;
      for (const dir of first) {
        await tx.$executeRawUnsafe(sqlOf(dir));
      }
      await tx.$executeRaw`SAVEPOINT "beforeMigration"`;
      let message = null;
      let secondRunWrote = null;
      try {
        await tx.$executeRawUnsafe(sqlOf(partThree));
        const versions = await rowVersions(tx);
        await tx.$executeRawUnsafe(sqlOf(partThree));
        secondRunWrote = (await rowVersions(tx)) !== versions;
      } catch (error) {
        message = error.message;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeMigration"`;
      }
      return { message, secondRunWrote, after: await readRows(tx) };
    },
    { timeout: 20000 },
  );
const passed = after => ({ message: null, secondRunWrote: false, after });

// The whole fault text: where one section is broken, the migration leaves the healthy one alone, so that one is named too.
// Not for the Arabian: it gets no gene, so its healthy section holds the ruled values already (the last text of a line).
const faults = [
  ['no profile', () => undefined, 'the profile is missing'],
  ['a null profile', () => null, 'the profile is null, not an object'],
  ['a list for a profile', () => [], 'the profile is array, not an object'],
  ['an empty profile', () => ({}), 'alleleWeights is missing, allowedAlleles is missing'],
  [
    'no allowed pairs',
    ({ allowedAlleles: _gone, ...rest }) => rest,
    'alleleWeights does not hold the ruled values, allowedAlleles is missing',
    'allowedAlleles is missing',
  ],
  [
    'null weights',
    profile => ({ ...profile, alleleWeights: null }),
    'alleleWeights is null, not an object, allowedAlleles does not hold the ruled values',
    'alleleWeights is null, not an object',
  ],
  [
    'a list for weights',
    profile => ({ ...profile, alleleWeights: [] }),
    'alleleWeights is array, not an object, allowedAlleles does not hold the ruled values',
    'alleleWeights is array, not an object',
  ],
];

const bothUnfilled = 'alleleWeights does not hold the ruled values, allowedAlleles does not hold the ruled values';
const lostWeights = 'a gene in allowedAlleles has no weights in alleleWeights';
const unusableWeights = 'a gene in allowedAlleles has weights that the game cannot use';
const unlistedLostWeights = 'a gene missing from allowedAlleles has no weights in alleleWeights';
const unlistedUnusableWeights = 'a gene missing from allowedAlleles has weights that the game cannot use';
const unlisted = 'a gene missing from allowedAlleles is one that every horse gets';
const forbidden = 'disallowedCombinations forbids a pair that the ruled weights give';
const without = (section, gene) => Object.fromEntries(Object.entries(section).filter(([key]) => key !== gene));
const withWeights = (profile, value) => ({
  ...profile,
  alleleWeights: { ...profile.alleleWeights, E_Extension: value },
});
/** The profile with one gene set: `pairs` null takes it out of allowedAlleles, `weights` undefined out of alleleWeights. */
const withGene = (profile, locus, weights, pairs) => ({
  ...profile,
  allowedAlleles: { ...without(profile.allowedAlleles, locus), ...(pairs !== null && { [locus]: pairs }) },
  alleleWeights: { ...without(profile.alleleWeights, locus), ...(weights !== undefined && { [locus]: weights }) },
});
const forbid = (profile, disallowedCombinations) => ({ ...profile, disallowedCombinations });
/** A place where part three gives this breed a gene: the pair without it, and the new pair with its halves turned round. */
const ruledPlace = name => {
  const [locus, { after }] = Object.entries(whitePatternPartThree[name]).at(-1);
  return { locus, plain: after.pairs[0], turned: after.pairs.at(-1).split('/').reverse().join('/') };
};
// Damage in a row whose sections are all objects (Codex bbxnj-r1): a deploy can see it without the seed file.
const damagedSections = [
  [
    'empty weights',
    profile => ({ ...profile, alleleWeights: {} }),
    bothUnfilled,
    'alleleWeights does not hold the ruled values',
  ],
  [
    'empty allowed pairs',
    profile => ({ ...profile, allowedAlleles: {} }),
    bothUnfilled,
    'allowedAlleles does not hold the ruled values',
  ],
  ['two empty sections', profile => ({ ...profile, allowedAlleles: {}, alleleWeights: {} }), bothUnfilled],
  [
    'another gene without weights',
    profile => ({ ...profile, alleleWeights: without(profile.alleleWeights, 'E_Extension') }),
    lostWeights,
  ],
  ['another gene with empty weights', profile => withWeights(profile, {}), lostWeights],
  ['another gene with null for weights', profile => withWeights(profile, null), lostWeights],
  [
    'another gene with only zeroes for weights',
    profile => withWeights(profile, { 'E/E': 0, 'E/e': 0, 'e/e': 0 }),
    unusableWeights,
  ],
  ['another gene with a null weight', profile => withWeights(profile, { 'E/E': null }), unusableWeights],
  ['another gene with its weight on an unknown pair', profile => withWeights(profile, { 'X/x': 1 }), unusableWeights],
  [
    'another gene with only zeroes, missing from the allowed pairs',
    profile => withGene(profile, 'E_Extension', { 'E/E': 0, 'e/e': 0 }, null),
    unlistedUnusableWeights,
  ],
  ['another gene with half a pair', profile => withWeights(profile, { e: 1 }), unusableWeights],
  [
    'another gene in neither section',
    profile => withGene(profile, 'E_Extension', undefined, null),
    unlistedLostWeights,
  ],
  [
    'a ban on the pair without the gene',
    (profile, { locus, plain }) => forbid(profile, { [locus]: [plain] }),
    forbidden,
  ],
  [
    'a ban on the new pair, written the other way round',
    (profile, { locus, turned }) => forbid(profile, { [locus]: [turned] }),
    forbidden,
  ],
  [
    'both lost weights and a ban',
    (profile, { locus, plain }) => forbid(withWeights(profile, {}), { [locus]: [plain] }),
    `${lostWeights}, ${forbidden}`,
  ],
];

describe('the white pattern genes, part three, in the real database (Equoria-bbxnj)', () => {
  const rows = new Map();

  beforeAll(async () => {
    const found = await prisma.breed.findMany({
      where: { name: { in: breedNames } },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    found.forEach(row => rows.set(row.name, row));
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each(breedNames)('%s: the database row is exactly the seed, with the genes as ruled', name => {
    const { profile, defaultTrait } = seeds.get(name);
    expect(rows.get(name).breedGeneticProfile).toEqual(profile);
    expect(rows.get(name).breedGeneticProfile).toEqual(profileAt(name, 'seed'));
    expect(rows.get(name).defaultTrait).toBe(defaultTrait);
  });

  it('gives the older rows their genes, twice over, and changes no horse and no other breed', async () => {
    const breed = rows.get('Thoroughbred');
    const colorGenotype = {
      ...generateGenotype(breed.breedGeneticProfile, seededRng(20291220)),
      W_DominantWhite: 'W3/w',
      O_FrameOvero: 'n/n',
    };
    const otherBreeds = tx =>
      tx.$queryRaw`SELECT count(*)::int AS "count",
          md5(string_agg("id" || "breedGeneticProfile"::text, ',' ORDER BY "id")) AS "sum"
        FROM "breeds" WHERE NOT ("name" = ANY(${breedNames}))`;

    // Real tables, undone at the end: the rows, the horse and the migration all go back.
    await expect(
      prisma.$transaction(
        async tx => {
          for (const { id, name } of rows.values()) {
            await tx.breed.update({ where: { id }, data: { breedGeneticProfile: profileAt(name, 'before') } });
          }
          const { id } = await createTestHorse(tx, {
            name: 'bbxnj carrier',
            sex: 'Mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: breed.id,
            colorGenotype,
            phenotype: calculatePhenotype(colorGenotype),
          });
          const horseBefore = await tx.horse.findUnique({ where: { id } });
          const othersBefore = await otherBreeds(tx);
          expect(othersBefore[0].count).toBeGreaterThan(400);
          for (let pass = 0; pass < 2; pass++) {
            await tx.$executeRawUnsafe(sqlOf(partThree));
            for (const row of rows.values()) {
              const stored = await tx.breed.findUnique({ where: { id: row.id } });
              expect(stored.breedGeneticProfile).toEqual(profileAt(row.name, 'after'));
              expect(stored.defaultTrait).toBe(row.defaultTrait);
            }
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('gives every older row its genes, which are the seed of the Arabian; a second run writes no row', async () => {
    const seedRows = new Map([...seeds].map(([name, { profile }]) => [name, profile]));
    expect(await migrate(rowsAt('before'))).toEqual(passed(rowsAt('after')));
    expect(rowsAt('seed')).toEqual(seedRows);
    expect(rowsAt('after').get('Arabian')).toEqual(seedRows.get('Arabian'));
  });

  it('takes the gene out of a row that still holds it, as the first version of part three wrote it', async () => {
    const arabian = profileAt('Arabian', 'before');
    arabian.allowedAlleles.O_FrameOvero = ['n/n', 'O/n'];
    arabian.alleleWeights.O_FrameOvero = { 'n/n': 0.995, 'O/n': 0.005 };
    expect(await migrate(rowsAt('before').set('Arabian', arabian))).toEqual(passed(rowsAt('after')));
  });

  it('writes only these genes and keeps everything else a row holds', async () => {
    // On a row with every gene that all horses get: without them the deploy stops (see the missing genes below).
    const whites = withGene(readBreed('Abaga').profile, 'W_DominantWhite', { 'w/w': 0.4, 'W13/w': 0.6 }, [
      'w/w',
      'W13/w',
    ]);
    const custom = { ...withGene(whites, 'xOther', { 'x/x': 1 }, ['x/x']), customSetting: true };
    const before = new Map([...breedNames, 'otherBreed'].map(name => [name, custom]));
    const after = new Map([...before].map(([name]) => [name, custom]));
    breedNames.forEach(name => after.set(name, profileAt(name, 'after', custom)));
    expect(await migrate(before)).toEqual(passed(after));
  });

  it('follows the check before it: a seeded row that check sets back gets its genes again', async () => {
    // The check needs its 25 breeds. Only the Thoroughbred holds a gene there that part three changes.
    // Equoria-dklvd.4 (chat-1230-no-foal-only-colors; authorises this change). Old contract: every row ends at its seed. New
    // contract: the check also sets the Percheron back to one copy of W20, and a migration after part three gives it two again
    // (foalColorsSoldMigrations.integration.test.mjs), so here it ends at the values of the check.
    // Equoria-dklvd.1 (same ruling; authorises this change). Old contract: only the Percheron. New contract: every breed that
    // sells two copies of W20 ends at the values of the check, and the breeds of part three at the values of part three.
    const all = await prisma.breed.findMany({ select: { name: true, breedGeneticProfile: true } });
    const seeded = new Map(all.map(({ name, breedGeneticProfile }) => [name, breedGeneticProfile]));
    const wanted = new Map(seeded);
    for (const name of Object.keys(whitePatternPartFour)) {
      const profile = copyOf(seeded.get(name));
      const { pairs, weights } = whitePatternCheckedState(name, 'W_DominantWhite');
      profile.allowedAlleles.W_DominantWhite = pairs;
      profile.alleleWeights.W_DominantWhite = weights;
      wanted.set(name, profile);
    }
    breedNames.forEach(name => wanted.set(name, profileAt(name, 'after', wanted.get(name))));
    expect(await migrate(seeded, [earlierCheck])).toEqual(passed(wanted));
  });

  describe('a new database', () => {
    it('passes on an empty table', async () => {
      expect(await migrate(new Map())).toEqual(passed(new Map()));
    });

    it('passes while it holds only the breeds that migrations add, and gives those two their gene', async () => {
      expect(breedNames.filter(name => addedByMigrations.includes(name))).toEqual(ruledAndAdded);
      expect(await migrate(newDatabase('before'))).toEqual(passed(newDatabase('after')));
    });

    it.each(ruledAndAdded)('stops when a migration added %s and it is gone again', async name => {
      const before = newDatabase('before');
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: no breed has this name. To repair`);
      expect(after).toEqual(before);
    });

    it('stops when the seed load has begun and did not reach every breed', async () => {
      const before = newDatabase('before').set('Abaga', {});
      const { message, after } = await migrate(before);
      const absent = breedNames.filter(name => message?.includes(`${name}: no breed has this name`));
      expect(absent).toEqual(['Arabian', 'Dutch Warmblood', 'Oldenburger', 'Thoroughbred']);
      expect(after).toEqual(before);
    });
  });

  describe('a list of forbidden pairs, read as the game reads it', () => {
    // The check must agree with buildDisallowedMap, the reader the game uses, for every shape the list can have.
    const name = 'Thoroughbred';
    const locus = 'O_FrameOvero';
    it.each([
      ['the new pair', true, { [locus]: ['O/n'] }],
      ['the new pair turned round', true, { [locus]: ['n/O'] }],
      ['the plain pair', true, { [locus]: ['n/n'] }],
      ['one half of the plain pair', true, { [locus]: ['n'] }],
      ['an empty text', true, { [locus]: [''] }],
      ['a null in the list', true, { [locus]: [null] }],
      ['a number in the list', true, { [locus]: [7] }],
      ['a list in the list', true, { [locus]: [['O/O']] }],
      ['the new pair after a harmless one', true, { [locus]: ['O/O', 'O/n'] }],
      ['only the two-copy pair', false, { [locus]: ['O/O'] }],
      ['three parts', false, { [locus]: ['O/n/n'] }],
      ['another capital', false, { [locus]: ['o/n'] }],
      ['a space', false, { [locus]: ['O/n '] }],
      ['an empty list', false, { [locus]: [] }],
      ['a text for a list', false, { [locus]: 'O/n' }],
      ['an object for a list', false, { [locus]: { 'O/n': true } }],
      ['null for a list', false, { [locus]: null }],
      ['the same pairs at another gene', false, { E_Extension: ['O/n', 'n/n'] }],
      ['a foal pair without weight', false, { W_DominantWhite: ['W3/w'] }],
      ['nothing', false, {}],
      ['null for everything', false, null],
      ['a list for everything', false, ['O/n', 'n/n']],
      ['a text for everything', false, 'O/n'],
    ])('%s: the deploy stops: %s, exactly as the game obeys it', async (_label, stops, bans) => {
      const map = buildDisallowedMap({ disallowedCombinations: bans });
      const obeyed = Object.entries(whitePatternPartThree[name]).some(([place, { after }]) =>
        Object.keys(after.weights).some(pair => isDisallowedCombination(map, place, pair)),
      );
      expect(obeyed).toBe(stops);
      const before = rowsAt('before').set(name, forbid(profileAt(name, 'before'), bans));
      const result = await migrate(before);
      if (stops) {
        expect(result.message).toContain(`seed files. ${name}: ${forbidden}. To repair`);
        expect(result.after).toEqual(before);
      } else {
        expect(result).toEqual(passed(rowsAt('after').set(name, forbid(profileAt(name, 'after'), bans))));
      }
    });
  });

  describe('the weights of a gene, read as the game reads them', () => {
    // The check must agree with generateGenotype. It passes the weights that the game gives as written, in pairs that the game
    // reads right, and stops on the others. The two groups after the table hold the exceptions: one shape passes although the
    // game drops a part of it (no horse is wrong then), and a few stop although the game would give them as written.
    const name = 'Thoroughbred';
    const base = 'E_Extension';
    const splash = 'SW_SplashWhite';
    const allBase = ['e/e', 'E/e', 'E/E'];
    const half = { 'E/E': 0.5, 'e/e': 0.5 };
    const draws = 1000;
    /** Per gene the share of each pair in new horses. Evenly spread rolls instead of random ones, so the shares are exact. */
    const sharesOf = profile => {
      const shares = {};
      for (let i = 0; i < draws; i++) {
        for (const [locus, pair] of Object.entries(generateGenotype(profile, () => (i + 0.5) / draws))) {
          shares[locus] ??= {};
          shares[locus][pair] = (shares[locus][pair] ?? 0) + 1 / draws;
        }
      }
      return shares;
    };
    const givenAsWritten = (weights, shares) =>
      Object.values(weights).every(weight => typeof weight === 'number' && weight >= 0) &&
      Object.keys({ ...weights, ...shares }).every(
        pair => Math.abs((shares[pair] ?? 0) - (weights[pair] ?? 0)) < 0.0015,
      );
    const isUsable = (locus, weights, shares = {}) =>
      givenAsWritten(weights, shares) &&
      Object.entries(weights).every(([pair, weight]) => weight === 0 || isRead(locus, pair));
    const other = 'xOther';

    it.each([
      ['two pairs', false, base, half],
      ['a pair written the other way round', false, base, { 'E/E': 0.5, 'e/E': 0.5 }],
      ['a pair of weight 0', false, base, { ...half, 'E/e': 0 }],
      ['a pair that is not allowed, of weight 0', false, base, { ...half, 'X/x': 0 }],
      ['a rounded total', false, base, { 'E/E': 0.3333, 'E/e': 0.3333, 'e/e': 0.3333 }],
      ['a text for the allowed pairs', false, base, half, { pairs: 'E/E' }],
      ['an empty list of allowed pairs', false, base, half, { pairs: [] }],
      ['a ban on a pair without weight', false, base, half, { bans: ['E/e'] }],
      ['one pair in both spellings', false, base, { 'E/e': 0.5, 'e/E': 0.5 }],
      ['half a pair of weight 0', false, base, { ...half, e: 0 }],
      ['null for the allowed pairs', false, base, half, { pairs: null, listed: true }],
      ['a cream turned round, as in the breed files', false, 'Cr_Cream', { 'n/Cr': 1 }, { pairs: ['n/Cr'] }],
      ['a pearl turned round', false, 'Prl_Pearl', { 'n/prl': 1 }, { pairs: ['n/prl'] }],
      ['a leopard turned round', false, 'LP_LeopardComplex', { 'lp/LP': 1 }, { pairs: ['LP/lp'] }],
      ['a gene that the game does not know', false, other, { 'x/y': 1 }, { pairs: ['x/y'] }],
      ['two splashed whites that are born together', false, splash, { 'SW1/SW3': 1 }, { pairs: ['SW1/SW3'] }],
      ['only zeroes', true, base, { 'E/E': 0, 'E/e': 0, 'e/e': 0 }],
      ['only a zero, any pair allowed', true, base, { 'E/E': 0 }, { pairs: [] }],
      ['a null next to good weights', true, base, { ...half, 'E/e': null }],
      ['only nulls', true, base, { 'E/E': null, 'e/e': null }],
      ['numbers written as text', true, base, { 'E/E': '0.5', 'e/e': '0.5' }],
      ['a word', true, base, { 'E/E': 'always' }],
      ['a true', true, base, { 'E/E': true }],
      ['a list', true, base, { 'E/E': [1] }],
      ['an object', true, base, { 'E/E': { share: 1 } }],
      ['a negative weight in a total of 1', true, base, { 'E/E': 0.7, 'e/e': 0.5, 'E/e': -0.2 }],
      ['all weight on an unknown pair', true, base, { 'X/x': 1 }],
      ['part of the weight on an unknown pair', true, base, { 'X/x': 0.5, 'E/E': 0.5 }],
      ['all weight on a pair that is not allowed', true, base, { 'E/e': 1 }, { pairs: ['e/e'] }],
      ['a space in the name of the pair', true, base, { 'E/E ': 1 }],
      ['all weight on a banned pair, turned round', true, base, { 'E/e': 1 }, { bans: ['e/E'] }],
      ['part of the weight on a banned pair, one half', true, base, half, { bans: ['e'] }],
      ['all weight on a pair that is never born', true, splash, { 'SW3/SW3': 1 }, { pairs: ['n/n', 'SW3/SW3'] }],
      ['the same with two genes, turned round', true, splash, { 'SW5/SW3': 1 }, { pairs: ['n/n', 'SW3/SW5'] }],
      ['percentages', true, base, { 'E/E': 50, 'e/e': 50 }],
      ['a total far below 1', true, base, { 'E/E': 0.4, 'e/e': 0.4 }],
      ['the weight of a rare pair lost', true, base, { 'E/E': 0.6, 'e/e': 0.395 }],
      // The gene is in one section only.
      ['only zeroes, missing from the allowed pairs', true, base, { 'E/E': 0, 'e/e': 0 }, { pairs: null }],
      ['a low total, missing from the allowed pairs', true, base, { 'E/E': 0.5 }, { pairs: null }],
      ['never born, missing from the allowed pairs', true, splash, { 'SW3/SW3': 1 }, { pairs: null }],
      ['banned, missing from the allowed pairs', true, base, { 'E/E': 1 }, { pairs: null, bans: ['E/E'] }],
      ['a gene that needs the allowed pairs, missing there', true, 'Sdp_Snowdrop', { 'n/n': 1 }, { pairs: null }],
      ['an unknown gene, missing from the allowed pairs', true, other, { 'x/x': 1 }, { pairs: null }],
      // The game gives the name of a pair as it stands.
      ['half a pair', true, base, { e: 1 }],
      ['half a pair that is on the list as such', true, base, { e: 1 }, { pairs: ['e'] }],
      ['half a pair, part of the weight', true, base, { 'E/E': 0.5, e: 0.5 }],
      ['half a pair, missing from the allowed pairs', true, base, { e: 1 }, { pairs: null }],
      ['an empty name', true, 'Cr_Cream', { '': 1 }, { pairs: ['n/n'] }],
      ['an empty second half', true, base, { 'e/': 1 }, { pairs: ['e/'] }],
      ['an empty first half', true, base, { '/e': 1 }, { pairs: ['/e'] }],
      ['three halves', true, base, { 'e/e/e': 1 }, { pairs: ['e/e/e'] }],
      ['a space in a pair that is on the list as such', true, base, { 'e/e ': 1 }, { pairs: ['e/e '] }],
      ['another separator', true, base, { 'e|e': 1 }, { pairs: ['e|e'] }],
      ['an allele of another gene, on the list', true, base, { 'n/n': 1 }, { pairs: ['n/n'] }],
      ['an unknown allele, any pair allowed', true, base, { 'E/X': 1 }, { pairs: [] }],
      ['half a pair of an unknown gene', true, other, { x: 1 }, { pairs: ['x'] }],
      ['an empty half of an unknown gene', true, other, { 'x/': 1 }, { pairs: ['x/'] }],
      ['a hard space in an unknown gene', true, other, { 'x\u00a0/x': 1 }, { pairs: ['x\u00a0/x'] }],
      ['a grey turned round', true, 'G_Gray', { 'g/G': 1 }, { pairs: ['G/g'] }],
      ['a roan turned round', true, 'Rn_Roan', { 'rn/Rn': 1 }, { pairs: ['Rn/rn'] }],
      ['a tobiano turned round', true, 'TO_Tobiano', { 'to/TO': 1 }, { pairs: ['TO/to'] }],
      ['a frame turned round', true, 'O_FrameOvero', { 'n/O': 1 }, { pairs: ['O/n'], breed: 'Oldenburger' }],
      ['a sabino turned round', true, 'SB1_Sabino1', { 'n/SB1': 1 }, { pairs: ['SB1/n'] }],
      ['a capital in the pair without a splash', true, splash, { 'N/N': 1 }, { pairs: ['N/N'] }],
      ['a capital in the pair without a brindle', true, 'BR1_Brindle1', { 'N/N': 1 }, { pairs: ['N/N'] }],
      ['a capital in the pair without the black gene', true, 'EDXW', { 'N/N': 1 }, { pairs: ['N/N'] }],
      ['a capital in a pearl', true, 'Prl_Pearl', { 'Prl/Prl': 1 }, { pairs: ['Prl/Prl'] }],
      // No weights at all: every new horse gets the first pair of the list, or the generic one.
      ['a text for the weights', true, base, 'E/E', { fault: lostWeights }],
      ['a list for the weights', true, base, [1], { fault: lostWeights }],
      ['a number for the weights', true, base, 1, { fault: lostWeights }],
      ['nothing for the weights', true, base, undefined, { fault: lostWeights }],
      ['null, missing from the allowed pairs', true, base, null, { pairs: null, fault: unlistedLostWeights }],
      ['empty, missing from the allowed pairs', true, base, {}, { pairs: null, fault: unlistedLostWeights }],
      ['a list, missing from the allowed pairs', true, base, [1], { pairs: null, fault: unlistedLostWeights }],
    ])('%s: the deploy stops: %s, in step with the game', async (_label, stops, locus, weights, options = {}) => {
      const { pairs = allBase, listed = pairs !== null, bans, fault, breed = name } = options;
      const damage = profile => {
        const damaged = withGene(profile, locus, weights, pairs);
        return {
          ...damaged,
          ...(listed && { allowedAlleles: { ...damaged.allowedAlleles, [locus]: pairs } }),
          ...(bans && { disallowedCombinations: { [locus]: bans } }),
        };
      };
      const shares = sharesOf(damage(profileAt(breed, 'after')))[locus];
      const isObject = typeof weights === 'object' && weights !== null && !Array.isArray(weights);
      expect(isUsable(locus, isObject ? weights : {}, shares)).toBe(!stops);
      const before = rowsAt('before').set(breed, damage(profileAt(breed, 'before')));
      const result = await migrate(before);
      if (stops) {
        const expected = fault ?? (listed ? unusableWeights : unlistedUnusableWeights);
        expect(result.message).toContain(`seed files. ${breed}: ${expected}. To repair`);
        expect(result.after).toEqual(before);
      } else {
        expect(result).toEqual(passed(rowsAt('after').set(breed, damage(profileAt(breed, 'after')))));
      }
    });

    it.each([
      ['not on the list', { pairs: ['E/E', 'e/e'] }],
      ['banned', { bans: ['e/E'] }],
    ])('passes weight on a pair that is %s when the others add up to 1: no horse is wrong', async (_label, options) => {
      const damage = profile => ({
        ...withGene(profile, base, { ...half, 'E/e': 0.5 }, options.pairs ?? allBase),
        ...(options.bans && { disallowedCombinations: { [base]: options.bans } }),
      });
      const shares = sharesOf(damage(profileAt(name, 'after')))[base];
      expect(Object.keys(shares).sort()).toEqual(['E/E', 'e/e']);
      expect(givenAsWritten(half, shares)).toBe(true);
      const result = await migrate(rowsAt('before').set(name, damage(profileAt(name, 'before'))));
      expect(result).toEqual(passed(rowsAt('after').set(name, damage(profileAt(name, 'after')))));
    });

    it.each([
      ['a gene of every horse, missing from the allowed pairs', base, half, { pairs: null, fault: unlisted }],
      ['a banned pair that is also the pair the game falls back on', base, { 'E/e': 1 }, { pairs: [], bans: ['E/e'] }],
      [
        'the same, missing from the allowed pairs',
        base,
        { 'E/e': 1 },
        { bans: ['E/e'], fault: unlistedUnusableWeights },
      ],
      ['a capital in half of a splash pair', splash, { 'SW1/N': 1 }, { pairs: ['SW1/N'] }],
    ])('stops on %s, although these horses would be right', async (_label, locus, weights, options) => {
      const { pairs = null, bans = [], fault = unusableWeights } = options;
      const damage = profile => forbid(withGene(profile, locus, weights, pairs), { [locus]: bans });
      expect(isUsable(locus, weights, sharesOf(damage(profileAt(name, 'after')))[locus])).toBe(true);
      const before = rowsAt('before').set(name, damage(profileAt(name, 'before')));
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: ${fault}. To repair`);
      expect(after).toEqual(before);
    });

    it.each([
      ['the allowed pairs', ['allowedAlleles'], unlisted],
      ['the weights', ['alleleWeights'], lostWeights],
      ['both sections', ['allowedAlleles', 'alleleWeights'], unlistedLostWeights],
    ])(
      'stops when one of the 19 genes of every horse is missing from %s, in every breed',
      async (_label, sections, fault) => {
        // Before (this bead, never released): a gene in neither section passed, and every new horse got the same generic pair.
        const lose = (profile, gene) =>
          sections.reduce((left, section) => ({ ...left, [section]: without(left[section], gene) }), profile);
        expect(coreLoci).toHaveLength(19);
        for (const gene of coreLoci) {
          const before = new Map([...rowsAt('before')].map(([breed, profile]) => [breed, lose(profile, gene)]));
          const { message, after } = await migrate(before);
          // The migration itself writes the ruled genes back.
          const named = breedNames.filter(breed => !(gene in whitePatternPartThree[breed]));
          expect(message).toContain(`seed files. ${named.map(breed => `${breed}: ${fault}`).join('; ')}. To repair`);
          expect(after).toEqual(before);
          if (sections.length === 2) {
            const shares = sharesOf(lose(profileAt(name, 'after'), gene))[gene];
            expect(shares).toEqual({ [genericDefaults[gene]]: expect.closeTo(1) });
          }
        }
      },
    );

    it('passes when a gene outside those 19 is in neither section: the game does not give it', async () => {
      const [breed, gene] = ['Gypsy horse', 'Sdp_Snowdrop'];
      const bare = profile => withGene(profile, gene, undefined, null);
      expect(seeds.get(breed).profile.alleleWeights).toHaveProperty(gene);
      expect(sharesOf(bare(profileAt(breed, 'after')))).not.toHaveProperty(gene);
      const result = await migrate(rowsAt('before').set(breed, bare(profileAt(breed, 'before'))));
      expect(result).toEqual(passed(rowsAt('after').set(breed, bare(profileAt(breed, 'after')))));
    });

    it('passes the genes of every breed file, each in place of one of the six', async () => {
      // The check stops a release, so the migration itself is held against all real rows, not only the six that it judges.
      const files = [...(await loadBreedSourceRows())];
      expect(files.length).toBeGreaterThan(400);
      const stopped = [];
      for (let at = 0; at < files.length; at += breedNames.length) {
        const some = files.slice(at, at + breedNames.length);
        const before = rowsAt('before');
        some.forEach(([, { profile }], i) => before.set(breedNames[i], profile));
        const { message } = await migrate(before);
        if (message !== null) {
          stopped.push(`${some.map(([breed]) => breed).join(', ')}: ${message}`);
        }
      }
      expect(stopped).toEqual([]);
    }, 120000);

    it('the game gives the weights of every gene in every breed file as written, in pairs that it reads', async () => {
      const files = await loadBreedSourceRows();
      expect(files.size).toBeGreaterThan(400);
      const unusable = [...files].flatMap(([breed, { profile }]) => {
        const shares = sharesOf(profile);
        return Object.keys(profile.allowedAlleles)
          .filter(locus => !isUsable(locus, profile.alleleWeights[locus] ?? {}, shares[locus]))
          .map(locus => `${breed} ${locus}`);
      });
      expect(unusable).toEqual([]);
    }, 60000);
  });

  describe.each(breedNames)('%s', name => {
    it.each(damagedSections)(
      'stops on %s, names only this breed, and writes nothing',
      async (_label, damage, fault, arabianFault = fault) => {
        const before = rowsAt('before');
        before.set(name, damage(before.get(name), ruledPlace(name)));
        const { message, after } = await migrate(before);
        expect(message).toContain(`seed files. ${name}: ${name === 'Arabian' ? arabianFault : fault}. To repair`);
        expect(after).toEqual(before);
      },
    );

    it.each(faults)(
      'stops on %s, names only this breed, and writes nothing',
      async (_label, broken, fault, arabianFault = fault) => {
        // The other five are rows the migration can put right: they must go back too.
        const before = rowsAt('before');
        before.set(name, broken(before.get(name)));
        const { message, after } = await migrate(before);
        expect(message).toContain(`seed files. ${name}: ${name === 'Arabian' ? arabianFault : fault}. To repair`);
        expect(message).toContain('syncBreedGeneticProfiles.mjs --apply --insert-missing');
        expect(message).toContain(`--rolled-back ${partThree};`);
        expect(after).toEqual(new Map([...before].map(([key, profile]) => [key, profile ?? null])));
      },
    );

    it('stops when its row is absent although the breeds were loaded', async () => {
      const before = rowsAt('before').set('Abaga', {});
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: no breed has this name. To repair`);
      expect(after).toEqual(before);
    });

    it('stops when its row has another spelling, and prints the rename', async () => {
      const stored = ` ${name.toUpperCase()}`;
      const before = rowsAt('before').set('Abaga', {});
      before.set(stored, before.get(name));
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`${name}: no breed has this name, but row 7 is named '${stored}'`);
      expect(message).toContain(`UPDATE "breeds" SET "name" = '${name}' WHERE "id" = 7;`);
      expect(after).toEqual(before);
    });
  });

  describe('a breed stored under another spelling, in the real tables', () => {
    // As in the check before it: the seed command and the migration must agree on what is the same name.
    const sync = async tx => {
      const files = await loadBreedSourceRows();
      return syncBreedGeneticProfiles(tx, {
        profiles: new Map([...files].map(([name, row]) => [name, row.profile])),
        defaultTraits: new Map([...files].map(([name, row]) => [name, row.defaultTrait])),
        apply: true,
        insertMissing: true,
      });
    };
    /** The message of a stopped deploy, or null; a stop leaves the rows as a failed deploy would. */
    const stopMessage = async tx => {
      await tx.$executeRaw`SAVEPOINT "beforePartThree"`;
      try {
        await tx.$executeRawUnsafe(sqlOf(partThree));
        return null;
      } catch (error) {
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforePartThree"`;
        return error.message;
      }
    };
    const undone = work =>
      expect(
        prisma.$transaction(
          async tx => {
            await work(tx);
            throw new RollBack();
          },
          { timeout: 60000 },
        ),
      ).rejects.toThrow(RollBack);

    it.each([
      ['Arabian', '\u2003Arabian'],
      ['Thoroughbred', '\ufeffThoroughbred\u200b'],
      ['Dutch Warmblood', 'Dutch\u00a0Warmblood'],
      ['Gypsy horse', 'Gypsy  Horse '],
      ['Oldenburger', 'Oldenburger\u200e'],
    ])('stops when %s is stored as "%s", and its printed steps end the stop', async (name, stored) => {
      const { id } = rows.get(name);
      await undone(async tx => {
        await tx.breed.update({
          where: { id },
          data: { name: stored, breedGeneticProfile: profileAt(name, 'before') },
        });
        const versions = await rowVersions(tx);
        const message = await stopMessage(tx);
        expect(message).toContain(
          `seed files. ${name}: no breed has this name, but row ${id} is named '${stored}'. To repair: first rename`,
        );
        expect(await rowVersions(tx)).toBe(versions);
        // The seed command alone does not help: it will not add a second breed of nearly the same name.
        expect((await sync(tx)).nearDuplicates).toEqual([{ file: name, db: stored }]);

        await tx.$executeRawUnsafe(message.match(/UPDATE "breeds" SET "name" = .*? WHERE "id" = \d+;/)[0]);
        expect((await sync(tx)).nearDuplicates).toEqual([]);
        expect(await stopMessage(tx)).toBeNull();
        const renamed = await tx.breed.findUnique({ where: { id } });
        expect(renamed.name).toBe(name);
        expect(renamed.breedGeneticProfile).toEqual(profileAt(name, 'after'));
      });
    });

    it.each(breedNames)(
      'stops when %s is stored and a second spelling too; the printed steps move its horse and end the stop',
      async name => {
        const { id: keptId } = rows.get(name);
        const stored = `${name.toUpperCase()}\u2003`;
        await undone(async tx => {
          for (const row of rows.values()) {
            await tx.breed.update({
              where: { id: row.id },
              data: { breedGeneticProfile: profileAt(row.name, 'before') },
            });
          }
          const extra = await tx.breed.create({
            data: { name: stored, breedGeneticProfile: profileAt(name, 'before') },
          });
          const { id: horseId } = await createTestHorse(tx, {
            name: 'bbxnj second spelling',
            sex: 'Mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: extra.id,
          });
          const versions = await rowVersions(tx);
          const message = await stopMessage(tx);
          expect(message).toContain(
            `seed files. ${name}: the breed is also stored under another spelling: row ${extra.id} is named '${stored}'. To repair: first move`,
          );
          expect(message).not.toContain('SET "name"');
          expect(message).toContain(`--rolled-back ${partThree};`);
          expect(await rowVersions(tx)).toBe(versions);

          const [, printed] = message.match(/BEGIN; (.*?) COMMIT;/);
          for (const step of printed.match(/[^;]+;/g)) {
            await tx.$executeRawUnsafe(step);
          }
          expect(await stopMessage(tx)).toBeNull();
          expect((await tx.horse.findUnique({ where: { id: horseId } })).breedId).toBe(keptId);
          expect(await tx.breed.findUnique({ where: { id: extra.id } })).toBeNull();
          for (const row of rows.values()) {
            const { breedGeneticProfile } = await tx.breed.findUnique({ where: { id: row.id } });
            expect(breedGeneticProfile).toEqual(profileAt(row.name, 'after'));
          }
        });
      },
    );
  });
});
