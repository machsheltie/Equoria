/**
 * FoalActivity canonical store — real-DB test (Equoria-2emg, Equoria-6iqw)
 *
 * FoalActivity rows are the record of foal-activity events, and task counts are derived from them.
 *
 * Owner ruling 2026-12-04 (BF-07-FINAL, Equoria-6iqw): Horse.taskLog is retired. Old contract here:
 * the Horse.taskLog count map had to equal the row counts after reconcileTaskLogFromActivities,
 * which was repeatable, kept old keys with no rows, and held the horse lock against a groom press.
 * New contract: the rows are the only record, so there is no map and no reconcile; those four cases
 * went with the function. Two presses at once are covered in
 * modules/grooms/__tests__/groomCareRoutes.integration.test.mjs.
 *
 * Real canonical DB, no mocks. Cleanup is strictly id-scoped (CLAUDE.md §2).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud, scoped cleanup. The old afterAll swallowed each
// delete with an empty catch arm, so a leaked foalActivity/horse/user
// (Horse.userId onDelete:Restrict, schema:282) stayed hidden and could trip
// the canonical NULL-phenotype sentinel (Equoria-a429/lfj5).
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import {
  deriveTaskCountsFromActivities,
  deriveTotalActivityCount,
} from '../../modules/grooms/services/foalActivityStore.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';

const cleanup = createCleanupTracker();
let user;
let foal;

beforeAll(async () => {
  // Equoria-1ohys: FK order — foalActivity -> foal horse -> user.
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: foal.id } }), 'foalActivity');
  cleanup.add(() => prisma.horse.delete({ where: { id: foal.id } }), 'foal');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `2emg-${randomBytes(4).toString('hex')}@test.com`,
      username: `u2emg${randomBytes(5).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'Canon',
      lastName: 'Tester',
      money: 1000,
    },
  });

  foal = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-2emg-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('FoalActivity canonical store (Equoria-2emg)', () => {
  it('event creation produces FoalActivity rows; derived counts are correct', async () => {
    // Three "earlyTouch" events + two "desensitization" events.
    for (let i = 0; i < 3; i += 1) {
      await prisma.foalActivity.create({
        data: {
          foalId: foal.id,
          day: 0,
          activityType: 'earlyTouch',
          outcome: 'good',
          bondingChange: 2,
          description: 'test event',
        },
      });
    }
    for (let i = 0; i < 2; i += 1) {
      await prisma.foalActivity.create({
        data: {
          foalId: foal.id,
          day: 0,
          activityType: 'desensitization',
          outcome: 'good',
          bondingChange: 1,
          description: 'test event',
        },
      });
    }

    const derived = await deriveTaskCountsFromActivities(foal.id);
    expect(derived.earlyTouch).toBe(3);
    expect(derived.desensitization).toBe(2);

    const total = await deriveTotalActivityCount(foal.id);
    expect(total).toBe(5);
  });
});
