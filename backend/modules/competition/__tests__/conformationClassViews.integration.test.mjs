/**
 * What players are told of the age classes (Equoria-ywt9y.2; owner rulings Q-DESK-880,
 * Q-DESK-991 and Q-DESK-1058): the class before the fee is paid, and afterwards every
 * place read inside its own class, on every results read.
 *
 * Real entry, real settlement, real HTTP reads, real database. The luck source is the
 * only seam.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { createConformationPayoutFixtures, evenLuck } from './helpers/conformationPayoutFixtures.mjs';

const hourMs = 60 * 60 * 1000;

const fee = 100;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const fixtures = createConformationPayoutFixtures('TestFixture-ywt9yviews');
const today = gameDayIndex(new Date());
const extraHorseIds = [];

/** A horse this many days old today, with the age the birthday job has stored. */
const daysOld = days => ({
  dateOfBirth: gameCalendarDate(new Date(), -days),
  age: Math.floor(days / 7),
});
const [foal, adult, veteran] = [1, 8, 16].map(years => daysOld(years * 7));

const get = (player, path) =>
  request(app)
    .get(`/api/v1${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email })}`);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await prisma.competitionResult.deleteMany({ where: { horseId: { in: extraHorseIds } } });
  await prisma.horse.deleteMany({ where: { id: { in: extraHorseIds } } });
  await fixtures.cleanup();
}, 60000);

describe('after a show judged in classes', () => {
  let show;
  let visitor;
  let veteranAlone;
  let adults;
  let foals;

  beforeAll(async () => {
    visitor = await fixtures.makePlayer();
    show = await fixtures.makeShow(fee);
    // The veteran has the best score of the show; entered first so no order comes by luck.
    veteranAlone = await fixtures.makeEntrant({ horse: veteran, score: 95 });
    adults = [];
    for (const score of [80, 65, 50, 35]) {
      adults.push(await fixtures.makeEntrant({ horse: adult, score }));
    }
    foals = [];
    for (const score of [60, 40]) {
      foals.push(await fixtures.makeEntrant({ horse: foal, score }));
    }
    for (const entrant of [veteranAlone, ...adults, ...foals]) {
      await fixtures.enter(show, entrant);
    }
    await fixtures.close(show);
    await executeConformationShow(show.id, { now: new Date(), rng: evenLuck });
  }, 120000);

  it('lists the results by class, youngest first, each with its own places', async () => {
    const res = await get(visitor, `/competition/show/${show.id}/results`);
    expect(res.status).toBe(200);
    expect(res.body.results.map(r => [r.conformationAward.ageClass, r.placement, r.horseId, r.prizeWon])).toEqual([
      ['Foals and Yearlings', 1, foals[0].horse.id, 125],
      ['Foals and Yearlings', 2, foals[1].horse.id, 75],
      ['Adults', 1, adults[0].horse.id, 200],
      ['Adults', 2, adults[1].horse.id, 120],
      ['Adults', 3, adults[2].horse.id, 80],
      ['Adults', 4, adults[3].horse.id, 0],
      ['Veterans', 1, veteranAlone.horse.id, 100],
    ]);
  });

  it('never sends a visitor the stored key, the score inputs or the luck', async () => {
    const res = await get(visitor, `/competition/show/${show.id}/results`);
    expect(res.text).not.toMatch(/foalsAndYearlings|"adults"|"veterans"|scoreInputs|luck|tieRolls|statGains/);
  });

  it("names the class on the horse's own record", async () => {
    const res = await get(veteranAlone.owner, `/competition/results/horse/${veteranAlone.horse.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      placement: 1,
      conformationAward: { ribbon: 'Blue', ageClass: 'Veterans' },
    });
  });

  it.each([
    ['a horse alone in its class is 1 of 1', () => veteranAlone, 1, 'Veterans', 1],
    ['a horse is counted against its class, not the show', () => adults[2], 3, 'Adults', 4],
  ])('My Results: %s', async (_label, entrant, rank, ageClass, fieldSize) => {
    const res = await get(entrant().owner, '/competition/user-results');
    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].totalParticipants).toBe(7);
    expect(res.body.results[0].userResults).toEqual([expect.objectContaining({ rank, ageClass, fieldSize })]);
  });

  it.each([
    ['a horse alone in its class is 1 of 1', () => veteranAlone, 1, 1],
    ['a horse is counted against its class, not the show', () => adults[2], 3, 4],
  ])("a player's recent competitions: %s", async (_label, entrant, placement, totalParticipants) => {
    const { owner } = entrant();
    const res = await get(owner, `/users/${owner.id}/competition-stats`);
    expect(res.status).toBe(200);
    expect(res.body.recentCompetitions).toEqual([expect.objectContaining({ placement, totalParticipants })]);
  });
});

describe('a show judged before there were classes', () => {
  it('reads as one field on every read, with no class', async () => {
    const show = await fixtures.makeShow(0);
    const entrants = [
      await fixtures.makeEntrant({ horse: adult, score: 60 }),
      await fixtures.makeEntrant({ horse: veteran, score: 95 }),
    ];
    for (const entrant of entrants) {
      await fixtures.enter(show, entrant);
    }
    await prisma.competitionResult.createMany({
      data: [entrants[1], entrants[0]].map(({ owner, horse }, i) => ({
        horseId: horse.id,
        showId: show.id,
        entrantUserId: owner.id,
        score: 90 - i,
        placement: i + 1,
        discipline: 'conformation',
        runDate: new Date(),
        showName: show.name,
        prizeWon: null,
        statGains: { ribbon: ['Blue', 'Red'][i], titlePoints: 5 - i },
        horsePointsAwarded: 5,
      })),
    });
    await prisma.show.update({ where: { id: show.id }, data: { status: 'completed', executedAt: new Date() } });
    const { owner, horse } = entrants[0];

    const results = await get(owner, `/competition/show/${show.id}/results`);
    expect(results.body.results.map(r => [r.placement, r.conformationAward])).toEqual([
      [1, { ribbon: 'Blue', titlePoints: 5 }],
      [2, { ribbon: 'Red', titlePoints: 4 }],
    ]);
    const mine = await get(owner, '/competition/user-results');
    expect(mine.body.results[0].userResults).toEqual([
      expect.objectContaining({ rank: 2, ageClass: null, fieldSize: 2 }),
    ]);
    const stats = await get(owner, `/users/${owner.id}/competition-stats`);
    expect(stats.body.recentCompetitions[0]).toMatchObject({ placement: 2, totalParticipants: 2 });
    const record = await get(owner, `/competition/results/horse/${horse.id}`);
    expect(record.body.data[0].conformationAward).toEqual({ ribbon: 'Red', titlePoints: 4 });
  }, 60000);
});

describe('a show with more horses than one list holds', () => {
  it('keeps the winners of every class, however big the youngest class is', async () => {
    const viewer = await fixtures.makePlayer();
    const show = await fixtures.makeShow(0, { status: 'completed', executedAt: new Date() });
    const classOf = i => (i < 104 ? ['foalsAndYearlings', i + 1] : ['veterans', i - 103]);
    const horses = await prisma.horse.createManyAndReturn({
      data: Array.from({ length: 106 }, (_, i) => ({
        name: `TestFixture-ywt9yviews-big${i}`,
        sex: 'Mare',
        temperament: 'Calm',
        gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
        conformationScores: {},
        userId: viewer.id,
        ...(i < 104 ? foal : veteran),
      })),
      select: { id: true },
    });
    extraHorseIds.push(...horses.map(h => h.id));
    await prisma.competitionResult.createMany({
      data: horses.map(({ id }, i) => {
        const [ageClass, placement] = classOf(i);
        return {
          horseId: id,
          showId: show.id,
          entrantUserId: viewer.id,
          score: 100 - placement / 2,
          placement,
          discipline: 'conformation',
          runDate: new Date(),
          showName: show.name,
          statGains: { ribbon: 'White', titlePoints: 0, ageClass },
        };
      }),
    });

    const res = await get(viewer, `/competition/show/${show.id}/results`);
    expect(res.body.results).toHaveLength(100);
    const places = name => res.body.results.filter(r => r.conformationAward.ageClass === name).map(r => r.placement);
    expect(places('Veterans')).toEqual([1, 2]);
    expect(places('Foals and Yearlings')).toEqual(Array.from({ length: 98 }, (_, i) => i + 1));
    expect(res.body.results.at(-1).conformationAward.ageClass).toBe('Veterans');
  }, 60000);
});

describe('before the fee is paid', () => {
  /** Closes at noon in six days, so it is judged seven days from today. */
  const openShow = () => {
    const closeDate = new Date(startOfGameDayIndex(today + 6).getTime() + 12 * hourMs);
    return fixtures.makeShow(fee, { closeDate, runDate: closeDate });
  };

  it.each([
    ['turns 15 by show night', 14 * 7 + 1, 'Veterans', 15],
    ['turns 3 by show night', 2 * 7, 'Adults', 3],
    ['turns 5, which changes nothing', 4 * 7 + 1, 'Adults', null],
    ['turns 1, which changes nothing', 3, 'Foals and Yearlings', null],
  ])('a horse that %s is told its show-night class and why', async (_label, days, ageClass, movesUpAtAge) => {
    const show = await openShow();
    const { owner, horse } = await fixtures.makeEntrant({ horse: daysOld(days) });
    const res = await get(owner, `/competition/conformation/eligibility/${horse.id}?showId=${show.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ eligible: true, ageClass, movesUpAtAge });
  });

  it('a horse over 20 has a reason and no class', async () => {
    const show = await openShow();
    const { owner, horse } = await fixtures.makeEntrant({ horse: daysOld(21 * 7) });
    const res = await get(owner, `/competition/conformation/eligibility/${horse.id}?showId=${show.id}`);
    expect(res.body.data).toMatchObject({
      eligible: false,
      errors: ['Horses over 20 years old cannot compete'],
      ageClass: null,
      movesUpAtAge: null,
    });
  });
});
