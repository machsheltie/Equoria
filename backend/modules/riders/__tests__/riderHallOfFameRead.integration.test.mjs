/**
 * GET /api/v1/riders/hall-of-fame (Equoria-75ypl.3): the rider Hall of Fame as a player reads it.
 *
 * Newest month first, each with the rider's name and the wins and shows copied when the rider was
 * chosen; a month with nobody is sent too. Only the rider and their record (Q-DESK-1288 A): no
 * stable or player, and nothing that gives away the hidden retirement age (ruling 2026-10-23), so
 * the answer's keys are asserted exactly.
 *
 * The rows are written in months far ahead of the game. Real database and route, no mocks.
 */

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createRiderPayFixtures } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderHallRead');
const months = ['2081-01', '2081-02', '2081-03', '2081-04'];
const ownRows = { where: { monthKey: { in: months } } };
cleanup.add(() => prisma.riderHallOfFameEntry.deleteMany(ownRows), 'Hall rows');
afterAll(() => cleanup.run(), 60000);

const route = '/api/v1/riders/hall-of-fame';

describe('GET /api/v1/riders/hall-of-fame (Equoria-75ypl.3)', () => {
  let reader;
  let kept;

  beforeAll(async () => {
    await prisma.riderHallOfFameEntry.deleteMany(ownRows);
    reader = await makePlayer();
    const owner = await makePlayer();
    const chosen = data =>
      makeRider(null, {
        starLevel: 'expert',
        retired: true,
        retiredAt: new Date('2081-01-06T09:30:00-05:00'),
        retiredFromUserId: owner.id,
        startAge: 19,
        careerWeeks: 30,
        ...data,
      });
    const add = (monthKey, rider, wins, shows) =>
      prisma.riderHallOfFameEntry.create({
        data: {
          monthKey,
          riderId: rider.id,
          firstName: rider.firstName,
          lastName: rider.lastName,
          totalWins: wins,
          totalCompetitions: shows,
          keepsakeUserId: owner.id,
        },
      });

    const changed = await chosen({ totalWins: 12, totalCompetitions: 40 });
    const removed = await chosen({ totalWins: 7, totalCompetitions: 21 });
    kept = { changed, removed };
    // Written out of order: the answer's order comes from the months.
    await add('2081-03', removed, 7, 21);
    await prisma.riderHallOfFameEntry.create({ data: { monthKey: '2081-02' } });
    await add('2081-01', changed, 12, 40);
    await add('2081-04', await chosen({}), 0, 0);

    // After the choice the live rows change: one rider's name and figures, another rider's row goes.
    await prisma.rider.update({
      where: { id: changed.id },
      data: { lastName: 'Renamed', totalWins: 99, totalCompetitions: 999 },
    });
    await prisma.rider.delete({ where: { id: removed.id } });
  }, 60000);

  const read = () => request(app).get(route).set('Authorization', `Bearer ${reader.token}`);
  const ownOf = res => res.body.data.filter(row => months.includes(row.month));

  it('lists each month, newest first, with only the rider and their record', async () => {
    const res = await read();

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['data', 'message', 'success']);
    for (const row of res.body.data) {
      expect(Object.keys(row).sort()).toEqual(['month', 'name', 'shows', 'wins']);
    }
    expect(ownOf(res).map(row => row.month)).toEqual(['2081-04', '2081-03', '2081-02', '2081-01']);
    expect(ownOf(res)[0]).toMatchObject({ wins: 0, shows: 0 });
  }, 30000);

  it('sends a month with nobody without a rider', async () => {
    expect(ownOf(await read())[2]).toEqual({ month: '2081-02', name: null, wins: null, shows: null });
  }, 30000);

  it('shows the figures copied when the rider was chosen, whatever became of the rider', async () => {
    const [, removedRow, , changedRow] = ownOf(await read());
    const { changed, removed } = kept;

    expect(changedRow).toEqual({
      month: '2081-01',
      name: `${changed.firstName} ${changed.lastName}`,
      wins: 12,
      shows: 40,
    });
    expect(removedRow).toEqual({
      month: '2081-03',
      name: `${removed.firstName} ${removed.lastName}`,
      wins: 7,
      shows: 21,
    });
  }, 30000);

  it('is refused to a signed-out visitor', async () => {
    const res = await request(app).get(route).set('Origin', 'http://localhost:3000');

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  }, 30000);
});
