/**
 * The two scripts that delete show results count the stored career totals again for the other
 * players concerned (Equoria-yaagy.7), and the job fills the totals as the scheduler runs it.
 * Real database, scoped fixtures.
 *
 * Game-wide suite lock exclusive: it folds every result in the database, and the seed cleanup
 * deletes every perftest player.
 *
 * @gameWideLock exclusive
 */

import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, describe, expect, it } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { foldCareerTotals } from '../modules/leaderboards/index.mjs';
import { executeScopedPurge } from '../scripts/purge-leaked-test-fixtures.mjs';
import { cleanPerformanceData } from '../seed/seedPerformanceData.mjs';
import cronJobService from '../services/cronJobs.mjs';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import { countedInFull, stored } from './helpers/careerCounts.mjs';
import { createBarrierClient, horseRowLock, openRowLockBarrier } from './helpers/rowLockBarrier.mjs';

const jobName = 'careerTotalsFold';
const tag = randomBytes(4).toString('hex');
const fx = createFundedShowFixtures('TestFixture-careerDelete');
const showIds = [];
const startedAt = new Date(Date.now() - 1000);

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: startedAt } } });
  await prisma.show.deleteMany({ where: { id: { in: showIds } } });
  await fx.cleanup();
  expect(process.memoryUsage().rss).toBeLessThan(1.5 * 1024 * 1024 * 1024);
}, 60_000);

async function makeResult(player, horse, { hostUserId = null, placement = 1 } = {}) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-careerDelete-${tag}-${showIds.length}`,
      discipline: 'Dressage',
      runDate: new Date(),
      prize: 0,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
      hostUserId,
    },
  });
  showIds.push(show.id);
  await prisma.competitionResult.create({
    data: {
      showId: show.id,
      showName: show.name,
      discipline: show.discipline,
      runDate: show.runDate,
      horseId: horse.id,
      entrantUserId: player.id,
      placement,
      prizeWon: 25,
      score: 70,
    },
  });
}

/** What the fold held, what is right after the delete, and that the tables now say so. */
async function expectRecounted(subjects, remove) {
  await foldCareerTotals();
  const before = await stored(subjects);
  await remove();
  const right = await countedInFull(subjects);
  expect(before).not.toEqual(right);
  expect(await stored(subjects)).toEqual(right);
}

/** Runs `work` while a second connection holds the horse's row, as a settlement would. */
async function whileHorseIsHeld(horse, work) {
  const client = createBarrierClient();
  try {
    const holder = await openRowLockBarrier(client, horseRowLock(horse.id));
    try {
      await work();
    } finally {
      await holder.release();
    }
  } finally {
    await client.$disconnect();
  }
}

describe('deleting results', () => {
  it('the fixture purge: a player who entered a deleted horse before its sale is counted again', async () => {
    const [kept, leaked] = [await fx.makeEntrant(), await fx.makeEntrant()];
    await makeResult(kept.owner, leaked.horse);
    await makeResult(kept.owner, kept.horse, { placement: 2 });
    const subjects = { playerIds: [kept.owner.id], horseIds: [kept.horse.id, leaked.horse.id] };
    await expectRecounted(subjects, () => executeScopedPurge([leaked.owner.id], [leaked.horse.id]));
  }, 60_000);

  it("the fixture purge says so, and deletes nothing, when another entrant's horse is in use", async () => {
    const [kept, leaked] = [await fx.makeEntrant(), await fx.makeEntrant()];
    await makeResult(kept.owner, leaked.horse);
    await makeResult(kept.owner, kept.horse);
    // The recount reads only what the totals hold, so only then does it need the other horse.
    await foldCareerTotals();
    const subjects = { playerIds: [kept.owner.id], horseIds: [kept.horse.id, leaked.horse.id] };
    const before = await stored(subjects);
    expect(before.players).toEqual([{ id: kept.owner.id, wins: 2, shows: 2 }]);
    await whileHorseIsHeld(kept.horse, () =>
      expect(executeScopedPurge([leaked.owner.id], [leaked.horse.id])).rejects.toThrow(
        /is in use this moment\. Nothing was deleted/,
      ),
    );
    expect(await prisma.horse.count({ where: { id: leaked.horse.id } })).toBe(1);
    expect(await prisma.user.count({ where: { id: leaked.owner.id } })).toBe(1);
    expect(await stored(subjects)).toEqual(before);
  }, 60_000);

  it('the fixture purge says that it ran out of time, not that a player is in use', async () => {
    const [kept, leaked] = [await fx.makeEntrant(), await fx.makeEntrant()];
    await makeResult(kept.owner, leaked.horse);
    await foldCareerTotals();
    const client = createBarrierClient();
    try {
      // The recount waits for this row until the time of the purge's transaction (5 s) is over.
      const holder = await openRowLockBarrier(
        client,
        tx =>
          tx.$queryRaw`
            SELECT "playerId" FROM "playerCareerTotals" WHERE "playerId" = ${kept.owner.id} FOR UPDATE`,
      );
      const purging = executeScopedPurge([leaked.owner.id], [leaked.horse.id]).then(
        () => 'purged',
        error => error.message,
      );
      try {
        await sleep(6_000);
      } finally {
        await holder.release();
      }
      expect(await purging).toMatch(/ran out of time.*Nothing was deleted/);
    } finally {
      await client.$disconnect();
    }
    expect(await prisma.horse.count({ where: { id: leaked.horse.id } })).toBe(1);
    expect(await prisma.user.count({ where: { id: leaked.owner.id } })).toBe(1);
  }, 60_000);

  it('the fixture purge leaves results no fold has added to the next fold, also when their horse is in use', async () => {
    const [kept, leaked] = [await fx.makeEntrant(), await fx.makeEntrant()];
    await foldCareerTotals();
    await makeResult(kept.owner, leaked.horse);
    await makeResult(kept.owner, kept.horse);
    const subjects = { playerIds: [kept.owner.id], horseIds: [kept.horse.id, leaked.horse.id] };
    const nothing = { players: [], horses: [], prizes: [] };
    expect(await stored(subjects)).toEqual(nothing);
    await whileHorseIsHeld(kept.horse, () => executeScopedPurge([leaked.owner.id], [leaked.horse.id]));
    expect(await stored(subjects)).toEqual(nothing);
    await foldCareerTotals();
    const right = await countedInFull(subjects);
    expect(right.players).toEqual([{ id: kept.owner.id, wins: 1, shows: 1 }]);
    expect(await stored(subjects)).toEqual(right);
  }, 60_000);

  it('the performance seed: a player and horse that entered a deleted show are counted again', async () => {
    const [kept, perf] = [await fx.makeEntrant(), await fx.makeUser(0, 'perf')];
    await prisma.user.update({ where: { id: perf.id }, data: { email: `perftest-${tag}@test.local` } });
    await makeResult(kept.owner, kept.horse, { hostUserId: perf.id });
    await makeResult(kept.owner, kept.horse, { placement: 2 });
    const subjects = { playerIds: [kept.owner.id], horseIds: [kept.horse.id] };
    await expectRecounted(subjects, cleanPerformanceData);
  }, 60_000);
});

it('the job adds the new results under its lock, and records the run', async () => {
  const { owner, horse } = await fx.makeEntrant();
  await foldCareerTotals();
  await makeResult(owner, horse);
  await cronJobService.runScheduled(cronJobRegistry.find(job => job.jobName === jobName));
  const { players } = await stored({ playerIds: [owner.id], horseIds: [horse.id] });
  expect(players).toEqual([{ id: owner.id, wins: 1, shows: 1 }]);
  const run = await prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });
  expect(run.status).toBe('success');
  expect(run.summary).toEqual({ resultsAdded: 1 });
}, 60_000);
