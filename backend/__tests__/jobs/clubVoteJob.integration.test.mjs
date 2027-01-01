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

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import electionTransitionJob from '../../services/jobs/electionTransitionJob.mjs';
import monthlyPresidentVotesJob from '../../services/jobs/monthlyPresidentVotesJob.mjs';
import { clubVoteFixture } from '../helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock, raceBehindLock } from '../helpers/rowLockBarrier.mjs';

// Only the clock is set by hand; every timer stays real.
const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const newsBarrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => newsBarrierClient.$disconnect(), 'newsBarrierClient');
  f = clubVoteFixture('eg6wajob', cleanup);
  cleanup.add(() => prisma.newsItem.deleteMany({ where: { title: { contains: 'eg6wajob-' } } }), 'newsItem');
});

afterEach(() => {
  jest.useRealTimers();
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

const day = 24 * 60 * 60 * 1000;

/** The times of a vote that ended five days ago, before the News lookback of two game days. */
const endedFiveDaysAgo = () => ({
  startsAt: new Date(Date.now() - 12 * day),
  endsAt: new Date(Date.now() - 5 * day),
});

/** Wait for the job to queue behind `barrier`, then cancel the statement it is queued on. */
const cancelQueuedOn = async barrier => {
  await barrier.waitForQueued(1);
  const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
  await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
};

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
  it('reports both failures when a vote and the News step fail in the same run', async () => {
    const stuck = await f.makeClub('winner');
    const fine = await f.makeClub('winner');
    const stuckVote = await f.makeVote(stuck.club, [[stuck.winner, [stuck.winner]]]);
    await f.makeVote(fine.club, [[fine.winner, [fine.winner]]]);

    const clubRow = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${stuck.club.id} FOR UPDATE`,
    );
    let newsTable;
    let run;
    try {
      // Reads stay free; the News step's insert queues behind this.
      newsTable = await holdLock(newsBarrierClient, tx =>
        tx.$executeRawUnsafe('LOCK TABLE "news_items" IN EXCLUSIVE MODE'),
      );
      const running = Promise.allSettled([runJob()]);
      await cancelQueuedOn(clubRow);
      await cancelQueuedOn(newsTable);
      [run] = await running;
    } finally {
      await newsTable?.release();
      await clubRow.release();
    }

    expect(run.status).toBe('rejected');
    expect(run.reason).toBeInstanceOf(AggregateError);
    const [voteFailure, newsFailure] = run.reason.errors;
    expect(voteFailure.message).toMatch(
      new RegExp(`^1 of \\d+ ended club votes could not be decided: club vote ${stuckVote.id}: `),
    );
    expect(newsFailure.message).toMatch(/canceling statement due to user request/);
    // The scheduler records only the message, so it must carry both.
    expect(run.reason.message).toContain(voteFailure.message);
    expect(run.reason.message).toContain(newsFailure.message);
    expect(await newsOf(fine.club)).toEqual([]);

    await runJob();
  }, 60_000);

  it('tells the News page of a result decided five days late, once', async () => {
    const late = await f.makeClub('winner');
    await f.makeVote(late.club, [[late.winner, [late.winner]]], endedFiveDaysAgo());
    const result = {
      title: `Election decided at ${late.club.name}`,
      body: `${late.winner.username} wins the vote for President.`,
    };

    await runJob();
    expect(await newsOf(late.club)).toEqual([result]);

    await runJob();
    expect(await newsOf(late.club)).toEqual([result]);
  }, 60_000);

  it('tells the News page of a late result when another vote of the same run fails', async () => {
    const stuck = await f.makeClub('winner');
    const late = await f.makeClub('winner');
    await f.makeVote(stuck.club, [[stuck.winner, [stuck.winner]]]);
    await f.makeVote(late.club, [[late.winner, [late.winner]]], endedFiveDaysAgo());

    const clubRow = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${stuck.club.id} FOR UPDATE`,
    );
    let run;
    try {
      const running = Promise.allSettled([runJob()]);
      await cancelQueuedOn(clubRow);
      [run] = await running;
    } finally {
      await clubRow.release();
    }

    expect(run.status).toBe('rejected');
    expect(await newsOf(late.club)).toEqual([
      {
        title: `Election decided at ${late.club.name}`,
        body: `${late.winner.username} wins the vote for President.`,
      },
    ]);

    await runJob();
  }, 60_000);
});

describe('a decided vote whose News line was never written (Equoria-fi306)', () => {
  // Reads stay free; an insert queues behind this.
  const lockNews = tx => tx.$executeRawUnsafe('LOCK TABLE "news_items" IN EXCLUSIVE MODE');

  /** Ten days on, so that a vote that ended five days before is still one of 2027. */
  const setClockTenDaysOn = () => jest.useFakeTimers({ now: Date.now() + 10 * day, doNotFake: realExceptDate });

  const resultOf = ({ club, winner }) => ({
    title: `Election decided at ${club.name}`,
    body: `${winner.username} wins the vote for President.`,
  });

  /** Leave a vote as a run that stopped between deciding it and the News would. */
  const closeAsWon = async (vote, winner) => {
    const candidate = await f.addCandidate(vote, winner, [winner]);
    await prisma.clubElection.update({
      where: { id: vote.id },
      data: { status: 'closed', outcome: 'won', winnerCandidateId: candidate.id },
    });
  };

  /** A vote decided five days late by a run whose News insert was really cancelled. */
  const decideLateAndLoseTheLine = async () => {
    const late = await f.makeClub('winner');
    const vote = await f.makeVote(late.club, [[late.winner, [late.winner]]], endedFiveDaysAgo());
    const newsTable = await holdLock(newsBarrierClient, lockNews);
    let run;
    try {
      const running = Promise.allSettled([runJob()]);
      await cancelQueuedOn(newsTable);
      [run] = await running;
    } finally {
      await newsTable.release();
    }
    expect(run.status).toBe('rejected');
    expect(run.reason.message).toMatch(/canceling statement due to user request/);
    expect((await f.voteOf(vote)).outcome).toBe('won');
    expect(await newsOf(late.club)).toEqual([]);
    return late;
  };

  it('is told by the next run, once', async () => {
    setClockTenDaysOn();
    const late = await decideLateAndLoseTheLine();

    await runJob();
    expect(await newsOf(late.club)).toEqual([resultOf(late)]);

    await runJob();
    expect(await newsOf(late.club)).toEqual([resultOf(late)]);
  }, 60_000);

  it('is told once when two runs overlap', async () => {
    setClockTenDaysOn();
    const late = await decideLateAndLoseTheLine();
    // Polls that have just opened give both runs a line to write whatever else they find.
    const { club } = await f.makeClub();
    await f.makeVote(club, [], {
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 7 * day),
    });

    await raceBehindLock(newsBarrierClient, lockNews, [runJob, runJob]);

    expect(await newsOf(club)).toHaveLength(1);
    expect(await newsOf(late.club)).toEqual([resultOf(late)]);
  }, 60_000);

  it('is told once for a run-off too, under the run-off heading', async () => {
    setClockTenDaysOn();
    const tied = await f.makeClub('ann');
    const first = await f.makeVote(tied.club, [], {
      ...endedFiveDaysAgo(),
      status: 'closed',
      outcome: 'runoff',
    });
    const round = await f.makeVote(tied.club, [], { ...endedFiveDaysAgo(), runoffOfId: first.id });
    await closeAsWon(round, tied.ann);

    await runJob();
    await runJob();
    expect(await newsOf(tied.club)).toEqual([
      {
        title: `Run-off decided at ${tied.club.name}`,
        body: `${tied.ann.username} wins the vote for President.`,
      },
    ]);
  }, 60_000);

  it('stays untold when the vote ended before 2027, so old votes do not fill the News', async () => {
    setClockTenDaysOn();
    // Midnight Eastern on 1 January 2027.
    const newYear = Date.parse('2027-01-01T05:00:00.000Z');
    const wonVoteEndedAt = async endsAt => {
      const made = await f.makeClub('winner');
      const vote = await f.makeVote(made.club, [], {
        startsAt: new Date(endsAt - 7 * day),
        endsAt: new Date(endsAt),
      });
      await closeAsWon(vote, made.winner);
      return made;
    };
    const old = await wonVoteEndedAt(newYear - 1);
    const recent = await wonVoteEndedAt(newYear);

    await runJob();

    expect(await newsOf(old.club)).toEqual([]);
    expect(await newsOf(recent.club)).toEqual([resultOf(recent)]);
  }, 60_000);
});

describe('what one run says about each club (Equoria-fi306)', () => {
  it('names the club of a vote that could not be decided', async () => {
    const stuck = await f.makeClub('winner');
    const stuckVote = await f.makeVote(stuck.club, [[stuck.winner, [stuck.winner]]]);
    const clubRow = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${stuck.club.id} FOR UPDATE`,
    );
    let run;
    try {
      const running = Promise.allSettled([runJob()]);
      await cancelQueuedOn(clubRow);
      [run] = await running;
    } finally {
      await clubRow.release();
    }

    expect(run.status).toBe('rejected');
    expect(run.reason.message).toContain(`club vote ${stuckVote.id}: ${stuck.club.name}: `);

    await runJob();
  }, 60_000);

  it('names only its own candidates in each of two run-offs opened together', async () => {
    const tiedPairs = [];
    for (const labels of [
      ['ann', 'bo'],
      ['cy', 'di'],
    ]) {
      const made = await f.makeClub(...labels);
      const pair = labels.map(label => made[label]);
      await f.makeVote(
        made.club,
        pair.map(player => [player, [player]]),
      );
      tiedPairs.push({ club: made.club, pair });
    }

    await runJob();

    for (const { club, pair } of tiedPairs) {
      expect(await newsOf(club)).toEqual([
        {
          title: `Run-off at ${club.name}`,
          body: `The vote for President was tied, so ${pair[0].username} and ${pair[1].username} go to a one-day run-off.`,
        },
      ]);
    }
  }, 60_000);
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
