/**
 * The game opens a President vote in every club on the 1st of each month (Equoria-eg6wa.2,
 * Q-DESK-913, 1001, 1002, 1009): once a month per club, open 7 days, a missed night made up
 * through the 7th, all on the Eastern clock.
 *
 * Real database, no mocks. Every run is handed this file's own clubs, so no other club is touched.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { openMonthlyPresidentVotes } from '../index.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

// The job's own minute, 00:09 Eastern, around the first vote. Eastern is UTC-5 in winter.
const januaryFirst = new Date('2027-01-01T05:09:00.000Z');
const januaryEighthMidnight = new Date('2027-01-08T05:00:00.000Z');
const januaryNight = day => new Date(januaryFirst.getTime() + (day - 1) * 24 * 60 * 60 * 1000);

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture('eg6wmonth', cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

async function clubFoundedAt(createdAt = new Date('2026-06-15T12:00:00.000Z')) {
  const { club } = await f.makeClub();
  return prisma.club.update({ where: { id: club.id }, data: { createdAt } });
}

const openVotes = (now, ...clubs) => openMonthlyPresidentVotes({ now, clubIds: clubs.map(club => club.id) });

const votesOf = club =>
  prisma.clubElection.findMany({
    where: { clubId: club.id },
    select: {
      id: true,
      position: true,
      status: true,
      startsAt: true,
      endsAt: true,
      automaticMonth: true,
      runoffOfId: true,
    },
    orderBy: { id: 'asc' },
  });

const closeVotesOf = club => prisma.clubElection.updateMany({ where: { clubId: club.id }, data: { status: 'closed' } });

describe('the monthly President vote', () => {
  it('opens one in each club on the 1st, closing when the 8th begins', async () => {
    const first = await clubFoundedAt();
    const second = await clubFoundedAt();

    expect(await openVotes(januaryFirst, first, second)).toEqual({ opened: 2, skipped: 0 });

    for (const club of [first, second]) {
      expect(await votesOf(club)).toEqual([
        {
          id: expect.any(Number),
          position: 'President',
          status: 'open',
          startsAt: januaryFirst,
          endsAt: januaryEighthMidnight,
          automaticMonth: '2027-01',
          runoffOfId: null,
        },
      ]);
    }
  });

  it('opens nothing twice: not on a second run that day, nor when two runs meet', async () => {
    const rerun = await clubFoundedAt();
    await openVotes(januaryFirst, rerun);
    expect((await openVotes(januaryFirst, rerun)).opened).toBe(0);
    expect(await votesOf(rerun)).toHaveLength(1);

    // Both runs have picked the club and queue on its row before either can open the vote.
    const raced = await clubFoundedAt();
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${raced.id} FOR UPDATE`,
    );
    const runs = Promise.allSettled([openVotes(januaryFirst, raced), openVotes(januaryFirst, raced)]);
    try {
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const results = await runs;
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(results.map(r => r.value.opened).sort()).toEqual([0, 1]);
    expect(await votesOf(raced)).toHaveLength(1);
  }, 60_000);

  it('does not open again in the month its vote closed, and opens the next month', async () => {
    const club = await clubFoundedAt();
    const december = new Date('2026-12-01T05:09:00.000Z');
    await openVotes(december, club);
    await closeVotesOf(club);

    expect((await openVotes(new Date('2026-12-05T05:09:00.000Z'), club)).opened).toBe(0);
    // December to January: a new month and a new year.
    expect((await openVotes(januaryFirst, club)).opened).toBe(1);
    expect((await votesOf(club)).map(v => v.automaticMonth)).toEqual(['2026-12', '2027-01']);
  });

  it('makes up missed nights through the 7th with 7 full days, and not after', async () => {
    const third = await clubFoundedAt();
    await openVotes(januaryNight(3), third);
    expect((await votesOf(third)).map(v => v.endsAt)).toEqual([new Date('2027-01-10T05:00:00.000Z')]);

    const seventh = await clubFoundedAt();
    await openVotes(januaryNight(7), seventh);
    expect((await votesOf(seventh)).map(v => v.endsAt)).toEqual([new Date('2027-01-14T05:00:00.000Z')]);

    const eighth = await clubFoundedAt();
    expect(await openVotes(januaryNight(8), eighth)).toEqual({ opened: 0, skipped: 0 });
    expect(await votesOf(eighth)).toEqual([]);
  });

  it('waits for the next 1st in a club founded this month', async () => {
    // One minute into January, Eastern; and the last minute of December.
    const newClub = await clubFoundedAt(new Date('2027-01-01T05:01:00.000Z'));
    const decemberClub = await clubFoundedAt(new Date('2027-01-01T04:59:00.000Z'));

    await openVotes(januaryFirst, newClub, decemberClub);
    expect(await votesOf(newClub)).toEqual([]);
    expect(await votesOf(decemberClub)).toHaveLength(1);

    await openVotes(new Date('2027-02-01T05:09:00.000Z'), newClub);
    expect((await votesOf(newClub)).map(v => v.automaticMonth)).toEqual(['2027-02']);
  });

  it('waits for a run-off that is still open, then opens', async () => {
    const club = await clubFoundedAt();
    const tied = await f.makeVote(club, [], { status: 'closed', outcome: 'runoff' });
    const runoff = await f.makeVote(club, [], { runoffOfId: tied.id });

    expect(await openVotes(januaryFirst, club)).toEqual({ opened: 0, skipped: 1 });
    expect(await votesOf(club)).toHaveLength(2);

    await prisma.clubElection.update({ where: { id: runoff.id }, data: { status: 'closed' } });
    expect(await openVotes(januaryNight(5), club)).toEqual({ opened: 1, skipped: 0 });
  });

  it('reads the month on the Eastern clock', async () => {
    const club = await clubFoundedAt();
    // 23:30 Eastern on 31 December: already January in UTC.
    await openVotes(new Date('2027-01-01T04:30:00.000Z'), club);
    expect(await votesOf(club)).toEqual([]);
  });

  it('closes at Eastern midnight across the night the clocks change', async () => {
    const club = await clubFoundedAt();
    // 00:09 on 1 November 2026 is still summer time (UTC-4); the 8th begins in winter time.
    await openVotes(new Date('2026-11-01T04:09:00.000Z'), club);
    expect((await votesOf(club)).map(v => v.endsAt)).toEqual([new Date('2026-11-08T05:00:00.000Z')]);
  });

  it('opens the other clubs when one fails, reports it, and opens that one the next night', async () => {
    const stuck = await clubFoundedAt();
    const fine = await clubFoundedAt();
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${stuck.id} FOR UPDATE`,
    );
    let run;
    try {
      const running = Promise.allSettled([openVotes(januaryFirst, stuck, fine)]);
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
    expect(run.reason.message).toContain(`club ${stuck.id}: `);
    expect(await votesOf(stuck)).toEqual([]);
    expect(await votesOf(fine)).toHaveLength(1);

    expect((await openVotes(januaryNight(2), stuck, fine)).opened).toBe(1);
    expect(await votesOf(stuck)).toHaveLength(1);
    expect(await votesOf(fine)).toHaveLength(1);
  }, 60_000);
});
