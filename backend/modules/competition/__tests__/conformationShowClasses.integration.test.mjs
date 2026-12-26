/**
 * A Conformation Show is judged in four age classes (Equoria-ywt9y.1; owner rulings
 * Q-DESK-880, Q-DESK-991 and Q-DESK-1058: "each Conformation Show class pays out the entry
 * fees of its own horses, 50/30/20; a horse alone in its class gets its 100 EQ back").
 *
 * The server decides each horse's class from its age on the show night. Real entry over
 * HTTP and through the entry transaction, real settlement, real database; the luck source
 * is the only seam. Failures are forced inside Postgres, never by a stand-in.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { executeConformationShow, settleDueConformationShows } from '../services/conformationShowService.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  expectNothingHeld,
  experience,
  experienceOf,
  ledgerOf,
  moneyOf,
  monthlyEarningsOf,
  prizesOf,
  readShow,
  regions,
  resultsOf,
  winningsOf,
} from './helpers/conformationPayoutFixtures.mjs';

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const intMax = 2147483647;
const startMoney = 1000;
const fee = 100;
const origin = 'http://localhost:3000';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const themeMonthKey = '2098-03';
const weekKey = '2098-03-03';
const weeklyRunAt = new Date('2098-03-05T12:00:00-05:00');

const fixtures = createConformationPayoutFixtures('TestFixture-ywt9yclass');
const setIds = [];
const today = gameDayIndex(new Date());
const settle = (show, { now = new Date(), rng = evenLuck } = {}) => executeConformationShow(show.id, { now, rng });

/** A horse this many days old on game day `onDay`, with the age the birthday job has stored today. */
function daysOldOn(days, onDay) {
  const birthDay = onDay - days;
  return {
    dateOfBirth: new Date(birthDay * dayMs),
    age: Math.max(0, Math.floor((today - birthDay) / 7)),
  };
}
const aged = years => daysOldOn(years * 7, today);
const [foal, youngster, adult, veteran] = [1, 2, 8, 16].map(aged);

/** Results by class key, each class best place first. */
async function resultsByClass(showId) {
  const byClass = {};
  for (const row of await resultsOf(showId)) {
    (byClass[row.statGains?.ageClass] ??= []).push(row);
  }
  return byClass;
}

/** A due show holding the fees of one entrant per { horse, score, owner } given. */
async function makeDueClasses(entryFee, specs, overrides = {}) {
  const show = await fixtures.makeShow(entryFee, overrides);
  const entrants = [];
  for (const spec of specs) {
    const entrant = await fixtures.makeEntrant(spec);
    await fixtures.enter(show, entrant);
    entrants.push(entrant);
  }
  expect((await readShow(show.id)).feeEscrow).toBe(specs.length * entryFee);
  await fixtures.close(show);
  return { show, entrants };
}

const moneyOfAll = entrants => Promise.all(entrants.map(e => moneyOf(e.owner.id)));
const breakHorse = ({ horse }) =>
  prisma.horse.update({ where: { id: horse.id }, data: { conformationScores: { head: 60 } } });
const mendHorse = ({ horse }, score) =>
  prisma.horse.update({ where: { id: horse.id }, data: { conformationScores: regions(score) } });

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'TFywt9y-theme' },
  });
  const set = await makeWeeklySet(prisma, {
    themeId: theme.id,
    weekKey,
    unlockCount: 1,
    entries: [['topThreeFinish', 5]],
  });
  setIds.push(set.id);
}, 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await removeWeeklyFixtures(prisma, { setIds, themeMonthKey });
  await fixtures.cleanup();
}, 60000);

describe('the class is the age on the show night, over HTTP', () => {
  let csrf;
  beforeAll(async () => {
    csrf = await fetchCsrf(app);
  }, 60000);

  const as = (player, req) =>
    req
      .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email })}`)
      .set('Origin', origin);
  const enterOverHttp = (show, { owner, horse, groom }, extra = {}) =>
    as(owner, request(app).post('/api/v1/competition/conformation/enter'))
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, groomId: groom.id, showId: show.id, ...extra });
  const eligibility = ({ owner, horse }, query = '') =>
    as(owner, request(app).get(`/api/v1/competition/conformation/eligibility/${horse.id}${query}`));

  /** An open show that closes at noon in six days, so it is judged seven days from today. */
  const showNight = today + 7;
  const openShow = () => {
    const closeDate = new Date(startOfGameDayIndex(showNight - 1).getTime() + 12 * hourMs);
    return fixtures.makeShow(fee, { closeDate, runDate: closeDate });
  };

  it('every boundary birthday is told at entry and judged in the same class, two days late', async () => {
    const show = await openShow();
    const owner = await fixtures.makePlayer(startMoney);
    const table = [
      // [days old on show night, class name, class key, score]
      [13, 'Foals and Yearlings', 'foalsAndYearlings', 50],
      [14, 'Youngstock', 'youngstock', 80],
      [20, 'Youngstock', 'youngstock', 60],
      [21, 'Adults', 'adults', 80],
      [104, 'Adults', 'adults', 60],
      [105, 'Veterans', 'veterans', 95],
      [146, 'Veterans', 'veterans', 80],
      // 20 at entry and 21 before the show night: it entered in time, so it stays.
      [147, 'Veterans', 'veterans', 65],
      [153, 'Veterans', 'veterans', 50],
    ];
    const entered = [];
    for (const [days, name, key, score] of table) {
      const entrant = await fixtures.makeEntrant({ owner, score, horse: daysOldOn(days, showNight) });
      const before = await eligibility(entrant, `?showId=${show.id}`);
      expect([before.status, before.body.data?.ageClass]).toEqual([200, name]);
      // A class sent by the player is ignored.
      const entry = await enterOverHttp(show, entrant, { ageClass: 'adults', className: 'Foals and Yearlings' });
      expect([entry.status, entry.body.data?.ageClass]).toEqual([201, name]);
      entered.push({ ...entrant, key, days });
    }
    expect(await moneyOf(owner.id)).toBe(startMoney - table.length * fee);

    // Two nights late, after the nightly birthday job has stored every age.
    for (const { horse, days } of entered) {
      await prisma.horse.update({ where: { id: horse.id }, data: { age: Math.floor((days + 2) / 7) } });
    }
    await settle(show, { now: new Date(startOfGameDayIndex(showNight + 2).getTime() + 3 * hourMs) });

    const judged = new Map((await resultsOf(show.id)).map(r => [r.horseId, r.statGains.ageClass]));
    expect(entered.map(e => [e.days, judged.get(e.horse.id)])).toEqual(entered.map(e => [e.days, e.key]));
    const byClass = await resultsByClass(show.id);
    expect(
      Object.fromEntries(Object.entries(byClass).map(([key, rows]) => [key, rows.map(r => Number(r.prizeWon))])),
    ).toEqual({
      foalsAndYearlings: [100],
      youngstock: [125, 75],
      adults: [125, 75],
      veterans: [200, 120, 80, 0],
    });
    // One player entered them all: every coin is back.
    expect(await moneyOf(owner.id)).toBe(startMoney);
    await expectNothingHeld(show.id);
  }, 180000);

  it('eligibility without a show gives the class for today; a show that is not one is refused', async () => {
    const show = await openShow();
    const entrant = await fixtures.makeEntrant({ horse: daysOldOn(14, showNight) });
    expect((await eligibility(entrant)).body.data.ageClass).toBe('Foals and Yearlings');
    expect((await eligibility(entrant, `?showId=${show.id}`)).body.data.ageClass).toBe('Youngstock');
    expect((await eligibility(entrant, '?showId=abc')).status).toBe(400);
    expect((await eligibility(entrant, '?showId=2147483000')).status).toBe(400);
  }, 60000);

  it.each([
    ['is 21', { ...aged(21), age: 21 }],
    ['turned 21 today, before the birthday job stored it', { ...aged(21), age: 20 }],
  ])(
    'a mare in foal that %s is refused, and nothing is written',
    async (_label, age) => {
      const show = await openShow();
      const mare = await fixtures.makeEntrant({ horse: { ...age, sex: 'Mare', inFoalSinceDate: new Date() } });

      const before = await eligibility(mare, `?showId=${show.id}`);
      expect(before.body.data).toMatchObject({ eligible: false, ageClass: null });
      expect(before.body.data.errors).toEqual(['Horses over 20 years old cannot compete']);
      expect((await enterOverHttp(show, mare)).status).toBe(400);
      // The entry transaction decides it again: the request's own check is only a fast refusal.
      await expect(fixtures.enter(show, mare)).rejects.toMatchObject({ code: 'conformationIneligible' });

      expect(await moneyOf(mare.owner.id)).toBe(startMoney);
      expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(0);
      expect((await readShow(show.id)).feeEscrow).toBe(0);
    },
    60000,
  );
});

describe('each class is a show of its own', () => {
  it('classes of one, two, three and five each pay their own fees, to the last coin', async () => {
    // 33 EQ a horse: no class but the first divides evenly.
    const entryFee = 33;
    const scores = [95, 80, 65, 50, 35];
    const sizes = [
      ['foalsAndYearlings', foal, 1],
      ['youngstock', youngster, 2],
      ['adults', adult, 3],
      ['veterans', veteran, 5],
    ];
    const { show, entrants } = await makeDueClasses(
      entryFee,
      sizes.flatMap(([, horse, count]) => scores.slice(0, count).map(score => ({ horse, score }))),
    );

    await settle(show);

    const byClass = await resultsByClass(show.id);
    const paid = {
      foalsAndYearlings: [33],
      youngstock: [42, 24],
      adults: [51, 29, 19],
      veterans: [83, 49, 33, 0, 0],
    };
    expect(Object.keys(byClass).sort()).toEqual(Object.keys(paid).sort());
    let next = 0;
    for (const [key, , count] of sizes) {
      const rows = byClass[key];
      const field = entrants.slice(next, next + count);
      next += count;
      expect(rows.map(r => r.horseId)).toEqual(field.map(e => e.horse.id));
      expect(rows.map(r => r.placement)).toEqual([1, 2, 3, 4, 5].slice(0, count));
      expect(rows.map(r => r.statGains.ribbon)).toEqual(['Blue', 'Red', 'Yellow', 'White', 'White'].slice(0, count));
      expect(rows.map(r => r.horsePointsAwarded)).toEqual([10, 5, 3, 1, 1].slice(0, count));
      expect(rows.map(r => Number(r.prizeWon))).toEqual(paid[key]);
      expect(paid[key].reduce((sum, p) => sum + p, 0)).toBe(count * entryFee);
      for (const [i, { owner, horse }] of field.entries()) {
        expect(await moneyOf(owner.id)).toBe(startMoney - entryFee + paid[key][i]);
        expect(await winningsOf(horse.id)).toBe(paid[key][i]);
        expect(await monthlyEarningsOf(owner.id)).toBe(paid[key][i]);
        expect(await experienceOf(owner.id)).toEqual(experience(...[20, 15, 10].slice(i, i + 1)));
        expect(await prisma.horse.findUnique({ where: { id: horse.id }, select: { titlePoints: true } })).toEqual({
          titlePoints: [10, 7, 5, 2, 2][i],
        });
      }
    }
    // What the entries put into the escrow account is what the prizes took out of it.
    const total = amounts => amounts.reduce((sum, a) => sum + a, 0);
    expect(total(await ledgerOf(show.id, 'showEntryFeeEscrow'))).toBe(11 * entryFee);
    expect(total(await ledgerOf(show.id, 'showPayoutPrize'))).toBe(11 * entryFee);
    await expectNothingHeld(show.id);

    // Prestige asks for five horses of five owners: the class counts, not the show's eleven.
    const prestige = await prisma.$queryRaw`
      SELECT "horseId", "fieldSize", "distinctOwnerCount", "prestigeValid"
      FROM "horse_prestige_events" WHERE "showId" = ${show.id}`;
    expect(prestige).toHaveLength(11);
    const classSizeOf = new Map(Object.values(byClass).flatMap(rows => rows.map(r => [r.horseId, rows.length])));
    for (const event of prestige) {
      const size = classSizeOf.get(event.horseId);
      expect(event).toMatchObject({ fieldSize: size, distinctOwnerCount: size, prestigeValid: size >= 5 });
    }
  }, 180000);

  it('a tie is rolled off inside its class; the same score in another class is no tie', async () => {
    const { show, entrants } = await makeDueClasses(0, [
      { horse: adult, score: 70 },
      { horse: veteran, score: 70 },
      { horse: veteran, score: 70 },
    ]);
    // Each groom's own hand with its horse is drawn at entry; the same for all three here.
    const showHandling = { points: 20, temperament: 0, breed: 0, traits: 0 };
    for (const { horse, groom } of entrants) {
      await prisma.showEntry.updateMany({
        where: { showId: show.id, horseId: horse.id },
        data: { groomSnapshot: { id: groom.id, name: groom.name, showHandling } },
      });
    }
    // Three luck rolls alike, then the veterans' roll-off: 1 against 10.
    const rolls = [0.5, 0.5, 0.5, 0.05, 0.95];
    const drawn = [];

    await settle(show, {
      rng: () => {
        drawn.push(rolls[drawn.length]);
        return drawn.at(-1);
      },
    });

    expect(drawn).toEqual(rolls);
    const { adults, veterans } = await resultsByClass(show.id);
    expect(adults.map(r => [r.horseId, r.placement, r.scoreInputs.tieRolls])).toEqual([[entrants[0].horse.id, 1, []]]);
    expect(veterans.map(r => [r.horseId, r.placement, r.scoreInputs.tieRolls])).toEqual([
      [entrants[2].horse.id, 1, [{ round: 1, roll: 10 }]],
      [entrants[1].horse.id, 2, [{ round: 1, roll: 1 }]],
    ]);
  }, 120000);

  it('one player first in two classes gets both prizes and both awards, and one weekly task credit', async () => {
    const owner = await fixtures.makePlayer(startMoney);
    const { show, entrants } = await makeDueClasses(fee, [
      { owner, horse: youngster, score: 95 },
      { owner, horse: veteran, score: 95 },
      { horse: veteran, score: 50 },
    ]);

    await settle(show, { now: weeklyRunAt });

    expect(await moneyOf(owner.id)).toBe(startMoney - 2 * fee + 100 + 125);
    expect(await moneyOf(entrants[2].owner.id)).toBe(startMoney - fee + 75);
    expect(await experienceOf(owner.id)).toEqual(experience(20, 20));
    const credits = await prisma.weeklyTaskProgress.findMany({
      where: { task: { setId: { in: setIds } } },
      select: { userId: true, subjectKey: true },
      orderBy: { userId: 'asc' },
    });
    expect(credits).toEqual(
      [owner.id, entrants[2].owner.id].sort().map(userId => ({ userId, subjectKey: `show:${show.id}` })),
    );
    await expectNothingHeld(show.id);
  }, 120000);

  it('a show that opened free moves no coins in any class, and still gives experience', async () => {
    const { show, entrants } = await makeDueClasses(0, [
      { horse: foal, score: 60 },
      { horse: adult, score: 60 },
    ]);

    await settle(show);

    expect(await prizesOf(show.id)).toEqual([null, null]);
    expect(await moneyOfAll(entrants)).toEqual([startMoney, startMoney]);
    for (const { owner } of entrants) {
      expect(await experienceOf(owner.id)).toEqual(experience(20));
      expect(await prisma.userTransaction.count({ where: { userId: owner.id } })).toBe(0);
    }
    await expectNothingHeld(show.id);
  }, 120000);
});

describe('broken, withdrawn and deleted horses', () => {
  const runNight = new Date();
  const eightDaysOn = new Date(runNight.getTime() + 7 * dayMs + 60 * 1000);

  it('a withdrawn horse has its own fee back, and its class shares only what the others paid', async () => {
    const { show, entrants } = await makeDueClasses(fee, [
      { horse: adult, score: 95 },
      { horse: adult, score: 80 },
      { horse: adult, score: 65 },
      { horse: veteran, score: 95 },
      { horse: veteran, score: 80 },
      { horse: foal, score: 95 },
    ]);
    // The best adult, and the only foal: that class ends up empty.
    await breakHorse(entrants[0]);
    await breakHorse(entrants[5]);

    expect(await settle(show, { now: runNight })).toEqual([]);
    // One broken horse holds every class: nobody is paid yet.
    expect(await readShow(show.id)).toMatchObject({ status: 'closed', feeEscrow: 6 * fee });
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);
    await settle(show, { now: eightDaysOn });

    expect(await moneyOfAll(entrants)).toEqual([1000, 1025, 975, 1025, 975, 1000]);
    const placed = (await resultsOf(show.id)).filter(r => r.placement !== null);
    expect(placed.map(r => r.horseId).sort((a, b) => a - b)).toEqual(entrants.slice(1, 5).map(e => e.horse.id));
    expect(await experienceOf(entrants[5].owner.id)).toEqual(experience());
    await expectNothingHeld(show.id);
  }, 120000);

  it('a hosted show whose held fees cannot cover a withdrawn horse stays held, and settles once they can', async () => {
    const host = await fixtures.makePlayer(0);
    const { show, entrants } = await makeDueClasses(
      fee,
      [
        { horse: adult, score: 95 },
        { horse: adult, score: 80 },
      ],
      { hostUserId: host.id, createdByUserId: host.id },
    );
    await breakHorse(entrants[1]);
    await settle(show, { now: runNight });
    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: fee - 1 } });

    await expect(settle(show, { now: eightDaysOn })).rejects.toThrow(/could not cover/);

    const held = await readShow(show.id);
    expect(held).toMatchObject({ status: 'closed', feeEscrow: fee - 1 });
    expect(held.stagedOrdering.kind).toBe('conformationHold');
    expect(await resultsOf(show.id)).toEqual([]);
    expect(await moneyOf(host.id)).toBe(0);
    expect(await moneyOfAll(entrants)).toEqual([startMoney - fee, startMoney - fee]);

    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: 2 * fee } });
    await settle(show, { now: eightDaysOn });
    expect(await moneyOf(host.id)).toBe(fee);
    expect(await moneyOfAll(entrants)).toEqual([startMoney - fee, startMoney]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('a horse deleted before the show night leaves its fee to the biggest class, so no coin is burned', async () => {
    const { show, entrants } = await makeDueClasses(fee, [
      { horse: adult, score: 95 },
      { horse: adult, score: 80 },
      { horse: veteran, score: 95 },
      { horse: foal, score: 95 },
    ]);
    await prisma.horse.delete({ where: { id: entrants[3].horse.id } });

    await settle(show);

    // Adults: 200 of their own and the 100 left behind, 62.5/37.5.
    expect(await moneyOfAll(entrants)).toEqual([900 + 188, 900 + 112, 1000, 900]);
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([188, 112, 100]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('a horse deleted while the show is held keeps its place in its class, and its player is paid', async () => {
    const { show, entrants } = await makeDueClasses(fee, [
      { horse: veteran, score: 95 },
      { horse: veteran, score: 80 },
      { horse: adult, score: 95 },
    ]);
    await breakHorse(entrants[2]);
    await settle(show, { now: runNight });
    await prisma.horse.delete({ where: { id: entrants[0].horse.id } });
    await mendHorse(entrants[2], 70);

    await settle(show, { now: new Date(runNight.getTime() + dayMs) });

    expect(await moneyOfAll(entrants)).toEqual([1025, 975, 1000]);
    expect(await experienceOf(entrants[0].owner.id)).toEqual(experience(20));
    const { veterans, adults } = await resultsByClass(show.id);
    expect(veterans.map(r => [r.horseId, r.placement])).toEqual([[entrants[1].horse.id, 2]]);
    expect(adults.map(r => [r.horseId, r.placement])).toEqual([[entrants[2].horse.id, 1]]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('a show held before there were classes is judged in the classes of its show night', async () => {
    const { show, entrants } = await makeDueClasses(fee, [
      // 104 days old on the show night (today) and 105 the day after, when it settles.
      { horse: daysOldOn(104, today), score: 60 },
      { horse: daysOldOn(105, today), score: 95 },
      { horse: adult, score: 95 },
      { horse: veteran, score: 60 },
    ]);
    await breakHorse(entrants[2]);
    await settle(show, { now: runNight });
    const { stagedOrdering } = await readShow(show.id);
    const asHeldBefore = stagedOrdering.entries.map(({ ageClass: _ageClass, ...entry }) => entry);
    await prisma.show.update({
      where: { id: show.id },
      data: { stagedOrdering: { ...stagedOrdering, entries: asHeldBefore } },
    });
    await mendHorse(entrants[2], 95);
    // A deleted horse's class cannot be known any more: its fee goes back to its player.
    await prisma.horse.delete({ where: { id: entrants[3].horse.id } });

    await settle(show, { now: new Date(runNight.getTime() + dayMs) });

    const { adults, veterans } = await resultsByClass(show.id);
    expect(adults.map(r => r.horseId)).toEqual([entrants[2].horse.id, entrants[0].horse.id]);
    expect(veterans.map(r => r.horseId)).toEqual([entrants[1].horse.id]);
    expect(await moneyOfAll(entrants)).toEqual([975, 1000, 1025, 1000]);
    await expectNothingHeld(show.id);
  }, 120000);
});

describe('exactly once, or not at all', () => {
  it('a failure while the second class is paid undoes the first; then two runs at once pay once', async () => {
    const { show, entrants } = await makeDueClasses(fee, [
      { horse: foal, score: 95 },
      { horse: foal, score: 80 },
      { horse: veteran, score: 95 },
      { horse: veteran, score: 80 },
    ]);
    // Adding the last horse's prize to its lifetime winnings overflows inside Postgres.
    const last = { where: { id: entrants[3].horse.id } };
    await prisma.horse.update({ ...last, data: { totalEarnings: intMax } });
    const failure = await settle(show).then(
      () => null,
      error => error.message,
    );
    expect(failure).toMatch(/int4|integer|out of range/i);
    expect(await readShow(show.id)).toMatchObject({ status: 'open', feeEscrow: 4 * fee, prizeEscrow: 0, prize: 0 });
    expect(await moneyOfAll(entrants)).toEqual([900, 900, 900, 900]);
    expect(await resultsOf(show.id)).toEqual([]);

    await prisma.horse.update({ ...last, data: { totalEarnings: 0 } });
    const runs = await Promise.allSettled([settle(show), settle(show)]);
    expect(runs.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await settleDueConformationShows({ showIds: [show.id], rng: evenLuck })).toBe(0);

    expect(await moneyOfAll(entrants)).toEqual([1025, 975, 1025, 975]);
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([125, 125, 75, 75]);
    for (const [i, { owner }] of entrants.entries()) {
      expect(await experienceOf(owner.id)).toEqual(experience(i % 2 ? 15 : 20));
    }
    await expectNothingHeld(show.id);
  }, 120000);

  it.each([
    ['open', false],
    ['held for a broken horse', true],
  ])(
    'an owner cancel of a show that is %s gives every fee back once and pays no class',
    async (_label, held) => {
      const { show, entrants } = await makeDueClasses(fee, [
        { horse: foal, score: 95 },
        { horse: adult, score: 95 },
        { horse: adult, score: 80 },
        { horse: veteran, score: 95 },
      ]);
      if (held) {
        await breakHorse(entrants[1]);
        await settle(show);
        expect((await readShow(show.id)).status).toBe('closed');
      }

      expect(await cancelShowByOwner(show.id)).toMatchObject({ refundedEntries: 4, feesRefunded: 4 * fee });
      await expect(cancelShowByOwner(show.id)).rejects.toMatchObject({ code: 'showAlreadyCancelled' });
      await expect(settle(show)).rejects.toThrow('Show already executed');

      expect(await moneyOfAll(entrants)).toEqual([startMoney, startMoney, startMoney, startMoney]);
      expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);
      expect(await readShow(show.id)).toMatchObject({ status: 'cancelled', feeEscrow: 0, prizeEscrow: 0 });
      expect(await resultsOf(show.id)).toEqual([]);
    },
    120000,
  );
});
