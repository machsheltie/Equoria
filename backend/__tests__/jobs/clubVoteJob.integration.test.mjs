/**
 * One club vote that cannot be decided does not hold up the others (Equoria-eg6wa.1): the job
 * decides every other due vote, then fails with the error, and the next run decides the one left.
 * The same run tells the News page what it opened and decided (Equoria-eg6wa.2).
 *
 * Real database, no mocks: the first club's row is really locked and its count really cancelled.
 * The job decides every due vote in the database, so this file runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import electionTransitionJob from '../../services/jobs/electionTransitionJob.mjs';
import monthlyPresidentVotesJob from '../../services/jobs/monthlyPresidentVotesJob.mjs';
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
  cleanup.add(() => prisma.newsItem.deleteMany({ where: { title: { contains: 'eg6wajob-' } } }), 'newsItem');
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const runJob = () => electionTransitionJob.run(cronJobService);

/** The News lines about one club, oldest first. */
const newsOf = async ({ name }) =>
  (
    await prisma.newsItem.findMany({
      where: { title: { endsWith: name } },
      orderBy: { id: 'asc' },
    })
  ).map(({ title, body }) => ({ title, body }));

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
    // The News still goes out for the vote that was decided.
    expect(await newsOf(fine.club)).toHaveLength(1);
    expect(await newsOf(stuck.club)).toEqual([]);
    expect((await f.voteOf(stuckVote)).status).toBe('open');
    expect((await f.leadershipOf(stuck.club)).presidents).toEqual([stuck.president.id]);

    await runJob();

    expect((await f.voteOf(stuckVote)).outcome).toBe('won');
    expect((await f.leadershipOf(stuck.club)).presidents).toEqual([stuck.winner.id]);
  }, 60_000);

  it('tells the News page of a result and of a first run-off in the same run, once', async () => {
    const won = await f.makeClub('winner');
    await f.makeVote(won.club, [[won.winner, [won.winner]]]);
    const tied = await f.makeClub('ann', 'bo');
    const tiedVote = await f.makeVote(tied.club, [
      [tied.ann, [tied.ann]],
      [tied.bo, [tied.bo]],
    ]);

    await runJob();

    const result = {
      title: `Election decided at ${won.club.name}`,
      body: `${won.winner.username} wins the vote for President.`,
    };
    const firstRunoff = {
      title: `Run-off at ${tied.club.name}`,
      body: `The vote for President was tied, so ${tied.ann.username} and ${tied.bo.username} go to a one-day run-off.`,
    };
    expect(await newsOf(won.club)).toEqual([result]);
    expect(await newsOf(tied.club)).toEqual([firstRunoff]);

    await runJob();
    expect(await newsOf(won.club)).toEqual([result]);
    expect(await newsOf(tied.club)).toEqual([firstRunoff]);

    // Nobody votes in the run-off: the next round opens without a line of its own (Q-DESK-1120).
    const endRound = round =>
      prisma.clubElection.update({
        where: { id: round.id },
        data: { endsAt: new Date(Date.now() - 1000) },
      });
    const [round1] = await f.runoffsOf(tiedVote);
    await endRound(round1);
    await runJob();
    const [round2] = await f.runoffsOf(round1);
    expect(round2.status).toBe('open');
    expect(await newsOf(tied.club)).toEqual([firstRunoff]);

    await f.addVotes(round2, tied.ann, [tied.bo]);
    await endRound(round2);
    await runJob();
    expect(await newsOf(tied.club)).toEqual([
      firstRunoff,
      {
        title: `Run-off decided at ${tied.club.name}`,
        body: `${tied.ann.username} wins the vote for President.`,
      },
    ]);
  }, 60_000);

  it('tells the News page that a monthly vote opened at its next run', async () => {
    const { club } = await f.makeClub();
    await f.makeVote(club, [], {
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 168 * 60 * 60 * 1000),
    });
    await runJob();
    expect(await newsOf(club)).toEqual([
      {
        title: `Polls open at ${club.name}`,
        body: expect.stringMatching(/^Members vote for President until \w+ \d+ \w+\.$/),
      },
    ]);
  });
});

describe('the job that opens the monthly President votes', () => {
  it('considers every club when it is handed none, as the nightly run does', async () => {
    // Long ago, so that this club is the only one in the database old enough to be due.
    const { club } = await f.makeClub();
    await prisma.club.update({
      where: { id: club.id },
      data: { createdAt: new Date('2020-01-15T12:00:00.000Z') },
    });
    const now = new Date('2020-02-01T05:09:00.000Z');

    expect(await monthlyPresidentVotesJob.run({ now })).toEqual({ opened: 1, skipped: 0 });

    const votes = await prisma.clubElection.findMany({
      where: { clubId: club.id },
      select: { position: true, status: true, automaticMonth: true },
    });
    expect(votes).toEqual([{ position: 'President', status: 'open', automaticMonth: '2020-02' }]);
  });
});
