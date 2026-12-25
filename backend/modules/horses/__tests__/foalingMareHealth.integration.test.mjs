/**
 * Foaling reads the mare's health and hunger (owner ruling 2026-10-23,
 * Equoria-w4ivy). Real DB, real foaling service, no mocks.
 *
 *   - A foal is born with its mare's health and hunger state at foaling.
 *   - A Fair mare raises the foal's negative-trait chance by 25%, a Bad mare by
 *     50%; the multiplier acts on the chance as it already stands, and no other
 *     odds (the positive-trait chance) move.
 *
 * runFoalingJob foals every due mare in the database, so this suite runs alone.
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createFoalFromPregnancy, runFoalingJob } from '../services/foalingService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getFeedHealth, horseHealthGrade } from '../../../utils/horseHealth.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const fixturePrefix = 'TestFixture-w4ivy';
const tag = randomBytes(4).toString('hex');

let testUser;
let breedId;
let sire;
const cleanup = createCleanupTracker();

async function pregnantMare(label, care) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-Dam-${label}-${tag}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId,
      userId: testUser.id,
      healthStatus: 'Excellent',
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
      ...care,
    }),
  });
}

const foalWith = (damId, options = {}) =>
  createFoalFromPregnancy({
    damId,
    options: { rng: () => 0.99, positiveTraitChance: 30, ...options },
  });

const vettedDaysAgo = days => gameCalendarDate(new Date(), -days);

beforeAll(async () => {
  testUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${tag}@test.com`,
      username: `${fixturePrefix}-${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Mare',
      lastName: 'Health',
      money: 0,
    },
  });
  const breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'w4ivy test breed' },
  });
  breedId = breed.id;
  sire = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-Sire-${tag}`,
      sex: 'Stallion',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId,
      userId: testUser.id,
    }),
  });
}, 60000);

afterAll(async () => {
  if (testUser) {
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: testUser.id } }), 'notifications');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: testUser.id, age: 0 } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: testUser.id } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUser.id } }), 'users');
  }
  await cleanup.run();
}, 30000);

describe('negative-trait multiplier by mare health at foaling (Equoria-w4ivy, Equoria-6euf8)', () => {
  it('leaves the negative roll multiplier at 1 for an Excellent mare', async () => {
    const dam = await pregnantMare('excellent', { lastVettedDate: vettedDaysAgo(0), lastFedDate: new Date() });
    const { breedingAnalysis } = await foalWith(dam.id);
    expect(breedingAnalysis.damHealthGrade).toBe('excellent');
    expect(breedingAnalysis.negativeRollMultiplier).toBe(1);
    expect(breedingAnalysis.pregnancyBonus.negativeChance).toBe(0);
  });

  it('raises the negative roll multiplier to 1.25 for a Fair mare (vetted 22 days ago)', async () => {
    const dam = await pregnantMare('fair', { lastVettedDate: vettedDaysAgo(22), lastFedDate: new Date() });
    const { breedingAnalysis } = await foalWith(dam.id);
    expect(breedingAnalysis.damHealthGrade).toBe('fair');
    expect(breedingAnalysis.negativeRollMultiplier).toBe(1.25);
  });

  it('raises the negative roll multiplier to 1.5 for a Bad mare (vetted 29 days ago), and leaves positiveChance alone', async () => {
    const dam = await pregnantMare('bad', { lastVettedDate: vettedDaysAgo(29), lastFedDate: new Date() });
    const { breedingAnalysis } = await foalWith(dam.id);
    expect(breedingAnalysis.damHealthGrade).toBe('bad');
    expect(breedingAnalysis.negativeRollMultiplier).toBe(1.5);
    expect(breedingAnalysis.pregnancyBonus.positiveChance).toBe(30);
  });

  it('reads hunger too: a freshly vetted mare Fair from hunger alone is Good, not Fair', async () => {
    // Bad hunger lowers Excellent health two levels, to Good: no multiplier.
    const dam = await pregnantMare('hungry', { lastVettedDate: vettedDaysAgo(0), lastFedDate: null });
    const { breedingAnalysis } = await foalWith(dam.id);
    expect(breedingAnalysis.damHealthGrade).toBe('good');
    expect(breedingAnalysis.negativeRollMultiplier).toBe(1);
  });

  // Old contract (Equoria-26egc, then Equoria-6euf8 / BRE-07): breedingAnalysis.feedQuality
  // reported the pregnancy feed score (0 unfed, 60 Basic, 100 Elite) and the 10% Resilient roll
  // ran only when that score was 80 or more, so a Basic-fed Very Good mare never rolled and a
  // premium-fed Fair mare did.
  // Owner ruling q367 (Desk, 2026-11-23; Equoria-y1jo2): the roll reads the mare's health at
  // foaling, not her feed. Nothing else read feedQuality, so it left breedingAnalysis and this
  // block now pins the new rule.
  describe('10% Resilient roll reads the mare health at foaling, not pregnancy feed (q367, Equoria-y1jo2)', () => {
    // traitRng 0.05 is under the 10% chance: every roll that runs succeeds. The parents carry
    // no traits and the pair is not inbred, so Resilient (hidden: no parent shows it) is the only
    // trait a foal can be born with and it appears exactly when the roll ran.
    const resilientRoll = { traitRng: () => 0.05 };
    const bornTraits = res => {
      const m = res.foal.epigeneticModifiers;
      return [...(m.positive || []), ...(m.negative || []), ...(m.hidden || []), ...(m.dormant || [])];
    };

    it.each([
      ['Excellent, unfed', 'excellent', 0, {}],
      ['Very Good, fed Basic', 'veryGood', 10, { basic: 7 }],
      ['Excellent, fed Basic', 'excellent', 0, { basic: 7 }],
    ])('a %s mare can produce Resilient', async (label, grade, vetDays, feedings) => {
      const dam = await pregnantMare(`res-yes-${grade}-${Object.keys(feedings)[0] ?? 'none'}`, {
        lastVettedDate: vettedDaysAgo(vetDays),
        lastFedDate: new Date(),
        pregnancyFeedingsByTier: feedings,
      });
      const res = await foalWith(dam.id, resilientRoll);
      expect(res.breedingAnalysis.damHealthGrade).toBe(grade);
      expect(bornTraits(res)).toContain('resilient');
    });

    it.each([
      ['Good, fed Elite', 'good', 17, { elite: 7 }],
      ['Fair, fed Elite', 'fair', 22, { elite: 7 }],
      ['Bad, fed Elite', 'bad', 29, { elite: 7 }],
      ['Good, fed Performance Plus', 'good', 17, { performancePlus: 7 }],
    ])('a %s mare cannot', async (label, grade, vetDays, feedings) => {
      const dam = await pregnantMare(`res-no-${grade}-${Object.keys(feedings)[0]}`, {
        lastVettedDate: vettedDaysAgo(vetDays),
        lastFedDate: new Date(),
        pregnancyFeedingsByTier: feedings,
      });
      const res = await foalWith(dam.id, resilientRoll);
      expect(res.breedingAnalysis.damHealthGrade).toBe(grade);
      expect(bornTraits(res)).not.toContain('resilient');
    });

    it('pregnancy feed still drives its own bonuses: Elite feed keeps its 20% positive chance and 4% stat boost on a Good mare', async () => {
      const dam = await pregnantMare('res-feed-bonus', {
        lastVettedDate: vettedDaysAgo(17),
        lastFedDate: new Date(),
        pregnancyFeedingsByTier: { elite: 7 },
      });
      const res = await foalWith(dam.id, { ...resilientRoll, positiveTraitChance: undefined });
      expect(res.breedingAnalysis.pregnancyBonus.positiveChance).toBe(20);
      expect(res.breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBe(4);
      expect(res.breedingAnalysis.feedQuality).toBeUndefined();
    });
  });
});

describe('the foal is born with the mare health and hunger (Equoria-w4ivy)', () => {
  it.each([
    ['Fair from the vet', { vetDays: 22, fedDaysAgo: 0 }],
    ['Bad from vet and hunger', { vetDays: 25, fedDaysAgo: 8 }],
    ['Excellent', { vetDays: 1, fedDaysAgo: 1 }],
  ])('%s', async (label, { vetDays, fedDaysAgo }) => {
    const dam = await pregnantMare(`inherit-${vetDays}-${fedDaysAgo}`, {
      lastVettedDate: vettedDaysAgo(vetDays),
      lastFedDate: new Date(Date.now() - fedDaysAgo * dayMs),
    });
    const { foal } = await foalWith(dam.id);
    const born = await prisma.horse.findUnique({ where: { id: foal.id } });
    const damAtFoaling = await prisma.horse.findUnique({ where: { id: dam.id } });
    expect(horseHealthGrade(born)).toBe(horseHealthGrade(damAtFoaling));
    expect(born.lastFedDate?.getTime()).toBe(damAtFoaling.lastFedDate.getTime());
    expect(born.lastVettedDate.getTime()).toBe(damAtFoaling.lastVettedDate.getTime());
  });

  it('carries a hunger raised by feeding (hungerSince) to the foal', async () => {
    const hungerSince = new Date(Date.now() - 4 * dayMs);
    const dam = await pregnantMare('hungerSince', {
      lastVettedDate: vettedDaysAgo(0),
      lastFedDate: new Date(),
      hungerSince,
    });
    const { foal } = await foalWith(dam.id);
    const born = await prisma.horse.findUnique({ where: { id: foal.id } });
    expect(born.hungerSince?.getTime()).toBe(hungerSince.getTime());
  });
});

// Equoria-oyled: the nightly job saved an Excellent newborn for a mare whose fresh dates hid a
// Bad vet finding, and a vet date of today for a mare who was never vetted.
describe('the nightly foaling job saves the mare health and hunger on the newborn (Equoria-oyled)', () => {
  async function bornTonight(dam) {
    const { errors } = await runFoalingJob();
    expect(errors.filter(error => error.damId === dam.id)).toEqual([]);
    const born = await prisma.horse.findFirstOrThrow({ where: { damId: dam.id } });
    const damAtFoaling = await prisma.horse.findUniqueOrThrow({ where: { id: dam.id } });
    return { born, damAtFoaling };
  }

  it.each(['Injured', 'Bad'])(
    'fresh dates and a standing %s finding: a Bad newborn, without the injury',
    async finding => {
      const dam = await pregnantMare(`night-${finding}`, {
        healthStatus: finding,
        lastVettedDate: vettedDaysAgo(0),
        lastFedDate: new Date(),
      });
      const { born, damAtFoaling } = await bornTonight(dam);
      expect(horseHealthGrade(damAtFoaling)).toBe('bad');
      expect(horseHealthGrade(born)).toBe('bad');
      expect(born.healthStatus).toBe('Bad');
      expect(getFeedHealth(born)).toBe('Excellent');
      expect(born.lastVettedDate).toEqual(damAtFoaling.lastVettedDate);
      expect(born.lastFedDate).toEqual(damAtFoaling.lastFedDate);
    },
  );

  it('a mare never vetted: the newborn has no vet date either, and is Bad like her', async () => {
    const dam = await pregnantMare('night-unvetted', { lastVettedDate: null, lastFedDate: new Date() });
    const { born, damAtFoaling } = await bornTonight(dam);
    expect(damAtFoaling.lastVettedDate).toBeNull();
    expect(born.lastVettedDate).toBeNull();
    expect(horseHealthGrade(damAtFoaling)).toBe('bad');
    expect(horseHealthGrade(born)).toBe('bad');
    expect(getFeedHealth(born)).toBe('Excellent');
  });

  it('Bad from hunger on top of an old vet visit is not saved as a vet finding: feeding the newborn lifts it', async () => {
    const dam = await pregnantMare('night-hungry', {
      lastVettedDate: vettedDaysAgo(17),
      lastFedDate: new Date(Date.now() - 10 * dayMs),
    });
    const { born, damAtFoaling } = await bornTonight(dam);
    expect(horseHealthGrade(damAtFoaling)).toBe('bad');
    expect(horseHealthGrade(born)).toBe('bad');
    expect(getFeedHealth(born)).toBe('Bad');
    expect(horseHealthGrade({ ...born, hungerSince: new Date() })).toBe('good');
  });
});

describe('what a direct foaling call may leave out or choose (Equoria-oyled)', () => {
  it('reads the mare finding from her row when the snapshot leaves it out', async () => {
    const dam = await pregnantMare('snapshot', {
      healthStatus: 'Injured',
      lastVettedDate: vettedDaysAgo(0),
      lastFedDate: new Date(),
    });
    const { healthStatus: _omitted, ...damSnapshot } = dam;
    const { foal, breedingAnalysis } = await foalWith(dam.id, { damSnapshot });
    expect(breedingAnalysis.damHealthGrade).toBe('bad');
    expect(horseHealthGrade(foal)).toBe('bad');
  });

  it.each([
    ['a Bad finding', { healthStatus: 'Injured', lastVettedDate: vettedDaysAgo(0) }],
    ['no vet date', { lastVettedDate: null }],
  ])('an explicit Excellent wins over a mare with %s', async (label, care) => {
    const dam = await pregnantMare(`override-${label.replaceAll(' ', '-')}`, { lastFedDate: new Date(), ...care });
    const { foal } = await foalWith(dam.id, { healthStatus: 'Excellent' });
    const born = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
    expect(born.healthStatus).toBe('Excellent');
    expect(horseHealthGrade(born)).toBe('excellent');
  });
});

describe('createHorse and the vet date (Equoria-oyled)', () => {
  it('a caller that names no vet date still gets a horse vetted today; an explicit null stays null', async () => {
    const newHorse = {
      ...fixtureColor(),
      age: 3,
      dateOfBirth: gameCalendarDate(new Date(), -3 * 7),
      sex: 'Mare',
      breedId,
      userId: testUser.id,
    };
    const unnamed = await createHorse({ ...newHorse, name: `${fixturePrefix}-NoDate-${tag}` });
    const never = await createHorse({ ...newHorse, name: `${fixturePrefix}-Null-${tag}`, lastVettedDate: null });
    expect(unnamed.lastVettedDate).not.toBeNull();
    expect(unnamed.healthStatus).toBe('Excellent');
    expect(never.lastVettedDate).toBeNull();
  });
});
