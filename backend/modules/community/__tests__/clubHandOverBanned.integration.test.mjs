/**
 * Equoria-qay8x: a club is not handed to a banned player.
 *
 * "Banned" is what the President vote means by it (bannedUserIds, clubElectionDecision.mjs): a ban
 * with no later lift. A freeze is no ban. The hand-over refuses such a member, under the row lock a
 * steward writes the ban under, and the President's list of members leaves them out.
 *
 * Real controllers, real database, no mocks.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { getClub, transferLeadership } from '../controllers/clubController.mjs';

const prefix = 'qay8x';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture(prefix, cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const record = (client, player, kind) =>
  client.conductRecord.create({
    data: {
      userId: player.id,
      kind,
      reason: 'club hand-over test',
      issuedById: player.id,
      issuedByRole: 'admin',
      ...(kind === 'freeze' && { freezeDays: 7, endsAt: new Date(Date.now() + 60 * 60 * 1000) }),
    },
  });

const conduct = async (player, ...kinds) => {
  for (const kind of kinds) {
    await record(prisma, player, kind);
  }
};

const handOver = (club, from, to) =>
  callController(transferLeadership, {
    params: { id: String(club.id) },
    body: { newPresidentId: to.id },
    user: { id: from.id },
  });

const listedFor = async (club, reader) => {
  const { status, body } = await callController(getClub, {
    params: { id: String(club.id) },
    query: {},
    user: { id: reader.id },
  });
  expect(status).toBe(200);
  return body.data.club.members.map(m => m.user.id).sort();
};

const ids = (...players) => players.map(p => p.id).sort();

const refused = {
  status: 409,
  body: { success: false, message: 'Failed to transfer leadership', code: 'memberNotListed' },
};

const ledBy = player => ({ presidents: [player.id], leaderId: player.id });

describe('handing a club to a banned member', () => {
  it('is refused: the president stays and the member is told nothing', async () => {
    const { club, president, banned } = await f.makeClub('banned');
    await conduct(banned, 'ban');

    expect(await handOver(club, president, banned)).toEqual(refused);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.noticesOf(banned)).toEqual([]);
  });

  it.each([
    ['a ban since lifted', ['ban', 'lift']],
    ['a freeze', ['freeze']],
  ])('goes through for a member with %s, who counts in a vote', async (_words, kinds) => {
    const { club, president, member } = await f.makeClub('member');
    await conduct(member, ...kinds);

    expect((await handOver(club, president, member)).status).toBe(200);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(member));
  });

  it('is refused when the ban commits while the hand-over is in flight', async () => {
    const { club, president, member } = await f.makeClub('member');
    // As the steward's action writes it (staffConductController runAction), not yet committed.
    const barrier = await holdLock(barrierClient, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${member.id} FOR UPDATE`;
      await record(tx, member, 'ban');
    });
    let handing;
    try {
      handing = handOver(club, president, member);
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
      await handing;
    }

    expect(await handing).toEqual(refused);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
  }, 60_000);
});

describe("the president's list of members", () => {
  it('leaves out banned members only, as the vote does', async () => {
    const { club, president, banned, lifted, frozen } = await f.makeClub('banned', 'lifted', 'frozen');
    await conduct(banned, 'ban');
    await conduct(lifted, 'ban', 'lift');
    await conduct(frozen, 'freeze');

    expect(await listedFor(club, president)).toEqual(ids(president, lifted, frozen));
    // Only the president picks from it: what other readers are told does not change.
    expect(await listedFor(club, lifted)).toEqual(ids(president, banned, lifted, frozen));
  });
});
