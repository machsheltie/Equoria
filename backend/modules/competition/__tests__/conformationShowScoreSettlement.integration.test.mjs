/**
 * Conformation Show score at settlement (Equoria-k1p62.9).
 *
 * The approved score is built from inputs read at the scheduled run and stored
 * with each result: 50% overall conformation, 20% movement, 15% Presentation
 * (Show Handling snapshotted at entry, Turnout from "Groom horse" days in the week
 * before the run, Handling Readiness from familiarity and foal days), 10%
 * temperament, 5% bond, the halter on top, then health and luck. Settlement awards
 * Horse Points 10 / 5 / 3 and 1 to every other finisher beside the ribbons, orders
 * ties by a kept luck re-roll, and holds a class whose horse has broken core data
 * until it is repaired or the horse is withdrawn (owner rulings Q-G6, Q-G6-FINAL,
 * Q-DESK-463, Q-DESK-478..483, R8).
 *
 * Real settlement, real entry rules, real database (equoria_test), real HTTP for
 * the paid entries. The only seam is the luck source, passed as `rng`.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import {
  calculateConformationShowScore,
  checkConformationEntryInTx,
  executeConformationShow,
  rewardTable,
  settleDueConformationShows,
} from '../services/conformationShowService.mjs';
import { groomFamiliarityLiveAt } from '../rules/conformationShowRules.mjs';

const prefix = 'TestFixture-k1p629-confscore';
const ORIGIN = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
let seq = 0;
let csrf;
const groomIds = [];
const breedingRecordIds = [];

const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );
const basicGaits = { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null };
const fixed = value => () => value;
const sequence = values => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

async function makeUser(money = 1000) {
  seq += 1;
  return createTestUser({
    username: `${prefix}-u${seq}-${tag}`,
    email: `${prefix}-u${seq}-${tag}@example.com`,
    money,
  });
}

async function makeHorse(user, overrides = {}) {
  seq += 1;
  return createTestHorse({
    name: `${prefix}-h${seq}-${tag}`,
    userId: user.id,
    conformationScores: regions(70),
    gaitScores: basicGaits,
    temperament: 'Calm',
    bondScore: 50,
    horseXp: 0,
    titlePoints: 0,
    breedingValueBoost: 0,
    ...careForHealth('Good'),
    ...overrides,
  });
}

/** A groom on the player's staff; `items` are its growth items, or null for no profile. */
async function makeGroom(user, items) {
  seq += 1;
  const groom = await prisma.groom.create({
    data: { name: `${prefix}-g${seq}-${tag}`, personality: 'gentle', userId: user.id },
  });
  groomIds.push(groom.id);
  if (items) {
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id, items } });
  }
  return groom;
}

async function assign(groom, horse, user, startDate = new Date()) {
  return prisma.groomAssignment.create({
    data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true, startDate },
  });
}

async function groomOn(horse, groom, dayIndexes) {
  await prisma.groomInteraction.createMany({
    data: dayIndexes.map(d => ({
      interactionType: 'dailyCare',
      duration: 30,
      foalId: horse.id,
      groomId: groom.id,
      timestamp: noonOf(d),
    })),
  });
}

/** A due conformation show: closed at noon yesterday, so it runs tonight's date. */
async function dueShow(host, entryFee = 0) {
  seq += 1;
  return createTestShow({
    name: `${prefix}-s${seq}-${tag}`,
    discipline: 'Conformation',
    showType: 'conformation',
    status: 'open',
    entryFee,
    prize: 0,
    levelMin: 1,
    levelMax: 10,
    openDate: noonOf(today - 8),
    closeDate: noonOf(today - 1),
    runDate: noonOf(today - 1),
    hostUserId: host.id,
    createdByUserId: host.id,
  });
}

/** Enter through the real in-transaction entry rules (they take the Show Handling snapshot). */
async function enterDirect(show, horse, groom, user) {
  const decided = await prisma.$transaction(tx =>
    checkConformationEntryInTx(tx, { horseId: horse.id, groomId: groom.id, userId: user.id }),
  );
  return prisma.showEntry.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      userId: user.id,
      groomId: decided.groomId,
      groomSnapshot: decided.groomSnapshot,
    },
  });
}

const resultsOf = showId =>
  prisma.competitionResult.findMany({ where: { showId }, orderBy: [{ placement: 'asc' }, { horseId: 'asc' }] });
const horseRow = id =>
  prisma.horse.findUnique({ where: { id }, select: { horseXp: true, titlePoints: true, bondScore: true } });

beforeAll(async () => {
  csrf = await fetchCsrf(app);
}, 120000);

afterAll(async () => {
  await prisma.breedingRecord.deleteMany({ where: { id: { in: breedingRecordIds } } });
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await cleanupTestData();
}, 60000);

describe('the approved score, read at the run and stored (Equoria-k1p62.9)', () => {
  it('scores 50/20/15/10/5 from the run-night inputs, stores them, and awards Horse Points 10/5/3/1/1', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);

    // The leader: Calm, a groom whose hidden items like Calm horses and Brave ones,
    // 4 groomed days in the week before the run (one twice), familiarity 60, a Show Halter.
    const star = await makeHorse(user, {
      conformationScores: regions(80),
      bondScore: 60,
      tack: { halter: 'show-halter' },
      epigeneticModifiers: { positive: ['brave'], negative: [] },
    });
    const starGroom = await makeGroom(user, [
      { kind: 'temperament', value: 'Calm', sign: 'positive', revealed: false },
      { kind: 'trait', value: 'brave', sign: 'positive', revealed: false },
    ]);
    await assign(starGroom, star, user);
    await groomOn(star, starGroom, [today - 1, today - 2, today - 2, today - 4, today - 7, today, today - 8]);
    await prisma.groomHorseSynergy.create({ data: { groomId: starGroom.id, horseId: star.id, synergyScore: 60 } });
    await enterDirect(show, star, starGroom, user);

    const others = [];
    for (const [score, temperament] of [
      [60, 'Calm'],
      [55, 'Lazy'],
      [50, 'Nervous'],
      [45, 'Aggressive'],
    ]) {
      const horse = await makeHorse(user, { conformationScores: regions(score), temperament, bondScore: 40 });
      const groom = await makeGroom(user, []);
      await assign(groom, horse, user);
      await enterDirect(show, horse, groom, user);
      others.push(horse);
    }

    const results = await executeConformationShow(show.id, { rng: fixed(0.5) });
    expect(results.map(r => r.horseId)).toEqual([star.id, ...others.map(h => h.id)]);

    const stored = await resultsOf(show.id);
    const leader = stored[0];
    expect(leader.scoreInputs).toMatchObject({
      conformation: 80,
      movement: 69.5,
      temperamentPoints: 10,
      bond: 60,
      showHandling: { points: 24.5, temperament: 1, breed: 0, traits: 1, source: 'entry' },
      turnout: { days: 4, points: 20 },
      readiness: {
        familiarity: 60,
        alreadyTogether: false,
        familiarityPoints: 6,
        bornInGame: false,
        groomedFoalDays: 0,
        foalPoints: 5,
      },
      itemsPoints: 0,
      tackPoints: 5,
      healthPercent: 0,
      luckPercent: 6,
      tieRolls: [],
    });
    // 0.5x80 + 0.2x69.5 + 0.15x(24.5+20+6+5) + 10 + 0.05x60 = 75.225; (75.225 + 5) x 1.06 = 85.04
    expect(leader.scoreInputs.base).toBeCloseTo(75.225, 9);
    expect(Number(leader.score)).toBe(85);
    expect(Number(leader.score)).toBe(calculateConformationShowScore(leader.scoreInputs).finalScore);
    for (const row of stored) {
      expect(Number(row.score)).toBe(calculateConformationShowScore(row.scoreInputs).finalScore);
    }

    expect(stored.map(r => r.horsePointsAwarded)).toEqual([10, 5, 3, 1, 1]);
    expect(results.map(r => r.horsePoints)).toEqual([10, 5, 3, 1, 1]);
    const after = await Promise.all([star, ...others].map(h => horseRow(h.id)));
    expect(after.map(h => h.horseXp)).toEqual([10, 5, 3, 1, 1]);
    // Ribbons and title points as before.
    expect(stored.map(r => r.statGains.ribbon)).toEqual(['Blue', 'Red', 'Yellow', 'White', 'White']);
    const titlePointsFor = placement => (rewardTable[placement] ?? rewardTable.default).titlePoints;
    expect(after.map(h => h.titlePoints)).toEqual([1, 2, 3, 4, 5].map(titlePointsFor));
    const events = await prisma.horseXpEvent.findMany({ where: { horseId: star.id } });
    expect(events.map(e => e.amount)).toEqual([10]);

    // Exactly once: a second run is refused and awards nothing more.
    await expect(executeConformationShow(show.id, { rng: fixed(0.5) })).rejects.toThrow('Show already executed');
    expect((await horseRow(star.id)).horseXp).toBe(10);
  }, 120000);

  it('an entry from before entries recorded Show Handling uses its groom live profile, or the neutral 17.5', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const liked = await makeHorse(user, { conformationScores: regions(70) });
    const likedGroom = await makeGroom(user, [{ kind: 'temperament', value: 'Calm', sign: 'positive' }]);
    const plain = await makeHorse(user, { conformationScores: regions(60) });
    const noProfileGroom = await makeGroom(user, null);
    for (const [horse, groom] of [
      [liked, likedGroom],
      [plain, noProfileGroom],
    ]) {
      await assign(groom, horse, user);
      await prisma.showEntry.create({
        data: { showId: show.id, horseId: horse.id, userId: user.id, groomId: groom.id, groomSnapshot: null },
      });
    }

    await executeConformationShow(show.id, { rng: fixed(0.5) });

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r.scoreInputs.showHandling]));
    expect(byHorse.get(liked.id)).toMatchObject({ points: 22.5, temperament: 1, source: 'liveProfile' });
    expect(byHorse.get(plain.id)).toMatchObject({ points: 17.5, source: 'neutral' });
  }, 120000);

  it('reads foal days for a horse born in the game and floors a pair already together at launch', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const birthDay = today - 30;
    const foal = await makeHorse(user, { age: 0, dateOfBirth: gameCalendarDate(new Date(), -30) });
    const groom = await makeGroom(user, []);
    await assign(groom, foal, user, new Date(groomFamiliarityLiveAt.getTime() - dayMs));
    const record = await prisma.breedingRecord.create({
      data: {
        kind: 'ownPair',
        status: 'COMPLETED',
        fee: 0,
        foalId: foal.id,
        sireName: 'Sire',
        damName: 'Dam',
        mareOwnerName: 'Owner',
        stallionOwnerName: 'Owner',
      },
    });
    breedingRecordIds.push(record.id);
    // Days 1, 2 and 3 of its life, and day 22 (too late to count).
    await groomOn(foal, groom, [birthDay, birthDay + 1, birthDay + 2, birthDay + 21]);
    await prisma.groomHorseSynergy.create({ data: { groomId: groom.id, horseId: foal.id, synergyScore: 20 } });
    await enterDirect(show, foal, groom, user);

    await executeConformationShow(show.id, { rng: fixed(0.5) });

    const [row] = await resultsOf(show.id);
    const { foalPoints, ...readiness } = row.scoreInputs.readiness;
    expect(readiness).toEqual({
      familiarity: 20,
      alreadyTogether: true,
      familiarityPoints: 5,
      bornInGame: true,
      groomedFoalDays: 3,
    });
    // JSONB keeps 15 significant digits.
    expect(foalPoints).toBeCloseTo(30 / 21, 12);
  }, 120000);

  it('orders a tie by a fresh luck re-roll among the tied horses and keeps every roll', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const twins = [];
    for (let i = 0; i < 2; i++) {
      const horse = await makeHorse(user);
      const groom = await makeGroom(user, []);
      await assign(groom, horse, user);
      await enterDirect(show, horse, groom, user);
      twins.push(horse);
    }
    const [low, high] = [...twins].sort((a, b) => a.id - b.id);

    // Both luck rolls +6%, so they tie; the tie re-roll gives the lower id 2 and the higher id 9.
    const results = await executeConformationShow(show.id, { rng: sequence([0.5, 0.5, 0.15, 0.85]) });

    expect(results.map(r => r.horseId)).toEqual([high.id, low.id]);
    expect(results[0].score).toBe(results[1].score);
    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r.scoreInputs.tieRolls]));
    expect(byHorse.get(low.id)).toEqual([{ round: 1, roll: 2 }]);
    expect(byHorse.get(high.id)).toEqual([{ round: 1, roll: 9 }]);
  }, 120000);
});

describe('broken core data: freeze, hold, repair or withdraw (Q-DESK-482)', () => {
  it('holds the class as it stood on the run night and publishes it from that record once repaired', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const whole = await makeHorse(user, { conformationScores: regions(70), bondScore: 50 });
    const broken = await makeHorse(user, { conformationScores: regions(60) });
    const groomA = await makeGroom(user, []);
    const groomB = await makeGroom(user, []);
    await assign(groomA, whole, user);
    await assign(groomB, broken, user);
    await groomOn(whole, groomA, [today - 1, today - 2]);
    await enterDirect(show, whole, groomA, user);
    await enterDirect(show, broken, groomB, user);
    await prisma.horse.update({ where: { id: broken.id }, data: { conformationScores: { head: 60 } } });

    const runNight = new Date();
    expect(await settleDueConformationShows({ now: runNight, showIds: [show.id], rng: fixed(0.5) })).toBe(0);
    let showRow = await prisma.show.findUnique({ where: { id: show.id } });
    expect(showRow.status).toBe('closed');
    expect(showRow.stagedOrdering.kind).toBe('conformationHold');
    expect(await resultsOf(show.id)).toEqual([]);

    // Still broken the next night: still held.
    const nextNight = new Date(runNight.getTime() + dayMs);
    expect(await executeConformationShow(show.id, { now: nextNight, rng: fixed(0.95) })).toEqual([]);

    // Life goes on for the whole horse; none of it may reach the held class.
    await prisma.horse.update({ where: { id: whole.id }, data: { bondScore: 100 } });
    await groomOn(whole, groomA, [today - 3, today - 4]);
    // An admin restores the broken horse from its saved record.
    await prisma.horse.update({ where: { id: broken.id }, data: { conformationScores: regions(60) } });

    const later = new Date(runNight.getTime() + 2 * dayMs);
    expect(await settleDueConformationShows({ now: later, showIds: [show.id], rng: fixed(0.95) })).toBe(1);
    showRow = await prisma.show.findUnique({ where: { id: show.id } });
    expect(showRow.status).toBe('completed');
    expect(showRow.stagedOrdering).toBeNull();

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect(byHorse.get(whole.id).scoreInputs).toMatchObject({ bond: 50, turnout: { days: 2 }, luckPercent: 6 });
    expect(byHorse.get(broken.id).scoreInputs).toMatchObject({ conformation: 60, repaired: ['conformation'] });
    expect(byHorse.get(whole.id).placement).toBe(1);
    expect(byHorse.get(whole.id).horsePointsAwarded).toBe(10);
  }, 120000);

  it('withdraws a horse no saved record restores within 7 days: fee back, no award, not in the field', async () => {
    const { user: host } = await makeUser(1000);
    const entrants = [];
    for (let i = 0; i < 2; i++) {
      const { user, token } = await makeUser(1000);
      const horse = await makeHorse(user, { conformationScores: regions(70 - i * 10) });
      const groom = await makeGroom(user, []);
      await assign(groom, horse, user, new Date(Date.now() - 5 * dayMs));
      entrants.push({ user, token, horse, groom });
    }
    const entryFee = 75;
    const closeDate = new Date(Date.now() + 7 * dayMs);
    const show = await createTestShow({
      name: `${prefix}-paid-${tag}`,
      discipline: 'Conformation',
      showType: 'conformation',
      status: 'open',
      entryFee,
      prize: 0,
      levelMin: 1,
      levelMax: 10,
      openDate: new Date(Date.now() - 60 * 60 * 1000),
      closeDate,
      runDate: closeDate,
      hostUserId: host.id,
      createdByUserId: host.id,
    });
    for (const e of entrants) {
      const res = await request(app)
        .post('/api/v1/competition/conformation/enter')
        .set('Authorization', `Bearer ${e.token}`)
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ horseId: e.horse.id, groomId: e.groom.id, showId: show.id });
      expect(res.status).toBe(201);
    }
    const entry = await prisma.showEntry.findFirst({ where: { showId: show.id, horseId: entrants[0].horse.id } });
    expect(entry.groomSnapshot).toEqual({
      id: entrants[0].groom.id,
      name: entrants[0].groom.name,
      showHandling: { points: 17.5, temperament: 0, breed: 0, traits: 0 },
    });
    // The week passes; the second horse's gaits are found broken.
    await prisma.show.update({
      where: { id: show.id },
      data: { openDate: noonOf(today - 8), closeDate: noonOf(today - 1), runDate: noonOf(today - 1) },
    });
    const [kept, lost] = entrants;
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: { walk: 70 } } });

    const runNight = new Date();
    expect(await executeConformationShow(show.id, { now: runNight, rng: fixed(0.5) })).toEqual([]);

    const deadline = new Date(runNight.getTime() + 7 * dayMs + 60 * 1000);
    const results = await executeConformationShow(show.id, { now: deadline, rng: fixed(0.5) });
    expect(results.map(r => [r.horseId, r.placement, r.horsePoints])).toEqual([[kept.horse.id, 1, 10]]);

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect(byHorse.get(lost.horse.id)).toMatchObject({ placement: null, horsePointsAwarded: 0 });
    expect(byHorse.get(lost.horse.id).scoreInputs).toMatchObject({ withdrawn: true, broken: ['gaits'] });
    expect(await horseRow(lost.horse.id)).toMatchObject({ horseXp: 0, titlePoints: 0 });

    const money = async id => (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money;
    expect(await money(lost.user.id)).toBe(1000);
    expect(await money(kept.user.id)).toBe(1000 - entryFee);
    expect(await money(host.id)).toBe(1000 + entryFee);
    expect((await prisma.show.findUnique({ where: { id: show.id } })).feeEscrow).toBe(0);
  }, 120000);

  it('scores a held class with the luck rolled on its run night, never a later roll (Equoria-308qh, C-8/C-15)', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const horses = [];
    for (const score of [70, 60]) {
      const horse = await makeHorse(user, { conformationScores: regions(score) });
      const groom = await makeGroom(user, []);
      await assign(groom, horse, user);
      await enterDirect(show, horse, groom, user);
      horses.push(horse);
    }
    const [steady, repairedHorse] = horses;
    await prisma.horse.update({ where: { id: repairedHorse.id }, data: { conformationScores: { head: 60 } } });

    // Run night: luck 1 + floor(0.5 x 10) = 6 for every entry, stored with the hold.
    const runNight = new Date();
    expect(await settleDueConformationShows({ now: runNight, showIds: [show.id], rng: fixed(0.5) })).toBe(0);
    const held = await prisma.show.findUnique({ where: { id: show.id } });
    expect(held.stagedOrdering.entries.map(e => e.luckPercent)).toEqual([6, 6]);

    // Publication night: a source that would roll 10 must change nothing.
    await prisma.horse.update({ where: { id: repairedHorse.id }, data: { conformationScores: regions(60) } });
    const later = new Date(runNight.getTime() + dayMs);
    expect(await settleDueConformationShows({ now: later, showIds: [show.id], rng: fixed(0.95) })).toBe(1);

    for (const row of await resultsOf(show.id)) {
      expect(row.scoreInputs.luckPercent).toBe(6);
      expect(Number(row.score)).toBe(calculateConformationShowScore(row.scoreInputs).finalScore);
    }
    const repaired = (await resultsOf(show.id)).find(r => r.horseId === repairedHorse.id);
    expect(repaired.scoreInputs).toMatchObject({ repaired: ['conformation'], luckPercent: 6 });
    expect(steady.id).not.toBe(repairedHorse.id);
  }, 120000);
});
