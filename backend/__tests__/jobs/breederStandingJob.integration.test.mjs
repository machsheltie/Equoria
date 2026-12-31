/**
 * The nightly naming of breeders of standing as the scheduler runs it (Equoria-2xni0.4): over every
 * breeder in the game, under the job lock, with its run recorded. Horses nobody is known to have
 * bred earn nobody anything and do not stop it.
 *
 * Who is named, and for what, is in horses/__tests__/breederStanding, always handed its players. This
 * file is the only one that runs it without them. Real database, no mocks.
 *
 * Game-wide suite lock exclusive: the job judges every player's horses.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { inHand, points } from '../../modules/horses/__tests__/prestigeLedgerRows.mjs';
import { checkMemory, createPrestigeStable } from '../helpers/prestigeRankStore.mjs';
import { schemaRows } from '../helpers/schemaRows.mjs';

const jobName = 'breederStandings';
const fx = createPrestigeStable('TestFixture-2xni04job');
const rows = schemaRows('TestFixture-2xni04jobBreed');
const startedAt = new Date(Date.now() - 1000);

afterEach(checkMemory);

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: startedAt } } });
  await fx.cleanup(); // standings go with their player
  await rows.cleanUp();
}, 60_000);

const nightlyJob = cronJobRegistry.find(entry => entry.jobName === jobName);
/** One scheduled run, exactly as the scheduler makes it. Rejects when the run failed. */
const runNightly = () => {
  const { applyLock, lockKey } = nightlyJob;
  return cronJobService.runWithHeartbeat(jobName, () => nightlyJob.run(cronJobService), { applyLock, lockKey });
};
const lastRun = () => prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });
const standingsIn = breed =>
  prisma.breederStanding.findMany({ where: { breedId: breed.id }, select: { userId: true, standing: true } });

/** Three horses in `breed`, each with a Conformation win. Returns the id of one of the results. */
async function threeWinners(owner, breed, breederId) {
  let resultId;
  for (let i = 0; i < 3; i += 1) {
    const { id } = await fx.makeHorse(owner);
    await prisma.horse.update({ where: { id }, data: { breedId: breed.id, breederId } });
    [resultId] = await fx.seed({ id }, points(10, inHand));
  }
  return resultId;
}

describe('the nightly naming of breeders of standing', () => {
  it('reaches every breeder, passes over horses nobody is known to have bred, and names once', async () => {
    const [breeder, owner] = [await fx.makePlayer(), await fx.makePlayer()];
    const [breed, breederUnknown] = [await rows.breed(), await rows.breed()];
    await threeWinners(owner, breederUnknown, null);
    await threeWinners(owner, breed, breeder.id);

    await runNightly();
    await runNightly();
    expect(await standingsIn(breed)).toEqual([{ userId: breeder.id, standing: 'established' }]);
    expect(await standingsIn(breederUnknown)).toEqual([]);
    expect((await lastRun()).status).toBe('success');
  }, 60_000);

  it('is recorded as failed on a night a breeder could not be judged', async () => {
    const [breeder, breed] = [await fx.makePlayer(), await rows.breed()];
    const id = await threeWinners(breeder, breed, breeder.id);
    const setClass = eventClass => prisma.horsePrestigeEvent.update({ where: { id }, data: { eventClass } });
    await setClass('noSuchClass');
    await expect(runNightly()).rejects.toThrow(`player ${breeder.id}, breed ${breed.id}`);
    expect((await lastRun()).status).toBe('error');

    await setClass('regular');
    await runNightly();
    expect(await standingsIn(breed)).toEqual([{ userId: breeder.id, standing: 'established' }]);
  }, 60_000);
});
// Named for one wide run, never to land (Equoria-dklvd.3).
