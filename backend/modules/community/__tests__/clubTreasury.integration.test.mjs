/**
 * Club treasury: the starting coins and the weekly pay (Equoria-yu25a).
 *
 * Owner ruling Q-DESK-800 (2026-12-15): every club starts with 100,000 coins
 * and receives a weekly pay of 10,000 coins. The pay comes on the game's
 * weekly Eastern boundary (Monday 00:00 Eastern, the game week the club show
 * limit counts in), exactly once per week however often the job runs.
 *
 * Real equoria_test database (a private lane while the migration is unmerged),
 * no mocks. Every club here is this file's own, and the weekly pay is always
 * scoped to them, so the job never touches another suite's clubs.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createClub } from '../controllers/clubController.mjs';
import {
  clubStartingTreasury,
  clubWeeklyPay,
  payClubTreasuryWeeks,
  startOfClubPayWeek,
} from '../services/clubTreasury.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';

const prefix = 'TestFixture-yu25a-treasury';
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const clubIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Treasury',
      lastName: 'Tester',
      money: 0,
    },
  });
  userIds.push(user.id);
  return user;
}

/** A club row as the database makes it, with an optional creation instant. */
async function makeClub({ createdAt, treasuryPaidWeekStart } = {}) {
  const leader = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'treasury test club',
      leaderId: leader.id,
      ...(createdAt ? { createdAt } : {}),
      ...(treasuryPaidWeekStart !== undefined ? { treasuryPaidWeekStart } : {}),
    },
  });
  clubIds.push(club.id);
  return club;
}

async function balanceOf(clubId) {
  const row = await prisma.club.findUnique({
    where: { id: clubId },
    select: { treasuryBalance: true, treasuryPaidWeekStart: true },
  });
  return row;
}

describe('club treasury: starting coins (Q-DESK-800)', () => {
  it('a club created through the club page starts with 100,000 coins', async () => {
    const leader = await makeUser();
    const res = fakeRes();
    await createClub(
      {
        user: { id: leader.id },
        body: {
          name: `${prefix}-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'A new club',
        },
      },
      res,
    );
    expect(res.statusCode).toBe(201);
    const clubId = res.body.data.club.id;
    clubIds.push(clubId);

    expect(clubStartingTreasury).toBe(100_000);
    const { treasuryBalance } = await balanceOf(clubId);
    expect(treasuryBalance).toBe(100_000);
  });

  it('the database itself gives every club 100,000 when no balance is named (the launch credit for existing clubs)', async () => {
    // The migration adds the column with this default, so each club that existed
    // at launch received exactly the same 100,000 once; nothing pays it again.
    const club = await makeClub();
    expect((await balanceOf(club.id)).treasuryBalance).toBe(100_000);

    // A weekly run in the club's own creation week adds nothing on top.
    const result = await payClubTreasuryWeeks({ now: new Date(), clubIds: [club.id] });
    expect(result.clubsPaid).toBe(0);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(100_000);
  });

  it('the treasury can never go below zero (database check)', async () => {
    const club = await makeClub();
    // prismaRejectionOf, not .rejects.toThrow(): see the helper's header (realm split).
    expect(
      await prismaRejectionOf(prisma.club.update({ where: { id: club.id }, data: { treasuryBalance: -1 } })),
    ).toMatch(/Club_treasuryBalance_nonnegative/);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(100_000);
  });
});

describe('club treasury: weekly pay (Q-DESK-800, Eastern week)', () => {
  // A fixed Wednesday noon Eastern; the game week began Monday 2026-12-14 00:00 Eastern.
  const wednesday = new Date('2026-12-16T17:00:00Z');

  it('the pay week starts Monday 00:00 Eastern, never UTC', () => {
    expect(startOfClubPayWeek(wednesday).toISOString()).toBe('2026-12-14T05:00:00.000Z');
    // Sunday 23:30 Eastern is still the week before.
    expect(startOfClubPayWeek(new Date('2026-12-14T04:30:00Z')).toISOString()).toBe('2026-12-07T05:00:00.000Z');
  });

  it('pays 10,000 exactly once per week, however often the job runs', async () => {
    const lastWeek = new Date('2026-12-07T05:00:00Z');
    const club = await makeClub({
      createdAt: new Date('2026-12-01T12:00:00Z'),
      treasuryPaidWeekStart: lastWeek,
    });

    const first = await payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] });
    expect(clubWeeklyPay).toBe(10_000);
    expect(first.clubsPaid).toBe(1);
    let row = await balanceOf(club.id);
    expect(row.treasuryBalance).toBe(110_000);
    expect(row.treasuryPaidWeekStart.toISOString()).toBe('2026-12-14T05:00:00.000Z');

    // Re-run the same day, and later the same week: nothing more.
    const again = await payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] });
    const sunday = await payClubTreasuryWeeks({
      now: new Date('2026-12-21T04:59:00Z'),
      clubIds: [club.id],
    });
    expect(again.clubsPaid).toBe(0);
    expect(sunday.clubsPaid).toBe(0);
    row = await balanceOf(club.id);
    expect(row.treasuryBalance).toBe(110_000);

    // The next Monday 00:00 Eastern is a new week: one more pay.
    const nextWeek = await payClubTreasuryWeeks({
      now: new Date('2026-12-21T05:00:00Z'),
      clubIds: [club.id],
    });
    expect(nextWeek.clubsPaid).toBe(1);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(120_000);
  });

  it('two runs at once still pay once', async () => {
    const club = await makeClub({
      createdAt: new Date('2026-12-01T12:00:00Z'),
      treasuryPaidWeekStart: new Date('2026-12-07T05:00:00Z'),
    });
    const results = await Promise.all([
      payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] }),
      payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] }),
    ]);
    expect(results.reduce((sum, r) => sum + r.clubsPaid, 0)).toBe(1);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(110_000);
  });

  it('a new club gets its first pay at the first week that begins after it was founded', async () => {
    // Founded Tuesday of this week: nothing this week.
    const club = await makeClub({ createdAt: new Date('2026-12-15T15:00:00Z') });
    expect((await payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] })).clubsPaid).toBe(0);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(100_000);

    // Next Monday: its first 10,000.
    const monday = new Date('2026-12-21T06:00:00Z');
    expect((await payClubTreasuryWeeks({ now: monday, clubIds: [club.id] })).clubsPaid).toBe(1);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(110_000);
  });

  it('weeks the job could not run are each still paid once, never twice', async () => {
    // Last paid three weeks before this one: three weeks are owed.
    const club = await makeClub({
      createdAt: new Date('2026-11-01T12:00:00Z'),
      treasuryPaidWeekStart: new Date('2026-11-23T05:00:00Z'),
    });
    const result = await payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] });
    expect(result.clubsPaid).toBe(1);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(130_000);
    expect((await payClubTreasuryWeeks({ now: wednesday, clubIds: [club.id] })).clubsPaid).toBe(0);
    expect((await balanceOf(club.id)).treasuryBalance).toBe(130_000);
  });

  it('counts weeks across a daylight-saving change exactly', async () => {
    // Paid for the week of Monday 2026-10-26 (EDT); DST ends Sunday 2026-11-01.
    // Two weeks begin after it by Wednesday 2026-11-11: 11-02 and 11-09.
    const club = await makeClub({
      createdAt: new Date('2026-10-01T12:00:00Z'),
      treasuryPaidWeekStart: new Date('2026-10-26T04:00:00Z'),
    });
    await payClubTreasuryWeeks({ now: new Date('2026-11-11T17:00:00Z'), clubIds: [club.id] });
    const row = await balanceOf(club.id);
    expect(row.treasuryBalance).toBe(120_000);
    expect(row.treasuryPaidWeekStart.toISOString()).toBe('2026-11-09T05:00:00.000Z');
  });
});
