/**
 * The nightly Prestige rank catch-up as the scheduler runs it (Equoria-jyf8c.5): over every horse
 * in the game, under the job lock, with its run recorded. A night with a horse it could not judge
 * is recorded as failed, after the others were done.
 *
 * What the catch-up gives, and to whom, is in horses/__tests__/horsePrestigeRanks, always handed
 * its horses. This file is the only one that runs it without them. Real database, no mocks.
 *
 * Game-wide suite lock exclusive: the job judges every player's horses.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { points } from '../../modules/horses/__tests__/prestigeLedgerRows.mjs';
import { checkMemory, createPrestigeStable, ranksOf } from '../helpers/prestigeRankStore.mjs';

const jobName = 'prestigeRankCatchUp';
const prefix = 'TestFixture-jyf8c5job';
const fx = createPrestigeStable(prefix);
const startedAt = new Date(Date.now() - 1000);

afterEach(checkMemory);

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: startedAt } } });
  await fx.cleanup();
}, 60000);

const nightlyJob = cronJobRegistry.find(entry => entry.jobName === jobName);
/** One scheduled run, exactly as the scheduler makes it. Rejects when the run failed. */
const runNightly = () => {
  const { applyLock, lockKey } = nightlyJob;
  return cronJobService.runWithHeartbeat(jobName, () => nightlyJob.run(cronJobService), { applyLock, lockKey });
};
const lastRun = () => prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });

describe('the nightly Prestige rank catch-up', () => {
  it('reaches every horse, and a night with a horse it cannot judge is a failed run', async () => {
    const owner = await fx.makePlayer();
    const [broken, whole] = [await fx.makeHorse(owner), await fx.makeHorse(owner)];
    const [brokenRow] = await fx.seed(broken, points(300, { discipline: 'Dresage' }));
    await fx.seed(whole, points(300));

    await expect(runNightly()).rejects.toThrow(`horse ${broken.id}`);
    expect(await ranksOf(whole.id)).toHaveLength(2);
    expect(await ranksOf(broken.id)).toEqual([]);
    expect((await lastRun()).status).toBe('error');

    await prisma.horsePrestigeEvent.update({ where: { id: brokenRow }, data: { discipline: 'Dressage' } });
    await runNightly();
    expect(await ranksOf(broken.id)).toHaveLength(2);
    expect(await ranksOf(whole.id)).toHaveLength(2);
    expect((await lastRun()).status).toBe('success');
  }, 60000);
});
