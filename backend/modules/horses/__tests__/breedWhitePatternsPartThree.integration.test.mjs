/**
 * White pattern genes, part three, in the real database (Equoria-bbxnj; old and new contract in
 * breedWhitePatternsContract.mjs). The data-only migration turns the older rows of six breeds into the seed files. It touches
 * no other gene, no other breed and no horse. When a breed did not get its genes it stops the deploy, names the breed and the
 * fault, and writes nothing. A new database, which holds only the breeds that migrations insert, passes; as soon as it holds
 * any other breed, all six must be there.
 *
 * Q-DESK-1301 A (2026-12-30; it authorises changing this test) took one gene of one breed back. Old contract: after part three
 * the six rows equal the seed files. New contract: part three still ends at the values it was ruled to write; five rows equal
 * their files, and the Arabian row differs in frame alone, which the migration of whitePatternTakenBack.integration.test.mjs
 * takes out.
 * Real database (equoria_test or its private lane), the real migration files, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { buildDisallowedMap, isDisallowedCombination } from '../services/allelePairRules.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { loadBreedSourceRows, syncBreedGeneticProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { breedsAddedBefore } from './breedMigrationCorrections.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { whitePatternPartThree, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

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
const faults = [
  ['no profile', () => undefined, 'the profile is missing'],
  ['a null profile', () => null, 'the profile is null, not an object'],
  ['a list for a profile', () => [], 'the profile is array, not an object'],
  ['an empty profile', () => ({}), 'alleleWeights is missing, allowedAlleles is missing'],
  [
    'no allowed pairs',
    ({ allowedAlleles: _gone, ...rest }) => rest,
    'alleleWeights does not hold the ruled values, allowedAlleles is missing',
  ],
  [
    'null weights',
    profile => ({ ...profile, alleleWeights: null }),
    'alleleWeights is null, not an object, allowedAlleles does not hold the ruled values',
  ],
  [
    'a list for weights',
    profile => ({ ...profile, alleleWeights: [] }),
    'alleleWeights is array, not an object, allowedAlleles does not hold the ruled values',
  ],
];

const bothUnfilled = 'alleleWeights does not hold the ruled values, allowedAlleles does not hold the ruled values';
const lostWeights = 'a gene in allowedAlleles has no weights in alleleWeights';
const forbidden = 'disallowedCombinations forbids a pair that the ruled weights give';
const without = (section, gene) => Object.fromEntries(Object.entries(section).filter(([key]) => key !== gene));
const withWeights = (profile, value) => ({
  ...profile,
  alleleWeights: { ...profile.alleleWeights, E_Extension: value },
});
const forbid = (profile, disallowedCombinations) => ({ ...profile, disallowedCombinations });
/** A place where part three gives this breed a gene: the pair without it, and the new pair with its halves turned round. */
const ruledPlace = name => {
  const [locus, { after }] = Object.entries(whitePatternPartThree[name]).at(-1);
  return { locus, plain: after.pairs[0], turned: after.pairs.at(-1).split('/').reverse().join('/') };
};
// Damage in a row whose sections are all objects (Codex bbxnj-r1): a deploy can see it without the seed file.
const damagedSections = [
  ['empty weights', profile => ({ ...profile, alleleWeights: {} }), bothUnfilled],
  ['empty allowed pairs', profile => ({ ...profile, allowedAlleles: {} }), bothUnfilled],
  ['two empty sections', profile => ({ ...profile, allowedAlleles: {}, alleleWeights: {} }), bothUnfilled],
  [
    'another gene without weights',
    profile => ({ ...profile, alleleWeights: without(profile.alleleWeights, 'E_Extension') }),
    lostWeights,
  ],
  ['another gene with empty weights', profile => withWeights(profile, {}), lostWeights],
  ['another gene with null for weights', profile => withWeights(profile, null), lostWeights],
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

  it('turns every older row into its seed, but for the gene taken back; a second run writes no row', async () => {
    expect(await migrate(rowsAt('before'))).toEqual(passed(rowsAt('after')));
    const seedRows = new Map([...seeds].map(([name, { profile }]) => [name, profile]));
    expect(rowsAt('seed')).toEqual(seedRows);
    // The one difference, written out.
    const arabian = copyOf(seedRows.get('Arabian'));
    arabian.allowedAlleles.O_FrameOvero = ['n/n', 'O/n'];
    arabian.alleleWeights.O_FrameOvero = { 'n/n': 0.995, 'O/n': 0.005 };
    expect(rowsAt('after')).toEqual(seedRows.set('Arabian', arabian));
  });

  it('writes only these genes and keeps everything else a row holds', async () => {
    const custom = {
      customSetting: true,
      allowedAlleles: { W_DominantWhite: ['w/w', 'W13/w'], xOther: ['x/x'] },
      alleleWeights: { W_DominantWhite: { 'w/w': 0.4, 'W13/w': 0.6 }, xOther: { 'x/x': 1 } },
    };
    const before = new Map([...breedNames, 'otherBreed'].map(name => [name, custom]));
    const after = new Map([...before].map(([name]) => [name, custom]));
    breedNames.forEach(name => after.set(name, profileAt(name, 'after', custom)));
    expect(await migrate(before)).toEqual(passed(after));
  });

  it('follows the check before it: a seeded row that check sets back gets its genes again', async () => {
    // The check needs its 25 breeds. Only the Thoroughbred holds a gene there that part three changes.
    const all = await prisma.breed.findMany({ select: { name: true, breedGeneticProfile: true } });
    const seeded = new Map(all.map(({ name, breedGeneticProfile }) => [name, breedGeneticProfile]));
    const after = new Map([...seeded, ['Arabian', profileAt('Arabian', 'after')]]);
    expect(await migrate(seeded, [earlierCheck])).toEqual(passed(after));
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

  describe.each(breedNames)('%s', name => {
    it.each(damagedSections)(
      'stops on %s, names only this breed, and writes nothing',
      async (_label, damage, fault) => {
        const before = rowsAt('before');
        before.set(name, damage(before.get(name), ruledPlace(name)));
        const { message, after } = await migrate(before);
        expect(message).toContain(`seed files. ${name}: ${fault}. To repair`);
        expect(after).toEqual(before);
      },
    );

    it.each(faults)('stops on %s, names only this breed, and writes nothing', async (_label, broken, fault) => {
      // The other five are rows the migration can put right: they must go back too.
      const before = rowsAt('before');
      before.set(name, broken(before.get(name)));
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: ${fault}. To repair`);
      expect(message).toContain('syncBreedGeneticProfiles.mjs --apply --insert-missing');
      expect(message).toContain(`--rolled-back ${partThree};`);
      expect(after).toEqual(new Map([...before].map(([key, profile]) => [key, profile ?? null])));
    });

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
