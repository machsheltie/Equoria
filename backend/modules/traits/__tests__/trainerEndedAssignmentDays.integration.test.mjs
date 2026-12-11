/**
 * Ending a trainer assignment twice must not move its end day (Equoria-kst75, review round 1).
 *
 * The trainer-day reader treats an ended assignment's updatedAt as the day it ended. A repeated
 * DELETE on an already-ended assignment used to write isActive=false again, moving updatedAt
 * and granting the horse trainer days it never had (assign Encouraging on day 1, unassign,
 * DELETE again on day 15: days 1-15 counted and Insecure switched off). Now only an active
 * assignment is ever ended; the repeat changes nothing.
 *
 * Real app, real DB, real engine; no mocks.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { traitRevealSettings as SETTINGS } from '../config/traitRevealSettings.mjs';
import { evaluateHorseTraitReveal } from '../services/traitRevealEngine.mjs';

const ORIGIN = 'http://localhost:3000';
const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const NOW = new Date(startOfGameDayIndex(gameDayIndex(new Date())).getTime() + 12 * HOUR);
const TODAY = gameDayIndex(NOW);
const livedDays = 15;

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;
let trainer;

/** Noon Eastern on a day of life of the 15-day-old foal (day 1 is the birth day). */
const noonOfDay = dayOfLife => new Date(startOfGameDayIndex(TODAY - livedDays + dayOfLife - 1).getTime() + 12 * HOUR);

beforeAll(async () => {
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'traitHistory');
  cleanup.add(
    () => prisma.trainerAssignment.deleteMany({ where: { horseId: { in: horseIds } } }),
    'trainerAssignments',
  );
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'trainers');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-kst75e-${RUN}`,
      email: `tf-kst75e-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  trainer = await prisma.trainer.create({
    data: {
      firstName: 'Tf',
      lastName: `kst75e-${RUN}`,
      personality: 'encouraging',
      speciality: 'Dressage',
      userId: user.id,
    },
  });
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

async function deleteAssignment(id) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .delete(`/api/v1/trainers/assignments/${id}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
}

describe('a repeated DELETE on an ended trainer assignment', () => {
  it('changes nothing: updatedAt stays put and the horse gains no trainer days', async () => {
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-kst75e-${RUN}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(NOW, -livedDays),
        userId: user.id,
        healthStatus: 'Excellent',
        epigeneticModifiers: { positive: [], negative: ['insecure'], hidden: [], dormant: [] },
      },
      horseIds,
    );
    const assignment = await prisma.trainerAssignment.create({
      data: {
        horseId: horse.id,
        trainerId: trainer.id,
        userId: user.id,
        isActive: true,
        startDate: noonOfDay(1),
      },
    });

    // The first DELETE really ends it. Pin the end to day 1, as if it happened then.
    const first = await deleteAssignment(assignment.id);
    expect(first.status).toBe(200);
    const day1 = noonOfDay(1);
    await prisma.trainerAssignment.update({ where: { id: assignment.id }, data: { updatedAt: day1 } });

    // The repeat, much later, is refused and writes nothing.
    const repeat = await deleteAssignment(assignment.id);
    expect(repeat.status).toBe(409);
    expect(repeat.body.success).toBe(false);

    const after = await prisma.trainerAssignment.findUnique({ where: { id: assignment.id } });
    expect(after.isActive).toBe(false);
    expect(after.updatedAt.getTime()).toBe(day1.getTime());

    // One trainer day only (day 1): the Insecure foal is not switched off.
    const result = await evaluateHorseTraitReveal(horse.id, { settings: SETTINGS, rng: () => 0.1, now: NOW });
    expect(result.changes).toEqual([]);
    const row = await prisma.horse.findUnique({ where: { id: horse.id }, select: { epigeneticModifiers: true } });
    expect(row.epigeneticModifiers.negative).toEqual(['insecure']);
  }, 60_000);
});
