/**
 * Equoria-8xxnf.49: foalCoat reads a foal's two parents from the database and gives the
 * coat `foalBirthAppearance` makes of them. Real rows, real queries, no mocks; the failed
 * reads are real too (PostgreSQL refuses every statement of a transaction that has failed).
 *
 * Every row is owned by this file and removed afterwards.
 */

import { describe, it, expect, jest, beforeAll, beforeEach, afterAll } from '@jest/globals';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import logger from '../../../utils/logger.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { foalCoat } from '../services/foalCoat.mjs';
import { founderPair, profiles } from './birthAppearanceTestUtils.mjs';

const breedName = 'American Paint Horse';
const stamp = `foalCoat_${Date.now()}`;
const ownedIds = [];
let breedId;

const coatColumns = ({ colorGenotype, phenotype, appearanceGenome, appearanceTendencies }) => ({
  colorGenotype,
  phenotype,
  appearanceGenome,
  appearanceTendencies,
});

/** Saves a horse with this coat on `client`; returns the row as a parent is read. */
async function savedParent(label, row, changes = {}, client = prisma) {
  const saved = await client.horse.create({
    data: await testHorseData(prisma, {
      ...coatColumns(row),
      name: `${stamp}_${label}`,
      sex: row.sex,
      breedId,
      age: 4,
      dateOfBirth: gameCalendarDate(new Date(), 0),
      ...changes,
    }),
  });
  ownedIds.push(saved.id);
  return { id: saved.id, sex: saved.sex, breedId: saved.breedId, ...coatColumns(saved) };
}

/** A pair of parents; the dam is stored first when `damFirst` is true. */
async function savedPair(label, seed, { damFirst = false } = {}) {
  const pair = founderPair(breedName, seed);
  const saved = {};
  for (const role of damFirst ? ['dam', 'sire'] : ['sire', 'dam']) {
    saved[role] = await savedParent(`${label}_${role}`, pair[role]);
  }
  return saved;
}

const unrelated = { sireInbreeding: 0, damInbreeding: 0 };

/** What both functions are given, with the same random numbers for both. */
const foalOf = seed => ({
  breedId,
  breedName,
  breedGeneticProfile: profiles.get(breedName),
  sex: seed % 2 === 0 ? 'Filly' : 'Colt',
  rng: seededRng(seed),
  hiddenRng: seededRng(seed + 0x10000),
});
const coatFor = ({ sire, dam }, seed, client = prisma) =>
  foalCoat(client, { sireId: sire.id, damId: dam.id, ...foalOf(seed) });
const expectedCoat = ({ sire, dam }, seed, relatedness = unrelated) =>
  foalBirthAppearance({ sire, dam, relatedness, ...foalOf(seed) });

let warnings;
const fallbackWarnings = () =>
  warnings.mock.calls.filter(([message]) => String(message).includes('fell back to old inheritance'));

beforeAll(async () => {
  ({ id: breedId } = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } }));
});

beforeEach(() => {
  warnings = jest.spyOn(logger, 'warn');
});

afterAll(async () => {
  // Newest first: a foal before its parents.
  for (const id of ownedIds.reverse()) {
    await prisma.horse.deleteMany({ where: { id } });
  }
  expect(await prisma.horse.count({ where: { name: { startsWith: stamp } } })).toBe(0);
});

describe('the coat of a foal, from its parents’ stored rows', () => {
  it.each([
    ['the sire stored first', false, 0x700],
    ['the dam stored first', true, 0x710],
  ])('%s: each parent keeps its own part', async (_order, damFirst, seed) => {
    const pair = await savedPair(`order${seed}`, seed, { damFirst });
    expect(pair.dam.id < pair.sire.id).toBe(damFirst);
    for (let foal = seed; foal < seed + 6; foal++) {
      const coat = await coatFor(pair, foal);
      expect(coat.source).toBe('new');
      expect(coat).toEqual(expectedCoat(pair, foal));
    }
    expect(fallbackWarnings()).toEqual([]);
    // Swapped parents would not pass for the right ones.
    expect(expectedCoat({ sire: pair.dam, dam: pair.sire }, seed).source).toBe('fallback');
  });

  it.each(['sire', 'dam'])('an inbred %s is measured from the family line', async role => {
    const seed = role === 'sire' ? 0x720 : 0x730;
    const grandparents = await savedPair(`${role}_grand`, seed);
    const sibling = founderPair(breedName, seed + 2);
    const family = { sireId: grandparents.sire.id, damId: grandparents.dam.id };
    const brother = await savedParent(`${role}_brother`, sibling.sire, family);
    const sister = await savedParent(`${role}_sister`, sibling.dam, family);
    const pair = founderPair(breedName, seed + 4);
    for (const parent of ['sire', 'dam']) {
      const parents = parent === role ? { sireId: brother.id, damId: sister.id } : {};
      pair[parent] = await savedParent(`${role}_${parent}`, pair[parent], parents);
    }
    const coat = await coatFor(pair, seed);
    // Full siblings' foal: one quarter.
    expect(coat).toEqual(expectedCoat(pair, seed, { ...unrelated, [`${role}Inbreeding`]: 0.25 }));
    expect(coat).not.toEqual(expectedCoat(pair, seed));
  });

  it('reads on the client it is given: parents of an open transaction are found', async () => {
    const seed = 0x740;
    const rolledBack = 'the test rolls this back';
    let pair;
    let coat;
    await expect(
      prisma.$transaction(async tx => {
        const founders = founderPair(breedName, seed);
        pair = {
          sire: await savedParent('openSire', founders.sire, {}, tx),
          dam: await savedParent('openDam', founders.dam, {}, tx),
        };
        coat = await coatFor(pair, seed, tx);
        throw new Error(rolledBack);
      }),
    ).rejects.toThrow(rolledBack);
    expect(coat.source).toBe('new');
    expect(coat).toEqual(expectedCoat(pair, seed));
  });

  it('changes neither parent', async () => {
    const pair = await savedPair('unchanged', 0x750);
    const rows = () =>
      prisma.horse.findMany({ where: { id: { in: [pair.sire.id, pair.dam.id] } }, orderBy: { id: 'asc' } });
    const before = await rows();
    await coatFor(pair, 0x750);
    expect(await rows()).toEqual(before);
  });
});

describe('a parent that is read but cannot be used', () => {
  it.each([
    ['no hidden values', { appearanceTendencies: Prisma.DbNull }],
    ['no old genes', { colorGenotype: Prisma.DbNull }],
  ])('%s: today’s coat, complete, and one warning', async (label, change) => {
    const { sire, dam } = founderPair(breedName, 0x760);
    const pair = {
      sire: await savedParent(`${label}_sire`, sire),
      dam: await savedParent(`${label}_dam`, dam, change),
    };
    const coat = await coatFor(pair, 0x760);
    expect(coat).toMatchObject({ source: 'fallback', fallbackReason: expect.any(String) });
    for (const field of Object.values(coatColumns(coat))) {
      expect(field).toEqual(expect.any(Object));
    }
    expect(fallbackWarnings()).toHaveLength(1);
  });
});

describe('a read that fails', () => {
  /** The real client, but its read number `failsAt` runs where PostgreSQL refuses it; the others work. */
  function clientWithFailedRead(failsAt) {
    let reads = 0;
    return prisma.$extends({
      query: {
        horse: {
          findMany({ args, query }) {
            reads += 1;
            if (reads !== failsAt) {
              return query(args);
            }
            return prisma.$transaction(async tx => {
              await expect(tx.$queryRaw`SELECT 1 / 0`).rejects.toMatchObject({
                message: expect.stringContaining('division by zero'),
              });
              return tx.horse.findMany(args);
            });
          },
        },
      },
    });
  }

  it.each([
    ['the parents', 1],
    ['the family line', 2],
  ])('%s: it throws, no coat is made, and the next try gives one', async (what, failsAt) => {
    const seed = 0x770 + failsAt * 2;
    const pair = await savedPair(`failed${failsAt}`, seed);
    await expect(coatFor(pair, seed, clientWithFailedRead(failsAt))).rejects.toMatchObject({
      message: expect.stringContaining('current transaction is aborted'),
    });
    expect(fallbackWarnings()).toEqual([]);
    expect(await coatFor(pair, seed)).toEqual(expectedCoat(pair, seed));
  });

  it('reads both parents in one query', async () => {
    const seed = 0x780;
    const pair = await savedPair('oneQuery', seed);
    const coatReads = [];
    const client = prisma.$extends({
      query: {
        horse: {
          findMany({ args, query }) {
            if (args.select?.colorGenotype) {
              coatReads.push([...args.where.id.in].sort((a, b) => a - b));
            }
            return query(args);
          },
        },
      },
    });
    await coatFor(pair, seed, client);
    expect(coatReads).toEqual([[pair.sire.id, pair.dam.id]]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
