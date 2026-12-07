/**
 * Cron Job Service Tests — real node-cron, real Prisma
 *
 * NO MOCKS. Rewritten 2026-04-30 (Equoria-p6fx, no-mocks doctrine epic)
 * from a jest.unstable_mockModule-of-node-cron pattern to a real-cron,
 * real-DB pattern.
 *
 * SECURITY: CWE-613 (Insufficient Session Expiration)
 *
 * Removed tests (per doctrine):
 *   - "should initialize weekly salary job" (verified mockSchedule was
 *     called with pattern '0 9 * * 1') — that's a test of node-cron's
 *     interface, not of OUR code. The schedule string is a config
 *     decision; if it changes, that's a deliberate edit, and there's
 *     no "real-world" failure mode where node-cron interprets the
 *     pattern wrong.
 *   - "should initialize token cleanup job" (same reason).
 *   - "should use UTC timezone for all jobs" (same reason).
 *   - "should execute token cleanup callback when triggered" (extracted
 *     callback from mockSchedule.mock.calls — no equivalent without a
 *     mock; the SAME behavior is exercised directly via
 *     `triggerTokenCleanup()`).
 *   - "should include error message on failure" (mocked Prisma to
 *     reject — synthetic fault injection of Prisma is forbidden by
 *     no-mocks doctrine; the catch path is observable in production
 *     via real DB outage / sentry, not synthetic test rejection).
 *
 * Replaced node-cron mock with real node-cron. Real schedules created
 * with `scheduled: false` (per production config) so they don't fire
 * during tests; afterEach calls stopCronJobs() to release any handles.
 *
 * Game-wide suite lock exclusive (Equoria-umw66): triggerTokenCleanup()
 * deletes expired and invalidated refresh tokens of every player, and
 * initializeCronJobs() starts every registry job on its real-clock schedule.
 *
 * @module __tests__/services/cronJobService
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterEach, afterAll, beforeEach } from '@jest/globals';
import { createTestRefreshToken } from '../__tests__/setup.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { randomBytes } from 'node:crypto';
import {
  initializeCronJobs,
  stopCronJobs,
  getCronJobStatus,
  triggerTokenCleanup,
} from '../services/cronJobService.mjs';
import legacyCronJobs from '../services/cronJobs.mjs';

// Equoria-bv8iq: this prefix MUST NOT be a prefix of any OTHER cron suite's
// fixture prefix. The previous value 'cron' was a superset of cronJobs.test's
// election-suite prefix 'cron-elec', so under parallel Jest workers this
// suite's broad `startsWith` cleanup swallowed cronJobs.test's `cron-elec-*`
// users mid-flight. Those users carry ClubMembership / Club.leaderId FK refs
// that this suite's cleanup never clears (it only deletes refreshToken
// children), so the user delete hit a RESTRICT FK violation and threw —
// intermittently failing whichever cronJobService.test case the afterEach
// followed. A unique, non-prefix-overlapping namespace ('cronsvc-') makes the
// startsWith match exact to THIS suite's rows. Do not shorten it back to a
// value that is a prefix of another suite's namespace.
const suitePrefix = 'cronsvc-';

async function cleanupSuite() {
  // The cron service touches refresh_tokens for ALL users. Tests in
  // this file create their own users via createTestUser and tokens via
  // createTestRefreshToken. We clean those (and only those) by user-id
  // prefix here. The suitePrefix namespace ('cronsvc-') is unique to this
  // file and does not overlap any sibling cron suite's prefix (Equoria-bv8iq),
  // so this startsWith cannot match another suite's in-flight fixtures.
  const users = await prisma.user.findMany({
    where: { id: { startsWith: suitePrefix } },
    select: { id: true },
  });
  if (users.length === 0) {
    return;
  }
  const userIds = users.map(u => u.id);
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

// Override createTestUser to use suitePrefix so cleanupSuite catches them.
async function makeUser(overrides = {}) {
  const uid = randomBytes(8).toString('hex');
  return prisma.user.create({
    data: {
      id: `${suitePrefix}${uid}`,
      username: overrides.username ?? `${suitePrefix}${uid}`,
      email: overrides.email ?? `${suitePrefix}${uid}@example.com`,
      firstName: 'Cron',
      lastName: 'Test',
      password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyGJ4lxPcxqy',
      emailVerified: true,
    },
  });
}

describe('Cron Job Service (real node-cron + real DB)', () => {
  beforeAll(cleanupSuite);
  afterAll(cleanupSuite);

  afterEach(async () => {
    // Ensure any cron handles created during the test are released so
    // they don't leak into the next test or hold the test process open.
    stopCronJobs();
    await cleanupSuite();
  });

  describe('initializeCronJobs() / stopCronJobs() lifecycle', () => {
    it('should register exactly the canonical scheduled jobs visible via getCronJobStatus', () => {
      // Shape-based assertion (Equoria-w5fjw): the prior `toBe(3)` magic
      // number was brittle test-vs-code drift — it broke every time a
      // legitimate new cron job was added (riderTrainerRetirement).
      // Assert the EXACT set of canonical job names
      // instead. Adding/removing a job now requires an intentional edit
      // to this list (a deliberate signal), not an opaque count bump.
      // Equoria-m9lz1: `groomCareerProgression` briefly appeared in this list.
      // It moved to registry A (backend/services/jobs/) because this registry has
      // no heartbeat and is invisible to /api/v1/staff/server-health/job-health, and that pass is
      // the one whose silent failure has no external symptom. It is asserted by
      // __tests__/cronJobRegistry.structure.test.mjs instead, so this list is
      // back to four (the rank-snapshot job was removed with the owner's 2026-10-26 q86 ruling).
      const canonicalCronJobs = ['weeklySalaries', 'tokenCleanup', 'foaling', 'riderTrainerRetirement'];

      initializeCronJobs();

      const status = getCronJobStatus();
      const actualJobNames = Object.keys(status.jobs).sort();

      // Every canonical job is present (none silently dropped).
      for (const jobName of canonicalCronJobs) {
        expect(status.jobs).toHaveProperty(jobName);
      }
      // No unexpected jobs registered (none silently added without
      // updating canonicalCronJobs).
      expect(actualJobNames).toEqual([...canonicalCronJobs].sort());
      // totalJobs stays consistent with the registered set.
      expect(status.totalJobs).toBe(canonicalCronJobs.length);
    });

    // Owner ruling 2026-10-09 (repeated — it had drifted to UTC): every
    // scheduled job runs on the owner's Eastern time. Read from the real
    // node-cron tasks of BOTH registries, not from source text.
    it('should schedule every job, in both registries, on Eastern time (America/New_York)', () => {
      initializeCronJobs();

      const status = getCronJobStatus();
      expect(Object.keys(status.jobs).length).toBeGreaterThan(0);
      for (const [jobName, job] of Object.entries(status.jobs)) {
        expect({ jobName, timezone: job.timezone }).toEqual({ jobName, timezone: 'America/New_York' });
      }

      expect(legacyCronJobs.jobs.size).toBeGreaterThan(0);
      for (const [jobName, job] of legacyCronJobs.jobs) {
        expect({ jobName, timezone: job.timezone }).toEqual({ jobName, timezone: 'America/New_York' });
      }
    });

    it('should report running and scheduled flags for each job', () => {
      initializeCronJobs();

      const status = getCronJobStatus();
      expect(status.jobs.weeklySalaries).toHaveProperty('running');
      expect(status.jobs.weeklySalaries).toHaveProperty('scheduled');
      expect(status.jobs.tokenCleanup).toHaveProperty('running');
      expect(status.jobs.tokenCleanup).toHaveProperty('scheduled');
    });

    it('should clear all job references after stopCronJobs()', () => {
      initializeCronJobs();
      stopCronJobs();

      const status = getCronJobStatus();
      expect(status.totalJobs).toBe(0);
    });

    it('should not throw when stopping with no jobs initialized', () => {
      expect(() => stopCronJobs()).not.toThrow();
    });

    it('should start legacyCronJobs (trait eval + aging) when initializeCronJobs() is called', () => {
      // Sentinel for Equoria-yzz5: verifies the CronJobService singleton from
      // cronJobs.mjs is started as part of the unified init path. If this
      // test fails, the legacy jobs are not wired into production startup.
      initializeCronJobs();
      expect(legacyCronJobs.getStatus().serviceRunning).toBe(true);
    });

    it('should stop legacyCronJobs when stopCronJobs() is called', () => {
      // Companion sentinel: verifies the legacy jobs stop cleanly on shutdown.
      initializeCronJobs();
      stopCronJobs();
      expect(legacyCronJobs.getStatus().serviceRunning).toBe(false);
    });
  });

  describe('getCronJobStatus() — initial state', () => {
    it('should return empty status before initializeCronJobs() runs', () => {
      const status = getCronJobStatus();
      expect(status.totalJobs).toBe(0);
      expect(status.jobs).toEqual({});
    });
  });

  describe('triggerTokenCleanup() — real DB cleanup', () => {
    let user;

    beforeEach(async () => {
      user = await makeUser();
    });

    it('should remove expired tokens', async () => {
      const expired = await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const result = await triggerTokenCleanup();

      expect(result.removed).toBeGreaterThanOrEqual(1);
      const stillThere = await prisma.refreshToken.findUnique({ where: { id: expired.id } });
      expect(stillThere).toBeNull();
    });

    it('should NOT remove valid tokens', async () => {
      const valid = await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      await triggerTokenCleanup();

      const stillThere = await prisma.refreshToken.findUnique({ where: { id: valid.id } });
      expect(stillThere).not.toBeNull();
    });

    it('should remove multiple expired tokens for one user', async () => {
      for (let i = 0; i < 5; i++) {
        await createTestRefreshToken(user.id, {
          expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        });
      }
      const beforeCount = await prisma.refreshToken.count({ where: { userId: user.id } });
      expect(beforeCount).toBe(5);

      await triggerTokenCleanup();

      const afterCount = await prisma.refreshToken.count({ where: { userId: user.id } });
      expect(afterCount).toBe(0);
    });

    it('should remove expired tokens across multiple users', async () => {
      const user2 = await makeUser();
      await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });
      await createTestRefreshToken(user2.id, {
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      await triggerTokenCleanup();

      const total = await prisma.refreshToken.count({
        where: { userId: { in: [user.id, user2.id] } },
      });
      expect(total).toBe(0);
    });

    it('should remove only expired tokens from a mixed set', async () => {
      for (let i = 0; i < 3; i++) {
        await createTestRefreshToken(user.id, {
          expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        });
      }
      for (let i = 0; i < 2; i++) {
        await createTestRefreshToken(user.id, {
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
      }

      await triggerTokenCleanup();

      const remaining = await prisma.refreshToken.count({ where: { userId: user.id } });
      expect(remaining).toBe(2);
    });

    it('should return a real timestamp on cleanup completion', async () => {
      const before = Date.now();

      const result = await triggerTokenCleanup();

      const cleanupTime = new Date(result.timestamp).getTime();
      expect(cleanupTime).toBeGreaterThanOrEqual(before);
      expect(cleanupTime).toBeLessThanOrEqual(Date.now());
    });

    it('should be safe to run when no expired tokens exist', async () => {
      const result = await triggerTokenCleanup();

      expect(result.removed).toBeGreaterThanOrEqual(0);
      expect(result.timestamp).toBeDefined();
    });

    it('should treat tokens with expiresAt strictly in the past as expired', async () => {
      // Token expired 1 second ago.
      await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const result = await triggerTokenCleanup();

      expect(result.removed).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Edge cases — real DB', () => {
    let user;
    beforeEach(async () => {
      user = await makeUser();
    });

    it('should handle concurrent cleanup executions atomically (no double-delete crash)', async () => {
      for (let i = 0; i < 10; i++) {
        await createTestRefreshToken(user.id, {
          expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        });
      }

      const [r1, r2] = await Promise.all([triggerTokenCleanup(), triggerTokenCleanup()]);

      // The total observed by the two cleanup calls may be split or
      // both report the full 10 (depends on Prisma's transaction
      // isolation). The invariant we care about: zero remaining.
      expect(r1.removed + r2.removed).toBeGreaterThanOrEqual(10);
      const remaining = await prisma.refreshToken.count({ where: { userId: user.id } });
      expect(remaining).toBe(0);
    });

    it('should handle very-old expired tokens', async () => {
      await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
      });

      const result = await triggerTokenCleanup();

      expect(result.removed).toBeGreaterThanOrEqual(1);
    });

    it('should handle tokens expiring far in the future', async () => {
      const future = await createTestRefreshToken(user.id, {
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      });

      await triggerTokenCleanup();

      const stillThere = await prisma.refreshToken.findUnique({ where: { id: future.id } });
      expect(stillThere).not.toBeNull();
    });
  });

  describe('Performance — real DB', () => {
    it('should efficiently remove a large batch of expired tokens (<5s for 100)', async () => {
      const user = await makeUser();
      const tokenPromises = [];
      for (let i = 0; i < 100; i++) {
        tokenPromises.push(
          createTestRefreshToken(user.id, {
            expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          }),
        );
      }
      await Promise.all(tokenPromises);

      const start = Date.now();
      const result = await triggerTokenCleanup();
      const duration = Date.now() - start;

      expect(result.removed).toBeGreaterThanOrEqual(100);
      expect(duration).toBeLessThan(5000);
    });
  });
});
