/**
 * Retired duplicate and unused routes (Equoria-s6cd0, from the Equoria-a7f1p
 * inventory and its verification). No screen called any of them, and each is
 * settled by an owner ruling:
 *
 * - q151 "Remove the duplicates" (2026-10-28):
 *     GET  /horses/:id/prize-summary          (GET /horses/:horseId/competition-history has it)
 *     GET  /horses/:id/personality-impact     (the assign-groom synergy read has it; the
 *                                              synergy calculation itself stays)
 *     GET  /groom-handlers/horse/:horseId     (GET /groom-assignments has it)
 *     GET  /groom-marketplace/stats           (GET /groom-marketplace has it)
 *     GET  /users/:id                         (GET /auth/profile and /auth/me have it)
 * - Groom consolidation #6 (2026-12-03): migrate callers to the canonical route,
 *   then remove the duplicate:
 *     POST /grooms/assign                     (POST /groom-assignments)
 * - Players never see code names (2026-10-23) and no player reports (q152):
 *     GET  /grooms/:id/retirement/eligibility
 *     GET  /grooms/retirement/statistics
 * - q158 server tools and show re-runs are the Owner's alone, in the Steward's
 *   Office; q377 the nightly jobs stop only through her durable job hold:
 *     GET  /performance/metrics               (Server Health reports memory and speed)
 *     POST /shows/execute                     (the quarantine Diagnose / Test Run / Run Show)
 *     POST /admin/cron/start, POST /admin/cron/stop
 *     GET  /admin/cron/status, /admin/cron/health, /admin/sse/metrics (moved to
 *          /staff/server-health/job-status, /job-health and /live-connections,
 *          proven in modules/staff/__tests__/serverJobsAndConnectionsAuthz)
 *
 * Old contract: each route reached its handler (200 for its caller; the admin
 * routes for any checked-in admin). Ruling: each now answers the app's JSON
 * "Route not found" 404. Every call is made by the account the route used to
 * serve, on its own horse or groom, with the staff check-in where the route
 * needed it, so a 404 can only mean the route is gone, never an ownership or
 * missing-row 404. The neighbouring live routes are pinned too, so the removal
 * cannot have taken one with it.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { checkedInDeviceCookie } from '../../tests/helpers/staffDeviceFixture.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';

const fixturePrefix = 'TestFixture-s6cd0-retired';
const origin = 'http://localhost:3000';
const tag = () => randomBytes(6).toString('hex');
const staffDevices = new Map();

async function makeAccount(label, role = 'user') {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${label}-${suffix}`,
      email: `${fixturePrefix}-${label}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Retired',
      lastName: label,
      money: 1000,
      role,
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role });
  if (role !== 'user') {
    staffDevices.set(token, await checkedInDeviceCookie(user.id));
  }
  return { user, token };
}

async function send(method, path, token, body) {
  const device = staffDevices.get(token);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`, ...(device ? [device] : [])] });
  const agent = request(app);
  const req = agent[method](path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  const res = await (body === undefined || body === null ? req : req.send(body));
  return { status: res.status, body: res.body };
}

describe('retired duplicate and unused routes (Equoria-s6cd0)', () => {
  const cleanup = createCleanupTracker();
  let player;
  let admin;
  let owner;
  let horse;
  let groom;

  beforeAll(async () => {
    // Registered before any create, so a throw partway through still cleans up.
    const users = () => [player?.user.id, admin?.user.id, owner?.user.id].filter(Boolean);
    cleanup.add(async () => {
      if (horse) {
        await prisma.groomAssignment.deleteMany({ where: { foalId: horse.id } });
      }
    }, 'assignments');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse?.id ?? -1 } }), 'horse');
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom?.id ?? -1 } }), 'groom');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: users() } } }), 'users');

    const breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    player = await makeAccount('player');
    admin = await makeAccount('admin', 'admin');
    owner = await makeAccount('owner', 'owner');
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(1),
        age: 1,
        breedId: breed.id,
        userId: player.user.id,
        healthStatus: 'Good',
        lastFedDate: new Date(),
      }),
    });
    groom = await prisma.groom.create({
      data: { name: `${fixturePrefix}-groom-${tag()}`, personality: 'gentle', userId: player.user.id },
    });
  }, 60_000);

  afterAll(async () => {
    await cleanup.run();
  });

  const playerRoutes = [
    ['GET /horses/:id/prize-summary', () => send('get', `/api/v1/horses/${horse.id}/prize-summary`, player.token)],
    [
      'GET /horses/:id/personality-impact',
      () => send('get', `/api/v1/horses/${horse.id}/personality-impact`, player.token),
    ],
    ['GET /groom-handlers/horse/:horseId', () => send('get', `/api/v1/groom-handlers/horse/${horse.id}`, player.token)],
    ['GET /groom-marketplace/stats', () => send('get', '/api/v1/groom-marketplace/stats', player.token)],
    ['GET /users/:id (own account)', () => send('get', `/api/v1/users/${player.user.id}`, player.token)],
    [
      'POST /grooms/assign (own groom, own horse)',
      () => send('post', '/api/v1/grooms/assign', player.token, { foalId: horse.id, groomId: groom.id }),
    ],
    [
      'GET /grooms/:id/retirement/eligibility (own groom)',
      () => send('get', `/api/v1/grooms/${groom.id}/retirement/eligibility`, player.token),
    ],
    ['GET /grooms/retirement/statistics', () => send('get', '/api/v1/grooms/retirement/statistics', player.token)],
  ];

  it.each(playerRoutes)('%s answers the JSON route-not-found 404', async (_label, call) => {
    const res = await call();

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
  });

  it('POST /grooms/assign wrote no assignment', async () => {
    expect(await prisma.groomAssignment.count({ where: { foalId: horse.id } })).toBe(0);
  });

  // Every row carries a body slot (null for a read): a two-element row would leave
  // the test function's third parameter to Jest, which fills it with `done`.
  const staffRoutes = [
    ['get', '/api/v1/performance/metrics', null],
    ['post', '/api/v1/shows/execute', {}],
    ['post', '/api/v1/admin/cron/start', {}],
    ['post', '/api/v1/admin/cron/stop', {}],
    ['get', '/api/v1/admin/cron/status', null],
    ['get', '/api/v1/admin/cron/health', null],
    ['get', '/api/v1/admin/sse/metrics', null],
  ];

  it.each(staffRoutes)(
    '%s %s answers 404 to a checked-in admin and to the checked-in owner',
    async (method, path, body) => {
      const runningBefore = cronJobService.isRunning;
      for (const account of [admin, owner]) {
        const res = await send(method, path, account.token, body);
        expect([account.user.role, res.status]).toEqual([account.user.role, 404]);
        expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
      }
      // Neither door can start or stop the scheduler any more.
      expect(cronJobService.isRunning).toBe(runningBefore);
    },
  );

  // Neighbours that stay: each still reaches its handler for the account it serves.
  it('the live neighbours still answer 200', async () => {
    const kept = [
      [`/api/v1/horses/${horse.id}/competition-history`, player],
      ['/api/v1/groom-marketplace', player],
      ['/api/v1/groom-assignments', player],
      ['/api/v1/auth/profile', player],
      [`/api/v1/users/${player.user.id}/progress`, player],
      [`/api/v1/grooms/${groom.id}/horses/${horse.id}/synergy`, player],
      ['/api/v1/shows/hosting', player],
      ['/api/v1/admin/foals/development', admin],
    ];
    for (const [path, account] of kept) {
      const res = await send('get', path, account.token);
      expect([path, res.status]).toEqual([path, 200]);
    }
  }, 60_000);
});
