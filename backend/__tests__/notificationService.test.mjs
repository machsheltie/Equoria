import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  createNotification,
  pruneOldNotifications,
  notificationRetentionCount,
} from '../utils/notificationService.mjs';
import { createTestUser, cleanupTestData } from '../tests/helpers/testAuth.mjs';

describe('notificationService', () => {
  let user;

  beforeAll(async () => {
    const result = await createTestUser({
      username: `notif_svc_${Date.now()}`,
      email: `notif_svc_${Date.now()}@test.com`,
    });
    user = result.user;
  }, 30000);

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId: user.id } });
    await cleanupTestData();
  }, 30000);

  it('inserts a Notification row for a valid userId', async () => {
    const payload = { horseName: 'TestHorse', stat: 'speed', amount: 1, feedName: 'Grain' };
    await createNotification(user.id, 'statGain', payload);

    const rows = await prisma.notification.findMany({
      where: { userId: user.id, type: 'statGain' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].isRead).toBe(false);
    expect(rows[0].payload).toMatchObject(payload);
  });

  it('does NOT throw when given a non-existent userId', async () => {
    await expect(createNotification('00000000-0000-0000-0000-000000000000', 'statGain', {})).resolves.toBeUndefined();
  });

  // Equoria-1fqs: per-user Notification rows must be capped after each
  // insert so the table cannot grow unbounded. The newest N rows are
  // retained; older ones are deleted.
  describe('per-user retention cap (Equoria-1fqs)', () => {
    let capUser;

    beforeAll(async () => {
      const result = await createTestUser({
        username: `notif_cap_${Date.now()}`,
        email: `notif_cap_${Date.now()}@test.com`,
      });
      capUser = result.user;
    }, 30000);

    afterAll(async () => {
      await prisma.notification.deleteMany({ where: { userId: capUser.id } });
    }, 30000);

    it('pruneOldNotifications retains the newest N rows and deletes the rest', async () => {
      // Seed N+10 rows with synthetic createdAt timestamps so ordering is
      // deterministic regardless of insert speed.
      const total = notificationRetentionCount + 10;
      const baseTime = Date.now();
      const rows = Array.from({ length: total }, (_, idx) => ({
        userId: capUser.id,
        type: 'statGain',
        payload: { idx },
        createdAt: new Date(baseTime + idx * 1000),
      }));
      await prisma.notification.createMany({ data: rows });

      const deleted = await pruneOldNotifications(capUser.id);
      expect(deleted).toBe(10);

      const remaining = await prisma.notification.findMany({
        where: { userId: capUser.id },
        orderBy: { createdAt: 'asc' },
        select: { payload: true },
      });
      expect(remaining).toHaveLength(notificationRetentionCount);
      // The OLDEST surviving row is the one at index 10 (we deleted 0..9).
      expect(remaining[0].payload).toMatchObject({ idx: 10 });
      // The NEWEST surviving row is the one at index N+9.
      expect(remaining[remaining.length - 1].payload).toMatchObject({ idx: total - 1 });
    }, 60000);

    it('createNotification fires the prune after each insert (eventual cap)', async () => {
      // Reset the user to empty before this scenario.
      await prisma.notification.deleteMany({ where: { userId: capUser.id } });

      // Bulk-seed via prisma so the prune does not run during seeding.
      // Seed createdAt is in the PAST so the helper-created row below
      // is genuinely the newest by createdAt — otherwise the prune would
      // evict our sentinel.
      const baseTime = Date.now() - (notificationRetentionCount + 60) * 1000;
      const seedRows = Array.from({ length: notificationRetentionCount }, (_, idx) => ({
        userId: capUser.id,
        type: 'statGain',
        payload: { idx, seeded: true },
        createdAt: new Date(baseTime + idx * 1000),
      }));
      await prisma.notification.createMany({ data: seedRows });

      // Now insert one more via the production helper. The fire-and-forget
      // prune should bring the table back to N.
      await createNotification(capUser.id, 'statGain', { sentinel: true });

      // Wait for the prune microtask to settle. The prune is async so we
      // poll briefly rather than sleeping a fixed duration.
      let count = notificationRetentionCount + 1;
      for (let attempt = 0; attempt < 20 && count > notificationRetentionCount; attempt += 1) {
        await new Promise(r => setTimeout(r, 100));
        count = await prisma.notification.count({ where: { userId: capUser.id } });
      }
      expect(count).toBe(notificationRetentionCount);

      const newest = await prisma.notification.findFirst({
        where: { userId: capUser.id },
        orderBy: { createdAt: 'desc' },
      });
      expect(newest?.payload).toMatchObject({ sentinel: true });
    }, 60000);
  });

  // Moved from modules/admin/__tests__/notificationBackfillPrune (Equoria-uuhq1)
  // by Equoria-xfzxz. That suite drove POST /api/v1/admin/notifications/backfill-prune,
  // the one-time inbox cleanup removed by owner ruling Q-DESK-511 A (2026-12-07).
  // The game's door for the cap is the prune that runs when a notification lands,
  // so its outcome assertions run there: a long over-cap backlog comes down to
  // exactly the cap keeping the newest rows, and a player under the cap loses
  // nothing. The one new notification takes the newest slot, so the oldest
  // survivor is one index later than after the backfill. The admin-only gate and
  // the resumable cursor were the removed door's own wiring and went with it.
  describe('a long over-cap backlog is trimmed when a notification lands (Equoria-uuhq1)', () => {
    let overCapUser;
    let underCapUser;

    const overCapTotal = notificationRetentionCount + 25; // 125
    const underCapTotal = 7;

    const seedBacklog = async (userId, total) => {
      const baseTime = Date.now() - (total + 60) * 1000;
      await prisma.notification.createMany({
        data: Array.from({ length: total }, (_, idx) => ({
          userId,
          type: 'statGain',
          payload: { idx },
          createdAt: new Date(baseTime + idx * 1000),
        })),
      });
    };

    const waitForCount = async (userId, expected) => {
      let count = await prisma.notification.count({ where: { userId } });
      for (let attempt = 0; attempt < 30 && count !== expected; attempt += 1) {
        await new Promise(r => setTimeout(r, 100));
        count = await prisma.notification.count({ where: { userId } });
      }
      return count;
    };

    beforeAll(async () => {
      overCapUser = (
        await createTestUser({
          username: `notif_over_${Date.now()}`,
          email: `notif_over_${Date.now()}@test.com`,
        })
      ).user;
      underCapUser = (
        await createTestUser({
          username: `notif_under_${Date.now()}`,
          email: `notif_under_${Date.now()}@test.com`,
        })
      ).user;
      await seedBacklog(overCapUser.id, overCapTotal);
      await seedBacklog(underCapUser.id, underCapTotal);
    }, 30000);

    afterAll(async () => {
      await prisma.notification.deleteMany({
        where: { userId: { in: [overCapUser?.id, underCapUser?.id].filter(Boolean) } },
      });
    }, 30000);

    it('prunes the over-cap player to exactly the cap and leaves the under-cap player untouched', async () => {
      await createNotification(overCapUser.id, 'statGain', { sentinel: true });

      // (a) over-cap user reduced to exactly the cap.
      expect(await waitForCount(overCapUser.id, notificationRetentionCount)).toBe(notificationRetentionCount);

      // The surviving rows are the NEWEST ones (oldest deleted).
      const survivors = await prisma.notification.findMany({
        where: { userId: overCapUser.id },
        orderBy: { createdAt: 'asc' },
        select: { payload: true },
      });
      expect(survivors).toHaveLength(notificationRetentionCount);
      // Seeded idx 0..124 plus the new row: the oldest 26 go, idx 26..124 and
      // the new row stay.
      expect(survivors[0].payload).toMatchObject({ idx: overCapTotal - notificationRetentionCount + 1 });
      expect(survivors[survivors.length - 2].payload).toMatchObject({ idx: overCapTotal - 1 });
      expect(survivors[survivors.length - 1].payload).toMatchObject({ sentinel: true });

      // (b) under-cap user untouched by another player's prune …
      expect(await prisma.notification.count({ where: { userId: underCapUser.id } })).toBe(underCapTotal);

      // … and by their own: a new notification under the cap deletes nothing.
      await createNotification(underCapUser.id, 'statGain', { sentinel: true });
      expect(await waitForCount(underCapUser.id, underCapTotal + 1)).toBe(underCapTotal + 1);
    }, 120000);
  });
});
