/**
 * Races on who leads a club (Equoria-eg6wa.1): the count of a President vote against a second
 * count, a hand-over, a member leaving, a vote, a candidacy and a club show. Also two joins of one
 * player at once (Equoria-r9gla).
 *
 * Real database, real controllers, no mocks. A test holds one real row lock, starts the two
 * callers one at a time (each seen queued through pg_blocking_pids, not a timer), then releases:
 * whoever queued first runs first, so each order is certain.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { joinClub, leaveClub, nominate, transferLeadership, vote } from '../controllers/clubController.mjs';
import { decideClubElection } from '../services/clubElectionDecision.mjs';

const origin = 'http://localhost:3000';
const hour = 60 * 60 * 1000;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture('eg6warace', cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const membershipRow = (club, player) => tx =>
  tx.$queryRaw`SELECT "id" FROM "ClubMembership"
    WHERE "clubId" = ${club.id} AND "userId" = ${player.id} FOR UPDATE`;
const clubRow = club => tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${club.id} FOR NO KEY UPDATE`;

/** Queue `first`, then `second`, behind `lock`; release; return how each settled. */
async function inOrder(lock, first, second) {
  const barrier = await holdLock(barrierClient, lock);
  const inFlight = [];
  try {
    inFlight.push(Promise.allSettled([first()]));
    await barrier.waitForQueued(1);
    inFlight.push(Promise.allSettled([second()]));
    await barrier.waitForQueued(2);
  } finally {
    await barrier.release();
    await Promise.all(inFlight);
  }
  return (await Promise.all(inFlight)).map(([settled]) => {
    if (settled.status === 'rejected') {
      throw settled.reason;
    }
    return settled.value;
  });
}

const as = (player, params, body) => ({
  params: { id: String(params) },
  body,
  user: { id: player.id },
});
const handOver = (club, from, to) => callController(transferLeadership, as(from, club.id, { newPresidentId: to.id }));
const leave = (club, player) => callController(leaveClub, as(player, club.id));
const cast = (election, voter, candidateId) => callController(vote, as(voter, election.id, { candidateId }));
const stand = (election, player) => callController(nominate, as(player, election.id, { statement: 'me' }));
const decide = (election, now = new Date()) => decideClubElection(election.id, now);
const ledBy = player => ({ presidents: [player.id], leaderId: player.id });

describe('two counts at once', () => {
  it('change the president once and tell each player once', async () => {
    const { club, president, winner } = await f.makeClub('winner');
    const election = await f.makeVote(club, [[winner, [winner]]]);

    const outcomes = await inOrder(
      membershipRow(club, winner),
      () => decide(election),
      () => decide(election),
    );

    expect(outcomes).toEqual(['won', null]);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(winner));
    expect(await f.noticesOf(winner)).toHaveLength(1);
    expect(await f.noticesOf(president)).toHaveLength(1);
  }, 60_000);

  it('open one run-off at a tie', async () => {
    const { club, a, b } = await f.makeClub('a', 'b');
    const election = await f.makeVote(club, [
      [a, [a]],
      [b, [b]],
    ]);

    const outcomes = await inOrder(
      clubRow(club),
      () => decide(election),
      () => decide(election),
    );

    expect(outcomes).toEqual(['runoff', null]);
    expect(await f.runoffsOf(election)).toHaveLength(1);
  }, 60_000);
});

describe('two joins of one player at once', () => {
  it('make one membership, and tell the other they are already a member', async () => {
    const { club } = await f.makeClub();
    const joiner = await f.makePlayer('joiner');
    const join = () => callController(joinClub, as(joiner, club.id));
    // FOR UPDATE, not clubRow: a join's foreign key check does not wait for FOR NO KEY UPDATE.
    const clubRowForUpdate = tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${club.id} FOR UPDATE`;

    const answers = await inOrder(clubRowForUpdate, join, join);

    expect(answers.map(answer => answer.status)).toEqual([201, 409]);
    expect(answers[1].body).toEqual({ success: false, message: 'Already a member' });
    expect(await prisma.clubMembership.count({ where: { clubId: club.id, userId: joiner.id } })).toBe(1);
  }, 60_000);
});

describe('a hand-over against the count', () => {
  const setup = async () => {
    const made = await f.makeClub('winner', 'heir');
    return { ...made, election: await f.makeVote(made.club, [[made.winner, [made.winner]]]) };
  };

  it('hand-over first: the vote then replaces the new president', async () => {
    const { club, president, winner, heir, election } = await setup();

    const [handed, outcome] = await inOrder(
      membershipRow(club, president),
      () => handOver(club, president, heir),
      () => decide(election),
    );

    expect([handed.status, outcome]).toEqual([200, 'won']);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(winner));
    expect((await f.noticesOf(heir)).map(n => n.type).sort()).toEqual([
      'clubLeadershipTransferred',
      'clubPresidencyEnded',
    ]);
    expect(await f.noticesOf(president)).toEqual([]);
  }, 60_000);

  it('count first: the hand-over is refused with 409', async () => {
    const { club, president, winner, heir, election } = await setup();

    const [outcome, handed] = await inOrder(
      membershipRow(club, president),
      () => decide(election),
      () => handOver(club, president, heir),
    );

    expect([outcome, handed.status]).toEqual(['won', 409]);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(winner));
    expect(await f.noticesOf(heir)).toEqual([]);
  }, 60_000);
});

describe('the winner leaving against the count', () => {
  const setup = async () => {
    const made = await f.makeClub('winner', 'next', 'a');
    const { club, president, winner, next, a } = made;
    const election = await f.makeVote(club, [
      [winner, [president, a]],
      [next, [next]],
    ]);
    return { ...made, election };
  };

  it('leaves first: the next most votes wins', async () => {
    const { club, winner, next, election } = await setup();

    const [left, outcome] = await inOrder(
      membershipRow(club, winner),
      () => leave(club, winner),
      () => decide(election),
    );

    expect([left.status, outcome]).toEqual([200, 'won']);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(next));
  }, 60_000);

  it('count first: the new president cannot leave', async () => {
    const { club, winner, election } = await setup();

    const [outcome, left] = await inOrder(
      membershipRow(club, winner),
      () => decide(election),
      () => leave(club, winner),
    );

    expect([outcome, left.status]).toEqual(['won', 409]);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(winner));
  }, 60_000);
});

describe('voting and standing against the count', () => {
  /** A vote open for another hour; the count is asked for as of its end. */
  const setup = async () => {
    const made = await f.makeClub('first', 'second', 'a', 'voter');
    const endsAt = new Date(Date.now() + hour);
    const election = await f.makeVote(made.club, [[made.first, [made.a]]], { endsAt });
    const { id } = await f.addCandidate(election, made.second, [made.second]);
    return { ...made, election, endsAt, secondId: id };
  };
  const ballotsOf = election => prisma.clubBallot.count({ where: { electionId: election.id } });

  it('a vote cast first is counted', async () => {
    const { club, second, voter, election, endsAt, secondId } = await setup();

    // The vote has passed its checks and is being written: it waits on the voter's own row.
    const [voted, outcome] = await inOrder(
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${voter.id} FOR UPDATE`,
      () => cast(election, voter, secondId),
      () => decide(election, endsAt),
    );

    expect([voted.status, outcome]).toEqual([201, 'won']);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(second));
  }, 60_000);

  it.each([
    ['a vote', s => cast(s.election, s.voter, s.secondId), 'Election is not open'],
    ['a candidacy', s => stand(s.election, s.voter), 'Election is not open for nominations'],
  ])(
    '%s after the count began is refused with 400, never accepted and left out',
    async (_what, act, message) => {
      const s = await setup();
      // One more vote, so the count has a winner to install and can be held there.
      await f.addVotes(s.election, s.first, [s.first]);

      const [outcome, refused] = await inOrder(
        membershipRow(s.club, s.first),
        () => decide(s.election, s.endsAt),
        () => act(s),
      );

      expect(outcome).toBe('won');
      expect(refused).toEqual({ status: 400, body: { success: false, message } });
      expect(await ballotsOf(s.election)).toBe(3);
      expect(await prisma.clubCandidate.count({ where: { electionId: s.election.id } })).toBe(2);
    },
    60_000,
  );

  it('a vote that waited past the end is refused: the clock is read behind the lock', async () => {
    const { club, voter, election, secondId } = await setup();
    const barrier = await holdLock(barrierClient, clubRow(club));
    const endsAt = new Date(Date.now() + 1500);
    await prisma.clubElection.update({ where: { id: election.id }, data: { endsAt } });
    const voting = cast(election, voter, secondId);
    try {
      await barrier.waitForQueued(1);
      while (Date.now() <= endsAt.getTime()) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    } finally {
      await barrier.release();
    }

    expect((await voting).status).toBe(400);
    expect(await ballotsOf(election)).toBe(2);
  }, 60_000);
});

describe('a club show against the count', () => {
  it('the old president cannot spend the treasury once the count has begun', async () => {
    const { club, president, winner } = await f.makeClub('winner');
    const election = await f.makeVote(club, [[winner, [winner]]]);

    const token = generateTestToken({ id: president.id, email: president.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });

    const [outcome, refused] = await inOrder(
      membershipRow(club, winner),
      () => decide(election),
      () =>
        request(app)
          .post('/api/v1/shows/club')
          .set('Authorization', `Bearer ${token}`)
          .set('Origin', origin)
          .set('Cookie', csrf.cookieHeader)
          .set('X-CSRF-Token', csrf.csrfToken)
          .send({ clubId: club.id, name: `eg6warace-${club.id}`, discipline: 'Dressage' })
          .then(res => res),
    );

    expect([outcome, refused.status, refused.body.code]).toEqual(['won', 403, 'notClubPresident']);
    const { treasuryBalance } = await prisma.club.findUnique({ where: { id: club.id } });
    expect(treasuryBalance).toBe(100_000);
    expect(await prisma.show.count({ where: { createdByClubId: club.id } })).toBe(0);
  }, 60_000);
});

describe('a count that fails half way', () => {
  it('leaves the vote open and the roles alone, and the next run installs the winner', async () => {
    const { club, president, winner } = await f.makeClub('winner', 'gone');
    const election = await f.makeVote(club, [[winner, [winner]]]);
    const barrier = await holdLock(barrierClient, membershipRow(club, winner));
    let failed;
    try {
      const counting = Promise.allSettled([decide(election)]);
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      [failed] = await counting;
    } finally {
      await barrier.release();
    }

    expect(failed.status).toBe('rejected');
    expect(await f.voteOf(election)).toMatchObject({ status: 'open', outcome: null });
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.noticesOf(winner)).toEqual([]);

    expect(await decide(election)).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(winner));
    expect(await f.noticesOf(winner)).toHaveLength(1);
  }, 60_000);
});

/** Lock a player as the steward's conduct action does (staffConductController runAction). */
const steward = player => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;
/** The ban that action writes under that lock, not committed until the barrier is released. */
const banUnderLock = player => async tx => {
  await steward(player)(tx);
  await tx.conductRecord.create({
    data: {
      userId: player.id,
      kind: 'ban',
      reason: 'club vote race test',
      issuedById: player.id,
      issuedByRole: 'admin',
    },
  });
};

describe('a ban made while the vote is decided', () => {
  it('a ban of the leading candidate, committing as the count begins, passes them over', async () => {
    const { club, leading, next, a } = await f.makeClub('leading', 'next', 'a');
    const election = await f.makeVote(club, [
      [leading, [leading, a]],
      [next, [next]],
    ]);

    const barrier = await holdLock(barrierClient, banUnderLock(leading));
    let counting;
    try {
      counting = Promise.allSettled([decide(election)]);
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
      await counting;
    }

    expect((await counting)[0]).toEqual({ status: 'fulfilled', value: 'won' });
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(next));
    expect(await f.noticesOf(leading)).toEqual([]);
  }, 60_000);

  it('a ban of a player whose vote arrived while the count waited for the club takes that vote out', async () => {
    const { club, first, second, late } = await f.makeClub('first', 'second', 'late');
    const election = await f.makeVote(club, [
      [first, [first]],
      [second, [second]],
    ]);

    const clubHeld = await holdLock(barrierClient, clubRow(club));
    let banHeld;
    let counting;
    try {
      counting = Promise.allSettled([decide(election)]);
      await clubHeld.waitForQueued(1);
      // The count has locked the players it saw; this voter was not one of them.
      await f.addVotes(election, first, [late]);
      banHeld = await holdLock(barrierClient, banUnderLock(late));
      await clubHeld.release();
      await banHeld.waitForQueued(1);
    } finally {
      await clubHeld.release();
      await banHeld?.release();
      await counting;
    }

    expect((await counting)[0]).toEqual({ status: 'fulfilled', value: 'runoff' });
    expect(await prisma.clubBallot.count({ where: { voterId: late.id } })).toBe(0);
  }, 60_000);

  it('a player held for a write that is no ban does not hold up the count', async () => {
    const { club, winner } = await f.makeClub('winner');
    const election = await f.makeVote(club, [[winner, [winner]]]);
    // The mode the money paths take: the count must not wait for it.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${winner.id} FOR NO KEY UPDATE`,
    );
    try {
      expect(await decide(election)).toBe('won');
    } finally {
      await barrier.release();
    }
  }, 60_000);
});

describe('one president per club, in the database', () => {
  it('refuses a second president, promoted or added', async () => {
    const { club, president, member } = await f.makeClub('member');
    const outsider = await f.makePlayer('outsider');

    await expect(
      prisma.clubMembership.updateMany({
        where: { clubId: club.id, userId: member.id },
        data: { role: 'president' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.clubMembership.create({
        data: { clubId: club.id, userId: outsider.id, role: 'president' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
  });

  class RollBack extends Error {}

  it('the migration keeps the president leaderId names, else the oldest, and repeats safely', async () => {
    const [keepOne, addIndex, ...rest] = readFileSync(
      new URL(
        '../../../../packages/database/prisma/migrations/20261224100000_club_one_president/migration.sql',
        import.meta.url,
      ),
      'utf8',
    )
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map(statement => statement.trim())
      .filter(Boolean);
    expect(rest).toEqual([]);

    // Temporary copies hide the real tables, so no other row is read, locked or changed.
    const run = prisma.$transaction(
      async tx => {
        for (const table of ['Club', 'ClubMembership']) {
          await tx.$executeRawUnsafe(
            `CREATE TEMP TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS) ON COMMIT DROP`,
          );
        }
        await tx.$executeRawUnsafe(`
          INSERT INTO pg_temp."Club" ("id", "name", "type", "category", "description", "leaderId") VALUES
            (1, 'one', 'discipline', 'x', 'x', 'a'), (2, 'two', 'discipline', 'x', 'x', 'b'),
            (3, 'three', 'discipline', 'x', 'x', 'nobody')`);
        await tx.$executeRawUnsafe(`
          INSERT INTO pg_temp."ClubMembership" ("id", "clubId", "userId", "role") VALUES
            (1, 1, 'a', 'president'), (2, 1, 'b', 'member'),
            (3, 2, 'a', 'president'), (4, 2, 'b', 'president'), (5, 2, 'c', 'president'),
            (6, 3, 'c', 'president'), (7, 3, 'd', 'president')`);

        expect(await tx.$executeRawUnsafe(keepOne)).toBe(3);
        const kept = await tx.$queryRawUnsafe(
          'SELECT "id" FROM pg_temp."ClubMembership" WHERE "role" = \'president\' ORDER BY "id"',
        );
        expect(kept.map(row => row.id)).toEqual([1, 4, 6]);
        expect(await tx.$executeRawUnsafe(keepOne)).toBe(0);
        await tx.$executeRawUnsafe(addIndex);
        throw new RollBack();
      },
      { timeout: 30_000 },
    );
    await expect(run).rejects.toBeInstanceOf(RollBack);
  });
});
