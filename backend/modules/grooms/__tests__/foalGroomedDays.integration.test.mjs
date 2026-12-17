/**
 * The foal's 21-day strip reads the existing grooming records (Equoria-iwf1a;
 * owner rulings Q-DESK-862 A and Q-DESK-861 A, 2026-12-17): the care status of a
 * foal lists which days of life (1..21) were groomed. Every activity counts as a
 * groomed day, whichever activity it was. No new mechanic: only a read.
 *
 * Real DB, real HTTP, real auth, no mocks. Scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate, startOfGameDayIndex, calendarDateDayIndex } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const runTag = `strip-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const groomIds = [];
let alice;
let groom;

async function makeFoal(label, ageDays) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${runTag}-${label}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -ageDays),
      age: 0,
      temperament: 'Calm',
      userId: alice.user.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

/** A groom record on day `day` of life (noon Eastern that day). */
async function groomedOnDay(horse, day, interactionType) {
  const dobIndex = calendarDateDayIndex(horse.dateOfBirth);
  const noon = new Date(startOfGameDayIndex(dobIndex + day - 1).getTime() + 12 * 3600 * 1000);
  await prisma.groomInteraction.create({
    data: { foalId: horse.id, groomId: groom.id, interactionType, duration: 0, timestamp: noon },
  });
}

const status = horse =>
  request(app)
    .get(`/api/v1/grooms/care/${horse.id}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${alice.token}`);

beforeAll(async () => {
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomInteraction');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${runTag}@test.com`,
      username: runTag,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Strip',
      lastName: 'Test',
      money: 1000,
    },
  });
  userIds.push(user.id);
  alice = { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  groom = await prisma.groom.create({
    data: {
      name: `${runTag}-groom`,
      personality: 'patient',
      experience: 5,
      sessionRate: 20,
      userId: user.id,
      isActive: true,
    },
  });
  groomIds.push(groom.id);
}, 60000);

afterAll(async () => {
  await cleanup.run();
}, 60000);

describe('foal care status: groomed days of the first 21', () => {
  it('lists exactly the days with a groom record, whichever activity it was', async () => {
    const foal = await makeFoal('day6', 5); // day 6 of life
    await groomedOnDay(foal, 1, 'leading');
    await groomedOnDay(foal, 2, 'someActivityWithNoEffect');
    await groomedOnDay(foal, 4, 'trustBuilding');
    const res = await status(foal);
    expect(res.status).toBe(200);
    expect(res.body.data.foal.day).toBe(6);
    expect(res.body.data.foal.groomedDays).toEqual([1, 2, 4]);
  }, 60000);

  it('a foal never groomed has an empty list, and other horses’ records do not leak in', async () => {
    const other = await makeFoal('other', 3);
    await groomedOnDay(other, 2, 'leading');
    const foal = await makeFoal('never', 3);
    const res = await status(foal);
    expect(res.body.data.foal.groomedDays).toEqual([]);
  }, 60000);

  it('two records on one day count the day once; today counts when groomed today', async () => {
    const foal = await makeFoal('today', 2); // day 3
    await groomedOnDay(foal, 2, 'leading');
    await groomedOnDay(foal, 2, 'trustBuilding');
    await groomedOnDay(foal, 3, 'leading');
    const res = await status(foal);
    expect(res.body.data.foal.groomedDays).toEqual([2, 3]);
  }, 60000);

  it('a grown horse has no foal block at all', async () => {
    const grown = await makeFoal('grown', 400);
    const res = await status(grown);
    expect(res.body.data.foal).toBeNull();
  }, 60000);
});
