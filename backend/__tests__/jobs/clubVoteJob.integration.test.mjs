/**
 * One club vote that cannot be decided does not hold up the others (Equoria-eg6wa.1): the job
 * decides every other due vote, then fails with the error, and the next run decides the one left.
 *
 * Real database, no mocks: the first club's row is really locked and its count really cancelled.
 * The job decides every due vote in the database, so this file runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import cronJobService from '../../services/cronJobs.mjs';
import electionTransitionJob from '../../services/jobs/electionTransitionJob.mjs';
import { clubVoteFixture } from '../helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../helpers/rowLockBarrier.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture('eg6wajob', cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const runJob = () => electionTransitionJob.run(cronJobService);

describe('the job that decides club votes', () => {
  it('decides the other due votes when one fails, reports the failure, and retries it next time', async () => {
    const stuck = await f.makeClub('winner');
    const fine = await f.makeClub('winner');
    const stuckVote = await f.makeVote(stuck.club, [[stuck.winner, [stuck.winner]]]);
    const fineVote = await f.makeVote(fine.club, [[fine.winner, [fine.winner]]]);

    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${stuck.club.id} FOR UPDATE`,
    );
    let run;
    try {
      const running = Promise.allSettled([runJob()]);
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      [run] = await running;
    } finally {
      await barrier.release();
    }

    expect(run.status).toBe('rejected');
    expect(run.reason).toBeInstanceOf(AggregateError);
    expect(run.reason.errors).toHaveLength(1);
    expect(run.reason.message).toMatch(
      new RegExp(`^1 of \\d+ ended club votes could not be decided: club vote ${stuckVote.id}: `),
    );
    expect((await f.voteOf(fineVote)).outcome).toBe('won');
    expect((await f.leadershipOf(fine.club)).presidents).toEqual([fine.winner.id]);
    expect((await f.voteOf(stuckVote)).status).toBe('open');
    expect((await f.leadershipOf(stuck.club)).presidents).toEqual([stuck.president.id]);

    await runJob();

    expect((await f.voteOf(stuckVote)).outcome).toBe('won');
    expect((await f.leadershipOf(stuck.club)).presidents).toEqual([stuck.winner.id]);
  }, 60_000);
});
