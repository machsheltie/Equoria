/**
 * Equoria-rqyh2: an active Playful horse under 3 gains +1 familiarity with its assigned
 * groom on a day the groom does one of its foal activities (owner ruling 2026-12-07,
 * Q-DESK-444): once a day, inside the shared 0..5 daily formula, on that pair only.
 *
 * The enrichment is the real one: grooms do a foal's activities when the player presses
 * "groom horse" and picks one of the activities the foal care schedule offers that day
 * (owner rulings 2026-10-14, 2026-10-20, q70). So every grooming here goes through the
 * real press (groomCareService.groomHorse) and its real activity check; the gain goes
 * through the shared familiarity accrual onto the one canonical groom pair; the owner's
 * read is the real GET /api/v1/horses/:id/staff-familiarity. Nothing is mocked.
 *
 * Temperaments: Independent is neutral with Gentle and Energetic grooms (base 2 alone);
 * Spirited suits an Energetic groom (+1).
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time. The
 * owner's-read case sets the clock the route reads (Date only, every timer stays real)
 * to a fixed past instant, so the press and the read share one game day even if the run
 * crosses Eastern midnight (Equoria-40uae.4).
 */

import { describe, it, expect, jest, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { createBarrierClient, horseRowLock, raceBehindLock } from './helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import { foalCareToday } from '../modules/grooms/services/foalCareSchedule.mjs';
import { accrueStaffFamiliarityTx } from '../modules/horses/index.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const minuteMs = 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/** Noon Eastern on game day `n` of this file's calendar (all in the past). */
const day = n => new Date(startOfGameDayIndex(todayIndex - 60 + n).getTime() + 12 * hourMs);
/** The instant `minutes` from Eastern midnight that begins game day `n` (negative = before). */
const nearMidnight = (n, minutes) => new Date(startOfGameDayIndex(todayIndex - 60 + n).getTime() + minutes * minuteMs);
/** A birth date that makes the horse `daysOld` Eastern days old at `instant`. */
const bornDaysBefore = (instant, daysOld) => gameCalendarDate(instant, -daysOld);

/** Every timer and tick stays real; only Date (the clock the route reads) is set. */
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

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const horseIds = [];
let user;

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const playful = (more = []) => traits({ positive: ['playful', ...more] });

async function makeGroom(label, personality) {
  return prisma.groom.create({
    data: {
      name: `TestFixture-rqyh2-${label}-${RUN}`,
      personality,
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });
}

async function makeHorse(label, { birth, temperament = 'Independent', modifiers = traits() }) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-rqyh2-${label}-${RUN}`,
      sex: 'Filly',
      age: 0,
      dateOfBirth: birth,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament,
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

/** A horse with its own groom, assigned through the real assignment service. */
async function groomedHorse(label, personality, options) {
  const horse = await makeHorse(label, options);
  const groom = await makeGroom(label, personality);
  await createAssignment(groom.id, horse.id, user.id);
  return { horse, groom };
}

/** The real press, with the first activity the foal care schedule offers that day. */
async function groomFoal(horse, now) {
  const care = foalCareToday(horse.dateOfBirth, now);
  expect(care).not.toBeNull();
  return groomHorse({ horseId: horse.id, activity: care.activities[0].id, now });
}

const groomPair = (horseId, groomId) =>
  prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });
const keysOf = row => row.lastDailyBreakdown.map(line => line.key);
const bondOf = async horseId =>
  (await prisma.horse.findUnique({ where: { id: horseId }, select: { bondScore: true } })).bondScore;

/** The day's foal activity row as the press stores it, written directly (no press). */
const activityRow = (horse, groom, activity, timestamp) =>
  prisma.groomInteraction.create({
    data: {
      foalId: horse.id,
      groomId: groom.id,
      interactionType: activity,
      taskType: activity,
      duration: 0,
      timestamp,
    },
  });

/** A groom pair's day claimed as an enrichment day by a direct caller, not by the press. */
const claimEnrichment = (horse, groom, now) =>
  prisma.$transaction(tx =>
    accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: horse.id, staffId: groom.id, now, foalEnrichment: true }),
  );

// The token is minted at call time, so it is dated by the same clock the route reads.
const readFamiliarity = horseId =>
  request(app)
    .get(`/api/v1/horses/${horseId}/staff-familiarity`)
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`)
    .set('Origin', ORIGIN);

afterEach(() => {
  jest.useRealTimers();
});

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfrqyh2-${suffix}`,
      email: `tfrqyh2-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Frisky',
      lastName: 'Foal',
      money: 100000,
    },
  });
  const ids = () => [...horseIds];
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: ids() } } }), 'foalActivities');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: ids() } } }), 'foalDevelopment');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Playful foal enrichment with its assigned groom (Equoria-rqyh2)', () => {
  it('one enrichment day gives the pair exactly +1 more, on a "Playful" line; the global bond is untouched', async () => {
    // One groom for both foals, so the press's bond (base +5 and the groom's own items)
    // is the same for both: any bond difference could only come from Playful.
    const groom = await makeGroom('shared', 'gentle');
    const birth = bornDaysBefore(day(1), 5);
    const lively = await makeHorse('single', { birth, modifiers: playful() });
    const plain = await makeHorse('singlePlain', { birth });
    await createAssignment(groom.id, lively.id, user.id);
    await createAssignment(groom.id, plain.id, user.id);

    await groomFoal(lively, day(1));
    await groomFoal(plain, day(1));

    const livelyPair = await groomPair(lively.id, groom.id);
    expect(livelyPair).toMatchObject({ synergyScore: 3, sessionsTogether: 1, lastDailyGain: 3 });
    expect(livelyPair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'playful', label: 'Playful', points: 1 },
    ]);
    const plainPair = await groomPair(plain.id, groom.id);
    expect(plainPair).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(keysOf(plainPair)).toEqual(['timeTogether']);

    // Horse.bondScore is the horse-wide bond: the press moved it the same for both.
    const livelyBond = await bondOf(lively.id);
    expect(livelyBond).toBeGreaterThan(0);
    expect(livelyBond).toBe(await bondOf(plain.id));
  });

  it('a retry on the same day adds nothing more: the press is refused and the pair day is spent', async () => {
    const { horse, groom } = await groomedHorse('retry', 'gentle', {
      birth: bornDaysBefore(day(3), 4),
      modifiers: playful(),
    });
    await groomFoal(horse, day(3));
    const bondAfterFirst = await bondOf(horse.id);

    await expect(groomFoal(horse, day(3))).rejects.toMatchObject({ code: 'alreadyGroomedToday' });
    const again = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, {
        kind: 'groom',
        horseId: horse.id,
        staffId: groom.id,
        now: new Date(day(3).getTime() + 3 * hourMs),
        foalEnrichment: true,
      }),
    );
    expect(again).toEqual({ accrued: false, reason: 'alreadyAccruedToday' });

    expect(await groomPair(horse.id, groom.id)).toMatchObject({ synergyScore: 3, sessionsTogether: 1 });
    expect(await bondOf(horse.id)).toBe(bondAfterFirst);
  });

  it('the bonus comes again on the next Eastern game day, across midnight', async () => {
    const { horse, groom } = await groomedHorse('midnight', 'gentle', {
      birth: bornDaysBefore(day(5), 6),
      modifiers: playful(),
    });
    // 23:30 Eastern on day 5, then 00:30 Eastern on day 6: two game days, an hour apart.
    await groomFoal(horse, nearMidnight(6, -30));
    expect(await groomPair(horse.id, groom.id)).toMatchObject({ synergyScore: 3, lastDailyGain: 3 });

    await groomFoal(horse, nearMidnight(6, 30));
    const pair = await groomPair(horse.id, groom.id);
    expect(pair).toMatchObject({ synergyScore: 6, sessionsTogether: 2, lastDailyGain: 3 });
    expect(keysOf(pair)).toEqual(['timeTogether', 'playful']);
  });

  it('a horse of game age 3 or more gets nothing; the last foal day (age 2) still does', async () => {
    const lastFoalDay = await groomedHorse('ageTwo', 'gentle', {
      birth: bornDaysBefore(day(8), 20),
      modifiers: playful(),
    });
    const ageThree = await groomedHorse('ageThree', 'gentle', {
      birth: bornDaysBefore(day(8), 21),
      modifiers: playful(),
    });
    const grown = await groomedHorse('ageTwelve', 'gentle', {
      // 12 on day(8), 19 today: staff are assigned on the real day, and a horse of 21 takes none.
      birth: bornDaysBefore(day(8), 12 * 7),
      modifiers: playful(),
    });

    await groomFoal(lastFoalDay.horse, day(8));
    // A grown horse has no activity to choose: its press is plain daily care.
    await groomHorse({ horseId: ageThree.horse.id, now: day(8) });
    await groomHorse({ horseId: grown.horse.id, now: day(8) });

    expect((await groomPair(lastFoalDay.horse.id, lastFoalDay.groom.id)).synergyScore).toBe(3);
    for (const { horse, groom } of [ageThree, grown]) {
      const pair = await groomPair(horse.id, groom.id);
      expect(pair.synergyScore).toBe(2);
      expect(keysOf(pair)).toEqual(['timeTogether']);
    }

    // Even a caller that claims an enrichment day cannot give a grown horse the bonus.
    const claimed = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, {
        kind: 'groom',
        horseId: ageThree.horse.id,
        staffId: ageThree.groom.id,
        now: day(9),
        foalEnrichment: true,
      }),
    );
    expect(claimed).toMatchObject({ accrued: true, gain: 2 });
    expect(claimed.breakdown.map(line => line.key)).toEqual(['timeTogether']);
  });

  it('a hidden or dormant Playful is inert; an active one is not', async () => {
    const birth = bornDaysBefore(day(11), 3);
    const control = await groomedHorse('activeControl', 'gentle', { birth, modifiers: playful() });
    const hidden = await groomedHorse('hidden', 'gentle', { birth, modifiers: traits({ hidden: ['playful'] }) });
    const dormant = await groomedHorse('dormant', 'gentle', {
      birth,
      modifiers: traits({ positive: ['playful'], dormant: ['playful'] }),
    });
    for (const { horse } of [control, hidden, dormant]) {
      await groomFoal(horse, day(11));
    }
    expect((await groomPair(control.horse.id, control.groom.id)).synergyScore).toBe(3);
    for (const { horse, groom } of [hidden, dormant]) {
      const pair = await groomPair(horse.id, groom.id);
      expect(pair.synergyScore).toBe(2);
      expect(keysOf(pair)).toEqual(['timeTogether']);
    }
  });

  it('only the assigned groom: a former groom of the horse gets nothing, and cannot be accrued', async () => {
    const birth = bornDaysBefore(day(13), 2);
    const { horse, groom: former } = await groomedHorse('reassigned', 'gentle', { birth, modifiers: playful() });
    await groomFoal(horse, day(13));
    expect((await groomPair(horse.id, former.id)).synergyScore).toBe(3);

    // The player replaces the groom: the former groom's assignment ends.
    const current = await makeGroom('reassignedCurrent', 'gentle');
    await createAssignment(current.id, horse.id, user.id, { replacePrimary: true });
    await groomFoal(horse, day(14));

    const currentPair = await groomPair(horse.id, current.id);
    expect(currentPair).toMatchObject({ synergyScore: 3, lastDailyGain: 3 });
    expect(keysOf(currentPair)).toEqual(['timeTogether', 'playful']);
    const formerPair = await groomPair(horse.id, former.id);
    expect(formerPair).toMatchObject({ synergyScore: 3, sessionsTogether: 1 });

    const unassigned = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, {
        kind: 'groom',
        horseId: horse.id,
        staffId: former.id,
        now: day(15),
        foalEnrichment: true,
      }),
    );
    expect(unassigned).toEqual({ accrued: false, reason: 'notAssigned' });
    expect(await groomPair(horse.id, former.id)).toMatchObject({ synergyScore: 3, sessionsTogether: 1 });
  });

  it('a refused activity is no enrichment: no bonus and no pair day', async () => {
    const birth = bornDaysBefore(day(17), 5);
    const { horse, groom } = await groomedHorse('refused', 'gentle', { birth, modifiers: playful() });
    const offered = foalCareToday(birth, day(17)).activities.map(a => a.id);
    expect(offered).not.toContain('gentleTouch');

    await expect(groomHorse({ horseId: horse.id, activity: 'gentleTouch', now: day(17) })).rejects.toMatchObject({
      code: 'activityNotOffered',
    });
    await expect(groomHorse({ horseId: horse.id, now: day(17) })).rejects.toMatchObject({
      code: 'activityRequired',
    });
    expect(await groomPair(horse.id, groom.id)).toBeNull();

    await groomFoal(horse, day(17));
    expect(await groomPair(horse.id, groom.id)).toMatchObject({ synergyScore: 3, sessionsTogether: 1 });
  });

  it('the 0..5 daily clamp holds with Playful inside it', async () => {
    // Base 2, Spirited suits Energetic +1, Affectionate +2, Playful +1 = 6, held at 5.
    const { horse, groom } = await groomedHorse('clamp', 'energetic', {
      birth: bornDaysBefore(day(19), 4),
      temperament: 'Spirited',
      modifiers: playful(['affectionate']),
    });
    await groomFoal(horse, day(19));
    const pair = await groomPair(horse.id, groom.id);
    expect(pair).toMatchObject({ synergyScore: 5, lastDailyGain: 5 });
    expect(pair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityMatch', label: 'Personalities suit each other', points: 1 },
      { key: 'affectionate', label: 'Affectionate', points: 2 },
      { key: 'playful', label: 'Playful', points: 1 },
      { key: 'dailyLimit', label: 'Daily limit', points: -1 },
    ]);
  });

  it('a rolled-back day leaves the pair as it was', async () => {
    const { horse, groom } = await groomedHorse('rollback', 'gentle', {
      birth: bornDaysBefore(day(21), 3),
      modifiers: playful(),
    });
    await groomFoal(horse, day(21));
    const before = await groomPair(horse.id, groom.id);
    expect(before.synergyScore).toBe(3);

    const rollback = new Error('rolled back on purpose');
    // Equoria-40uae.4: the accrual now checks the day's enrichment itself, so the day's
    // offered activity is written in the same transaction first, as the press does.
    const offered = foalCareToday(horse.dateOfBirth, day(22)).activities[0].id;
    await expect(
      prisma.$transaction(async tx => {
        await tx.groomInteraction.create({
          data: {
            foalId: horse.id,
            groomId: groom.id,
            interactionType: offered,
            taskType: offered,
            duration: 0,
            timestamp: day(22),
          },
        });
        const result = await accrueStaffFamiliarityTx(tx, {
          kind: 'groom',
          horseId: horse.id,
          staffId: groom.id,
          now: day(22),
          foalEnrichment: true,
        });
        expect(result).toMatchObject({ accrued: true, gain: 3, score: 6 });
        throw rollback;
      }),
    ).rejects.toBe(rollback);

    const after = await groomPair(horse.id, groom.id);
    expect(after).toMatchObject({
      synergyScore: 3,
      sessionsTogether: 1,
      lastAccruedGameDay: before.lastAccruedGameDay,
    });
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id, timestamp: day(22) } })).toBe(0);
    // The next day can still be had once.
    await groomFoal(horse, day(22));
    expect((await groomPair(horse.id, groom.id)).synergyScore).toBe(6);
  });

  it("the owner's read shows the day's Playful line by its authored name, and never a hidden one", async () => {
    // Equoria-40uae.4: one fixed instant for the press and the clock the route reads
    // (noon Eastern, yesterday), so both always fall on the same game day.
    const now = new Date(startOfGameDayIndex(todayIndex - 1).getTime() + 12 * hourMs);
    jest.useFakeTimers({ now, doNotFake: realExceptDate });
    expect(gameDayIndex(new Date())).toBe(gameDayIndex(now));
    const birth = bornDaysBefore(now, 2);
    const groomed = await groomedHorse('readGroomed', 'gentle', { birth, modifiers: playful() });
    const waiting = await groomedHorse('readWaiting', 'gentle', { birth, modifiers: playful() });
    const hidden = await groomedHorse('readHidden', 'gentle', { birth, modifiers: traits({ hidden: ['playful'] }) });
    await groomFoal(groomed.horse, now);

    const done = await readFamiliarity(groomed.horse.id);
    expect(done.status).toBe(200);
    const [doneRow] = done.body.data.relationships.filter(r => r.staffType === 'groom');
    expect(doneRow).toMatchObject({ score: 3, activeAssignmentDays: 1 });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: true, gain: 3 }; the stored day keeps it.
    expect(doneRow.today).toMatchObject({ accrued: true });
    expect(doneRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164 (Equoria-tj2j9): the owner's read carries each line's words, never its points
    // (old contract: the Playful line carried points 1, here and in the preview below).
    expect(doneRow.today.breakdown).toContainEqual({ key: 'playful', label: 'Playful' });

    // Groomed the day before, not yet today: the preview promises what today's press will bring.
    await groomFoal(waiting.horse, new Date(startOfGameDayIndex(todayIndex - 2).getTime() + 12 * hourMs));
    const preview = await readFamiliarity(waiting.horse.id);
    expect(preview.status).toBe(200);
    const [previewRow] = preview.body.data.relationships.filter(r => r.staffType === 'groom');
    expect(previewRow).toMatchObject({ score: 3, activeAssignmentDays: 1 });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 3 }; the stored day keeps it.
    expect(previewRow.today).toMatchObject({ accrued: false });
    expect(previewRow.today).not.toHaveProperty('gain');
    expect(previewRow.today.breakdown).toContainEqual({ key: 'playful', label: 'Playful' });

    await groomFoal(hidden.horse, now);
    const inert = await readFamiliarity(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/playful/i);
  });

  it('two presses in flight for a Playful foal groom it once and give one Playful day', async () => {
    const { horse, groom } = await groomedHorse('race', 'gentle', {
      birth: bornDaysBefore(day(26), 4),
      modifiers: playful(),
    });
    const press = () =>
      groomFoal(horse, day(26)).then(
        () => 'groomed',
        error => error.code ?? String(error),
      );
    // Both presses are provably queued on the horse row lock before either runs.
    const outcomes = await raceBehindLock(barrierClient, horseRowLock(horse.id), [press, press]);

    expect(outcomes.sort()).toEqual(['alreadyGroomedToday', 'groomed']);
    const pair = await groomPair(horse.id, groom.id);
    expect(pair).toMatchObject({ synergyScore: 3, sessionsTogether: 1, lastDailyGain: 3 });
    expect(pair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'playful', label: 'Playful', points: 1 },
    ]);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1);
    expect(await prisma.foalActivity.count({ where: { foalId: horse.id } })).toBe(1);
  }, 120_000);
});

describe('the familiarity service checks the enrichment itself (Equoria-40uae.4)', () => {
  // Day 6 of life (age 5 days): the day's band offers confidenceWalk and others, not gentleTouch.
  const claimDay = day(28);
  const birth = bornDaysBefore(claimDay, 5);
  const offeredToday = () => foalCareToday(birth, claimDay).activities.map(a => a.id);
  const timeTogetherOnly = [{ key: 'timeTogether', label: 'Time together', points: 2 }];

  it('a caller claiming an enrichment day with no activity done that day gives no Playful', async () => {
    const { horse, groom } = await groomedHorse('claimNoActivity', 'gentle', { birth, modifiers: playful() });
    const claimed = await claimEnrichment(horse, groom, claimDay);
    expect(claimed).toEqual({ accrued: true, gain: 2, score: 2, activeAssignmentDays: 1, breakdown: timeTogetherOnly });
  });

  it('an activity the foal care schedule does not offer that day is no enrichment', async () => {
    expect(offeredToday()).not.toContain('gentleTouch');
    const { horse, groom } = await groomedHorse('claimNotOffered', 'gentle', { birth, modifiers: playful() });
    await activityRow(horse, groom, 'gentleTouch', claimDay);
    const claimed = await claimEnrichment(horse, groom, claimDay);
    expect(claimed).toMatchObject({ accrued: true, gain: 2, breakdown: timeTogetherOnly });
  });

  it("another groom's activity, or this groom's on another day, is not this pair's enrichment today", async () => {
    const offered = offeredToday()[0];
    const byOther = await groomedHorse('claimOtherGroom', 'gentle', { birth, modifiers: playful() });
    const otherGroom = await makeGroom('claimOtherGroomActor', 'gentle');
    await activityRow(byOther.horse, otherGroom, offered, claimDay);
    expect(await claimEnrichment(byOther.horse, byOther.groom, claimDay)).toMatchObject({
      accrued: true,
      gain: 2,
      breakdown: timeTogetherOnly,
    });

    const yesterday = await groomedHorse('claimYesterday', 'gentle', { birth, modifiers: playful() });
    const dayBefore = new Date(claimDay.getTime() - 24 * hourMs);
    await activityRow(yesterday.horse, yesterday.groom, foalCareToday(birth, dayBefore).activities[0].id, dayBefore);
    expect(await claimEnrichment(yesterday.horse, yesterday.groom, claimDay)).toMatchObject({
      accrued: true,
      gain: 2,
      breakdown: timeTogetherOnly,
    });
  });

  it("this groom's offered activity that day is the enrichment: Playful +1", async () => {
    const { horse, groom } = await groomedHorse('claimDone', 'gentle', { birth, modifiers: playful() });
    await activityRow(horse, groom, offeredToday()[0], claimDay);
    const claimed = await claimEnrichment(horse, groom, claimDay);
    expect(claimed).toEqual({
      accrued: true,
      gain: 3,
      score: 3,
      activeAssignmentDays: 1,
      breakdown: [...timeTogetherOnly, { key: 'playful', label: 'Playful', points: 1 }],
    });
  });
});
