/**
 * Integration test — pregnant mare feed coverage & foal birth bonuses
 * (Equoria-6euf8 / BF-13, owner rulings 2026-12-04).
 *
 * Real DB (`equoria_test`), real foalingService + foalBirthStats +
 * applyEpigeneticTraitsAtBirth; no mocks.
 *
 * Verifies:
 *   1. Option A 7-day average pregnancy feed coverage boosts inheriting parents'
 *      positive traits (+0/+5/+10/+15/+20% per day / max(7, totalFeedings)),
 *      never boosting negative traits, and keeping inherited hidden traits inert.
 *   2. Feeding all 7 gestation days grants 0%/1%/2%/3%/4% average extra inherited
 *      foal birth stat boost; ANY missed day forfeits the stat boost (0%).
 *   3. No bonus without feeding (unfed mare gets 0 feedQuality, 0 trait boost,
 *      0 stat boost).
 *   4. `fragile` comes STRICTLY from inbreeding only — never from missed feeds.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { feedHorse } from '../services/horseFeedService.mjs';
import { horseStatNames } from '../services/foalLineageStatBonus.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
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
const cleanup = createCleanupTracker();
const allStats100 = Object.fromEntries(horseStatNames.map(stat => [stat, 100]));

let user;
let breedId;
let sire;

async function createDam(label, overrides = {}) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-6euf8-Dam-${label}-${tag}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId,
      userId: user.id,
      lastVettedDate: gameCalendarDate(new Date(), 0),
      lastFedDate: new Date(),
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
      ...allStats100,
      ...overrides,
    }),
  });
}

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `pregfeed-${tag}@test.com`,
      username: `pregfeed${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Preg',
      lastName: 'Feed',
      money: 0,
    },
  });
  const breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: '6euf8 test breed' },
  });
  breedId = breed.id;
  sire = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-6euf8-Sire-${tag}`,
      sex: 'Stallion',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId,
      userId: user.id,
      ...allStats100,
      epigeneticModifiers: { positive: [], negative: [], hidden: [] },
    }),
  });
}, 60000);

afterAll(async () => {
  if (user) {
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: user.id } }), 'notifs');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id, age: 0 } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  }
  await cleanup.run();
}, 30000);

describe('Equoria-6euf8: pregnant mare feed coverage improves foal traits and birth stats', () => {
  it('7× Elite boosts inheriting parents positive traits (25% -> 45%), leaves canonical negative roster traits at 25%, and keeps hidden traits inert', async () => {
    const modifiers = {
      positive: ['brave'],
      negative: ['fearful'], // canonical negative roster trait (epigeneticTraits.mjs)
      hidden: ['curious'], // positive roster trait carried hidden
    };
    const eliteDam = await createDam('elite-traits', {
      pregnancyFeedingsByTier: { elite: 7 },
      epigeneticModifiers: modifiers,
    });
    const eliteNegControlDam = await createDam('elite-neg-control', {
      pregnancyFeedingsByTier: { elite: 7 },
      epigeneticModifiers: { positive: [], negative: ['fearful'], hidden: [] },
    });
    const unfedDam = await createDam('unfed-traits', {
      pregnancyFeedingsByTier: {},
      epigeneticModifiers: modifiers,
    });

    // traitRng = 0.35: fails base 25% (0.25), passes Elite-boosted 45% (0.45).
    const eliteResult = await createFoalFromPregnancy({
      damId: eliteDam.id,
      options: { traitRng: () => 0.35, statRng: () => 0.5 },
    });
    // traitRng = 0.10: passes base 25% -> proves 'fearful' genuinely enters Stage 0.
    const negControlResult = await createFoalFromPregnancy({
      damId: eliteNegControlDam.id,
      options: { traitRng: () => 0.1, statRng: () => 0.5 },
    });
    const unfedResult = await createFoalFromPregnancy({
      damId: unfedDam.id,
      options: { traitRng: () => 0.35, statRng: () => 0.5 },
    });

    const eliteEpi = eliteResult.foal.epigeneticModifiers;
    expect(eliteEpi.positive).toContain('brave');
    // Hidden positive trait inherited via boost stays HIDDEN (inert), never active:
    expect(eliteEpi.hidden).toContain('curious');
    expect(eliteEpi.positive).not.toContain('curious');
    // Negative roster trait IS inheritable at base 25% (0.10 < 0.25) ...
    expect(negControlResult.foal.epigeneticModifiers.negative).toContain('fearful');
    // ... but is NOT boosted by Elite feed (0.35 >= 0.25 -> not inherited):
    expect(eliteEpi.negative).not.toContain('fearful');
    expect(eliteEpi.hidden).not.toContain('fearful');

    // Unfed mare gets NO positive trait boost (0.35 >= 0.25 -> nothing inherited):
    const unfedEpi = unfedResult.foal.epigeneticModifiers;
    expect(unfedEpi.positive).not.toContain('brave');
    expect(unfedEpi.hidden).not.toContain('curious');
    expect(unfedResult.breedingAnalysis.feedQuality).toBe(0);
  });

  it('Option A 7-day average coverage: 5× Elite + 2 missed days yields +14.29% trait boost (39.29% total) and 0% stat boost', async () => {
    const damPass = await createDam('partial-pass', {
      pregnancyFeedingsByTier: { elite: 5 },
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: [] },
    });
    const damFail = await createDam('partial-fail', {
      pregnancyFeedingsByTier: { elite: 5 },
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: [] },
    });

    const passRes = await createFoalFromPregnancy({
      damId: damPass.id,
      options: { traitRng: () => 0.38, statRng: () => 0.5 },
    });
    const failRes = await createFoalFromPregnancy({
      damId: damFail.id,
      options: { traitRng: () => 0.41, statRng: () => 0.5 },
    });

    expect(passRes.foal.epigeneticModifiers.positive).toContain('brave');
    expect(failRes.foal.epigeneticModifiers.positive).not.toContain('brave');
    // Missed 2 days -> stat boost is strictly 0% (100 average stays 100):
    expect(passRes.breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBe(0);
    expect(passRes.foal.speed).toBe(100);
  });

  it.each([
    ['basic', { basic: 7 }, 0, 100],
    ['performance', { performance: 7 }, 1, 101],
    ['performancePlus', { performancePlus: 7 }, 2, 102],
    ['highPerformance', { highPerformance: 7 }, 3, 103],
    ['elite', { elite: 7 }, 4, 104],
    ['mixed-7-days', { elite: 4, basic: 3 }, 16 / 7, 102],
    ['missed-1-day', { elite: 6 }, 0, 100],
    ['unfed', {}, 0, 100],
  ])(
    'birth stat boost for %s: expected boostPct=%s -> stat=%i (middle roll)',
    async (label, feedings, expectedBoostPct, expectedStat) => {
      const dam = await createDam(`stat-${label}`, {
        pregnancyFeedingsByTier: feedings,
      });
      const res = await createFoalFromPregnancy({
        damId: dam.id,
        options: { statRng: () => 0.5, traitRng: () => 0.99 },
      });

      expect(res.breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBeCloseTo(expectedBoostPct, 5);
      expect(res.foal.speed).toBe(expectedStat);
      expect(res.foal.stamina).toBe(expectedStat);
      expect(res.foal.precision).toBe(expectedStat);
    },
  );

  it('fragile comes strictly from inbreeding only — never from missed feeds', async () => {
    const unfedDam = await createDam('no-fragile-unfed', {
      pregnancyFeedingsByTier: {},
      epigeneticModifiers: { positive: [], negative: [], hidden: [] },
    });
    const res = await createFoalFromPregnancy({
      damId: unfedDam.id,
      options: { rng: () => 0, traitRng: () => 0, statRng: () => 0.5 },
    });
    const allTraits = [
      ...res.foal.epigeneticModifiers.positive,
      ...res.foal.epigeneticModifiers.negative,
      ...res.foal.epigeneticModifiers.hidden,
    ];
    expect(allTraits).not.toContain('fragile');
    expect(res.breedingAnalysis.pregnancyBonus.negativeChance).toBe(0);
  });

  it('same-day catch-up feedings do not double-increment pregnancyFeedingsByTier', async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        settings: {
          inventory: [{ id: 'feed-elite', quantity: 5 }],
        },
      },
    });
    const hungryDam = await createDam('catchup-mare', {
      lastFedDate: new Date(Date.now() - 8 * dayMs), // Fair hunger -> allows multiple catch-up feeds today
      hungerSince: new Date(Date.now() - 8 * dayMs),
      equippedFeedType: 'elite',
      pregnancyFeedingsByTier: {},
    });

    const first = await feedHorse({ userId: user.id, horseId: hungryDam.id, rng: () => 0.99 });
    expect(first.horse.pregnancyFeedingsByTier).toEqual({ elite: 1 });

    // Second catch-up feed on the SAME Eastern day raises hunger again,
    // but must NOT count as a second gestation day toward all-7-days stat boost.
    const second = await feedHorse({ userId: user.id, horseId: hungryDam.id, rng: () => 0.99 });
    expect(second.horse.pregnancyFeedingsByTier).toEqual({ elite: 1 });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
