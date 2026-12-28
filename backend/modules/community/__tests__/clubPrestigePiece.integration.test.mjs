/**
 * Making a Club Prestige pennant (Equoria-1zgbx.2), on the real app and database: one free pennant
 * per member per quarter while the window is open (Q-DESK-778), for a member who was in the club
 * when the quarter ended and still is (Q-DESK-1078).
 *
 * What the database refuses by itself is in clubPrestigeSchema.integration.test.mjs.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { makeClubPrestigePiece } from '../services/clubPrestigePiece.mjs';
import { clubPrestigeFixture, day, evidenceMarker, quarter, quarterEnd } from './helpers/clubPrestigeFixture.mjs';
import { holdMovedClosesAt } from './helpers/holdMovedClosesAt.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const f = clubPrestigeFixture('TestFixture-1zgbx2make');
let barrierClient;

beforeAll(() => {
  barrierClient = createBarrierClient();
});
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(async () => {
  try {
    await f.cleanUp();
  } finally {
    await barrierClient.$disconnect();
  }
}, 60_000);

const sent = prestige => ({ prestigeQuarterId: prestige.id });
const months = 'January to March 2026';

const refusals = {
  notMember: [403, 'You are not a member of this club.'],
  joinedLater: [403, 'These pennants are for members who were here when March ended.'],
  notNamed: [404, 'This club has no such pennant to make.'],
  closed: [409, 'The time to make this pennant has passed.'],
};
const expectRefused = (res, why) => {
  const [status, message] = refusals[why];
  expect([res.status, res.body]).toEqual([status, { success: false, message }]);
};

/** Everything of value a player or a club holds. */
async function valuables(player, club) {
  const mine = { where: { userId: player.id } };
  return {
    user: await prisma.user.findUnique({ where: { id: player.id } }),
    club: await prisma.club.findUnique({ where: { id: club.id } }),
    coinLines: await prisma.userTransaction.count(mine),
    tokenLines: await prisma.premiumTokenEntry.count(mine),
    materialLines: await prisma.craftingMaterialEntry.count(mine),
    notices: await prisma.notification.count(mine),
  };
}

const membershipLock = (club, player) => tx =>
  tx.$queryRaw`SELECT "id" FROM "ClubMembership"
    WHERE "clubId" = ${club.id} AND "userId" = ${player.id} FOR UPDATE`;

/**
 * An insert takes its place under the unique key and then waits for its owner's row, so behind this
 * lock a second insert meets a first one that is written but not saved.
 */
const ownerLock = player => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;

describe('an eligible member', () => {
  it('makes one pennant, and nothing else they or the club hold changes', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const as = await f.signIn(member);
    const before = await valuables(member, club);
    const from = Date.now();

    const res = await as.make(club, sent(prestige));

    const [piece, ...more] = await f.piecesBy(member);
    expect(more).toEqual([]);
    expect(piece).toEqual({
      id: expect.any(Number),
      clubPrestigeQuarterId: prestige.id,
      quarter,
      madeById: member.id,
      ownerId: member.id,
      madeAt: piece.madeAt,
      price: null,
      listedAt: null,
      shown: false,
    });
    expect(piece.madeAt.getTime()).toBeGreaterThanOrEqual(from);
    expect(piece.madeAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect([res.status, res.body]).toEqual([
      201,
      {
        success: true,
        message: 'Your pennant is made.',
        data: { pennant: { id: piece.id, clubName: club.name, months } },
      },
    ]);
    expect(await valuables(member, club)).toEqual(before);
  });

  it('is told of the pennant they made when they press again', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const as = await f.signIn(member);
    const first = await as.make(club, sent(prestige));
    const second = await as.make(club, sent(prestige));
    expect([second.status, second.body]).toEqual([
      200,
      { success: true, message: `You have made your pennant for ${months}.`, data: first.body.data },
    ]);
    expect(await f.piecesBy(member)).toHaveLength(1);
  });

  it('may make one again for the next quarter, and not again after parting with the first', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const next = await f.name(club, '2026-Q2');
    const as = await f.signIn(member);
    expect((await as.make(club, sent(prestige))).status).toBe(201);
    const buyer = await f.rows.player();
    await prisma.clubPrestigePiece.updateMany({ where: { madeById: member.id }, data: { ownerId: buyer.id } });
    expect((await as.make(club, sent(prestige))).status).toBe(200);
    expect((await as.make(club, sent(next))).status).toBe(201);
    expect((await f.piecesBy(member)).map(piece => piece.quarter).sort()).toEqual([quarter, '2026-Q2']);
  });

  it('may be the president, and other members still make their own', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const president = await f.rows.player();
    await f.join(club, president, undefined, 'president');
    expect((await (await f.signIn(president)).make(club, sent(prestige))).status).toBe(201);
    expect((await (await f.signIn(member)).make(club, sent(prestige))).status).toBe(201);
  });

  it('gets the same answers with Premium as without', async () => {
    const { member: basic, club, prestige } = await f.prestigeClub();
    const premium = await f.rows.player();
    await f.join(club, premium);
    await prisma.premiumMembership.create({
      data: {
        userId: premium.id,
        level: 1,
        startsAt: new Date(Date.now() - day),
        endsAt: new Date(Date.now() + 30 * day),
        monthsGiven: 1,
      },
    });
    const answersOf = async player => {
      const as = await f.signIn(player);
      const made = await as.make(club, sent(prestige));
      const again = await as.make(club, sent(prestige));
      return [made, again].map(({ status, body }) => [
        status,
        body.message,
        { ...body.data.pennant, id: typeof body.data.pennant.id },
      ]);
    };
    const first = await answersOf(basic);
    const second = await answersOf(premium);
    expect(first.map(([status]) => status)).toEqual([201, 200]);
    expect(second).toEqual(first);
  });
});

describe('two presses at once', () => {
  const answersFrom = answers => ({
    statuses: answers.map(({ status }) => status).sort(),
    pennants: answers.map(({ body }) => body.data?.pennant),
  });

  it.each([
    ['both waiting for the membership', 'membership'],
    ['the first pennant written but not yet saved', 'owner'],
  ])('in one club make one pennant, and both answers name it: %s', async (_when, held) => {
    const { member, club, prestige } = await f.prestigeClub();
    const as = await f.signIn(member);
    const press = () => as.make(club, sent(prestige));
    const lock = held === 'owner' ? ownerLock(member) : membershipLock(club, member);
    const { statuses, pennants } = answersFrom(await raceBehindLock(barrierClient, lock, [press, press]));
    const pieces = await f.piecesBy(member);
    expect(pieces).toHaveLength(1);
    expect(statuses).toEqual([200, 201]);
    expect(pennants).toEqual(Array(2).fill({ id: pieces[0].id, clubName: club.name, months }));
  });

  it('in two Prestige Clubs make one pennant, and both answers name its club', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const otherClub = await f.club();
    await f.join(otherClub, member);
    const otherPrestige = await f.name(otherClub);
    const as = await f.signIn(member);
    const { statuses, pennants } = answersFrom(
      await raceBehindLock(barrierClient, ownerLock(member), [
        () => as.make(club, sent(prestige)),
        () => as.make(otherClub, sent(otherPrestige)),
      ]),
    );
    const pieces = await f.piecesBy(member);
    expect(pieces).toHaveLength(1);
    expect(statuses).toEqual([200, 201]);
    const madeIn = pieces[0].clubPrestigeQuarterId === prestige.id ? club : otherClub;
    expect(pennants).toEqual(Array(2).fill({ id: pieces[0].id, clubName: madeIn.name, months }));
  });
});

it('a press that waits too long is told to try again, and wrote nothing', async () => {
  const { member, club, prestige } = await f.prestigeClub();
  const as = await f.signIn(member);
  const barrier = await holdLock(barrierClient, membershipLock(club, member));
  let pressed;
  try {
    pressed = Promise.resolve(as.make(club, sent(prestige)));
    await barrier.waitForQueued(1);
    // Past the 5 seconds a Prisma transaction may last: that limit is what ends the press.
    await new Promise(resolve => setTimeout(resolve, 5_500));
  } finally {
    await barrier.release();
  }
  const busy = await pressed;
  expect([busy.status, busy.body]).toEqual([
    503,
    { success: false, message: 'Club service is busy right now, please retry in a moment.' },
  ]);
  expect(await f.piecesBy(member)).toEqual([]);
  expect((await as.make(club, sent(prestige))).status).toBe(201);
});

describe('who was a member when the quarter ended', () => {
  // January to March ends in daylight time, October to December in standard time.
  it.each([
    [quarter, quarterEnd, 'March'],
    ['2025-Q4', new Date('2026-01-01T05:00:00.000Z'), 'December'],
  ])('is decided to the millisecond, in Eastern time: %s', async (forQuarter, end, lastMonth) => {
    const club = await f.club();
    const prestige = await f.name(club, forQuarter);
    const inTime = await f.rows.player();
    const late = await f.rows.player();
    await f.join(club, inTime, new Date(end.getTime() - 1));
    await f.join(club, late, end);

    expect((await (await f.signIn(inTime)).make(club, sent(prestige))).status).toBe(201);
    const refused = await (await f.signIn(late)).make(club, sent(prestige));
    expect([refused.status, refused.body]).toEqual([
      403,
      { success: false, message: `These pennants are for members who were here when ${lastMonth} ended.` },
    ]);
    expect(await f.piecesBy(late)).toEqual([]);
  });

  it('is not someone who left and joined again', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const as = await f.signIn(member);
    expect((await as.leave(club)).status).toBe(200);
    expectRefused(await as.make(club, sent(prestige)), 'notMember');
    expect((await as.join(club)).status).toBe(201);
    expectRefused(await as.make(club, sent(prestige)), 'joinedLater');
    expect(await f.piecesBy(member)).toEqual([]);
  });

  it('keeps the pennant they made when they leave', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const as = await f.signIn(member);
    await as.make(club, sent(prestige));
    const made = await f.piecesBy(member);
    expect(made).toHaveLength(1);
    expect((await as.leave(club)).status).toBe(200);
    expect(await f.piecesBy(member)).toEqual(made);
  });
});

describe('the window', () => {
  const closesAt = new Date('2026-07-01T04:00:00.000Z');
  const makeAt = ({ member, club, prestige }, clock) =>
    makeClubPrestigePiece({ clubId: club.id, userId: member.id, prestigeQuarterId: prestige.id, clock });
  const at = time => () => new Date(time);

  it('is open one millisecond before it closes, and shut when it does', async () => {
    const early = await f.prestigeClub({ closesAt });
    const late = await f.prestigeClub({ closesAt });
    expect(await makeAt(early, at(closesAt.getTime() - 1))).toMatchObject({ outcome: 'made' });
    expect(await makeAt(late, at(closesAt.getTime()))).toEqual({ outcome: 'windowClosed' });
    expect(await f.piecesBy(late.member)).toEqual([]);
    const [piece] = await f.piecesBy(early.member);
    expect(piece.madeAt).toEqual(new Date(closesAt.getTime() - 1));
  });

  it('holds to the time an outage moved it to', async () => {
    const moved = new Date(closesAt.getTime() + day);
    const inTime = await f.prestigeClub({ closesAt });
    const late = await f.prestigeClub({ closesAt });
    await prisma.clubPrestigeQuarter.updateMany({
      where: { id: { in: [inTime.prestige.id, late.prestige.id] } },
      data: { closesAt: moved },
    });
    expect(await makeAt(late, at(moved.getTime()))).toEqual({ outcome: 'windowClosed' });
    expect(await makeAt(inTime, at(moved.getTime() - 1))).toMatchObject({ outcome: 'made' });
  });

  it('is read after the wait for the membership, so a press that waited past the end is refused', async () => {
    const named = await f.prestigeClub({ closesAt });
    let time = closesAt.getTime() - 1;
    const barrier = await holdLock(barrierClient, membershipLock(named.club, named.member));
    let pressed;
    try {
      pressed = makeAt(named, () => new Date(time));
      await barrier.waitForQueued(1);
      time = closesAt.getTime();
    } finally {
      await barrier.release();
    }
    expect(await pressed).toEqual({ outcome: 'windowClosed' });
    expect(await f.piecesBy(named.member)).toEqual([]);
  });

  // Time Back saves a later end at the moment the press reads the clock.
  it.each([
    ['still open by the new end: made', closesAt, 'made', 1],
    ['closed by the new end too: refused', new Date(closesAt.getTime() + day), 'windowClosed', 0],
  ])('moved while a press reads the clock is judged by its new end, %s', async (_which, now, outcome, pieces) => {
    const named = await f.prestigeClub({ closesAt });
    const move = await holdMovedClosesAt(named.prestige.id, new Date(closesAt.getTime() + day));
    let answer;
    try {
      answer = await makeAt(named, () => {
        move.save();
        return now;
      });
    } finally {
      await move.close();
    }
    expect(answer).toMatchObject({ outcome });
    expect(await f.piecesBy(named.member)).toHaveLength(pieces);
  });

  it('that has closed is refused in words', async () => {
    const { member, club, prestige } = await f.prestigeClub({ closesAt: new Date(Date.now() - 1) });
    expectRefused(await (await f.signIn(member)).make(club, sent(prestige)), 'closed');
    expect(await f.piecesBy(member)).toEqual([]);
  });
});

describe('a request for a pennant that is not theirs to make', () => {
  it('is refused with nothing written', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const unnamed = await f.club();
    await f.join(unnamed, member);
    const stranger = await f.rows.player();
    const asMember = await f.signIn(member);
    const asStranger = await f.signIn(stranger);

    // A club that earned nothing, also with the id of a quarter another of their clubs earned.
    expectRefused(await asMember.make(unnamed, sent(prestige)), 'notNamed');
    expectRefused(await asMember.make(club, { prestigeQuarterId: 2147483647 }), 'notNamed');
    expectRefused(await asStranger.make(club, sent(prestige)), 'notMember');
    expectRefused(await asMember.make({ id: 2147483647 }, sent(prestige)), 'notMember');

    expect(await prisma.clubPrestigePiece.count({ where: { clubPrestigeQuarterId: prestige.id } })).toBe(0);
    expect(await f.piecesBy(member)).toEqual([]);
    expect(await f.piecesBy(stranger)).toEqual([]);
  });

  it.each([
    ['a quarter in words', { prestigeQuarterId: quarter }],
    ['a list', { prestigeQuarterId: [1] }],
    ['zero', { prestigeQuarterId: 0 }],
    ['too large a number', { prestigeQuarterId: 99999999999 }],
    ['nothing', {}],
  ])('is refused when it names %s', async (_what, body) => {
    const { member, club } = await f.prestigeClub();
    const res = await (await f.signIn(member)).make(club, body);
    expect([res.status, res.body.success]).toEqual([400, false]);
    expect(await f.piecesBy(member)).toEqual([]);
  });

  it.each(['0', '12abc', '99999999999'])('is refused at the club address %s', async id => {
    const { member, prestige } = await f.prestigeClub();
    const res = await (await f.signIn(member)).make({ id }, sent(prestige));
    expect([res.status, res.body]).toEqual([400, { success: false, message: 'Invalid club ID' }]);
  });

  it('acts for the signed-in player only, whatever else the body says', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const other = await f.rows.player();
    await f.join(club, other);
    const as = await f.signIn(member);
    const res = await as.make(club, {
      ...sent(prestige),
      userId: other.id,
      madeById: other.id,
      ownerId: other.id,
      clubId: 1,
      quarter: '2031-Q4',
      price: 5,
      listedAt: new Date().toISOString(),
      shown: true,
      premium: true,
      madeAt: '2020-01-01T00:00:00.000Z',
    });
    expect(res.status).toBe(201);
    expect(await f.piecesBy(other)).toEqual([]);
    const [piece] = await f.piecesBy(member);
    expect(piece).toMatchObject({
      ownerId: member.id,
      clubPrestigeQuarterId: prestige.id,
      quarter,
      price: null,
      listedAt: null,
      shown: false,
    });
    expect(piece.madeAt.getTime()).toBeGreaterThan(Date.now() - day);
    for (const hidden of [evidenceMarker, 'rulesNobodyReads', quarter, member.id, other.id]) {
      expect(res.text).not.toContain(hidden);
    }
  });
});

describe('leaving and making at the same moment', () => {
  /** `first` is queued behind `lock` before `second` starts; both are queued before it is let go. */
  async function inOrder(lock, first, second) {
    const barrier = await holdLock(barrierClient, lock);
    const answers = [];
    try {
      answers.push(Promise.resolve(first()));
      await barrier.waitForQueued(1);
      answers.push(Promise.resolve(second()));
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    return Promise.all(answers);
  }
  const isMember = ({ member, club }) => prisma.clubMembership.count({ where: { clubId: club.id, userId: member.id } });

  it.each([
    ['both waiting for the membership', 'membership'],
    ['the pennant written but not yet saved', 'owner'],
  ])('makes the pennant and then leaves: %s', async (_when, held) => {
    const named = await f.prestigeClub();
    const { member, club, prestige } = named;
    const as = await f.signIn(member);
    const [made, left] = await inOrder(
      held === 'owner' ? ownerLock(member) : membershipLock(club, member),
      () => as.make(club, sent(prestige)),
      () => as.leave(club),
    );
    expect([made.status, left.status]).toEqual([201, 200]);
    expect(await f.piecesBy(member)).toHaveLength(1);
    expect(await isMember(named)).toBe(0);
  });

  it('leaves and is then refused the pennant', async () => {
    const named = await f.prestigeClub();
    const { member, club, prestige } = named;
    const as = await f.signIn(member);
    const [left, made] = await inOrder(
      membershipLock(club, member),
      () => as.leave(club),
      () => as.make(club, sent(prestige)),
    );
    expect(left.status).toBe(200);
    expectRefused(made, 'notMember');
    expect(await f.piecesBy(member)).toEqual([]);
    expect(await isMember(named)).toBe(0);
  });
});
