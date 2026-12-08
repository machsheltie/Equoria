/**
 * Equoria-8xxnf.13: live foals' markings come out identical before and after
 * the dark ordinary-white model. Two identical in-foal mares by identical
 * sires are foaled with the same seeded random sequences: one pair carries
 * ordinary-white blocks (so the foal's dark blocks are drawn), the other does
 * not (so none are drawn and the foal's block waits). Every live column of
 * the two foals is the same - markings, genotype, colour, shade, portrait,
 * sex, stats, traits - so the dark draws take nothing from any live roll.
 * The foal that got blocks has saved masks that read as exactly the markings
 * it was born with.
 *
 * The live marking engine itself is fingerprinted against the base commit in
 * liveMarkingsUnchangedByDarkWhite.test.mjs.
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
import { awaitsParentOrdinaryWhite, ordinaryWhiteLabelsOf } from '../services/appearanceMarkingRecord.mjs';
import { legRegions } from '../services/appearanceMarkingGeometry.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-owfoal-${tag}`;
const userIds = [];
const cleanup = createCleanupTracker();
let breed;
let sireData;
let damData;

/** A sire and an in-foal dam with the same data and tendency records; ordinary-white blocks optional. */
async function pregnantPair(label, withBlocks) {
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
  for (const [horse, seed] of [
    [sire, 'sire'],
    [dam, 'dam'],
  ]) {
    const record = buildBreedSeedTendencyRecord({
      breedMeans: breed.breedGeneticProfile.appearanceTendencyMeans,
      colorGenotype: horse.colorGenotype,
      markingBias: breed.breedGeneticProfile.markingBias,
      phenotype: horse.phenotype,
      rng: seededTendencyRandom(seed, 'ordinaryWhiteFoaling'),
    });
    const { ordinaryWhite: _block, development: _development, ...withoutBlocks } = record;
    await prisma.$executeRaw`
      UPDATE horses SET "appearanceTendencies" = ${JSON.stringify(withBlocks ? record : withoutBlocks)}::jsonb
      WHERE id = ${horse.id}
    `;
  }
  return { sire, dam };
}

/** Foal the dam with every random source seeded the same way. */
async function seededFoaling(damId) {
  const mathRandom = jest.spyOn(Math, 'random').mockImplementation(seededTendencyRandom('math', 'owFoaling'));
  try {
    const { foal } = await createFoalFromPregnancy({
      damId,
      options: {
        rng: seededTendencyRandom('rng', 'owFoaling'),
        traitRng: seededTendencyRandom('trait', 'owFoaling'),
        statRng: seededTendencyRandom('stat', 'owFoaling'),
      },
    });
    return prisma.horse.findUnique({ where: { id: foal.id } });
  } finally {
    mathRandom.mockRestore();
  }
}

/** Every column except identity, timestamps, parent ids and the hidden tendency record. */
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
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans || !breed.breedGeneticProfile.markingBias) {
    throw new Error('Morgan USA with tendency means and marking data is missing; seed breeds.');
  }
  const suffix = randomBytes(5).toString('hex');
  const owner = await prisma.user.create({
    data: {
      email: `owfoal-${suffix}@test.invalid`,
      username: `owfoal${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Foal',
      lastName: 'White',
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

describe('foaling with the dark ordinary-white model', () => {
  let drawn;
  let skipped;

  beforeAll(async () => {
    const withBlocks = await pregnantPair('blocks', true);
    const without = await pregnantPair('none', false);
    drawn = await seededFoaling(withBlocks.dam.id);
    skipped = await seededFoaling(without.dam.id);
  }, 60000);

  it('the dark draws change no live column: same markings, colour, shade, sex, stats and traits', () => {
    expect(liveColumns(drawn)).toEqual(liveColumns(skipped));
    expect(drawn.phenotype.faceMarking).toEqual(expect.any(String));
    expect(drawn.phenotype.legMarkings).toEqual(expect.any(Object));
  });

  it('a foal of parents with blocks inherits them; its saved masks read as the markings it was born with', () => {
    const record = readAppearanceTendencyRecord(drawn.appearanceTendencies).record;
    expect(record.ordinaryWhite.status).toBe('current');
    expect(record.ordinaryWhite.provenance.kind).toBe('inherited');
    const labels = ordinaryWhiteLabelsOf(record.development);
    expect(labels.face.legacyTerm).toBe(drawn.phenotype.faceMarking);
    for (const leg of legRegions) {
      expect(labels.legs[leg].legacyTerm).toBe(drawn.phenotype.legMarkings[leg]);
    }
  });

  it('a foal of parents without blocks is born with its block waiting', () => {
    const record = readAppearanceTendencyRecord(skipped.appearanceTendencies).record;
    expect(awaitsParentOrdinaryWhite(record.ordinaryWhite)).toBe(true);
    expect(Object.hasOwn(record, 'development')).toBe(false);
  });
});
