/**
 * White pattern genes, part two, in the real database (Equoria-5faem; old and new contract in
 * breedWhitePatternsContract.mjs). The data-only migration turns the older rows into the seed files. On a loaded database it
 * stops the deploy when a breed did not get its genes, names the breed and the fault, and writes nothing; on an empty one it
 * passes. It touches no other gene, no other breed and no horse.
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; authorises this change). Old contract: both rows end
 * at their seed files. New contract: a later migration sells the Freiberger with two copies of W20, so this one leaves it at the
 * `after` of part two; the Icelandic horse still ends at its seed.
 * Real database (equoria_test or its private lane), the real migration file, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { whitePatternPartTwo, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

const locus = 'W_DominantWhite';
const breedNames = Object.keys(whitePatternPartTwo);
const baseLoadBreed = 'Thoroughbred';
const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261228160000_breed_white_patterns_part_two/migration.sql',
    import.meta.url,
  ),
);
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const copyOf = value => JSON.parse(JSON.stringify(value));
const seeds = new Map(breedNames.map(name => [name, readBreed(name)]));

/** The breed's profile with this gene as before part two, as part two leaves it ('after'), or as in the seed today. */
const profileAt = (name, moment, base = seeds.get(name).profile) => {
  const profile = copyOf(base);
  const { pairs, weights } =
    moment === 'seed' ? whitePatternSeedState(name, locus) : whitePatternPartTwo[name][locus][moment];
  profile.allowedAlleles[locus] = copyOf(pairs);
  profile.alleleWeights[locus] = copyOf(weights);
  return profile;
};
const rowsAt = moment => new Map(breedNames.map(name => [name, profileAt(name, moment)]));

class RollBack extends Error {}

const readRows = async tx => {
  const rows = await tx.$queryRaw`SELECT "name", "breedGeneticProfile" AS "profile" FROM "breeds"`;
  return new Map(rows.map(({ name, profile }) => [name, profile]));
};
/** Where each row version sits: a row that is written again, even with the same values, moves. */
const rowVersions = tx => tx.$queryRaw`SELECT "name", "ctid"::text AS "at" FROM "breeds" ORDER BY "name"`;

/**
 * Runs the migration on a temporary breeds table holding `rows`; returns its error message, if any, and the rows after it.
 * `followUp`, if given, works on the same table afterwards.
 */
const migrate = (rows, followUp = null) =>
  prisma.$transaction(
    async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" (
        "name" text UNIQUE, "breedGeneticProfile" jsonb, "id" int GENERATED ALWAYS AS IDENTITY
      ) ON COMMIT DROP`;
      for (const [name, profile] of rows) {
        const text = profile === undefined ? null : JSON.stringify(profile);
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${text}::jsonb)`;
      }
      await tx.$executeRaw`SAVEPOINT "beforeMigration"`;
      let message = null;
      let secondRunWrote = null;
      try {
        await tx.$executeRawUnsafe(migrationSql);
        const first = await rowVersions(tx);
        await tx.$executeRawUnsafe(migrationSql);
        secondRunWrote = JSON.stringify(await rowVersions(tx)) !== JSON.stringify(first);
      } catch (error) {
        message = error.message;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeMigration"`;
      }
      const result = { message, secondRunWrote, after: await readRows(tx) };
      await followUp?.(tx, result);
      return result;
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
    'alleleWeights does not hold the ruled W_DominantWhite values, allowedAlleles is missing',
  ],
  [
    'null weights',
    profile => ({ ...profile, alleleWeights: null }),
    'alleleWeights is null, not an object, allowedAlleles does not hold the ruled W_DominantWhite values',
  ],
  [
    'a list for weights',
    profile => ({ ...profile, alleleWeights: [] }),
    'alleleWeights is array, not an object, allowedAlleles does not hold the ruled W_DominantWhite values',
  ],
];

describe('the white pattern genes, part two, in the real database (Equoria-5faem)', () => {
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

  it('gives the older rows their gene, twice over, and changes no horse and no other breed', async () => {
    const [breed] = rows.values();
    const colorGenotype = { ...generateGenotype(breed.breedGeneticProfile, seededRng(20281620)), [locus]: 'W20/w' };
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
            name: '5faem carrier',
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
            await tx.$executeRawUnsafe(migrationSql);
            for (const row of rows.values()) {
              const stored = await tx.breed.findUnique({ where: { id: row.id } });
              expect(stored.breedGeneticProfile).toEqual(profileAt(row.name, 'after'));
              expect(stored.defaultTrait).toBe(row.defaultTrait);
            }
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(horseBefore.colorGenotype[locus]).toBe('W20/w');
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('gives every older row its gene, which is the seed of the Icelandic horse; a second run writes no row', async () => {
    expect(await migrate(rowsAt('before'))).toEqual(passed(rowsAt('after')));
    expect(rowsAt('seed')).toEqual(new Map([...seeds].map(([name, { profile }]) => [name, profile])));
    expect(rowsAt('after').get('Icelandic horse')).toEqual(seeds.get('Icelandic horse').profile);
  });

  it('writes only this gene and keeps everything else a row holds', async () => {
    const custom = {
      customSetting: true,
      allowedAlleles: { [locus]: ['w/w'], xOther: ['x/x'] },
      alleleWeights: { [locus]: { 'w/w': 1 }, xOther: { 'x/x': 1 } },
    };
    const before = new Map([...breedNames, baseLoadBreed, 'otherBreed'].map(name => [name, custom]));
    const after = new Map([...before].map(([name]) => [name, custom]));
    breedNames.forEach(name => after.set(name, profileAt(name, 'after', custom)));
    expect(await migrate(before)).toEqual(passed(after));
  });

  it('passes on an empty table, and on one that holds only breeds the migrations themselves add', async () => {
    expect(await migrate(new Map())).toEqual(passed(new Map()));
    const onlyAdded = new Map([['Guoxia', { allowedAlleles: {}, alleleWeights: {} }]]);
    expect(await migrate(onlyAdded)).toEqual(passed(onlyAdded));
  });

  describe.each(breedNames)('%s', name => {
    it.each(faults)('stops on %s, names the breed and the fault, and writes nothing', async (_label, broken, fault) => {
      const before = rowsAt('before');
      before.set(name, broken(before.get(name)));
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: ${fault}. To repair`);
      // The other breed is healthy: it is not named, and its row goes back with the rest.
      for (const other of breedNames.filter(candidate => candidate !== name)) {
        expect(message).not.toContain(`${other}:`);
      }
      expect(message).toContain('syncBreedGeneticProfiles.mjs --apply --insert-missing');
      expect(message).toContain('20261228160000_breed_white_patterns_part_two');
      expect(after).toEqual(new Map([...before].map(([key, profile]) => [key, profile ?? null])));
    });

    it('stops when its row is absent although the breeds were loaded', async () => {
      const before = rowsAt('before');
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`${name}: no breed has this name`);
      expect(after).toEqual(before);
    });
  });

  // Codex 5faem-r1: the seed command never adds a second breed of nearly the same name, so its steps alone cannot end this stop.
  it.each([
    ['Icelandic horse', 'Icelandic Horse'],
    ['Icelandic horse', 'Icelandic\u00a0horse'],
    ['Icelandic horse', '\u2003Icelandic horse'],
    ['Icelandic horse', 'Icelandic\u200e horse'],
    ['Freiberger', 'FREIBERGER'],
    ['Freiberger', 'Freiberger\u2003'],
  ])('stops when %s is stored as "%s"; the printed rename ends the stop and keeps the id', async (name, stored) => {
    const before = rowsAt('before');
    before.set(stored, before.get(name));
    before.delete(name);
    before.set(baseLoadBreed, {});
    await migrate(before, async (tx, { message, after }) => {
      const [{ id }] = await tx.$queryRaw`SELECT "id" FROM "breeds" WHERE "name" = ${stored}`;
      const rename = `UPDATE "breeds" SET "name" = '${name}' WHERE "id" = ${id};`;
      expect(message).toContain(
        `seed files. ${name}: no breed has this name, but row ${id} is named '${stored}'. To repair: first rename`,
      );
      expect(message.match(/UPDATE "breeds" SET "name" = .*? WHERE "id" = \d+;/g)).toEqual([rename]);
      expect(after).toEqual(before);
      await tx.$executeRawUnsafe(rename);
      await tx.$executeRawUnsafe(migrationSql);
      const [renamed] = await tx.$queryRaw`SELECT "id", "breedGeneticProfile" AS "profile"
        FROM "breeds" WHERE "name" = ${name}`;
      expect(renamed).toEqual({ id, profile: profileAt(name, 'after') });
    });
    expect.assertions(4);
  });

  it('prints no rename for a breed that is only absent', async () => {
    const before = rowsAt('before').set(baseLoadBreed, {});
    before.delete('Icelandic horse');
    const { message } = await migrate(before);
    expect(message).toContain('Icelandic horse: no breed has this name. To repair: (1)');
  });

  it('names every absent breed of a loaded table at once', async () => {
    const { message } = await migrate(new Map([[baseLoadBreed, {}]]));
    for (const name of breedNames) {
      expect(message).toContain(`${name}: no breed has this name`);
    }
    expect(message).not.toContain(`${baseLoadBreed}:`);
  });
});
