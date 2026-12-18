/**
 * vanishedShareRegularAndClubShows.integration.test.mjs (Equoria-0mnse)
 *
 * Equoria-3s28k made a Parade pay a placed horse that was deleted before payout recovery to its
 * entrant. Regular player-hosted shows and club shows still skip such a placing during
 * recovery. This file asks the question for them: when a placed horse is deleted after the run
 * but before the recovery pays it, does every coin of the prize pool end up somewhere, with
 * Show.prizeEscrow and Show.feeEscrow at 0 and the showEscrow account back where it started?
 *
 * Same real failure as paradeVanishedShare: a horse's lifetime winnings sit at the Int maximum,
 * so its settlement overflows inside Postgres and rolls back. Real DB, the real executor, the
 * real quarantine tools; suite-owned rows. The tests assert conservation and an empty escrow,
 * not a destination: where a vanished share should go is the owner's decision (Equoria-0mnse).
 *
 * Game-wide suite lock exclusive: the file asserts the game-wide show escrow account balance.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createShow } from '../shows/showController.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const prefix = 'TestFixture-0mnsev';
const uid = () => randomBytes(5).toString('hex');
const intMax = 2147483647;
const entryFee = 100; // three entrants; a regular show's prize is 10x the fee
const startMoney = 5000;

const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const clubIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xpEvent');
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

const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

async function escrowAccountBalance() {
  const row = await prisma.systemAccount.findUnique({ where: { name: 'showEscrow' }, select: { balance: true } });
  return Number(row?.balance ?? 0);
}

async function makeUser(money = startMoney) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Vanished',
      lastName: 'Share',
      money,
    },
  });
  userIds.push(user.id);
  return user;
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
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  return { owner, horse };
}

async function enterAll(showId, entrants) {
  for (const entrant of entrants) {
    const res = fakeRes();
    await enterCompetitionShow({ user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId } }, res);
    expect(res.statusCode).toBe(201);
  }
  await prisma.show.update({ where: { id: showId }, data: { closeDate: new Date(Date.now() - 3_600_000) } });
}

/** A regular player-hosted show (prize 10 x fee, held in escrow) with three paid entrants. */
async function buildRegularShow() {
  const host = await makeUser();
  const res = fakeRes();
  await createShow(
    { user: { id: host.id }, body: { name: `${prefix}-reg-${uid()}`, discipline: 'Dressage', level: 1, entryFee } },
    res,
  );
  expect(res.statusCode).toBe(201);
  const show = res.body.data.show;
  showIds.push(show.id);
  const entrants = [await makeEntrant(), await makeEntrant(), await makeEntrant()];
  await prisma.show.update({ where: { id: show.id }, data: { openDate: new Date(Date.now() - 60_000) } });
  await enterAll(show.id, entrants);
  return { showId: show.id, entrants, others: [host], prize: show.prize, club: null };
}

/** A club show (1,000 from the treasury, held in escrow) with three paid entrants. */
async function buildClubShow() {
  const president = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'vanished share club',
      leaderId: president.id,
      treasuryBalance: 10_000,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.create({ data: { clubId: club.id, userId: president.id, role: 'president' } });
  const show = await createClubShow({
    clubId: club.id,
    userId: president.id,
    name: `${prefix}-club-${uid()}`,
    discipline: 'Dressage',
    level: 1,
    entryFee,
  });
  showIds.push(show.id);
  const entrants = [await makeEntrant(), await makeEntrant(), await makeEntrant()];
  await prisma.show.update({ where: { id: show.id }, data: { openDate: new Date(Date.now() - 60_000) } });
  await enterAll(show.id, entrants);
  return { showId: show.id, entrants, others: [president], prize: show.prize, club };
}

const poison = (horseId, totalEarnings) => prisma.horse.update({ where: { id: horseId }, data: { totalEarnings } });

async function run(showId) {
  await prisma.show.updateMany({
    where: { id: showId, executedAt: { not: null } },
    data: { executedAt: new Date(Date.now() - 3_600_000) },
  });
  try {
    await executeClosedShows({ body: { showIds: [showId] } }, null);
  } catch {
    // a run that leaves a placing unpaid reports it; the next run finishes the show
  }
}

/** First run fails for everyone; healing only the winner and re-running pays the winner alone. */
async function payOnlyTheWinner({ showId, entrants }) {
  for (const e of entrants) {
    await poison(e.horse.id, intMax);
  }
  await run(showId);
  const staged = (await prisma.show.findUnique({ where: { id: showId }, select: { stagedOrdering: true } }))
    .stagedOrdering;
  const ordering = [...(staged.ordering ?? staged)].sort((a, b) => a.placement - b.placement);
  const byHorse = new Map(entrants.map(e => [e.horse.id, e]));
  const [first, second, third] = ordering.map(s => byHorse.get(s.horseId));
  await poison(first.horse.id, 0);
  await run(showId);
  expect(await prisma.competitionResult.count({ where: { showId } })).toBe(1);
  return { first, second, third };
}

/** Every coin in play: the wallets, the club's treasury, the game-wide show escrow account. */
async function coinsInPlay(show) {
  let total = await escrowAccountBalance();
  for (const user of [...show.entrants.map(e => e.owner), ...show.others]) {
    total += await moneyOf(user.id);
  }
  if (show.club) {
    total += (await prisma.club.findUnique({ where: { id: show.club.id }, select: { treasuryBalance: true } }))
      .treasuryBalance;
  }
  return total;
}

async function expectNothingStranded(show, coinsBefore) {
  const settled = await prisma.show.findUnique({ where: { id: show.showId } });
  expect({ prizeEscrow: settled.prizeEscrow, feeEscrow: settled.feeEscrow }).toEqual({ prizeEscrow: 0, feeEscrow: 0 });
  expect(await coinsInPlay(show)).toBe(coinsBefore);
}

const showTypes = [
  ['regular player-hosted show', buildRegularShow],
  ['club show', buildClubShow],
];

describe.each(showTypes)(
  '%s: a placed horse deleted before payout recovery strands no coin (Equoria-0mnse)',
  (_name, build) => {
    it('nightly recovery: second place deleted, escrows end at 0 and every coin is somewhere', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show);
      const coinsBefore = await coinsInPlay(show);

      await prisma.horse.delete({ where: { id: second.horse.id } }); // second's entry goes with it
      await poison(third.horse.id, 0);
      await run(show.showId);

      await expectNothingStranded(show, coinsBefore);
      // A further run has nothing to do.
      await run(show.showId);
      await expectNothingStranded(show, coinsBefore);
    }, 180_000);

    it("owner's Run Show on a quarantined show: second place deleted, the test run keeps nothing, the run strands nothing", async () => {
      const show = await build();
      const { first, second, third } = await payOnlyTheWinner(show);
      const coinsBefore = await coinsInPlay(show);
      const escrowBefore = (await prisma.show.findUnique({ where: { id: show.showId } })).prizeEscrow;

      await prisma.horse.delete({ where: { id: second.horse.id } });
      await poison(third.horse.id, 0);
      await prisma.show.update({ where: { id: show.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
      const actor = { id: first.owner.id, role: 'owner' };

      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
      expect((await prisma.show.findUnique({ where: { id: show.showId } })).prizeEscrow).toBe(escrowBefore);
      expect(await coinsInPlay(show)).toBe(coinsBefore);

      expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
      await expectNothingStranded(show, coinsBefore);
    }, 180_000);
  },
);
