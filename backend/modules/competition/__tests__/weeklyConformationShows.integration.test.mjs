/**
 * The game opens two new Conformation Shows every week (Equoria-f9wan; owner
 * rulings Q-DESK-879 and Q-DESK-976), at 100 EQ a horse (Q-DESK-1054, Equoria-cjz1j.2).
 *
 * Real app, JWT, CSRF and database, no mocks. The scheduling cases run in weeks
 * of 2035, which belong to this file; the entry case uses the current week,
 * because the entry route reads the real clock. A run that was killed leaves its
 * shows behind, so the file clears them before it starts, not only when it ends.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { runWeeklyConformationShows } from '../../../services/jobs/weeklyConformationShowsJob.mjs';
import { settleDueConformationShows } from '../services/conformationShowService.mjs';
import { getResultsByUser } from '../services/resultModelService.mjs';

const fixturePrefix = 'TestFixture-f9wan';
const origin = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();

/** Q-DESK-1054: "costs 100 EQ a horse". */
const weeklyFee = 100;

// Monday June 4, 2035, 00:12 Eastern (EDT, UTC-4): the week's first run.
const mondayRun = new Date('2035-06-04T04:12:00.000Z');
const testWeeks = ['May 28, 2035', 'June 4, 2035', 'June 11, 2035', 'October 29, 2035', 'November 5, 2035'];

const run = now => runWeeklyConformationShows({ now });
const showsOfWeek = weekOf =>
  prisma.show.findMany({ where: { name: { contains: `, week of ${weekOf}` } }, orderBy: { name: 'asc' } });
const namesOf = shows => shows.map(show => show.name);
const pairNames = weekOf => [`Conformation Show One, week of ${weekOf}`, `Conformation Show Two, week of ${weekOf}`];

const gameHeld = { showType: 'conformation', hostUserId: null, createdByUserId: null, createdByClubId: null };

/** Every show the game holds that opened in the week of June 4, 2035, whatever its name now. */
const gameShowsOfJune4 = () =>
  prisma.show.findMany({
    where: {
      ...gameHeld,
      openDate: { gte: new Date('2035-06-04T04:00:00.000Z'), lt: new Date('2035-06-11T04:00:00.000Z') },
    },
    orderBy: { id: 'asc' },
  });
const rename = (show, name) => prisma.show.update({ where: { id: show.id }, data: { name } });
const hourly = hour => new Date(mondayRun.getTime() + hour * 60 * 60 * 1000);

async function deleteWeeks(weeks) {
  await prisma.show.deleteMany({
    where: {
      OR: [
        ...weeks.map(weekOf => ({ name: { contains: `, week of ${weekOf}` } })),
        // Renamed ones: this file's shows are the only game-held ones that open in 2035.
        {
          ...gameHeld,
          openDate: { gte: new Date('2035-01-01T05:00:00.000Z'), lt: new Date('2036-01-01T05:00:00.000Z') },
        },
      ],
    },
  });
}

/** Weekly shows a killed run opened on the real clock. Their entries and results go with them. */
async function deleteLeftoverRealWeeks() {
  const leftovers = await prisma.show.findMany({
    where: {
      ...gameHeld,
      openDate: { lte: new Date() },
      OR: [
        { name: { startsWith: 'Conformation Show One, week of ' } },
        { name: { startsWith: 'Conformation Show Two, week of ' } },
        { weeklyConformationSlot: { not: null } },
      ],
    },
    select: { id: true },
  });
  const ids = leftovers.map(({ id }) => id);
  await releaseShowEscrow(ids);
  await prisma.show.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(deleteLeftoverRealWeeks);
beforeEach(() => deleteWeeks(testWeeks));

afterAll(async () => {
  cleanup.add(() => deleteWeeks(testWeeks), 'weekly shows');
  cleanup.add(() => cleanupTestData(), 'cleanupTestData');
  await cleanup.run();
}, 60000);

describe('the weekly pair', () => {
  it('opens exactly two game-held shows, taking entries for seven days', async () => {
    const { opened } = await run(mondayRun);

    const shows = await showsOfWeek('June 4, 2035');
    expect(namesOf(shows)).toEqual(pairNames('June 4, 2035'));
    expect(opened.map(show => show.id).sort()).toEqual(shows.map(show => show.id).sort());
    const closeDate = new Date('2035-06-11T04:12:00.000Z');
    for (const show of shows) {
      expect(show).toMatchObject({
        showType: 'conformation',
        discipline: 'Conformation',
        status: 'open',
        openDate: mondayRun,
        closeDate,
        runDate: closeDate,
        hostUserId: null,
        createdByUserId: null,
        createdByClubId: null,
        entryFee: weeklyFee,
        prize: 0,
        prizeEscrow: 0,
        feeEscrow: 0,
      });
    }
  });

  it('a rerun in the same week opens nothing', async () => {
    await run(mondayRun);
    const first = await showsOfWeek('June 4, 2035');

    const hourLater = await run(new Date('2035-06-04T05:12:00.000Z'));
    const lastMinute = await run(new Date('2035-06-11T03:59:59.000Z'));

    expect(hourLater.opened).toEqual([]);
    expect(lastMinute.opened).toEqual([]);
    expect(await showsOfWeek('June 4, 2035')).toEqual(first);
  });

  it('shows that opened free stay free, and only the ones opened after them cost 100 EQ', async () => {
    // The week's pair as the server before the fee opened it (Q-DESK-801: a fee never changes).
    const { opened } = await run(mondayRun);
    await prisma.show.updateMany({
      where: { id: { in: opened.map(({ id }) => id) } },
      data: { entryFee: 0 },
    });
    const free = await gameShowsOfJune4();

    expect((await run(hourly(1))).opened).toEqual([]);
    expect(await gameShowsOfJune4()).toEqual(free);
    expect(free.map(show => show.entryFee)).toEqual([0, 0]);

    const nextWeek = await run(new Date('2035-06-11T04:12:00.000Z'));
    expect(nextWeek.opened.map(show => show.entryFee)).toEqual([weeklyFee, weeklyFee]);
    expect(await gameShowsOfJune4()).toEqual(free);
  });

  it('runs at the same moment open two shows between them', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => run(mondayRun)));

    expect(results.flatMap(result => result.opened)).toHaveLength(2);
    expect(namesOf(await showsOfWeek('June 4, 2035'))).toEqual(pairNames('June 4, 2035'));
  });

  it('a week whose Monday runs were missed gets its pair from the next run', async () => {
    const thursday = new Date('2035-06-07T18:12:00.000Z');
    await run(thursday);

    const shows = await showsOfWeek('June 4, 2035');
    expect(namesOf(shows)).toEqual(pairNames('June 4, 2035'));
    for (const show of shows) {
      expect(show.openDate).toEqual(thursday);
      expect(show.closeDate).toEqual(new Date('2035-06-14T18:12:00.000Z'));
    }
    // The next week still gets its own two.
    await run(new Date('2035-06-11T04:12:00.000Z'));
    expect(await showsOfWeek('June 11, 2035')).toHaveLength(2);
  });

  it('a run that stopped after one show is finished by the next', async () => {
    await run(mondayRun);
    const [showOne, showTwo] = await showsOfWeek('June 4, 2035');
    await prisma.show.delete({ where: { id: showTwo.id } });

    const { opened } = await run(new Date('2035-06-04T05:12:00.000Z'));

    expect(namesOf(opened)).toEqual([showTwo.name]);
    expect((await showsOfWeek('June 4, 2035'))[0].id).toBe(showOne.id);
  });

  it('a show that was cancelled is not opened again', async () => {
    const { opened } = await run(mondayRun);
    await prisma.show.update({ where: { id: opened[0].id }, data: { status: 'cancelled' } });

    expect((await run(new Date('2035-06-05T04:12:00.000Z'))).opened).toEqual([]);
  });

  it("a player's show holding the name does not cost the week a show", async () => {
    const { user } = await createTestUser({
      username: `${fixturePrefix}-host-${tag}`,
      email: `${fixturePrefix}-host-${tag}@example.com`,
    });
    const [firstName, secondName] = pairNames('June 4, 2035');
    await prisma.show.create({
      data: {
        name: firstName,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 1,
        entryFee: 10,
        prize: 100,
        runDate: new Date('2035-06-08T04:00:00.000Z'),
        createdByUserId: user.id,
        hostUserId: user.id,
      },
    });

    expect(namesOf((await run(mondayRun)).opened)).toEqual([`${firstName} (2)`, secondName]);
    expect((await run(mondayRun)).opened).toEqual([]);
  });

  it("runs at the same moment open two shows between them while a player's show holds the name", async () => {
    const { user } = await createTestUser({
      username: `${fixturePrefix}-race-${tag}`,
      email: `${fixturePrefix}-race-${tag}@example.com`,
    });
    const [firstName, secondName] = pairNames('June 4, 2035');
    const playerShow = await prisma.show.create({
      data: {
        name: firstName,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 1,
        entryFee: 10,
        prize: 100,
        runDate: new Date('2035-06-08T04:00:00.000Z'),
        createdByUserId: user.id,
        hostUserId: user.id,
      },
    });

    const results = await Promise.all(Array.from({ length: 6 }, () => run(mondayRun)));

    expect(results.flatMap(result => result.opened)).toHaveLength(2);
    expect(namesOf(await gameShowsOfJune4()).sort()).toEqual([`${firstName} (2)`, secondName]);
    expect(await prisma.show.findUnique({ where: { id: playerShow.id } })).toEqual(playerShow);
  });
});

describe('a show staff renamed is still one of the two', () => {
  it('one renamed: later runs open nothing', async () => {
    const { opened } = await run(mondayRun);
    await rename(opened[0], `${fixturePrefix}-Spring Classic-${tag}`);
    const before = await gameShowsOfJune4();

    expect((await run(hourly(1))).opened).toEqual([]);
    expect((await run(hourly(2))).opened).toEqual([]);
    expect(await gameShowsOfJune4()).toEqual(before);
    expect(before).toHaveLength(2);
  });

  it('both renamed: runs at the same moment open nothing, and the next week still gets its two', async () => {
    const { opened } = await run(mondayRun);
    await rename(opened[0], `${fixturePrefix}-Spring Classic-${tag}`);
    await rename(opened[1], `${fixturePrefix}-Summer Classic-${tag}`);

    const results = await Promise.all(Array.from({ length: 6 }, () => run(hourly(1))));

    expect(results.flatMap(result => result.opened)).toEqual([]);
    expect(await gameShowsOfJune4()).toHaveLength(2);
    expect((await run(new Date('2035-06-11T04:12:00.000Z'))).opened).toHaveLength(2);
  });

  it('one cancelled and renamed, the other renamed: neither is opened again', async () => {
    const { opened } = await run(mondayRun);
    await prisma.show.update({
      where: { id: opened[0].id },
      data: { status: 'cancelled', name: `${fixturePrefix}-Called Off-${tag}` },
    });
    await rename(opened[1], `${fixturePrefix}-Summer Classic-${tag}`);

    expect((await run(hourly(1))).opened).toEqual([]);
    expect(await gameShowsOfJune4()).toHaveLength(2);
  });

  it("one renamed to the other's name does not stand in for it", async () => {
    const [firstName, secondName] = pairNames('June 4, 2035');
    const { opened } = await run(mondayRun);
    await prisma.show.delete({ where: { id: opened[1].id } });
    await rename(opened[0], secondName);

    expect(namesOf((await run(hourly(1))).opened)).toEqual([`${secondName} (2)`]);
    expect((await run(hourly(2))).opened).toEqual([]);
    expect(await prisma.show.findUnique({ where: { name: firstName } })).toBeNull();
  });
});

describe("the show's place in the week", () => {
  it('is set when the show opens, and the database refuses a second show for it', async () => {
    const { opened } = await run(mondayRun);

    const places = await prisma.show.findMany({
      where: { id: { in: opened.map(({ id }) => id) } },
      select: { name: true, weeklyConformationSlot: true },
      orderBy: { name: 'asc' },
    });
    expect(places.map(show => show.weeklyConformationSlot)).toEqual(['2035-06-04/1', '2035-06-04/2']);
    await expect(
      prisma.show.create({
        data: {
          ...gameHeld,
          name: `${fixturePrefix}-double-${tag}`,
          discipline: 'Conformation',
          levelMin: 1,
          levelMax: 999,
          entryFee: 0,
          prize: 0,
          runDate: mondayRun,
          openDate: mondayRun,
          weeklyConformationSlot: '2035-06-04/1',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('is filled in for a show the server before this column opened during the deploy', async () => {
    const [firstName] = pairNames('June 4, 2035');
    const closeDate = new Date('2035-06-11T04:12:00.000Z');
    const earlier = await prisma.show.create({
      data: {
        ...gameHeld,
        name: firstName,
        discipline: 'Conformation',
        levelMin: 1,
        levelMax: 999,
        entryFee: 0,
        prize: 0,
        runDate: closeDate,
        openDate: mondayRun,
        closeDate,
      },
    });

    const results = await Promise.all(Array.from({ length: 6 }, () => run(hourly(1))));
    expect(results.flatMap(result => result.opened)).toHaveLength(1);
    await rename(earlier, `${fixturePrefix}-Spring Classic-${tag}`);

    expect((await run(hourly(2))).opened).toEqual([]);
    expect(await gameShowsOfJune4()).toHaveLength(2);
  });
});

describe('the Eastern week', () => {
  it('turns at Monday 00:00 Eastern, not at Monday UTC', async () => {
    // Sunday 23:59:59 Eastern is already Monday in UTC.
    await run(new Date('2035-06-04T03:59:59.000Z'));
    expect(await showsOfWeek('May 28, 2035')).toHaveLength(2);
    expect(await showsOfWeek('June 4, 2035')).toHaveLength(0);

    await run(new Date('2035-06-04T04:00:00.000Z'));
    expect(await showsOfWeek('May 28, 2035')).toHaveLength(2);
    expect(await showsOfWeek('June 4, 2035')).toHaveLength(2);
  });

  it('leaves no gap between two pairs in the week the clocks go back', async () => {
    // November 4, 2035 is a 25-hour day: 00:12 Eastern is 04:12Z, then 05:12Z.
    const nextMondayRun = new Date('2035-11-05T05:12:00.000Z');
    await run(new Date('2035-10-29T04:12:00.000Z'));
    await run(nextMondayRun);

    for (const show of await showsOfWeek('October 29, 2035')) {
      expect(show.closeDate).toEqual(nextMondayRun);
    }
    for (const show of await showsOfWeek('November 5, 2035')) {
      expect(show.openDate).toEqual(nextMondayRun);
    }
  });
});

describe('horses enter a weekly show', () => {
  let show;
  let entrant;
  let csrf;

  /** A player with this much EQ, and a horse with a groom for each label. */
  async function makeEntrant(label, money, horseCount = 1) {
    const { user, token } = await createTestUser({
      username: `${fixturePrefix}-${label}-${tag}`,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      money,
    });
    const entries = [];
    for (let n = 1; n <= horseCount; n += 1) {
      const horse = await createTestHorse({
        name: `${fixturePrefix}-${label}-horse${n}-${tag}`,
        userId: user.id,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        lastVettedDate: new Date(),
        temperament: 'Calm',
        bondScore: 40,
        conformationScores: {
          head: 70,
          neck: 70,
          shoulders: 70,
          back: 70,
          hindquarters: 70,
          legs: 70,
          hooves: 70,
          topline: 70,
        },
        gaitScores: { walk: 70, trot: 70, canter: 70, gallop: 70, gaiting: null },
      });
      const groom = await prisma.groom.create({
        data: { name: `${fixturePrefix}-${label}-groom${n}-${tag}`, personality: 'gentle', userId: user.id },
      });
      await prisma.groomAssignment.create({
        data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true },
      });
      cleanup.add(() => prisma.competitionResult.deleteMany({ where: { horseId: horse.id } }), 'competitionResult');
      cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: groom.id } }), 'assignment');
      entries.push({ horse, groom });
    }
    cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'groom');
    return { user, token, entries, horse: entries[0].horse, groom: entries[0].groom };
  }

  const enter = (player, { horse, groom } = player) =>
    request(app)
      .post('/api/v1/competition/conformation/enter')
      .set('Authorization', `Bearer ${player.token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, groomId: groom.id, showId: show.id });

  const moneyOf = async player =>
    Number((await prisma.user.findUnique({ where: { id: player.user.id }, select: { money: true } })).money);
  /** The player's ledger rows for this show, by category. */
  const ledgerOf = async (player, category) =>
    (await prisma.userTransaction.findMany({ where: { userId: player.user.id, category } }))
      .filter(row => Number(row.metadata?.showId) === show.id)
      .map(row => Number(row.amount));
  const escrowOf = () =>
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true, prizeEscrow: true } });

  beforeAll(async () => {
    entrant = await makeEntrant('entrant', 500);
    csrf = await fetchCsrf(app);

    // Make sure of this week's pair, then read one back through the player's own list.
    const { opened } = await runWeeklyConformationShows();
    const openedIds = opened.map(({ id }) => id);
    cleanup.add(async () => {
      await releaseShowEscrow(openedIds);
      await prisma.show.deleteMany({ where: { id: { in: openedIds } } });
    }, "this week's shows");
    const list = await request(app)
      .get('/api/v1/competition?showType=conformation&limit=100')
      .set('Authorization', `Bearer ${entrant.token}`)
      .set('Origin', origin);
    expect(list.status).toBe(200);
    show = list.body.data.find(({ name }) => name.startsWith('Conformation Show One, week of '));
  }, 60000);

  it('is in the open shows at 100 EQ', () => {
    expect(show).toMatchObject({ showType: 'conformation', status: 'open', entryFee: weeklyFee });
  });

  it('a player with 99 EQ is refused and nothing is written', async () => {
    const poor = await makeEntrant('poor', weeklyFee - 1);
    const before = await escrowOf();

    expect((await enter(poor)).status).toBe(402);

    expect(await moneyOf(poor)).toBe(weeklyFee - 1);
    expect(await escrowOf()).toEqual(before);
    expect(await prisma.showEntry.count({ where: { horseId: poor.horse.id } })).toBe(0);
    expect(await prisma.userTransaction.count({ where: { userId: poor.user.id } })).toBe(0);
  });

  it('takes 100 EQ once however often the button is pressed, holds it, and pays it all out after seven days', async () => {
    // Three presses at once, then one more: one entry, one fee.
    const presses = await Promise.all([enter(entrant), enter(entrant), enter(entrant)]);
    expect(presses.map(res => res.status).sort()).toEqual([201, 409, 409]);
    expect((await enter(entrant)).status).toBe(409);
    expect(await moneyOf(entrant)).toBe(500 - weeklyFee);
    expect(await ledgerOf(entrant, 'competitionEntry')).toEqual([weeklyFee]);
    expect(await escrowOf()).toEqual({ feeEscrow: weeklyFee, prizeEscrow: 0 });
    const entries = await prisma.showEntry.findMany({ where: { showId: show.id, horseId: entrant.horse.id } });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ userId: entrant.user.id, feePaid: weeklyFee, groomId: entrant.groom.id });

    // Two horses at once with EQ for one: one gets in, and the balance never goes below zero.
    const twoHorses = await makeEntrant('two', 150, 2);
    const both = await Promise.all(twoHorses.entries.map(pair => enter(twoHorses, pair)));
    expect(both.map(res => res.status).sort()).toEqual([201, 402]);
    expect(await moneyOf(twoHorses)).toBe(50);
    expect(await ledgerOf(twoHorses, 'competitionEntry')).toEqual([weeklyFee]);

    const third = await makeEntrant('third', weeklyFee);
    expect((await enter(third)).status).toBe(201);
    expect(await moneyOf(third)).toBe(0);
    expect(await escrowOf()).toEqual({ feeEscrow: 3 * weeklyFee, prizeEscrow: 0 });

    // The existing nightly settlement takes a show with no host.
    const closeDate = new Date(show.closeDate);
    const justBefore = new Date(closeDate.getTime() - 1);
    expect(await settleDueConformationShows({ now: justBefore, showIds: [show.id] })).toBe(0);
    expect(await settleDueConformationShows({ now: closeDate, showIds: [show.id] })).toBe(1);

    // 300 EQ of fees, 50/30/20 (Q-DESK-1054): all of it back out, to whoever placed.
    const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    const prizeByPlace = Object.fromEntries(results.map(r => [r.placement, Number(r.prizeWon)]));
    expect(prizeByPlace).toEqual({ 1: 150, 2: 90, 3: 60 });
    const balanceAfterEntry = new Map([
      [entrant, 400],
      [twoHorses, 50],
      [third, 0],
    ]);
    for (const [player, balance] of balanceAfterEntry) {
      const won = Number(results.find(r => r.entrantUserId === player.user.id).prizeWon);
      expect(await moneyOf(player)).toBe(balance + won);
      expect(await ledgerOf(player, 'showPayoutPrize')).toEqual([won]);
    }
    expect(await escrowOf()).toEqual({ feeEscrow: 0, prizeEscrow: 0 });
    expect((await prisma.show.findUnique({ where: { id: show.id } })).status).toBe('completed');
  }, 60000);

  it('never sends its place in the week to a player', async () => {
    const listed = [];
    for (let page = 1, totalPages = 1; page <= totalPages; page += 1) {
      const res = await request(app)
        .get(`/api/v1/shows?discipline=Conformation&status=completed&limit=50&page=${page}`)
        .set('Authorization', `Bearer ${entrant.token}`)
        .set('Origin', origin);
      expect(res.status).toBe(200);
      listed.push(...res.body.data.shows);
      ({ totalPages } = res.body.data.pagination);
    }
    expect(listed.map(({ id }) => id)).toContain(show.id);
    const results = await getResultsByUser(entrant.user.id);
    expect(results.map(result => result.show.id)).toEqual([show.id]);

    expect(JSON.stringify([listed, results])).not.toContain('weeklyConformationSlot');
    // The show really has one: it is left out, not missing.
    expect(await prisma.show.count({ where: { id: show.id, weeklyConformationSlot: { not: null } } })).toBe(1);
  });
});
