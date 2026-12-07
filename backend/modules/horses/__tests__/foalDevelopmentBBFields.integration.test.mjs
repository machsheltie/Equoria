/** The owner's foal reads use the Eastern clock, groom activities and display badges. */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-n7qa3: fail-loud scoped cleanup.
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.dateOfBirth on every player's rows and recompute
// Horse.age (modules/staff/services/timeBackRules.mjs). This file builds horses
// whose birth date lies in the range a time-back moves and asserts their birth
// date, live age or an age gate, so a time-back in the other CI worker would
// change them mid-test. It takes the game-wide suite lock in shared mode first
// and releases it last. It changes nothing game-wide, so other shared holders run
// alongside it (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

const ORIGIN = 'http://localhost:3000';

const cleanup = createCleanupTracker();
const TAG = `oey9617-${randomBytes(4).toString('hex')}`;
// A real, server-shaped ISO timestamp seeded into the milestone store.
const seededMilestoneTs = '2026-01-01T00:00:00.000Z';

let user;
let token;
let yearlingFoal;

beforeAll(async () => {
  // FK-order scoped cleanup (Equoria-n7qa3): child rows → horse → user.
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: yearlingFoal.id } }), 'foalActivity');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: yearlingFoal.id } }), 'foalDevelopment');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: yearlingFoal.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${TAG}@test.com`,
      username: TAG,
      password: 'irrelevant-hash',
      firstName: 'BB',
      lastName: 'Fields',
      money: 5000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  // dob 9 real days ago → game-year 1 (7–13 real days).
  yearlingFoal = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-${TAG}-Yearling`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(new Date(), -9),
      age: 1,
      bondScore: 30,
      userId: user.id,
    }),
  });

  // Seed a FoalDevelopment row WITH a real completedMilestones store so the
  // read path is proven to surface persisted milestones (Constitution §2 —
  // empty is honest only after a real query; a seeded row proves non-empty).
  await prisma.foalDevelopment.create({
    data: {
      foalId: yearlingFoal.id,
      completedMilestones: { 'bond-25': seededMilestoneTs, graduation: seededMilestoneTs },
    },
  });
  await prisma.foalActivity.create({
    data: {
      foalId: yearlingFoal.id,
      day: 9,
      activityType: 'gentleTouch',
      outcome: 'success',
      bondingChange: 5,
      description: 'The groom played with the foal.',
      source: 'groomInteraction',
    },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/foals/:foalId/development', () => {
  let data;

  it('returns 200 for the owned foal', async () => {
    const res = await request(app)
      .get(`/api/v1/foals/${yearlingFoal.id}/development`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    data = res.body.data;
    expect(data).toBeDefined();
  });

  it('BB.1: exposes ageInWeeks / birthDate on the game-year clock, and no ageStage', () => {
    expect(data).not.toHaveProperty('ageStage');
    expect(data.ageInDays).toBe(9);
    expect(data.ageInWeeks).toBe(1);
    expect(data.birthDate).toBe(yearlingFoal.dateOfBirth.toISOString());
  });

  it("uses the horse's bond and recorded groom activity", () => {
    expect(data).not.toHaveProperty('development');
    expect(data.bondScore).toBe(30);
    expect(data.foal).toMatchObject({ id: yearlingFoal.id, age: 1 });
    expect(data.activityHistory).toEqual([
      expect.objectContaining({ day: 9, activityType: 'gentleTouch', bondingChange: 5 }),
    ]);
  });

  it('carries no player-run enrichment or activity fields (Equoria-fr2kg)', () => {
    expect(data).not.toHaveProperty('completedActivities');
    expect(data).not.toHaveProperty('enrichmentDay');
    expect(data).not.toHaveProperty('enrichmentWindowOpen');
    expect(data).not.toHaveProperty('availableEnrichmentActivities');
    expect(data).not.toHaveProperty('availableActivities');
  });

  it('BB.3: completedMilestones is Array<{id,timestamp}> read from the real persisted store', () => {
    expect(Array.isArray(data.completedMilestones)).toBe(true);
    expect(data.completedMilestones).toEqual([{ id: 'bond-25', timestamp: seededMilestoneTs }]);
  });

  it('returns the same nine Eastern days on the basic foal endpoint', async () => {
    const res = await request(app)
      .get(`/api/v1/foals/${yearlingFoal.id}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ageInDays: 9, bondScore: 30 });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
