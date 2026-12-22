/**
 * The game opens two new Conformation Shows every week (Equoria-f9wan; owner
 * rulings Q-DESK-879 and Q-DESK-976).
 *
 * Real app, JWT, CSRF and database, no mocks. The scheduling cases run in weeks
 * of 2035, which belong to this file; the entry case uses the current week,
 * because the entry route reads the real clock.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { runWeeklyConformationShows } from '../../../services/jobs/weeklyConformationShowsJob.mjs';
import { settleDueConformationShows } from '../services/conformationShowService.mjs';

const fixturePrefix = 'TestFixture-f9wan';
const origin = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();

// Monday June 4, 2035, 00:12 Eastern (EDT, UTC-4): the week's first run.
const mondayRun = new Date('2035-06-04T04:12:00.000Z');
const testWeeks = ['May 28, 2035', 'June 4, 2035', 'June 11, 2035', 'October 29, 2035', 'November 5, 2035'];

const run = now => runWeeklyConformationShows({ now });
const showsOfWeek = weekOf =>
  prisma.show.findMany({ where: { name: { contains: `, week of ${weekOf}` } }, orderBy: { name: 'asc' } });
const namesOf = shows => shows.map(show => show.name);
const pairNames = weekOf => [`Conformation Show One, week of ${weekOf}`, `Conformation Show Two, week of ${weekOf}`];

async function deleteWeeks(weeks) {
  await prisma.show.deleteMany({
    where: { OR: weeks.map(weekOf => ({ name: { contains: `, week of ${weekOf}` } })) },
  });
}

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
        entryFee: 0,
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

describe('a horse enters a weekly show', () => {
  let show;
  let entrant;
  let csrf;

  beforeAll(async () => {
    const { user, token } = await createTestUser({
      username: `${fixturePrefix}-entrant-${tag}`,
      email: `${fixturePrefix}-entrant-${tag}@example.com`,
      money: 500,
    });
    const horse = await createTestHorse({
      name: `${fixturePrefix}-horse-${tag}`,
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
      data: { name: `${fixturePrefix}-groom-${tag}`, personality: 'gentle', userId: user.id },
    });
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true },
    });
    entrant = { user, token, horse, groom };
    csrf = await fetchCsrf(app);

    // Make sure of this week's pair, then read one back through the player's own list.
    const { opened } = await runWeeklyConformationShows();
    cleanup.add(() => prisma.competitionResult.deleteMany({ where: { horseId: horse.id } }), 'competitionResult');
    cleanup.add(() => prisma.showEntry.deleteMany({ where: { horseId: horse.id } }), 'showEntry');
    cleanup.add(
      () => prisma.show.deleteMany({ where: { id: { in: opened.map(({ id }) => id) } } }),
      "this week's shows",
    );
    cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: groom.id } }), 'assignment');
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom');
  }, 60000);

  it('finds it in the open shows, enters through the API, and is judged after seven days', async () => {
    const list = await request(app)
      .get('/api/v1/competition?showType=conformation&limit=100')
      .set('Authorization', `Bearer ${entrant.token}`)
      .set('Origin', origin);
    expect(list.status).toBe(200);
    show = list.body.data.find(({ name }) => name.startsWith('Conformation Show One, week of '));
    expect(show).toMatchObject({ showType: 'conformation', status: 'open', entryFee: 0 });

    const entered = await request(app)
      .post('/api/v1/competition/conformation/enter')
      .set('Authorization', `Bearer ${entrant.token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: entrant.horse.id, groomId: entrant.groom.id, showId: show.id });
    expect(entered.status).toBe(201);
    const entry = await prisma.showEntry.findFirst({
      where: { showId: show.id, horseId: entrant.horse.id },
    });
    expect(entry).toMatchObject({ userId: entrant.user.id, feePaid: 0, groomId: entrant.groom.id });

    // The existing nightly settlement takes a show with no host.
    const closeDate = new Date(show.closeDate);
    const justBefore = new Date(closeDate.getTime() - 1);
    expect(await settleDueConformationShows({ now: justBefore, showIds: [show.id] })).toBe(0);
    expect(await settleDueConformationShows({ now: closeDate, showIds: [show.id] })).toBe(1);
    const result = await prisma.competitionResult.findFirst({
      where: { showId: show.id, horseId: entrant.horse.id },
    });
    expect(result).not.toBeNull();
    expect((await prisma.show.findUnique({ where: { id: show.id } })).status).toBe('completed');
  }, 60000);
});
