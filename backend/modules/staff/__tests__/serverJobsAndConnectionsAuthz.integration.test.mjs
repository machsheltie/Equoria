/**
 * The scheduled jobs and the live connections in the Owner's Server Health
 * (owner ruling 2026-10-28 q158, Equoria-s6cd0). Security gate: file-name token
 * `Authz`.
 *
 * Old contract: any checked-in admin read GET /api/v1/admin/cron/status,
 * /admin/cron/health and /admin/sse/metrics (Equoria-0elk, Equoria-9wby,
 * Equoria-fsuys), and could start or stop the scheduler with POST
 * /admin/cron/start and /admin/cron/stop. This file was
 * modules/admin/__tests__/sseMetrics.integration.test.mjs, which proved the
 * live-connection gauge for an admin.
 *
 * New ruling (q158: "Add all to the Steward's Office ... these should ONLY be
 * options for my Owner/Head Admin account"; q377: holding the nightly jobs is the
 * Owner's alone): the three reads moved to
 *   GET /api/v1/staff/server-health/job-status
 *   GET /api/v1/staff/server-health/job-health
 *   GET /api/v1/staff/server-health/live-connections
 * behind server.health.view, which only the Owner holds, with the emailed staff
 * check-in. Start and stop were retired (the old admin paths answer 404, proven in
 * __tests__/integration/retiredDuplicateRoutes.integration.test.mjs).
 *
 * This suite proves: an admin and a moderator are refused (403), a player is not
 * told the routes exist (404), the Owner must check in (403), and the checked-in
 * Owner reads the same facts the admin routes returned; the live-connection count
 * rises while a stream is open and falls after it closes (a real gauge, not a
 * stub). Real app, real database, real check-in; nothing is mocked.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import { userListenerCount } from '../../../services/eventBus.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { hasCapability } from '../capabilities.mjs';
import { capabilityRequiredCode, checkinRequiredCode } from '../middleware/requireStaffCapability.mjs';
import { checkIn, createUserFactory, get, startEmailCapture, stopEmailCapture } from './helpers/staffFixtures.mjs';

const base = '/api/v1/staff/server-health';
const jobStatus = `${base}/job-status`;
const jobHealth = `${base}/job-health`;
const liveConnections = `${base}/live-connections`;
const movedReads = [jobStatus, jobHealth, liveConnections];

const staff = createUserFactory('s6cd0jobs');
const cleanup = createCleanupTracker();
const staffScope = () => ({ in: staff.createdUserIds });
let owner;
let ownerDevice;

let server;
let baseUrl;
const openReqs = new Set();

async function waitFor(predicate, { timeout = 4000, interval = 50 } = {}) {
  const start = Date.now();
  while (true) {
    if (await predicate()) {
      return true;
    }
    if (Date.now() - start > timeout) {
      return false;
    }
    await new Promise(r => setTimeout(r, interval));
  }
}

function openStream(token) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      `${baseUrl}/api/v1/events/stream`,
      { headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` } },
      res => {
        res.setEncoding('utf8');
        res.on('data', () => {});
        resolve({
          close: () => {
            req.destroy();
            openReqs.delete(req);
          },
        });
      },
    );
    openReqs.add(req);
    req.on('error', err => {
      if (err.code !== 'ECONNRESET') {
        reject(err);
      }
    });
  });
}

beforeAll(async () => {
  await new Promise(resolve => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: staffScope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: staffScope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: staffScope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: staffScope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(staff.createdUserIds), 'staff users');
}, 60_000);

afterAll(async () => {
  for (const req of openReqs) {
    req.destroy();
  }
  openReqs.clear();
  await new Promise(resolve => server.close(resolve));
  await cleanup.run();
}, 60_000);

beforeEach(async () => {
  startEmailCapture();
  if (!owner) {
    owner = await staff.makeUser('owner');
    ownerDevice = await checkIn(owner);
  }
}, 60_000);
afterEach(() => stopEmailCapture());

describe('who may read the jobs and the live connections (q158)', () => {
  it('only the owner holds server.health.view', () => {
    expect(hasCapability('owner', 'server.health.view')).toBe(true);
    for (const role of ['admin', 'moderator', 'user']) {
      expect(hasCapability(role, 'server.health.view')).toBe(false);
    }
  });

  it('refuses a checked-in admin and moderator, hides from a player, and asks the owner to check in', async () => {
    for (const role of ['admin', 'moderator']) {
      const steward = await staff.makeUser(role);
      const device = await checkIn(steward);
      for (const url of movedReads) {
        const res = await get(url, steward, device);
        expect([url, res.status, res.body.code]).toEqual([url, 403, capabilityRequiredCode]);
      }
    }
    const player = await staff.makeUser('user');
    for (const url of movedReads) {
      expect([url, (await get(url, player)).status]).toEqual([url, 404]);
    }
    for (const url of movedReads) {
      const res = await get(url, owner);
      expect([url, res.status, res.body.code]).toEqual([url, 403, checkinRequiredCode]);
    }
  }, 120_000);
});

describe('what the checked-in owner reads', () => {
  it('job status: whether the scheduler and each scheduled job are running', async () => {
    const res = await get(jobStatus, owner, ownerDevice);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/\bno-store\b/);
    expect(res.body.success).toBe(true);
    expect(res.body.jobStatus).toEqual(cronJobService.getStatus());
    expect(typeof res.body.jobStatus.serviceRunning).toBe('boolean');
    expect(typeof res.body.jobStatus.totalJobs).toBe('number');
  });

  it('job health: the heartbeat snapshot with each job and the overall staleness flag', async () => {
    const res = await get(jobHealth, owner, ownerDevice);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/\bno-store\b/);
    expect(res.body.success).toBe(true);
    const direct = await cronJobService.getHealthWithHistory({ recentRunsLimit: 5 });
    expect(Object.keys(res.body.jobHealth).sort()).toEqual(Object.keys(direct).sort());
    expect(typeof res.body.jobHealth.anyStale).toBe('boolean');
    expect(res.body.jobHealth.serviceRunning).toBe(direct.serviceRunning);
  });

  it('live connections: a count that rises while a stream is open and falls after it closes', async () => {
    const player = await staff.makeUser('user');
    const before = await get(liveConnections, owner, ownerDevice);
    expect(before.status).toBe(200);
    expect(before.headers['cache-control']).toMatch(/\bno-store\b/);
    expect(before.body.success).toBe(true);
    const { total: baseTotal, userCount, maxPerUser, multiInstance } = before.body.liveConnections;
    expect(typeof baseTotal).toBe('number');
    expect(typeof userCount).toBe('number');
    expect(typeof maxPerUser).toBe('number');
    expect(typeof multiInstance.multiInstance).toBe('boolean');

    const stream = await openStream(player.token);
    expect(await waitFor(() => userListenerCount(player.id) >= 1)).toBe(true);
    const during = await get(liveConnections, owner, ownerDevice);
    expect(during.status).toBe(200);
    expect(during.body.liveConnections.total).toBe(baseTotal + 1);
    expect(during.body.liveConnections.userCount).toBeGreaterThanOrEqual(1);
    expect(during.body.liveConnections.maxPerUser).toBeGreaterThanOrEqual(1);

    stream.close();
    const fellBack = await waitFor(async () => {
      const r = await get(liveConnections, owner, ownerDevice);
      return r.body?.liveConnections?.total === baseTotal;
    });
    expect(fellBack).toBe(true);
  }, 30_000);
});
