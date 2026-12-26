/**
 * vanishedShareRegularAndClubShows.integration.test.mjs (Equoria-0mnse, Equoria-74dda)
 *
 * A placed horse that is deleted after the run but before the recovery pays it has its share
 * paid to the player who entered it, as a Parade does (owner ruling Q-DESK-950 A,
 * Equoria-0mnse): in one transaction with the escrow change, once, with Show.prizeEscrow and
 * Show.feeEscrow ending at 0 and no coin created. The owner XP for the place goes with it, once,
 * as in a Parade (20/15/10; owner ruling Q-DESK-972 A, Equoria-74dda).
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
import prisma from '../../../../packages/database/prismaClient.mjs';
import { payVanishedShareInTx, repairVanishedShareOwnerXp } from '../shows/vanishedShare.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  intMax,
  cleanUpShows,
  moneyOf,
  escrowAccountBalance,
  buildRegularShow,
  poison,
  run,
  stageFailedRun,
  payOnlyTheWinner,
  payoutsTo,
  ownerXp,
  once,
  resetTries,
  userRowLock,
  readShow,
  showTypes,
} from './helpers/vanishedShareFixtures.mjs';

const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanUpShows();
}, 60000);

/** The state Equoria-0mnse left: the coins and their ledger row are there, the owner XP is not. */
async function forgetOwnerXp(userId) {
  await prisma.xpEvent.deleteMany({ where: { userId } });
  await prisma.user.update({ where: { id: userId }, data: { xp: 0, level: 1 } });
}

/** The vanished entrant was paid its share and the owner XP for its place, each once. */
async function expectPaidOnce(show, entrant, share, moneyBefore) {
  expect(await moneyOf(entrant.owner.id)).toBe(moneyBefore + share);
  const rows = await payoutsTo(show.showId, entrant.owner.id);
  expect(rows).toHaveLength(1);
  expect(Math.abs(Number(rows[0]))).toBe(share);
  // Q-DESK-972 A: 20 for first, 15 for second.
  const owed = once(share === show.prize * 0.5 ? 20 : 15);
  expect(await ownerXp(entrant.owner.id)).toEqual(owed);
  // The nightly XP repair has nothing left to give.
  expect(await repairVanishedShareOwnerXp({ showIds: [show.showId] })).toBe(0);
  expect(await ownerXp(entrant.owner.id)).toEqual(owed);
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

/** Who put up the prize: what the club's treasury or the host's wallet holds. */
const payerHolds = async show =>
  show.club
    ? (await prisma.club.findUnique({ where: { id: show.club.id } })).treasuryBalance
    : moneyOf(show.others[0].id);

const setMoney = (userId, money) => prisma.user.update({ where: { id: userId }, data: { money } });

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
      // Diagnose lists the vanished placing among what settling would pay.
      const { report } = await diagnoseQuarantinedShow(show.showId);
      expect(report).toContain(
        `- Placement 2: horse ${second.horse.id} (gone), owner account ${second.owner.id}, prize ${share}`,
      );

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
      const recover = () => run(show.showId);
      // Both queue on second's row, so both have planned to pay second place.
      await raceBehindLock(barrierClient, userRowLock(second.owner.id), [recover, recover]);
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
        const payerBefore = await payerHolds(show);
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
        expect(await payerHolds(show)).toBe(payerBefore + show.prize * 0.2 + feeEscrow);
      },
      180_000,
    );

    it.each([
      ['the winner deleted', true],
      ['the winner still entered', false],
    ])(
      'a recovery holding a show it read before another run paid second place (%s) returns only the unpaid share',
      async (_winner, deleteWinner) => {
        // A due open show: the late run reads both shows, then settles this one first.
        const earlier = await buildRegularShow(0);
        const show = await build(2);
        const [first, second] = await stageFailedRun(show);
        if (deleteWinner) {
          await prisma.horse.delete({ where: { id: first.horse.id } });
        } else {
          await poison(first.horse.id, 0);
        }
        await poison(second.horse.id, 0);
        await prisma.show.update({
          where: { id: show.showId },
          data: { executedAt: new Date(Date.now() - 3_600_000) },
        });
        const everyone = { ...show, others: [...show.others, ...earlier.others] };
        const coinsBefore = await coinsInPlay(everyone);
        const firstMoney = await moneyOf(first.owner.id);
        const payerBefore = await payerHolds(show);
        const { feeEscrow } = await readShow(show.showId);

        const held = await holdLock(
          barrierClient,
          tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${earlier.showId} FOR UPDATE`,
        );
        let lateRun;
        try {
          lateRun = Promise.allSettled([
            executeClosedShows({ body: { showIds: [earlier.showId, show.showId] } }, null),
          ]);
          await held.waitForQueued(1);
          // The other run: the winner's full wallet fails the winner, so only second is paid.
          await setMoney(first.owner.id, intMax);
          await run(show.showId);
          await setMoney(first.owner.id, firstMoney);
          expect((await readShow(show.showId)).prizeEscrow).toBe(show.prize * 0.7);
        } finally {
          await held.release();
        }
        expect((await lateRun)[0].status).toBe('fulfilled');

        await expectNothingStranded(everyone, coinsBefore);
        expect(await moneyOf(first.owner.id)).toBe(firstMoney + show.prize * 0.5);
        expect(await payoutsTo(show.showId, first.owner.id)).toHaveLength(1);
        expect(await payoutsTo(show.showId, second.owner.id)).toHaveLength(1);
        expect(await payerHolds(show)).toBe(payerBefore + show.prize * 0.2 + feeEscrow);
      },
      180_000,
    );

    it.each([
      ['the only entrant deleted', 1, [0.5]],
      ['both entrants deleted', 2, [0.5, 0.3]],
    ])(
      'a short field with %s: each entrant is paid its share and only the unpaid share goes back',
      async (_who, entrantCount, shares) => {
        const show = await build(entrantCount);
        const placed = await stageFailedRun(show);
        const coinsBefore = await coinsInPlay(show);
        const moneyBefore = await Promise.all(placed.map(e => moneyOf(e.owner.id)));
        const payerBefore = await payerHolds(show);
        const { feeEscrow } = await readShow(show.showId);

        for (const e of placed) {
          await prisma.horse.delete({ where: { id: e.horse.id } });
        }
        await run(show.showId);
        await run(show.showId);

        await expectNothingStranded(show, coinsBefore);
        for (const [i, entrant] of placed.entries()) {
          await expectPaidOnce(show, entrant, show.prize * shares[i], moneyBefore[i]);
        }
        const unpaid = 1 - shares.reduce((sum, share) => sum + share, 0);
        expect(await payerHolds(show)).toBe(payerBefore + Math.round(show.prize * unpaid) + feeEscrow);
      },
      180_000,
    );

    it('a short field whose paid winner is deleted afterwards pays neither the winner nor the unpaid share again', async () => {
      const show = await build(2);
      const [first, second] = await stageFailedRun(show);
      await poison(first.horse.id, 0);
      await run(show.showId); // pays the winner and returns the unpaid share
      const coinsBefore = await coinsInPlay(show);
      const firstMoney = await moneyOf(first.owner.id);
      const secondMoney = await moneyOf(second.owner.id);
      const payerBefore = await payerHolds(show);
      expect((await readShow(show.showId)).prizeEscrow).toBe(show.prize * 0.3);

      await prisma.horse.delete({ where: { id: first.horse.id } });
      await poison(second.horse.id, 0);
      await run(show.showId);

      await expectNothingStranded(show, coinsBefore);
      expect(await moneyOf(first.owner.id)).toBe(firstMoney);
      expect(await payoutsTo(show.showId, first.owner.id)).toHaveLength(1);
      expect(await moneyOf(second.owner.id)).toBe(secondMoney + show.prize * 0.3);
      expect(await payerHolds(show)).toBe(payerBefore);
    }, 180_000);

    it('an escrow that cannot cover a vanished share pays nothing for it and the show still finishes', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show);
      await prisma.horse.delete({ where: { id: second.horse.id } });
      await poison(third.horse.id, 0);
      // Too little for second (30%), enough for third (20%), which is paid first.
      const short = show.prize * 0.25;
      const { prizeEscrow: held } = await readShow(show.showId);
      await prisma.show.update({ where: { id: show.showId }, data: { prizeEscrow: short } });
      const secondMoney = await moneyOf(second.owner.id);
      const thirdMoney = await moneyOf(third.owner.id);

      try {
        await run(show.showId);

        const settled = await readShow(show.showId);
        expect(settled.stagedOrdering).toBeNull();
        expect(settled.prizeEscrow).toBe(show.prize * 0.05);
        expect(await moneyOf(third.owner.id)).toBe(thirdMoney + show.prize * 0.2);
        expect(await moneyOf(second.owner.id)).toBe(secondMoney);
        expect(await payoutsTo(show.showId, second.owner.id)).toHaveLength(0);
      } finally {
        // The coins this test took out of the show's column, so the cleanup releases them.
        await prisma.show.update({
          where: { id: show.showId },
          data: { prizeEscrow: { increment: held - short } },
        });
      }
    }, 180_000);

    it('two recoveries that both planned a vanished placing before either paid it give its coins and XP once', async () => {
      const show = await build();
      const { second } = await payOnlyTheWinner(show);
      const secondMoney = await moneyOf(second.owner.id);
      await prisma.horse.delete({ where: { id: second.horse.id } });
      await prisma.show.update({
        where: { id: show.showId },
        data: { executionAttempts: 0, executedAt: new Date(Date.now() - 3_600_000) },
      });

      const recover = () =>
        executeClosedShows({ body: { showIds: [show.showId] } }, null).then(
          () => 'finished',
          () => 'third unpaid',
        );
      // Both queue on the entrant's row, so both have planned to pay second place.
      expect(await raceBehindLock(barrierClient, userRowLock(second.owner.id), [recover, recover])).toEqual([
        'third unpaid',
        'third unpaid',
      ]);

      await expectPaidOnce(show, second, show.prize * 0.3, secondMoney);
    }, 180_000);

    it('two recoveries at once pay a vanished third place once although the escrow could pay it twice (Equoria-w2fll)', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show);
      const coinsBefore = await coinsInPlay(show);
      const thirdMoney = await moneyOf(third.owner.id);
      await prisma.horse.delete({ where: { id: third.horse.id } });
      await resetTries(show.showId);

      // Second place still fails, so its 30% stays in the escrow: only the ledger row of the first
      // payment keeps the other recovery from taking third's 20% out of it again.
      const recover = () => run(show.showId);
      await raceBehindLock(barrierClient, userRowLock(third.owner.id), [recover, recover]);

      const share = show.prize * 0.2;
      expect((await readShow(show.showId)).prizeEscrow).toBe(show.prize * 0.3);
      expect(await moneyOf(third.owner.id)).toBe(thirdMoney + share);
      expect((await payoutsTo(show.showId, third.owner.id)).map(Math.abs)).toEqual([share]);
      expect(await ownerXp(third.owner.id)).toEqual(once(10));
      expect(await coinsInPlay(show)).toBe(coinsBefore);

      await poison(second.horse.id, 0);
      await resetTries(show.showId);
      await run(show.showId);
      await expectNothingStranded(show, coinsBefore);
      expect(await moneyOf(third.owner.id)).toBe(thirdMoney + share);
      expect(await ownerXp(third.owner.id)).toEqual(once(10));
    }, 180_000);

    it('coins paid without the XP (Equoria-0mnse): the repair gives the XP once, also when two repairs overlap, and no coin', async () => {
      const show = await build();
      const { first, second, third } = await payOnlyTheWinner(show);
      const secondMoney = await moneyOf(second.owner.id);
      await prisma.horse.delete({ where: { id: second.horse.id } });
      await poison(third.horse.id, 0);
      await run(show.showId); // finishes the show, so no recovery ever revisits it
      await forgetOwnerXp(second.owner.id);

      const repair = () => repairVanishedShareOwnerXp({ showIds: [show.showId] });
      const granted = await raceBehindLock(barrierClient, userRowLock(second.owner.id), [repair, repair]);

      expect(granted.sort()).toEqual([0, 1]);
      await expectPaidOnce(show, second, show.prize * 0.3, secondMoney);
      // The placings whose horse was there got theirs from the ordinary payout, and nothing more.
      expect(await ownerXp(first.owner.id)).toEqual(once(20));
      expect(await ownerXp(third.owner.id)).toEqual(once(10));
    }, 180_000);

    it('a payout whose XP cannot be written pays no coin either; the next recovery gives both once', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show);
      const coinsBefore = await coinsInPlay(show);
      const secondMoney = await moneyOf(second.owner.id);
      await prisma.horse.delete({ where: { id: second.horse.id } });
      await poison(third.horse.id, 0);
      await resetTries(show.showId);
      // The XP is the last write of the payout: at the Int maximum it overflows inside Postgres.
      await prisma.user.update({ where: { id: second.owner.id }, data: { xp: intMax } });
      await run(show.showId);
      expect(await moneyOf(second.owner.id)).toBe(secondMoney);
      expect(await payoutsTo(show.showId, second.owner.id)).toHaveLength(0);
      expect((await readShow(show.showId)).prizeEscrow).toBe(show.prize * 0.3);

      await prisma.user.update({ where: { id: second.owner.id }, data: { xp: 0 } });
      await run(show.showId);
      await expectNothingStranded(show, coinsBefore);
      await expectPaidOnce(show, second, show.prize * 0.3, secondMoney);
    }, 180_000);

    it('a winner paid with its horse there, whose horse is deleted afterwards, gets no second XP', async () => {
      const show = await build();
      const { first, third } = await payOnlyTheWinner(show);
      await prisma.horse.delete({ where: { id: first.horse.id } });
      await resetTries(show.showId);
      await run(show.showId);
      await poison(third.horse.id, 0);
      await run(show.showId);
      expect(await repairVanishedShareOwnerXp({ showIds: [show.showId] })).toBe(0);
      expect(await ownerXp(first.owner.id)).toEqual(once(20));
    }, 180_000);

    it.each([
      ['deleted before its payout', false],
      ['settled for no coins, then deleted', true],
    ])(
      'an escrow that cannot cover the prize, second place %s: the XP for the place is given once',
      async (_when, settledFirst) => {
        const show = await build();
        const { second, third } = await payOnlyTheWinner(show);
        // Third fails every run (its XP overflows; with no coins to add, its winnings no longer do),
        // so the show keeps its staged ordering and each run plans second place again.
        await prisma.user.update({ where: { id: third.owner.id }, data: { xp: intMax } });
        const { prizeEscrow: held } = await readShow(show.showId);
        await prisma.show.update({ where: { id: show.showId }, data: { prizeEscrow: 0 } });
        const secondMoney = await moneyOf(second.owner.id);
        try {
          if (settledFirst) {
            await poison(second.horse.id, 0);
            await run(show.showId);
            expect(await ownerXp(second.owner.id)).toEqual(once(15));
          }
          await prisma.horse.delete({ where: { id: second.horse.id } });
          await resetTries(show.showId);
          await run(show.showId);
          await run(show.showId);
          expect((await readShow(show.showId)).stagedOrdering).not.toBeNull();

          expect(await ownerXp(second.owner.id)).toEqual(once(15));
          expect(await moneyOf(second.owner.id)).toBe(secondMoney);
        } finally {
          // The coins this test took out of the show's column, so the cleanup releases them.
          await prisma.show.update({ where: { id: show.showId }, data: { prizeEscrow: { increment: held } } });
        }
      },
      180_000,
    );
  },
);

/** A finished show whose vanished second place has its coins and ledger row but not the owner XP. */
async function finishedWithoutOwnerXp() {
  const show = await buildRegularShow();
  const { first, second, third } = await payOnlyTheWinner(show);
  const { stagedOrdering } = await readShow(show.showId);
  await prisma.horse.delete({ where: { id: second.horse.id } });
  await poison(third.horse.id, 0);
  await run(show.showId);
  await forgetOwnerXp(second.owner.id);
  const stagedOf = entrant => stagedOrdering.find(s => s.horseId === entrant.horse.id);
  return { show, first, second, stagedOf };
}

describe('the nightly owner XP repair (Equoria-zj74v)', () => {
  it('a row that fails, with the lower ledger id, does not stop a later one; the error names it, and only it is tried again', async () => {
    const failing = await finishedWithoutOwnerXp();
    const later = await finishedWithoutOwnerXp();
    await prisma.user.update({ where: { id: failing.second.owner.id }, data: { xp: intMax } });

    // As the nightly job calls it: no show named, every ledger row.
    const error = await repairVanishedShareOwnerXp().then(
      () => null,
      thrown => thrown,
    );
    expect(await ownerXp(later.second.owner.id)).toEqual(once(15));
    expect(await ownerXp(failing.second.owner.id)).toEqual({ xp: intMax, events: [] });
    expect(error?.message).toContain(`show ${failing.show.showId} placing 2`);
    expect(error.message).not.toContain(`show ${later.show.showId} placing`);

    await prisma.user.update({ where: { id: failing.second.owner.id }, data: { xp: 0 } });
    await repairVanishedShareOwnerXp();
    await repairVanishedShareOwnerXp();
    expect(await ownerXp(failing.second.owner.id)).toEqual(once(15));
    expect(await ownerXp(later.second.owner.id)).toEqual(once(15));
    // The once-only key: this text must never change.
    const { reason } = await prisma.xpEvent.findFirst({ where: { userId: later.second.owner.id } });
    expect(reason).toBe(`Show ${later.show.showId} placing 2: owner XP for a placed horse that was gone before payout`);
  }, 240_000);

  it('a group that cannot be read stops the repair, and the error still names who failed before it (Equoria-gs41g)', async () => {
    const shows = [await finishedWithoutOwnerXp(), await finishedWithoutOwnerXp(), await finishedWithoutOwnerXp()];
    const [failing, second, third] = shows;
    await prisma.user.update({ where: { id: failing.second.owner.id }, data: { xp: intMax } });
    const showIds = shows.map(s => s.show.showId);
    let reads = 0;
    const beforeRead = async () => {
      reads += 1;
      if (reads === 2) {
        await prisma.$queryRaw`SELECT 1 / 0`;
      }
    };

    const error = await repairVanishedShareOwnerXp({ showIds, readSize: 1, beforeRead }).then(
      () => null,
      thrown => thrown,
    );
    expect(error?.message).toContain(`show ${failing.show.showId} placing 2`);
    expect(error.message).toContain('division by zero');
    expect(error.errors).toHaveLength(2);
    expect(reads).toBe(2);
    for (const { second: unread } of [second, third]) {
      expect(await ownerXp(unread.owner.id)).toEqual({ xp: 0, events: [] });
    }

    await prisma.user.update({ where: { id: failing.second.owner.id }, data: { xp: 0 } });
    expect(await repairVanishedShareOwnerXp({ showIds, readSize: 1 })).toBe(3);
    expect(await repairVanishedShareOwnerXp({ showIds, readSize: 1 })).toBe(0);
    for (const { second: repaired } of shows) {
      expect(await ownerXp(repaired.owner.id)).toEqual(once(15));
    }
  }, 240_000);

  it('a placing that already has its XP event is left alone: no transaction waits for its player', async () => {
    const { show, second } = await finishedWithoutOwnerXp();
    const repair = () => repairVanishedShareOwnerXp({ showIds: [show.showId] });
    expect(await repair()).toBe(1);

    const held = await holdLock(barrierClient, userRowLock(second.owner.id));
    let again;
    let firstToHappen;
    try {
      again = repair().catch(error => error);
      firstToHappen = await Promise.race([
        again,
        held.waitForQueued(1, 10_000).then(
          () => 'queued on the player',
          () => 'neither',
        ),
      ]);
    } finally {
      await held.release();
    }
    await again;
    expect(firstToHappen).toBe(0);
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
  }, 180_000);

  it('a payout that finds the placing already paid gives only the missing XP, once, and none to a place paid with its horse there', async () => {
    const { show, first, second, stagedOf } = await finishedWithoutOwnerXp();
    const row = await readShow(show.showId);
    const pay = (entrant, prize) => prisma.$transaction(tx => payVanishedShareInTx(tx, row, stagedOf(entrant), prize));
    const money = { first: await moneyOf(first.owner.id), second: await moneyOf(second.owner.id) };

    expect(await pay(second, show.prize * 0.3)).toBe(0);
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
    expect(await pay(second, show.prize * 0.3)).toBe(0);
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
    expect(await moneyOf(second.owner.id)).toBe(money.second);

    expect(await pay(first, show.prize * 0.5)).toBe(0);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    expect(await moneyOf(first.owner.id)).toBe(money.first);
  }, 180_000);
});
