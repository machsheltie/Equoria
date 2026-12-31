/**
 * Equoria-8xxnf.16 (owner ruling Q-DESK-643 A; master spec §§6.1, 7.4):
 * createHorse writes each horse's hidden hair block in its own insert, inside
 * the tendency record: a founder draws it around its breed's priors, a foal
 * from its parents' hair breeding values only. Real equoria test database, no
 * mocks; the tendency draws use a seeded or constant source so every expected
 * value is exact.
 *
 * Equoria-8xxnf.16.1: a breed with a sourced hair value now starts its
 * founders there; the Kladruber above has none and keeps the default.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import {
  buildFoundationHairBlock,
  buildInheritedHairBlock,
  hairTraits,
  seededHairRandom,
} from '../services/appearanceHairModel.mjs';

const tag = randomBytes(4).toString('hex');
const horseIds = [];
const userIds = [];
const cleanup = createCleanupTracker();
const half = () => 0.5;
let breed;
let owner;

const hairOf = async id => {
  const { appearanceTendencies } = await prisma.horse.findUnique({
    where: { id },
    select: { appearanceTendencies: true },
  });
  const read = readAppearanceTendencyRecord(appearanceTendencies);
  expect(read.state).toBe('current');
  return read.record.hair;
};

async function newHorse(data, tendencyRng) {
  const horse = await createHorse(
    { breedId: breed.id, age: 4, dateOfBirth: birthDateForAge(4), userId: owner.id, ...data },
    prisma,
    { tendencyRng },
  );
  horseIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Kladruber' } });
  if (!breed) {
    throw new Error('Seeded breed "Kladruber" is missing; run npm run seed:breeds.');
  }
  owner = await prisma.user.create({
    data: {
      email: `hair16-${tag}@test.invalid`,
      username: `hair16${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Hair',
      lastName: 'Birth',
      emailVerified: true,
      money: 1000,
    },
  });
  userIds.push(owner.id);
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('hair is set once at birth (Equoria-8xxnf.16)', () => {
  let sire;
  let dam;

  it('a founder gets a current breed-seeded hair block on the population default (no sourced prior)', async () => {
    const founder = await newHorse({ name: `HairFounder${tag}`, sex: 'Mare' }, half);
    const hair = await hairOf(founder.id);
    expect(hair).toEqual(buildFoundationHairBlock({ rng: half }));
    expect(hair.provenance.kind).toBe('breedSeed');
    expect(new Set(Object.values(hair.provenance.axes))).toEqual(new Set(['populationDefault']));
    expect(hair.development).toEqual({
      seed: '8000000080000000',
      whorls: [{ site: 'forehead', vertical: 0, lateral: 0, direction: 'counterclockwise' }],
    });
  });

  it('a founder of a breed with a sourced value draws around it on that trait only (Equoria-8xxnf.16.1)', async () => {
    const clydesdale = await prisma.breed.findUnique({ where: { name: 'Clydesdale' }, select: { id: true } });
    const founder = await newHorse({ name: `HairClyde${tag}`, sex: 'Mare', breedId: clydesdale.id }, half);
    const hair = await hairOf(founder.id);
    // Typed here, not read from the seed: heavy feather, and nothing else sourced.
    const feathering = { value: 900, status: 'gameplayEstimate', source: 'Clydesdale Horse Society' };
    expect(hair).toEqual(buildFoundationHairBlock({ rng: half, hairPriorScores: { feathering } }));
    expect(hair.provenance.axes).toEqual({
      ...Object.fromEntries(hairTraits.map(trait => [trait, 'populationDefault'])),
      feathering: 'breedEvidence',
    });
    expect(hair.breedingValues.feathering).toBeGreaterThan(0);
    expect(hair.breedingValues.maneLength).toBe(0);
  });

  it('a foal’s hair comes from its parents’ hair breeding values, in its own insert', async () => {
    sire = await newHorse({ name: `HairSire${tag}`, sex: 'Stallion' }, seededHairRandom(1, 'testSire'));
    dam = await newHorse({ name: `HairDam${tag}`, sex: 'Mare' }, seededHairRandom(2, 'testDam'));
    const sireHair = await hairOf(sire.id);
    const damHair = await hairOf(dam.id);
    const foal = await newHorse(
      { name: `HairFoal${tag}`, sex: 'Filly', age: 0, dateOfBirth: birthDateForAge(0), sireId: sire.id, damId: dam.id },
      half,
    );
    const hair = await hairOf(foal.id);
    // A constant 0.5 source draws zero Mendelian sampling and zero residual:
    // the foal sits exactly on its parents' average breeding value.
    expect(hair).toEqual(buildInheritedHairBlock({ sireHair, damHair, rng: half }));
    for (const trait of hairTraits) {
      expect(hair.breedingValues[trait]).toBe(
        Math.round(((sireHair.breedingValues[trait] + damHair.breedingValues[trait]) / 2) * 10000) / 10000,
      );
    }
    expect(hair.provenance.kind).toBe('inherited');
  });

  it('the parents’ hair is unchanged by breeding: nothing rewrites a stored block', async () => {
    const before = [await hairOf(sire.id), await hairOf(dam.id)];
    await newHorse(
      {
        name: `HairFoalTwo${tag}`,
        sex: 'Colt',
        age: 0,
        dateOfBirth: birthDateForAge(0),
        sireId: sire.id,
        damId: dam.id,
      },
      seededHairRandom(3, 'testFoal'),
    );
    expect([await hairOf(sire.id), await hairOf(dam.id)]).toEqual(before);
  });

  // Equoria-6f3re: parents bred to the limit of a saved value (8). The foal is saved through the
  // real insert, and both its hidden blocks must read back; so must those of its own foal.
  it('a foal of parents at the limit is saved with hair and pigment that can be read, and so is its foal', async () => {
    const tendenciesOf = async id =>
      (await prisma.horse.findUnique({ where: { id }, select: { appearanceTendencies: true } })).appearanceTendencies;
    const blockStatesOf = async id => {
      const { record } = readAppearanceTendencyRecord(await tendenciesOf(id));
      return { hair: record.hair?.status, pigment: record.pigment?.status };
    };
    const limitSire = await newHorse({ name: `LimitSire${tag}`, sex: 'Stallion' }, half);
    const limitDam = await newHorse({ name: `LimitDam${tag}`, sex: 'Mare' }, half);
    const mate = await newHorse({ name: `LimitMate${tag}`, sex: 'Mare' }, half);
    for (const { id } of [limitSire, limitDam]) {
      const appearanceTendencies = await tendenciesOf(id);
      for (const block of [appearanceTendencies.hair, appearanceTendencies.pigment]) {
        block.breedingValues = Object.fromEntries(Object.keys(block.breedingValues).map(trait => [trait, 8]));
      }
      await prisma.horse.update({ where: { id }, data: { appearanceTendencies } });
      expect(await blockStatesOf(id)).toEqual({ hair: 'current', pigment: 'current' });
    }
    const foal = await newHorse(
      { name: `LimitFoal${tag}`, sex: 'Stallion', sireId: limitSire.id, damId: limitDam.id },
      seededHairRandom(4, 'testLimitFoal'),
    );
    expect(await blockStatesOf(foal.id)).toEqual({ hair: 'current', pigment: 'current' });
    const grandfoal = await newHorse(
      { name: `LimitGrandfoal${tag}`, sex: 'Filly', sireId: foal.id, damId: mate.id },
      seededHairRandom(5, 'testLimitFoal'),
    );
    expect(await blockStatesOf(grandfoal.id)).toEqual({ hair: 'current', pigment: 'current' });
  });
});
// throwaway: run by name for Equoria-lvdh1
