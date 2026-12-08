/**
 * The hidden per-horse breeding summary is removed (owner ruling Q-DESK-508 A,
 * 2026-12-08; Equoria-a7f1p). No screen showed it: it counted a horse's trait
 * history and graded the horse from "poor" to "exceptional".
 *
 * Old contract: GET /api/v1/horses/:id/breeding-data answered the horse's owner
 * with `data.breedingData` (trait summary, epigenetic flags and a breeding-
 * quality grade). Ruling: it now answers the app's JSON "Route not found" 404.
 * On the old code the owner's request reached the handler and got a 200, so
 * this fails there. The request is the owner's, on their own horse, so a 404
 * can only mean the route is gone, never an ownership or missing-row 404. The
 * neighbouring horse overview on the same router is pinned too, so the removal
 * cannot have taken it with it.
 *
 * Real DB, real HTTP, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const PREFIX = `TestFixture-a7f1p-breedingSummary-${randomBytes(4).toString('hex')}`;

describe('the hidden per-horse breeding summary is removed (Q-DESK-508)', () => {
  const cleanup = createCleanupTracker();
  let user;
  let token;
  let horse;

  beforeAll(async () => {
    // Registered before any create, so a throw partway through still cleans up.
    // FK order: horse before its owner (Horse.userId is onDelete: Restrict).
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse?.id ?? -1 } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? -1 } }), 'user');
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${PREFIX}-owner`,
        email: `${PREFIX}-owner@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Breeding',
        lastName: 'Summary',
        money: 1000,
      },
    });
    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${PREFIX}-horse`,
        sex: 'Stallion',
        dateOfBirth: birthDateForAge(5),
        age: 5,
        userId: user.id,
        healthStatus: 'Good',
        epigeneticModifiers: { positive: ['brave'], negative: [], hidden: [] },
      }),
    });
  });

  afterAll(async () => {
    await cleanup.run();
  });

  const get = path => request(app).get(path).set('Authorization', `Bearer ${token}`).set('Origin', ORIGIN);

  it("the owner's GET /horses/:id/breeding-data answers the JSON route-not-found 404", async () => {
    const res = await get(`/api/v1/horses/${horse.id}/breeding-data`);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
    expect(res.body.data?.breedingData).toBeUndefined();
  });

  it("the owner's GET /horses/:id/overview on the same router still answers 200", async () => {
    const res = await get(`/api/v1/horses/${horse.id}/overview`);

    expect(res.status).toBe(200);
  });
});
