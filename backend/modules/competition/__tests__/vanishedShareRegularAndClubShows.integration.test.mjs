/**
 * vanishedShareRegularAndClubShows.integration.test.mjs (Equoria-0mnse)
 *
 * A placed horse that is deleted after the run but before the recovery pays it has its share
 * paid to the player who entered it, as a Parade does (owner ruling Q-DESK-950 A,
 * Equoria-0mnse): in one transaction with the escrow change, once, with Show.prizeEscrow and
 * Show.feeEscrow ending at 0 and no coin created. No owner XP goes with it (Parades only).
 *
 * Same real failure as paradeVanishedShare: a horse's lifetime winnings sit at the Int maximum,
 * so its settlement overflows inside Postgres and rolls back. Real DB, the real executor, the
 * real quarantine tools; suite-owned rows.
 *
 * Game-wide suite lock exclusive: the file asserts the game-wide show escrow account balance.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { repairVanishedShareOwnerXp } from '../shows/vanishedShare.mjs';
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

async function makeEntrants(count) {
  const entrants = [];
  for (let i = 0; i < count; i += 1) {
    entrants.push(await makeEntrant());
  }
  return entrants;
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
async function buildRegularShow(entrantCount = 3) {
  const host = await makeUser();
  const res = fakeRes();
  await createShow(
    { user: { id: host.id }, body: { name: `${prefix}-reg-${uid()}`, discipline: 'Dressage', level: 1, entryFee } },
    res,
  );
  expect(res.statusCode).toBe(201);
  const show = res.body.data.show;
  showIds.push(show.id);
  const entrants = await makeEntrants(entrantCount);
  await prisma.show.update({ where: { id: show.id }, data: { openDate: new Date(Date.now() - 60_000) } });
  await enterAll(show.id, entrants);
  return { showId: show.id, entrants, others: [host], prize: show.prize, club: null };
}

/** A club show (1,000 from the treasury, held in escrow) with three paid entrants. */
async function buildClubShow(entrantCount = 3) {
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
  const entrants = await makeEntrants(entrantCount);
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

/** The first run fails for everyone, so nothing is paid; returns the entrants in placing order. */
async function stageFailedRun({ showId, entrants }) {
  for (const e of entrants) {
    await poison(e.horse.id, intMax);
  }
  await run(showId);
  const staged = (await prisma.show.findUnique({ where: { id: showId }, select: { stagedOrdering: true } }))
    .stagedOrdering;
  const byHorse = new Map(entrants.map(e => [e.horse.id, e]));
  return [...(staged.ordering ?? staged)].sort((a, b) => a.placement - b.placement).map(s => byHorse.get(s.horseId));
}

/** First run fails for everyone; healing only the winner and re-running pays the winner alone. */
async function payOnlyTheWinner(show) {
  const [first, second, third] = await stageFailedRun(show);
  await poison(first.horse.id, 0);
  await run(show.showId);
  expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(1);
  return { first, second, third };
}

/** The payout ledger rows one entrant has for one show. */
const payoutsTo = async (showId, userId) =>
  (
    await prisma.userTransaction.findMany({
      where: { userId, category: 'showPayoutPrize', metadata: { path: ['showId'], equals: showId } },
      select: { amount: true },
    })
  ).map(row => row.amount);

const ownerXpEvents = userId => prisma.xpEvent.count({ where: { userId } });

/** The vanished entrant was paid its share once, by one ledger row, with no owner XP. */
async function expectPaidOnce(show, entrant, share, moneyBefore) {
  expect(await moneyOf(entrant.owner.id)).toBe(moneyBefore + share);
  const rows = await payoutsTo(show.showId, entrant.owner.id);
  expect(rows).toHaveLength(1);
  expect(Math.abs(Number(rows[0]))).toBe(share);
  expect(await ownerXpEvents(entrant.owner.id)).toBe(0);
  // The nightly XP repair is a Parade's only.
  expect(await repairVanishedShareOwnerXp({ showIds: [show.showId] })).toBe(0);
  expect(await ownerXpEvents(entrant.owner.id)).toBe(0);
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
      const secondMoney = await moneyOf(second.owner.id);
      const share = show.prize * 0.3;

      await prisma.horse.delete({ where: { id: second.horse.id } }); // second's entry goes with it
      await poison(third.horse.id, 0);
      await run(show.showId);

      await expectNothingStranded(show, coinsBefore);
      // A further run has nothing to do.
      await run(show.showId);
      await expectNothingStranded(show, coinsBefore);
      await expectPaidOnce(show, second, share, secondMoney);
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
      const secondMoney = await moneyOf(second.owner.id);
      const share = show.prize * 0.3;

      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
      expect((await prisma.show.findUnique({ where: { id: show.showId } })).prizeEscrow).toBe(escrowBefore);
      expect(await coinsInPlay(show)).toBe(coinsBefore);

      expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
      await expectNothingStranded(show, coinsBefore);
      await expectPaidOnce(show, second, share, secondMoney);
    }, 180_000);

    it('a recovery that pays the vanished share but fails on another placing retries without paying it again; two at once pay it once', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show);
      const coinsBefore = await coinsInPlay(show);
      const secondMoney = await moneyOf(second.owner.id);
      const share = show.prize * 0.3;

      await prisma.horse.delete({ where: { id: second.horse.id } });
      // Third still fails, so the show keeps its staged ordering and is recovered again
      // (the tries are reset so that none of these runs meets a quarantined show).
      await prisma.show.update({ where: { id: show.showId }, data: { executionAttempts: 0 } });
      await Promise.all([run(show.showId), run(show.showId)]);
      await run(show.showId);
      await expectPaidOnce(show, second, share, secondMoney);
      expect(await coinsInPlay(show)).toBe(coinsBefore);

      await poison(third.horse.id, 0);
      await prisma.show.update({
        where: { id: show.showId },
        data: { status: 'completed', executionAttempts: 0 },
      });
      await run(show.showId);
      await expectNothingStranded(show, coinsBefore);
      await expectPaidOnce(show, second, share, secondMoney);
    }, 240_000);

    it.each([
      ['nightly recovery', 'nightly'],
      ["owner's Run Show", 'runShow'],
    ])(
      'two entrants and the winner deleted before anything was paid (%s): winner and second are paid and the unpaid share goes back to who put up the prize',
      async (_how, how) => {
        const show = await build(2);
        const [first, second] = await stageFailedRun(show);
        const coinsBefore = await coinsInPlay(show);
        const firstMoney = await moneyOf(first.owner.id);
        const payer = show.others[0].id;
        const payerHolds = async () =>
          show.club ? (await prisma.club.findUnique({ where: { id: show.club.id } })).treasuryBalance : moneyOf(payer);
        const payerBefore = await payerHolds();
        const feeEscrow = (await prisma.show.findUnique({ where: { id: show.showId } })).feeEscrow;

        await prisma.horse.delete({ where: { id: first.horse.id } });
        await poison(second.horse.id, 0);
        if (how === 'nightly') {
          await run(show.showId);
        } else {
          await prisma.show.update({
            where: { id: show.showId },
            data: { status: 'quarantined', executionAttempts: 3 },
          });
          const actor = { id: second.owner.id, role: 'owner' };
          expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
          expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
        }

        await expectNothingStranded(show, coinsBefore);
        await expectPaidOnce(show, first, show.prize * 0.5, firstMoney);
        // 20% of the prize was nobody's; the entry fees go to the same payer.
        expect(await payerHolds()).toBe(payerBefore + show.prize * 0.2 + feeEscrow);
      },
      180_000,
    );
  },
);
