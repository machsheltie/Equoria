/**
 * Club show entry fees go into the club's balance (Equoria-gxfn1, Q-DESK-820 A).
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
import prisma from '../../../../packages/database/prismaClient.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const prefix = 'TestFixture-gxfn1';
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const clubIds = [];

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
      lastName: 'Fees',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeClub(treasuryBalance = 100_000) {
  const president = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'club show entry fee test club',
      leaderId: president.id,
      treasuryBalance,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.create({ data: { clubId: club.id, userId: president.id, role: 'president' } });
  return { club, president };
}

const treasuryOf = async clubId =>
  (await prisma.club.findUnique({ where: { id: clubId }, select: { treasuryBalance: true } })).treasuryBalance;
const accountBalance = async name =>
  Number((await prisma.systemAccount.findUnique({ where: { name }, select: { balance: true } }))?.balance ?? 0);
const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

async function makeEntrant(money) {
  const owner = await makeUser(money);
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
      boldness: 60,
      strength: 60,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  return { owner, horse };
}

describe('club show entry fees settle into the club balance (Q-DESK-820 A)', () => {
  it('two entrants at 40 coins: 80 coins reach the club, nothing goes to burn, escrow empties', async () => {
    const { club, president } = await makeClub();
    const show = await createClubShow({
      clubId: club.id,
      userId: president.id,
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 40,
    });
    showIds.push(show.id);
    const treasuryAfterCreate = await treasuryOf(club.id);
    expect(treasuryAfterCreate).toBe(99_000);

    const entrants = [await makeEntrant(100), await makeEntrant(100)];
    for (const entrant of entrants) {
      const res = fakeRes();
      await enterCompetitionShow(
        { user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId: show.id } },
        res,
      );
      expect(res.statusCode).toBe(201);
      expect(await moneyOf(entrant.owner.id)).toBe(60);
    }
    const burnBefore = await accountBalance('burn');
    const escrowBefore = await accountBalance('showEscrow');

    await prisma.show.update({ where: { id: show.id }, data: { closeDate: new Date(Date.now() - 3_600_000) } });
    await executeClosedShows({ body: { showIds: [show.id] } }, null);

    const prizesPaid = (await Promise.all(entrants.map(async e => (await moneyOf(e.owner.id)) - 60))).reduce(
      (a, b) => a + b,
      0,
    );
    const after = await prisma.show.findUnique({ where: { id: show.id } });
    expect(after.status).toBe('completed');
    expect(after.feeEscrow).toBe(0);
    expect(after.prizeEscrow).toBe(0);
    // 99,000 + the prize share nobody won (1,000 - paid) + the 80 coins of fees.
    expect(await treasuryOf(club.id)).toBe(treasuryAfterCreate + (1_000 - prizesPaid) + 80);
    expect(await accountBalance('burn')).toBe(burnBefore);
    // The escrow account releases the 80 in fees and the unpaid prize share, plus the paid prizes.
    expect(await accountBalance('showEscrow')).toBe(escrowBefore - 80 - 1_000);
  }, 90_000);
});
