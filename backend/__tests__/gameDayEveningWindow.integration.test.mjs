/**
 * The Eastern evening window — Equoria-4urzd.
 *
 * Owner ruling (Stacey, repeated 2026-10-09): every game day is an Eastern
 * calendar day. From 20:00 to 24:00 EDT (19:00–24:00 EST) the UTC calendar is
 * already on the next date, so any day count that reads one side on the UTC
 * calendar and the other on the Eastern one is off by one for those hours.
 * On 2026-10-17 at 00:00 UTC CI hit exactly that: ages, foal development days,
 * the dam cooldown and groom availability all failed, because test fixtures
 * wrote date-only columns from `Date.now() - N days` (the UTC date) while the
 * game reads them against today's Eastern date.
 *
 * This file pins the clock INSIDE that window, so it checks the evening at any
 * hour of the day the suite runs:
 *   - summer: 2026-10-17T00:30Z = Fri 2026-10-16 20:30 EDT (UTC already Saturday)
 *   - winter: 2026-12-12T03:30Z = Fri 2026-12-11 22:30 EST (UTC already Saturday)
 * Each case also proves the instant really is in the window: the UTC-date
 * fixture pattern reads one day short there.
 *
 * Only Date is faked; every timer Prisma and pg rely on stays real.
 * Real database, real job functions. No mocks.
 */

import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { evaluateHorseTraitReveal } from '../modules/traits/services/traitRevealEngine.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { birthDateForAge, getHorseAgeDays, getHorseAgeYears } from '../utils/horseAge.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { cleanupTestHorses, testHorseData } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from './helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.dateOfBirth and lastBredDate on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

const PREFIX = `TestFixture-4urzd-${randomBytes(4).toString('hex')}`;
const dayMs = 24 * 60 * 60 * 1000;

const EVENINGS = [
  ['summer, 20:30 EDT', new Date('2026-10-17T00:30:00.000Z')],
  ['winter, 22:30 EST', new Date('2026-12-12T03:30:00.000Z')],
];

const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

/** Run `fn` with the wall clock (Date only) frozen at `instant`. */
async function at(instant, fn) {
  jest.useFakeTimers({ now: instant, doNotFake: realExceptDate });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}

const createdHorseIds = [];
let owner;

async function makeHorse(data) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-${createdHorseIds.length}`,
      sex: 'Filly',
      age: 0,
      bondScore: 50,
      user: { connect: { id: owner.id } },
      ...data,
    }),
  });
  createdHorseIds.push(horse.id);
  return horse;
}

function loadHorse(id) {
  return prisma.horse.findUnique({ where: { id }, include: { foalDevelopment: true } });
}

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: PREFIX,
      email: `${PREFIX}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Evening',
      lastName: 'Window',
    },
  });
});

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(
    () => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: createdHorseIds } } }),
    'foalDevelopment',
  );
  cleanup.add(() => cleanupTestHorses(prisma, createdHorseIds), 'horses');
  if (owner) {
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }
  await cleanup.run();
}, 120000);

describe.each(EVENINGS)('the Eastern evening window (%s) — Equoria-4urzd', (_label, now) => {
  it('a horse written 3 game-years old reads 3 after the date-only round trip; a UTC-date dob reads one day short', async () => {
    const eastern = await makeHorse({ dateOfBirth: birthDateForAge(3, now) });
    // The UTC-date pattern on purpose: it proves the instant is in the window.
    // doctrine-allow: utc-date-only-fixture
    const utcDated = await makeHorse({ dateOfBirth: new Date(now.getTime() - 21 * dayMs) });

    const stored = await loadHorse(eastern.id);
    const storedUtc = await loadHorse(utcDated.id);

    await at(now, () => {
      expect(getHorseAgeDays(stored.dateOfBirth)).toBe(21);
      expect(getHorseAgeYears(stored.dateOfBirth)).toBe(3);
      // Proof the instant is inside the window: the UTC date is a day later.
      expect(getHorseAgeDays(storedUtc.dateOfBirth)).toBe(20);
    });
  });

  // createFoal's dam cooldown (7 days, horseFoalingController) is
  // getHorseAgeDays(lastBredDate) read at request time.
  it('a dam bred 7 game days ago reads 7 days since breeding, one bred 6 days ago reads 6', async () => {
    const bred7 = await makeHorse({
      sex: 'Mare',
      dateOfBirth: birthDateForAge(5, now),
      lastBredDate: gameCalendarDate(now, -7),
    });
    const bred6 = await makeHorse({
      sex: 'Mare',
      dateOfBirth: birthDateForAge(5, now),
      lastBredDate: gameCalendarDate(now, -6),
    });

    const [dam7, dam6] = [await loadHorse(bred7.id), await loadHorse(bred6.id)];
    await at(now, () => {
      expect(getHorseAgeDays(dam7.lastBredDate)).toBe(7);
      expect(getHorseAgeDays(dam6.lastBredDate)).toBe(6);
    });
  });

  it('the nightly pass evaluates yesterday’s completed Eastern day and leaves today’s foal unevaluated', async () => {
    const yesterday = await makeHorse({ dateOfBirth: gameCalendarDate(now, -1) });
    const today = await makeHorse({ dateOfBirth: gameCalendarDate(now) });
    const yesterdayDev = await prisma.foalDevelopment.create({ data: { foalId: yesterday.id } });
    const todayDev = await prisma.foalDevelopment.create({ data: { foalId: today.id } });

    const resultToday = await evaluateHorseTraitReveal(today.id, {
      settings: traitRevealSettings,
      rng: Math.random,
      now,
    });
    const resultYesterday = await evaluateHorseTraitReveal(yesterday.id, {
      settings: traitRevealSettings,
      rng: Math.random,
      now,
    });

    expect(resultToday.daysEvaluated).toBe(0);
    expect(resultYesterday.daysEvaluated).toBe(1);
    // Equoria-z4v77.4 dropped the legacy currentDay counter; the records as a whole are untouched.
    expect((await loadHorse(today.id)).foalDevelopment).toEqual(todayDev);
    expect((await loadHorse(yesterday.id)).foalDevelopment).toEqual(yesterdayDev);
  });
  // (The groom-availability case tested utils/dailyCareAutomation.mjs, deleted
  // 2026-10-21: grooms never act automatically; the player activates them.)
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
