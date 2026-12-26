/**
 * The daily work a groom's hidden growth profile counts (Equoria-ywieu.1; owner rulings
 * Q-DESK-542, 543 and 1036). A "groom horse" press counts one day of Care and Turnout for a horse
 * aged 3 or over, or of Youngstock Handling for a younger one, and one day of Bonding when the
 * same groom groomed the same horse the Eastern day before. Each at most once a groom a day.
 * Players never see the counts. (Horses presented in shows are counted beside the settlement:
 * modules/competition/__tests__/conformationGroomWorkCounts.integration.test.mjs.)
 *
 * Real presses on the real database: through the routes where the press is made today, and
 * straight through the service where the test sets the time.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { groomHorse as groomHorseAt } from '../services/groomCareService.mjs';
import { createGroomPayFixtures, groomHorse, hire, letGo } from './helpers/groomPayFixtures.mjs';

const barrierClient = createBarrierClient();
const { cleanup, makePlayer, makeGroom, showHorse } = createGroomPayFixtures('TestFixture-ywieu1');

const minuteMs = 60 * 1000;
const today = gameDayIndex(new Date());
/** `minutes` after midnight Eastern on the game day `offset` days from today (noon by default). */
const at = (offset, minutes = 12 * 60) => new Date(startOfGameDayIndex(today + offset).getTime() + minutes * minuteMs);

const nothing = {
  careDays: 0,
  bondingDays: 0,
  youngstockDays: 0,
  horsesPresented: 0,
  lastCareDay: null,
  lastBondingDay: null,
  lastYoungstockDay: null,
};
const countNames = Object.keys(nothing);
/** The seven counts of a groom; a groom nobody has worked with has no profile yet. */
const countsOf = async groom =>
  (await prisma.groomGrowthProfile.findUnique({
    where: { groomId: groom.id },
    select: Object.fromEntries(countNames.map(name => [name, true])),
  })) ?? nothing;

/** A player, their groom and `count` grown horses the groom looks after. */
async function stable(count = 1, groomData = {}) {
  const player = await makePlayer();
  const groom = await makeGroom(player, groomData);
  const horses = [];
  for (let i = 0; i < count; i += 1) {
    horses.push((await showHorse(player, groom)).horse);
  }
  return { player, groom, horses, horse: horses[0] };
}

/** Make `horse` be on day `day` of its life (birth day = 1) today. */
const setDayOfLife = (horse, day) =>
  prisma.horse.update({
    where: { id: horse.id },
    data: { dateOfBirth: gameCalendarDate(new Date(), 1 - day), age: Math.floor(day / 7) },
  });

const pressAt = (horse, now, activity) => groomHorseAt({ horseId: horse.id, now, activity });

const profileLock = groom => tx =>
  tx.$queryRaw`SELECT "groomId" FROM "groom_growth_profiles" WHERE "groomId" = ${groom.id} FOR UPDATE`;

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

describe('a groom horse press counts a day of work', () => {
  it('counts Youngstock Handling through day 21 of a horse’s life, and Care and Turnout from day 22', async () => {
    const young = await stable();
    await setDayOfLife(young.horse, 21);
    await pressAt(young.horse, at(0), 'showgroundWalkAlong');
    expect(await countsOf(young.groom)).toEqual({ ...nothing, youngstockDays: 1, lastYoungstockDay: today });

    const grown = await stable();
    await setDayOfLife(grown.horse, 22);
    await pressAt(grown.horse, at(0));
    expect(await countsOf(grown.groom)).toEqual({ ...nothing, careDays: 1, lastCareDay: today });
  }, 60000);

  it('counts one care day for two horses groomed at the same time, and one more the next day', async () => {
    const { player, groom, horses } = await stable(2);
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id } });

    const answers = await raceBehindLock(
      barrierClient,
      profileLock(groom),
      horses.map(horse => () => groomHorse(player, horse)),
    );

    expect(answers.map(res => res.status)).toEqual([200, 200]);
    expect(await countsOf(groom)).toEqual({ ...nothing, careDays: 1, lastCareDay: today });

    await pressAt(horses[0], at(1));
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, lastCareDay: today + 1 });
  }, 60000);

  it('counts one day when the same horse is pressed twice at once, and nothing for a press after that', async () => {
    const { player, groom, horse } = await stable();
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id } });

    const answers = await raceBehindLock(barrierClient, profileLock(groom), [
      () => groomHorse(player, horse),
      () => groomHorse(player, horse),
    ]);
    expect(answers.map(res => res.status).sort()).toEqual([200, 409]);
    const counted = { ...nothing, careDays: 1, lastCareDay: today };
    expect(await countsOf(groom)).toEqual(counted);

    const again = await groomHorse(player, horse);
    expect([again.status, again.body.data.code]).toEqual([409, 'alreadyGroomedToday']);
    expect(await countsOf(groom)).toEqual(counted);
  }, 60000);

  it('counts both kinds for a groom who works with a grown horse and a foal on one day', async () => {
    const { groom, horses } = await stable(2);
    await setDayOfLife(horses[1], 1);
    await pressAt(horses[0], at(0));
    await pressAt(horses[1], at(0), 'gentleTouch');
    expect(await countsOf(groom)).toEqual({
      ...nothing,
      careDays: 1,
      lastCareDay: today,
      youngstockDays: 1,
      lastYoungstockDay: today,
    });
  }, 60000);

  it(
    'counts a press that waited for its horse past midnight on the new day',
    nearMidnight(barrierClient, async ({ beforeMidnight, afterMidnight, waitPastMidnight }) => {
      const { player, groom, horse } = await stable();
      expect((await groomHorse(player, horse)).status).toBe(200);
      const firstDay = gameDayIndex(beforeMidnight);
      expect(await countsOf(groom)).toEqual({ ...nothing, careDays: 1, lastCareDay: firstDay });

      const res = await waitPastMidnight(horseRowLock(horse.id), () => groomHorse(player, horse));

      expect(res.status).toBe(200);
      const newDay = gameDayIndex(afterMidnight);
      expect(newDay).toBe(firstDay + 1);
      expect(await countsOf(groom)).toEqual({
        ...nothing,
        careDays: 2,
        lastCareDay: newDay,
        bondingDays: 1,
        lastBondingDay: newDay,
      });
    }),
    60000,
  );

  it('counts for an Expert, and changes no star or show count', async () => {
    const { groom, horse } = await stable(1, { starLevel: 'expert' });
    await pressAt(horse, at(0));
    expect(await countsOf(groom)).toEqual({ ...nothing, careDays: 1, lastCareDay: today });
    expect(await prisma.groom.findUnique({ where: { id: groom.id } })).toMatchObject({ starLevel: 'expert' });
    expect(await prisma.groomGrowthProfile.findUnique({ where: { groomId: groom.id } })).toMatchObject({
      showsAtLevel: 0,
    });
  }, 60000);
});

describe('Bonding counts a day when the same groom groomed the same horse the Eastern day before', () => {
  it.each([
    ['the usual evening and morning', at(-1, 23 * 60 + 59), at(0, 1)],
    ['the first minute of one day and the last of the next', at(-1, 1), at(0, 23 * 60 + 59)],
    // 24 hours before 00:30 on March 15 is 23:30 on March 13.
    ['the spring clock change', new Date('2027-03-14T16:00:00Z'), new Date('2027-03-15T04:30:00Z')],
    // 24 hours before 23:30 on November 7 is 00:30 on November 7.
    ['the fall clock change', new Date('2027-11-06T16:00:00Z'), new Date('2027-11-08T04:30:00Z')],
  ])(
    'across %s',
    async (_label, first, second) => {
      const { groom, horse } = await stable();
      await pressAt(horse, first);
      expect(await countsOf(groom)).toMatchObject({ bondingDays: 0, lastBondingDay: null });
      await pressAt(horse, second);
      expect(await countsOf(groom)).toEqual({
        ...nothing,
        careDays: 2,
        lastCareDay: gameDayIndex(second),
        bondingDays: 1,
        lastBondingDay: gameDayIndex(second),
      });
    },
    60000,
  );

  it('counts a third day running once more, and a foal’s days for Youngstock Handling too', async () => {
    const { groom, horse } = await stable();
    await setDayOfLife(horse, 3);
    await pressAt(horse, at(-2), 'gentleTouch');
    await pressAt(horse, at(-1), 'gentleTouch');
    await pressAt(horse, at(0), 'leading');
    expect(await countsOf(groom)).toEqual({
      ...nothing,
      youngstockDays: 3,
      lastYoungstockDay: today,
      bondingDays: 2,
      lastBondingDay: today,
    });
  }, 60000);

  it('counts one bonding day for a groom who knows two horses from the day before', async () => {
    const { groom, horses } = await stable(2);
    for (const now of [at(-1), at(0)]) {
      for (const horse of horses) {
        await pressAt(horse, now);
      }
    }
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, bondingDays: 1, lastBondingDay: today });
  }, 60000);

  it('counts nothing after a day without grooming, even one hour more than a day', async () => {
    const { groom, horse } = await stable();
    await pressAt(horse, at(-2, 23 * 60 + 30));
    await pressAt(horse, at(0, 30));
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, bondingDays: 0, lastBondingDay: null });
  }, 60000);

  it('counts nothing when another groom had the horse the day before', async () => {
    const { player, groom, horse } = await stable();
    await pressAt(horse, at(-1));
    const other = await makeGroom(player);
    await prisma.groomAssignment.updateMany({ where: { foalId: horse.id }, data: { groomId: other.id } });
    await pressAt(horse, at(0));
    expect(await countsOf(other)).toEqual({ ...nothing, careDays: 1, lastCareDay: today });
    expect(await countsOf(groom)).toEqual({ ...nothing, careDays: 1, lastCareDay: today - 1 });
  }, 60000);

  it('counts nothing when the groom had another horse the day before', async () => {
    const { groom, horses } = await stable(2);
    await pressAt(horses[0], at(-1));
    await pressAt(horses[1], at(0));
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, bondingDays: 0, lastBondingDay: null });
  }, 60000);
});

describe('what adds nothing, and what is kept', () => {
  it('a refused press adds nothing', async () => {
    const { player, groom, horse } = await stable();
    await setDayOfLife(horse, 1);
    const noActivity = await groomHorse(player, horse);
    expect([noActivity.status, noActivity.body.data.code]).toEqual([400, 'activityRequired']);

    await prisma.groom.update({ where: { id: groom.id }, data: { isActive: false } });
    const noWork = await groomHorse(player, horse, { activity: 'gentleTouch' });
    expect([noWork.status, noWork.body.data.code]).toEqual([409, 'groomCannotWork']);

    expect(await countsOf(groom)).toEqual(nothing);
  }, 60000);

  it('a press that fails after it has counted takes the count back with it', async () => {
    const { groom, horse } = await stable();
    await pressAt(horse, at(-1));
    const before = await countsOf(groom);
    expect(before).toMatchObject({ careDays: 1, bondingDays: 0 });

    // The pair's row is the press's last step; the database cancels the press while it waits there.
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "groom_horse_synergies" WHERE "horseId" = ${horse.id} FOR UPDATE`,
    );
    let failed;
    try {
      const press = pressAt(horse, at(0)).then(
        () => 'groomed',
        () => 'failed',
      );
      await held.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, held.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      failed = await press;
    } finally {
      await held.release();
    }
    expect(failed).toBe('failed');
    expect(await countsOf(groom)).toEqual(before);

    await pressAt(horse, at(0));
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, bondingDays: 1 });
  }, 60000);

  it('the counts stay with a groom who is let go and hired by another player, and grow on from there', async () => {
    const { player, groom, horse } = await stable();
    await pressAt(horse, at(-2));
    await pressAt(horse, at(-1));
    const earned = {
      ...nothing,
      careDays: 2,
      lastCareDay: today - 1,
      bondingDays: 1,
      lastBondingDay: today - 1,
    };
    expect(await countsOf(groom)).toEqual(earned);

    expect((await letGo(player, groom)).status).toBe(200);
    const next = await makePlayer();
    expect((await hire(next, groom)).status).toBe(201);
    expect(await countsOf(groom)).toEqual(earned);

    const { horse: newHorse } = await showHorse(next, groom);
    await pressAt(newHorse, at(0));
    expect(await countsOf(groom)).toEqual({ ...earned, careDays: 3, lastCareDay: today });
  }, 60000);
});

/** Every key anywhere in an answer. */
const keysIn = value =>
  value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, inner]) => (Array.isArray(value) ? keysIn(inner) : [key, ...keysIn(inner)]))
    : [];
const get = (player, path) =>
  request(app).get(path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${player.token}`);

describe('players never see the counts', () => {
  it('no answer about a groom with counts carries them', async () => {
    const { player, groom, horse } = await stable();
    await pressAt(horse, at(-1));
    const press = await groomHorse(player, horse);
    const profile = await get(player, `/api/v1/grooms/${groom.id}/profile`);
    const care = await get(player, `/api/v1/grooms/care/${horse.id}`);
    const roster = await get(player, `/api/v1/grooms/user/${player.id}`);
    const letGoAnswer = await letGo(player, groom);
    const pool = await get(player, '/api/v1/groom-marketplace/free-agents?limit=100');
    const hired = await hire(await makePlayer(), groom);
    expect(await countsOf(groom)).toMatchObject({ careDays: 2, bondingDays: 1 });

    const answers = [press, profile, care, roster, letGoAnswer, pool, hired];
    expect(answers.map(res => res.status)).toEqual([200, 200, 200, 200, 200, 200, 201]);
    for (const res of answers) {
      const sent = new Set(keysIn(res.body));
      expect(countNames.filter(name => sent.has(name))).toEqual([]);
    }

    const growthKeys = [
      'categories',
      'levelLabel',
      'personality',
      'personalityLabel',
      'revealedCount',
      'starLevel',
      'stars',
      'totalItems',
    ];
    expect(Object.keys(press.body.data).sort()).toEqual([
      'bond',
      'canGroomToday',
      'foal',
      'groom',
      'groomedToday',
      'horseId',
      'horseName',
      'lastGroomedAt',
      'refusal',
    ]);
    expect(Object.keys(press.body.data.groom).sort()).toEqual(['id', 'name', 'starLevel']);
    expect(Object.keys(profile.body.groom.growth).sort()).toEqual(growthKeys);
    expect(Object.keys(profile.body.groom).sort()).toEqual([
      'ageYears',
      'availability',
      'bio',
      'currentAssignments',
      'experience',
      'growth',
      'hiredDate',
      'id',
      'imageUrl',
      'isActive',
      'name',
      'personality',
      'personalityCompatibility',
      'personalityLabel',
      'sessionRate',
    ]);
    const listed = pool.body.data.grooms.find(entry => entry.id === groom.id);
    expect(Object.keys(listed.growth).sort()).toEqual(growthKeys);
    expect(Object.keys(listed).sort()).toEqual([
      'bio',
      'experience',
      'growth',
      'id',
      'imageUrl',
      'name',
      'personality',
      'personalityLabel',
      'sessionRate',
      'starLevel',
      'weeklyFee',
    ]);
  }, 60000);
});
