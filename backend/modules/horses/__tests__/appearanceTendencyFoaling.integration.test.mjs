/**
 * Genetics slice 4 (owner rulings q417, q418, q439): foaling writes the foal's
 * hidden appearance tendencies in the same insert and transaction as the foal,
 * inherited from its parents; a parent with no record gives a quarantined foal
 * record and the foal is still born. Adding the tendency draws changes nothing
 * else: with the same random sequences, a foal of parents WITH records (draws
 * made) and a foal of identical parents WITHOUT records (no draws) are the same
 * horse in every live column - sex, genotype, phenotype and markings, shade,
 * portrait, temperament, stats, conformation, gaits, discipline, traits, name.
 *
 * Real database, real foaling service. Math.random is replaced by a seeded
 * sequence only so the two births can be compared roll for roll. Fixtures are
 * test-owned and removed by id, fail-loud.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { buildBreedSeedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// This file plants a mare in foal for 8 days with a sire: a due mare. Suites that
// hold the game-wide lock exclusive run the foaling job over every due mare in
// the database, and time-back suites move Horse.inFoalSinceDate on every
// player's rows (modules/staff/services/timeBackRules.mjs); either would foal or
// un-due this file's mare mid-test. It takes the game-wide suite lock in shared
// mode first and releases it last. It changes nothing game-wide, so other shared
// holders run alongside it (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-s4foal-${tag}`;
const userIds = [];
const cleanup = createCleanupTracker();
let owner;
let breed;
let sireData;
let damData;

/** A sire and an in-foal dam with the same data every time; tendency records optional. */
async function pregnantPair(label, withRecords) {
  const sire = await prisma.horse.create({ data: { ...sireData, name: `${prefix}-Sire-${label}` } });
  const dam = await prisma.horse.create({
    data: {
      ...damData,
      name: `${prefix}-Dam-${label}`,
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pendingFoalName: `${prefix}-Foal`,
    },
  });
  if (withRecords) {
    const means = breed.breedGeneticProfile.appearanceTendencyMeans;
    for (const [horse, seed] of [
      [sire, 'sire'],
      [dam, 'dam'],
    ]) {
      const record = buildBreedSeedTendencyRecord({
        breedMeans: means,
        colorGenotype: horse.colorGenotype,
        rng: seededTendencyRandom(seed, label),
      });
      await prisma.$executeRaw`
        UPDATE horses SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb WHERE id = ${horse.id}
      `;
    }
  }
  return { sire, dam };
}

/** Foal the dam with every random source seeded the same way. */
async function seededFoaling(damId) {
  const mathRandom = jest.spyOn(Math, 'random').mockImplementation(seededTendencyRandom('math', 'foaling'));
  try {
    const { foal } = await createFoalFromPregnancy({
      damId,
      options: {
        rng: seededTendencyRandom('rng', 'foaling'),
        traitRng: seededTendencyRandom('trait', 'foaling'),
        statRng: seededTendencyRandom('stat', 'foaling'),
      },
    });
    return prisma.horse.findUnique({ where: { id: foal.id } });
  } finally {
    mathRandom.mockRestore();
  }
}

/** Every column except identity, timestamps, parent ids and the tendency record. */
function liveColumns(row) {
  const {
    id: _id,
    createdAt: _created,
    updatedAt: _updated,
    sireId: _sire,
    damId: _dam,
    appearanceTendencies: _tendencies,
    ...live
  } = row;
  return live;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans) {
    throw new Error('Morgan USA with appearanceTendencyMeans is missing; seed breeds and apply migrations.');
  }
  const suffix = randomBytes(5).toString('hex');
  owner = await prisma.user.create({
    data: {
      email: `s4foal-${suffix}@test.invalid`,
      username: `s4foal${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Foal',
      lastName: 'Tendency',
      emailVerified: true,
    },
  });
  userIds.push(owner.id);
  const base = {
    dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
    age: 5,
    breedId: breed.id,
    userId: owner.id,
    healthStatus: 'Good',
  };
  sireData = await testHorseData(prisma, { ...base, ...fixtureColor(), name: 'sire', sex: 'Stallion' });
  damData = await testHorseData(prisma, { ...base, ...fixtureColor(), name: 'dam', sex: 'Mare' });
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds }, age: 0 } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('foaling writes the foal’s tendencies (genetics slice 4)', () => {
  let recorded;
  let unrecorded;

  beforeAll(async () => {
    const withRecords = await pregnantPair('records', true);
    const without = await pregnantPair('none', false);
    recorded = { ...withRecords, foal: await seededFoaling(withRecords.dam.id) };
    unrecorded = { ...without, foal: await seededFoaling(without.dam.id) };
  }, 60000);

  it('a foal of parents with records inherits, in its own insert', () => {
    const read = readAppearanceTendencyRecord(recorded.foal.appearanceTendencies);
    expect(read.state).toBe('current');
    expect(read.record.provenance).toEqual({ kind: 'inherited' });
    expect(recorded.foal.damId).toBe(recorded.dam.id);
  });

  it('a foal of parents without records is born with a quarantined record, never a breed guess', () => {
    const read = readAppearanceTendencyRecord(unrecorded.foal.appearanceTendencies);
    expect(read.state).toBe('quarantined');
    expect(read.record.problems).toEqual([
      { code: 'parentNotCurrent', parent: 'sire', state: 'missing' },
      { code: 'parentNotCurrent', parent: 'dam', state: 'missing' },
    ]);
  });

  it('the draws change nothing else: both foals are the same horse in every live column', () => {
    expect(liveColumns(recorded.foal)).toEqual(liveColumns(unrecorded.foal));
    expect(recorded.foal.sex).toEqual(expect.any(String));
    expect(recorded.foal.colorGenotype).toEqual(expect.any(Object));
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
