/**
 * CronRunLog Retention — REAL DB integration (Equoria-2tx16).
 *
 * Verifies the time-based purge: cron_run_logs rows older than the retention
 * window are deleted while recent rows are retained. Scoped DELETE only — no
 * unscoped deleteMany (CLAUDE.md real-DB rule). Runs against the canonical
 * Equoria DB; fixtures are filtered by a unique jobName sentinel so a loose
 * query can never touch real cron-history rows.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs
 * purgeExpiredCronRunLogs over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  purgeExpiredCronRunLogs,
  computeCutoff,
  getRetentionDays,
  defaultRetentionDays,
  minRetentionDays,
} from '../services/cronRunLogRetentionService.mjs';

// Unique sentinel so fixture rows never collide with real cron history and
// cleanup stays scoped (startsWith pattern).
const SENTINEL = `TestFixture-CronRunLogRetention-${randomBytes(6).toString('hex')}`;

async function cleanup() {
  await prisma.cronRunLog.deleteMany({ where: { jobName: { startsWith: SENTINEL } } });
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  delete process.env.CRON_RUN_LOG_RETENTION_DAYS;
});

describe('getRetentionDays', () => {
  afterAll(() => delete process.env.CRON_RUN_LOG_RETENTION_DAYS);

  it('defaults to defaultRetentionDays when env unset', () => {
    delete process.env.CRON_RUN_LOG_RETENTION_DAYS;
    expect(getRetentionDays()).toBe(defaultRetentionDays);
  });

  it('honours a valid CRON_RUN_LOG_RETENTION_DAYS override', () => {
    process.env.CRON_RUN_LOG_RETENTION_DAYS = '60';
    expect(getRetentionDays()).toBe(60);
  });

  it('keeps more than the 30 days an outage time-back can give back, whatever the env says', () => {
    process.env.CRON_RUN_LOG_RETENTION_DAYS = '30';
    expect(getRetentionDays()).toBeGreaterThan(30);
  });

  it('clamps to minRetentionDays when env is below the floor', () => {
    process.env.CRON_RUN_LOG_RETENTION_DAYS = '1';
    expect(getRetentionDays()).toBe(minRetentionDays);
  });

  it('falls back to default on a non-numeric / non-positive env', () => {
    process.env.CRON_RUN_LOG_RETENTION_DAYS = 'not-a-number';
    expect(getRetentionDays()).toBe(defaultRetentionDays);
    process.env.CRON_RUN_LOG_RETENTION_DAYS = '0';
    expect(getRetentionDays()).toBe(defaultRetentionDays);
  });
});

describe('computeCutoff', () => {
  it('subtracts retentionDays from the supplied now (UTC)', () => {
    const now = new Date('2026-05-18T00:00:00.000Z');
    const cutoff = computeCutoff(90, now);
    // 2026-05-18 minus 90 days = 2026-02-17
    expect(cutoff.toISOString()).toBe('2026-02-17T00:00:00.000Z');
  });
});

describe('purgeExpiredCronRunLogs — real DB', () => {
  function row(jobName, startedAt) {
    return {
      jobName,
      startedAt,
      finishedAt: startedAt,
      status: 'success',
    };
  }

  it('deletes rows older than the retention window and retains recent ones', async () => {
    const now = new Date('2026-05-18T12:00:00.000Z');
    const old1 = new Date('2026-01-01T00:00:00.000Z'); // ~137 days old → purge
    const old2 = new Date('2026-02-01T00:00:00.000Z'); // ~106 days old → purge
    const recent = new Date('2026-05-15T00:00:00.000Z'); // 3 days old → retain

    await prisma.cronRunLog.createMany({
      data: [row(`${SENTINEL}-old1`, old1), row(`${SENTINEL}-old2`, old2), row(`${SENTINEL}-recent`, recent)],
    });

    const result = await purgeExpiredCronRunLogs({ retentionDays: 90, now });

    expect(result.retentionDays).toBe(90);
    // deletedCount is global (may include real expired rows in the canonical DB),
    // so assert sentinel-scoped survivorship rather than an exact global count.
    const survivors = await prisma.cronRunLog.findMany({
      where: { jobName: { startsWith: SENTINEL } },
      select: { jobName: true },
    });
    const names = survivors.map(r => r.jobName).sort();
    expect(names).toEqual([`${SENTINEL}-recent`]);
  });

  it('deletes nothing when all sentinel rows are within the window', async () => {
    const now = new Date('2026-05-18T12:00:00.000Z');
    await prisma.cronRunLog.createMany({
      data: [
        row(`${SENTINEL}-a`, new Date('2026-05-10T00:00:00.000Z')),
        row(`${SENTINEL}-b`, new Date('2026-05-17T00:00:00.000Z')),
      ],
    });

    const before = await prisma.cronRunLog.count({
      where: { jobName: { startsWith: SENTINEL } },
    });
    const result = await purgeExpiredCronRunLogs({ retentionDays: 90, now });
    const after = await prisma.cronRunLog.count({
      where: { jobName: { startsWith: SENTINEL } },
    });

    // Sentinel rows untouched. (deletedCount may be >0 from unrelated real rows
    // older than 90d in the canonical DB — assert sentinel invariance.)
    expect(after).toBe(before);
    expect(result.deletedCount).toBeGreaterThanOrEqual(0);
  });

  it('clamps a sub-floor retentionDays so near-current rows are NOT wiped', async () => {
    const now = new Date('2026-05-18T12:00:00.000Z');
    // 5 days old. With retentionDays=1 (sub-floor) clamped to MIN (45d) the cutoff
    // is ~40 days before this row, so it survives. Proves the floor guards against an
    // env that would otherwise wipe near-current history.
    await prisma.cronRunLog.create({
      data: row(`${SENTINEL}-fivedays`, new Date('2026-05-13T12:00:00.000Z')),
    });

    const result = await purgeExpiredCronRunLogs({ retentionDays: 1, now });
    expect(result.retentionDays).toBe(minRetentionDays);

    const survivor = await prisma.cronRunLog.findFirst({
      where: { jobName: `${SENTINEL}-fivedays` },
    });
    expect(survivor).not.toBeNull();
  });
});
