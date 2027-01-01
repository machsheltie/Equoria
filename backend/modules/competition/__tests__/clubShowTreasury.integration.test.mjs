/**
 * Club shows are paid from the club's treasury (Equoria-yu25a).
 *
 * Owner rulings (2026-12-15):
 *   - Q-DESK-800: a club show carries an automatic prize the president neither
 *     sets nor pays: 1,000 coins for a regular club show.
 *   - Q-DESK-802: the club's balance pays each club show prize; a club with too
 *     little left cannot start a prize show (P-25o: refused at creation with a
 *     plain message, checked in the same transaction).
 *   - Q-DESK-803: a Club Showcase every second week (5,000) and a Club
 *     Championship once a month (10,000), at most one of each running, counted
 *     within the club's 10 shows a week.
 *   - Q-DESK-811: the prize leaves the balance when the show is created and is
 *     held for it; it goes back if the owner cancels a show that has not run.
 *   - Q-DESK-812: a club show nobody entered returns its whole prize.
 *
 * Real database, no mocks: the real creation service, the real entry
 * controller and the real overnight executor, scoped to this file's shows.
 *
 * Game-wide suite lock exclusive (Equoria-qh81m): the file asserts the
 * game-wide show escrow balance, so another file paying into that escrow at the
 * same moment breaks the count. It runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createClubShow, returnClubShowPrizeInTx } from '../shows/clubShowService.mjs';
import { creditSystemAccount } from '../../economy/index.mjs';
import { clubShowPrizes } from '../rules/clubShowRules.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';

const prefix = 'TestFixture-yu25a-show';
const uid = () => randomBytes(5).toString('hex');
const msPerDay = 24 * 60 * 60 * 1000;

const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const clubIds = [];
const barrierClient = createBarrierClient();

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(
    () => prisma.staffActionLog.deleteMany({ where: { targetType: 'show', targetId: { in: showIds.map(String) } } }),
    'staffActionLog',
  );
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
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

async function makeUser(money = 0) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Club',
      lastName: 'Show',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

/** A club with a president and a plain member. */
async function makeClub(treasuryBalance = 100_000) {
  const president = await makeUser();
  const member = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'club show treasury test club',
      leaderId: president.id,
      treasuryBalance,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.createMany({
    data: [
      { clubId: club.id, userId: president.id, role: 'president' },
      { clubId: club.id, userId: member.id, role: 'member' },
    ],
  });
  return { club, president, member };
}

async function treasuryOf(clubId) {
  const row = await prisma.club.findUnique({
    where: { id: clubId },
    select: { treasuryBalance: true },
  });
  return row.treasuryBalance;
}

async function escrowAccountBalance() {
  const row = await prisma.systemAccount.findUnique({
    where: { name: 'showEscrow' },
    select: { balance: true },
  });
  return Number(row?.balance ?? 0);
}

async function moneyOf(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

/** createClubShow with this file's defaults; records the show for cleanup. */
async function create(clubId, userId, overrides = {}, options = {}) {
  const show = await createClubShow(
    {
      clubId,
      userId,
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 0,
      ...overrides,
    },
    options,
  );
  showIds.push(show.id);
  return show;
}

/** The refusal createClubShow throws, or null when it succeeded. */
async function refusalOf(promise) {
  try {
    const show = await promise;
    showIds.push(show.id);
    return null;
  } catch (error) {
    return error;
  }
}

async function makeEntrant() {
  const owner = await makeUser();
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: owner.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      speed: 60,
      stamina: 60,
      agility: 60,
      balance: 60,
      precision: 60,
      strength: 60,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  return { owner, horse };
}

async function closeAndRun(showId) {
  await prisma.show.update({
    where: { id: showId },
    data: { closeDate: new Date(Date.now() - 60 * 60 * 1000) },
  });
  await executeClosedShows({ body: { showIds: [showId] } }, null);
}

describe('club show prizes are automatic and come from the treasury (Q-DESK-800, 802, 811)', () => {
  it('the prizes are 1,000 regular, 5,000 Showcase, 10,000 Championship', () => {
    expect(clubShowPrizes).toEqual({ regular: 1_000, showcase: 5_000, championship: 10_000 });
  });

  it('creating a regular club show takes 1,000 from the club and holds it for the show; the president pays nothing', async () => {
    const { club, president } = await makeClub();
    const presidentMoneyBefore = await moneyOf(president.id);
    const escrowBefore = await escrowAccountBalance();

    const show = await create(club.id, president.id, { entryFee: 25, prize: 999_999 });

    expect(show.prize).toBe(1_000);
    expect(show.prizeEscrow).toBe(1_000);
    expect(show.entryFee).toBe(25);
    expect(show.createdByClubId).toBe(club.id);
    expect(show.createdByUserId).toBeNull();
    expect(show.clubShowKind).toBe('regular');
    expect(show.status).toBe('open');
    expect(await treasuryOf(club.id)).toBe(99_000);
    expect(await moneyOf(president.id)).toBe(presidentMoneyBefore);
    expect(await escrowAccountBalance()).toBe(escrowBefore + 1_000);
  });

  it('a Showcase takes 5,000 and a Championship 10,000', async () => {
    const { club, president } = await makeClub();
    const showcase = await create(club.id, president.id, { kind: 'showcase' });
    const championship = await create(club.id, president.id, { kind: 'championship' });
    expect(showcase.prizeEscrow).toBe(5_000);
    expect(showcase.clubShowKind).toBe('showcase');
    expect(championship.prizeEscrow).toBe(10_000);
    expect(championship.clubShowKind).toBe('championship');
    expect(await treasuryOf(club.id)).toBe(85_000);
  });

  it('a club that cannot cover the prize is refused with a plain message; nothing changes', async () => {
    const { club, president } = await makeClub(999);
    const escrowBefore = await escrowAccountBalance();
    const refusal = await refusalOf(
      createClubShow({
        clubId: club.id,
        userId: president.id,
        name: `${prefix}-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
      }),
    );
    expect(refusal?.code).toBe('clubTreasuryShort');
    expect(refusal.message).toBe("Your club's treasury cannot cover this prize yet.");
    expect(await treasuryOf(club.id)).toBe(999);
    expect(await escrowAccountBalance()).toBe(escrowBefore);
    expect(await prisma.show.count({ where: { createdByClubId: club.id } })).toBe(0);
  });

  it('a club with enough for a regular show but not a Showcase is refused the Showcase only', async () => {
    const { club, president } = await makeClub(4_999);
    const refusal = await refusalOf(
      createClubShow({
        clubId: club.id,
        userId: president.id,
        name: `${prefix}-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
        kind: 'showcase',
      }),
    );
    expect(refusal?.code).toBe('clubTreasuryShort');
    expect(await treasuryOf(club.id)).toBe(4_999);
    await create(club.id, president.id);
    expect(await treasuryOf(club.id)).toBe(3_999);
  });

  it('two requests from the president at the same moment cannot both spend the last 1,000', async () => {
    const { club, president } = await makeClub(1_000);
    const lockClub = tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${club.id} FOR UPDATE`;
    const attempt = userId => () =>
      createClubShow({
        clubId: club.id,
        userId,
        name: `${prefix}-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
      }).then(
        show => {
          showIds.push(show.id);
          return { show };
        },
        error => ({ error }),
      );

    const outcomes = await raceBehindLock(barrierClient, lockClub, [attempt(president.id), attempt(president.id)]);

    const created = outcomes.filter(o => o.show);
    const refused = outcomes.filter(o => o.error);
    expect(created).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0].error.code).toBe('clubTreasuryShort');
    expect(await treasuryOf(club.id)).toBe(0);
    expect(await prisma.show.count({ where: { createdByClubId: club.id } })).toBe(1);
  });

  // Equoria-82i2l, Q-DESK-1003, 1008, 1011 (2026-12-22). Old contract: an officer could
  // create one too (code notClubOfficer). New: clubs have no officers.
  it('only the president may create a club show', async () => {
    const { club, member } = await makeClub();
    const outsider = await makeUser();
    for (const userId of [member.id, outsider.id]) {
      const refusal = await refusalOf(
        createClubShow({
          clubId: club.id,
          userId,
          name: `${prefix}-${uid()}`,
          discipline: 'Dressage',
          level: 1,
          entryFee: 0,
        }),
      );
      expect(refusal?.code).toBe('notClubPresident');
    }
    expect(await treasuryOf(club.id)).toBe(100_000);
  });
});

describe('club show limits (P-25b, Q-DESK-803)', () => {
  it('a club holds at most 10 shows a game week, special shows included', async () => {
    const { club, president } = await makeClub();
    await create(club.id, president.id, { kind: 'showcase' });
    for (let i = 0; i < 9; i++) {
      await create(club.id, president.id);
    }
    const refusal = await refusalOf(
      createClubShow({
        clubId: club.id,
        userId: president.id,
        name: `${prefix}-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
      }),
    );
    expect(refusal?.code).toBe('clubWeeklyShowLimitReached');
    // 5,000 + 9 x 1,000 taken; the refused 11th took nothing.
    expect(await treasuryOf(club.id)).toBe(86_000);
  });

  it('a Club Showcase: one at a time, and the next no sooner than two weeks after the last one started', async () => {
    const { club, president } = await makeClub();
    const monday = new Date('2026-12-14T15:00:00Z');
    const first = await create(club.id, president.id, { kind: 'showcase' }, { now: monday });
    expect(first.clubShowKind).toBe('showcase');

    const tooSoon = new Date(monday.getTime() + 13 * msPerDay);
    const refusal = await refusalOf(
      createClubShow(
        {
          clubId: club.id,
          userId: president.id,
          name: `${prefix}-${uid()}`,
          discipline: 'Dressage',
          level: 1,
          entryFee: 0,
          kind: 'showcase',
        },
        { now: tooSoon },
      ),
    );
    expect(refusal?.code).toBe('clubShowcaseNotYet');

    // Two weeks later the first one has run; a second may start.
    await prisma.show.update({ where: { id: first.id }, data: { status: 'completed' } });
    const later = new Date(monday.getTime() + 14 * msPerDay);
    const second = await create(club.id, president.id, { kind: 'showcase' }, { now: later });
    expect(second.prizeEscrow).toBe(5_000);
  });

  it('a Club Showcase still running blocks another even two weeks on', async () => {
    const { club, president } = await makeClub();
    const start = new Date('2026-11-02T15:00:00Z');
    await create(club.id, president.id, { kind: 'showcase' }, { now: start });
    const refusal = await refusalOf(
      createClubShow(
        {
          clubId: club.id,
          userId: president.id,
          name: `${prefix}-${uid()}`,
          discipline: 'Dressage',
          level: 1,
          entryFee: 0,
          kind: 'showcase',
        },
        { now: new Date(start.getTime() + 15 * msPerDay) },
      ),
    );
    expect(refusal?.code).toBe('clubShowcaseNotYet');
  });

  it('a Club Championship: once per Eastern calendar month, and never two running', async () => {
    const { club, president } = await makeClub();
    // Dec 1 00:30 Eastern.
    const decFirst = new Date('2026-12-01T05:30:00Z');
    const first = await create(club.id, president.id, { kind: 'championship' }, { now: decFirst });

    const sameMonth = await refusalOf(
      createClubShow(
        {
          clubId: club.id,
          userId: president.id,
          name: `${prefix}-${uid()}`,
          discipline: 'Dressage',
          level: 1,
          entryFee: 0,
          kind: 'championship',
        },
        { now: new Date('2026-12-31T23:00:00Z') },
      ),
    );
    expect(sameMonth?.code).toBe('clubChampionshipNotYet');

    // A new Eastern month, but the December one has not run yet: still refused.
    const janStillRunning = await refusalOf(
      createClubShow(
        {
          clubId: club.id,
          userId: president.id,
          name: `${prefix}-${uid()}`,
          discipline: 'Dressage',
          level: 1,
          entryFee: 0,
          kind: 'championship',
        },
        { now: new Date('2027-01-01T06:00:00Z') },
      ),
    );
    expect(janStillRunning?.code).toBe('clubChampionshipNotYet');

    await prisma.show.update({ where: { id: first.id }, data: { status: 'completed' } });
    const january = await create(
      club.id,
      president.id,
      { kind: 'championship' },
      { now: new Date('2027-01-01T06:00:00Z') },
    );
    expect(january.prizeEscrow).toBe(10_000);
  });
});

describe('the held prize: returned or paid (Q-DESK-811, 812)', () => {
  it('the owner-cancel step returns the held prize to the club, once', async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id);
    expect(await treasuryOf(club.id)).toBe(99_000);
    const escrowBefore = await escrowAccountBalance();

    const returned = await prisma.$transaction(tx => returnClubShowPrizeInTx(tx, { showId: show.id }));
    expect(returned).toBe(1_000);
    expect(await treasuryOf(club.id)).toBe(100_000);
    expect(await escrowAccountBalance()).toBe(escrowBefore - 1_000);
    expect((await prisma.show.findUnique({ where: { id: show.id } })).prizeEscrow).toBe(0);

    // A second call finds nothing held and returns nothing.
    const again = await prisma.$transaction(tx => returnClubShowPrizeInTx(tx, { showId: show.id }));
    expect(again).toBe(0);
    expect(await treasuryOf(club.id)).toBe(100_000);
  });

  it('a club show nobody entered closes and its whole prize goes back to the club', async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id, { kind: 'showcase' });
    expect(await treasuryOf(club.id)).toBe(95_000);
    const escrowBefore = await escrowAccountBalance();
    const presidentMoneyBefore = await moneyOf(president.id);

    await closeAndRun(show.id);

    const after = await prisma.show.findUnique({ where: { id: show.id } });
    expect(after.status).toBe('completed');
    expect(after.prizeEscrow).toBe(0);
    expect(await treasuryOf(club.id)).toBe(100_000);
    expect(await escrowAccountBalance()).toBe(escrowBefore - 5_000);
    expect(await moneyOf(president.id)).toBe(presidentMoneyBefore);

    // A re-run changes nothing.
    await executeClosedShows({ body: { showIds: [show.id] } }, null);
    expect(await treasuryOf(club.id)).toBe(100_000);
  });

  it('a club show with entries pays its winners from the held prize and returns nothing', async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id);
    const entrants = [];
    for (let i = 0; i < 3; i++) {
      const entrant = await makeEntrant();
      const res = fakeRes();
      await enterCompetitionShow(
        { user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId: show.id } },
        res,
      );
      expect(res.statusCode).toBe(201);
      entrants.push(entrant);
    }

    await closeAndRun(show.id);

    const winnings = (await Promise.all(entrants.map(e => moneyOf(e.owner.id)))).sort((a, b) => b - a);
    expect(winnings).toEqual([500, 300, 200]);
    const after = await prisma.show.findUnique({ where: { id: show.id } });
    expect(after.status).toBe('completed');
    expect(after.prizeEscrow).toBe(0);
    expect(await treasuryOf(club.id)).toBe(99_000);
  });
});

describe('a short field returns the unpaid part of a club prize to the club (Equoria-yu25a, Codex treasury-cancel-1216)', () => {
  async function enterAll(showId, count) {
    const entrants = [];
    for (let i = 0; i < count; i++) {
      const entrant = await makeEntrant();
      const res = fakeRes();
      await enterCompetitionShow({ user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId } }, res);
      expect(res.statusCode).toBe(201);
      entrants.push(entrant);
    }
    return entrants;
  }

  it('one entrant in a 10,000 Club Championship: the winner is paid 5,000 and 5,000 goes back to the club', async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id, { kind: 'championship' });
    expect(show.prizeEscrow).toBe(10_000);
    expect(await treasuryOf(club.id)).toBe(90_000);
    const [entrant] = await enterAll(show.id, 1);
    const escrowAccountBefore = await escrowAccountBalance();
    const presidentMoneyBefore = await moneyOf(president.id);

    await closeAndRun(show.id);

    expect(await moneyOf(entrant.owner.id)).toBe(5_000);
    const after = await prisma.show.findUnique({ where: { id: show.id } });
    expect(after.status).toBe('completed');
    expect(after.prizeEscrow).toBe(0);
    expect(await treasuryOf(club.id)).toBe(95_000);
    expect(await escrowAccountBalance()).toBe(escrowAccountBefore - 10_000);
    expect(await moneyOf(president.id)).toBe(presidentMoneyBefore);

    // A re-run moves nothing more.
    await executeClosedShows({ body: { showIds: [show.id] } }, null);
    expect(await treasuryOf(club.id)).toBe(95_000);
    expect(await moneyOf(entrant.owner.id)).toBe(5_000);
  });

  it('two entrants in a 10,000 Club Championship: 5,000 and 3,000 are paid and 2,000 goes back to the club', async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id, { kind: 'championship' });
    const entrants = await enterAll(show.id, 2);
    const escrowAccountBefore = await escrowAccountBalance();

    await closeAndRun(show.id);

    const winnings = (await Promise.all(entrants.map(e => moneyOf(e.owner.id)))).sort((a, b) => b - a);
    expect(winnings).toEqual([5_000, 3_000]);
    const after = await prisma.show.findUnique({ where: { id: show.id } });
    expect(after.prizeEscrow).toBe(0);
    expect(await treasuryOf(club.id)).toBe(92_000);
    expect(await escrowAccountBalance()).toBe(escrowAccountBefore - 10_000);
  });

  it('a player-hosted short field still refunds its host, not any club', async () => {
    const prize = 1_000;
    const host = await makeUser(prize);
    const openDate = new Date();
    const closeDate = new Date(openDate.getTime() + 7 * msPerDay);
    const show = await prisma.$transaction(async tx => {
      await tx.user.update({ where: { id: host.id }, data: { money: { decrement: prize } } });
      await creditSystemAccount(tx, 'showEscrow', prize, {
        category: 'showCreatePrizeEscrow',
        description: `Prize escrow for ${prefix} player-hosted short field`,
        linkedUserId: host.id,
      });
      return tx.show.create({
        data: {
          name: `${prefix}-hosted-${uid()}`,
          discipline: 'Dressage',
          entryFee: 0,
          levelMin: 1,
          levelMax: 1,
          prize,
          runDate: closeDate,
          status: 'open',
          openDate,
          closeDate,
          createdByUserId: host.id,
          prizeEscrow: prize,
          feeEscrow: 0,
        },
      });
    });
    showIds.push(show.id);
    const [entrant] = await enterAll(show.id, 1);

    await closeAndRun(show.id);

    expect(await moneyOf(entrant.owner.id)).toBe(500);
    expect(await moneyOf(host.id)).toBe(500);
    expect((await prisma.show.findUnique({ where: { id: show.id } })).prizeEscrow).toBe(0);
  });

  it("the owner's Run Show on a quarantined short-field club show returns the unpaid part to the club and the coin count balances", async () => {
    const { club, president } = await makeClub();
    const show = await create(club.id, president.id, { kind: 'championship' });
    const [entrant] = await enterAll(show.id, 1);
    await prisma.show.update({
      where: { id: show.id },
      data: {
        closeDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
        status: 'quarantined',
        executionAttempts: 3,
        stagedOrdering: [
          {
            horseId: entrant.horse.id,
            userId: entrant.owner.id,
            horseName: entrant.horse.name,
            score: 77,
            placement: 1,
            riderId: null,
          },
        ],
      },
    });
    const actor = { id: president.id, role: 'owner' };

    const tested = await testRunQuarantinedShow(show.id, { actor });
    expect(tested).toMatchObject({ passed: true, unpaidPrizeShareToHost: 5_000, prizeToPlacings: 5_000 });
    // A test run keeps nothing.
    expect(await treasuryOf(club.id)).toBe(90_000);

    const run = await runQuarantinedShow(show.id, { actor });
    expect(run).toMatchObject({ status: 'completed' });
    expect(await moneyOf(entrant.owner.id)).toBe(5_000);
    expect(await treasuryOf(club.id)).toBe(95_000);
    expect((await prisma.show.findUnique({ where: { id: show.id } })).prizeEscrow).toBe(0);
  }, 90_000);
});

describe('a club show name and description have a length limit (Equoria-g8g7t)', () => {
  const marker = 'Zq9RefusedText';

  /** The president's request to the real route; a show it makes is recorded for cleanup. */
  async function askForShow({ club, president }, texts) {
    const token = generateTestToken({ id: president.id, email: president.email, role: 'user' });
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/club')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ clubId: club.id, name: `${prefix}-${uid()}`, discipline: 'Dressage', ...texts });
    const made = await prisma.show.findMany({ where: { createdByClubId: club.id }, select: { id: true } });
    showIds.push(...made.map(show => show.id));
    return { res, made };
  }

  it('takes a name of 100 and a description of 500 characters', async () => {
    const name = `${prefix}-${uid()}`.padEnd(100, 'n');
    const description = 'd'.repeat(500);

    const { res, made } = await askForShow(await makeClub(), { name, description });

    expect(res.status).toBe(201);
    expect(await prisma.show.findUnique({ where: { id: made[0].id } })).toMatchObject({ name, description });
  });

  it.each([
    ['a name one character over', { name: marker.padEnd(101, 'n') }],
    ['a name that is a number', { name: 7 }],
    ['a name that is a list', { name: [marker] }],
    ['a name that is an object', { name: { text: marker } }],
    ['a name with a zero character', { name: `${marker}\u0000` }],
    ['a name with half an emoji', { name: `${marker}\ud83d` }],
    ['a description one character over', { description: marker.padEnd(501, 'd') }],
    ['a description that is a number', { description: 7 }],
    ['a description that is a list', { description: [marker] }],
    ['a description that is an object', { description: { text: marker } }],
    ['a description with a zero character', { description: `${marker}\u0000` }],
    ['a description with half an emoji', { description: `${marker}\ud83d` }],
  ])('refuses %s: the treasury keeps its coins and no show is made', async (_what, wrong) => {
    const members = await makeClub();
    const escrowBefore = await escrowAccountBalance();

    const { res, made } = await askForShow(members, wrong);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalidClubShow');
    expect(res.text).not.toContain(marker);
    expect(made).toEqual([]);
    expect(await treasuryOf(members.club.id)).toBe(100_000);
    expect(await escrowAccountBalance()).toBe(escrowBefore);
  });
});
// title probe
