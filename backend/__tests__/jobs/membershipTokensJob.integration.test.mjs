/**
 * The nightly monthly-tokens job as the scheduler runs it (Equoria-hoawb.2): over every member in
 * the game, under the job lock, with its run recorded.
 *
 * What a member is given, and when, is in economy/membership/__tests__/membershipTokens, always
 * handed its players. This file is the only one that runs the job without them. Real database, no
 * mocks.
 *
 * Game-wide suite lock exclusive: the job pays every member.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { gameMonthsLater } from '../../utils/gameTime.mjs';
import { schemaRows } from '../helpers/schemaRows.mjs';

const jobName = 'membershipTokens';
const rows = schemaRows('membershipTokensJob');
const suiteStartedAt = new Date(Date.now() - 1000);

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: suiteStartedAt } } });
  await rows.cleanUp();
}, 60000);

const nightlyJob = cronJobRegistry.find(entry => entry.jobName === jobName);
/** One scheduled run, exactly as the scheduler makes it. Rejects when the run failed. */
const runNightly = () => {
  const { applyLock, lockKey } = nightlyJob;
  return cronJobService.runWithHeartbeat(jobName, () => nightlyJob.run(cronJobService), { applyLock, lockKey });
};
const tokensOf = async userId =>
  (await prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { id: 'asc' } })).map(entry => entry.change);

describe('the nightly monthly-tokens job', () => {
  it('gives a member who is owed them their tokens once, and its run is recorded as finished', async () => {
    const { id: userId } = await rows.player();
    const startsAt = new Date(Date.now() - 3_600_000);
    await prisma.premiumMembership.create({
      data: { userId, level: 2, startsAt, endsAt: gameMonthsLater(startsAt, 1), monthsGiven: 1 },
    });

    await runNightly();
    expect(await tokensOf(userId)).toEqual([4]);
    const lastRun = await prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });
    expect(lastRun.status).toBe('success');

    await runNightly();
    expect(await tokensOf(userId)).toEqual([4]);
  }, 60000);
});
// Equoria-hoawb.3: throwaway run by name
