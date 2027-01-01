/**
 * paradeVanishedShare.integration.test.mjs (Equoria-3s28k, Codex final-gate round qrkmj-r5)
 *
 * A Parade always pays out its whole pot (Q-DESK-525, Q-DESK-551). The defect: first place
 * was paid, second place's payout failed, and second's horse was deleted before the recovery
 * ran. The recovery treated that horse as settled, cleared the staged ordering, and its share
 * stayed in Show.prizeEscrow for good.
 *
 * The failure is real, not mocked: a horse's lifetime winnings are set to the top of the Int
 * range, so the `totalEarnings: { increment }` leg of its settlement overflows inside Postgres
 * and the whole settlement transaction rolls back (the technique of showSettlementRecovery).
 * Real DB, the real executor and quarantine tools, suite-owned rows.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { recordFailedPayout, repairVanishedShareOwnerXp } from '../shows/vanishedShare.mjs';
import { ownerPlacementXpReason } from '../services/competitionAwards.mjs';
import { testRunQuarantinedShow, runQuarantinedShow, latestToolUse } from '../shows/showQuarantineResolution.mjs';
import { createEventParade } from '../shows/eventParadeService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const prefix = 'TestFixture-3s28kv';
const uid = () => randomBytes(5).toString('hex');
const intMax = 2147483647;
const entryFee = 100; // three entrants: a 300-coin pot, paid 150 / 90 / 60

const userIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
const showIds = [];
const themeIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } }), 'seasonalTheme');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xpEvent');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

const xpOf = async userId => (await prisma.user.findUnique({ where: { id: userId }, select: { xp: true } })).xp;
const xpEventsOf = userId => prisma.xpEvent.count({ where: { userId, reason: { startsWith: 'Parade ' } } });

const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

async function makeEntrant() {
  const tag = uid();
  const owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Vanished',
      lastName: 'Share',
      money: 150,
    },
  });
  userIds.push(owner.id);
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
  await giveEligibleGroom(prisma, { horseId: horse.id, userId: owner.id }, groomIds);
  return { owner, horse };
}

/** A game-run Parade with three paid entrants, closed and ready for the executor. */
async function buildParade() {
  const theme = await prisma.seasonalTheme.create({
    data: {
      monthKey: `${2060 + themeIds.length}-06`,
      name: `${prefix} theme`,
      status: 'published',
      publishedAt: new Date(),
    },
  });
  themeIds.push(theme.id);
  const now = new Date(`${theme.monthKey}-15T16:00:00Z`);
  const created = await createEventParade(
    { name: `${prefix}-event-${uid()}`, discipline: 'Dressage', entryFee },
    { now },
  );
  showIds.push(created.id);
  await prisma.show.update({ where: { id: created.id }, data: { openDate: new Date(Date.now() - 60_000) } });
  const entrants = [await makeEntrant(), await makeEntrant(), await makeEntrant()];
  for (const entrant of entrants) {
    const res = {
      statusCode: 200,
      status(code) {
        res.statusCode = code;
        return res;
      },
      json: () => res,
    };
    await enterCompetitionShow(
      { user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId: created.id } },
      res,
    );
    expect(res.statusCode).toBe(201);
  }
  await prisma.show.update({ where: { id: created.id }, data: { closeDate: new Date(Date.now() - 3_600_000) } });
  return { showId: created.id, entrants };
}

const poison = (horseId, totalEarnings) => prisma.horse.update({ where: { id: horseId }, data: { totalEarnings } });

async function run(showId) {
  // The grace period after a half-settled run must have passed.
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
  expect(await moneyOf(first.owner.id)).toBe(150 - entryFee + 150);
  expect(await prisma.competitionResult.count({ where: { showId } })).toBe(1);
  return { first, second, third };
}

describe('a Parade placing whose horse vanished before recovery is still paid out (Q-DESK-525, Q-DESK-551)', () => {
  it('pays second place its 90 coins to its owner and leaves nothing in the escrow', async () => {
    const parade = await buildParade();
    const { first, second, third } = await payOnlyTheWinner(parade);
    const firstWallet = await moneyOf(first.owner.id);
    const secondWallet = await moneyOf(second.owner.id);

    await prisma.horse.delete({ where: { id: second.horse.id } }); // second's entry goes with it
    await poison(third.horse.id, 0);
    await run(parade.showId);

    const settled = await prisma.show.findUnique({ where: { id: parade.showId } });
    expect(settled.prizeEscrow).toBe(0);
    expect(settled.feeEscrow).toBe(0);
    expect(await moneyOf(second.owner.id)).toBe(secondWallet + 90);
    expect(await moneyOf(third.owner.id)).toBe(150 - entryFee + 60);
    expect(await moneyOf(first.owner.id)).toBe(firstWallet); // not paid twice
    const rows =
      await prisma.$queryRaw`SELECT ("stagedOrdering" IS NOT NULL) AS "isSet" FROM "shows" WHERE "id" = ${parade.showId}`;
    expect(rows[0].isSet).toBe(false);

    // A further run has nothing to do.
    await run(parade.showId);
    expect(await moneyOf(second.owner.id)).toBe(secondWallet + 90);
  }, 180_000);

  it('never pays a share twice when the paid winner and the unpaid second place both vanished', async () => {
    const parade = await buildParade();
    const { first, second, third } = await payOnlyTheWinner(parade);
    const firstWallet = await moneyOf(first.owner.id);
    const secondWallet = await moneyOf(second.owner.id);

    // The winner's result row goes with its horse; only the payout record shows it was paid.
    await prisma.horse.delete({ where: { id: first.horse.id } });
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await run(parade.showId);

    const settled = await prisma.show.findUnique({ where: { id: parade.showId } });
    expect(settled.prizeEscrow).toBe(0);
    expect(await moneyOf(first.owner.id)).toBe(firstWallet);
    expect(await moneyOf(second.owner.id)).toBe(secondWallet + 90);
    expect(await moneyOf(third.owner.id)).toBe(150 - entryFee + 60);
  }, 180_000);

  it('Run Show by the owner on a quarantined Parade pays a vanished placing too, and the test run keeps nothing', async () => {
    const parade = await buildParade();
    const { first, second, third } = await payOnlyTheWinner(parade);
    const secondWallet = await moneyOf(second.owner.id);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await prisma.show.update({ where: { id: parade.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: first.owner.id, role: 'owner' };

    expect(await testRunQuarantinedShow(parade.showId, { actor })).toMatchObject({ passed: true });
    expect(await moneyOf(second.owner.id)).toBe(secondWallet);
    expect((await prisma.show.findUnique({ where: { id: parade.showId } })).prizeEscrow).toBe(150);

    expect(await runQuarantinedShow(parade.showId, { actor })).toMatchObject({ status: 'completed' });
    expect((await prisma.show.findUnique({ where: { id: parade.showId } })).prizeEscrow).toBe(0);
    expect(await moneyOf(second.owner.id)).toBe(secondWallet + 90);
    expect(await moneyOf(third.owner.id)).toBe(150 - entryFee + 60);
  }, 180000);

  it('Test Run, the staff audit record and Run Show all count the vanished placing and its coins as paid (Codex r23)', async () => {
    const parade = await buildParade();
    const { first, second, third } = await payOnlyTheWinner(parade);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await prisma.show.update({ where: { id: parade.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: first.owner.id, role: 'owner' };

    // Second place (90) is the vanished one; third (60) is the ordinary unpaid placing.
    const tested = await testRunQuarantinedShow(parade.showId, { actor });
    expect(tested).toMatchObject({ passed: true, prizeToPlacings: 150 });
    expect(tested.placements.map(p => [p.placement, p.prize]).sort()).toEqual([
      [2, 90],
      [3, 60],
    ]);
    const testAudit = await latestToolUse(parade.showId);
    expect(testAudit.after).toMatchObject({ action: 'testRun', prizeToPlacings: 150 });

    const ran = await runQuarantinedShow(parade.showId, { actor });
    expect(ran).toMatchObject({ status: 'completed', settled: 2 });
    const runAudit = await latestToolUse(parade.showId);
    expect(runAudit.after.settledPlacements.map(p => [p.placement, p.prize]).sort()).toEqual([
      [2, 90],
      [3, 60],
    ]);
  }, 180000);

  it('counts a try for a vanished placing whose coins are due although its XP was given', async () => {
    const parade = await buildParade();
    const { second, third } = await payOnlyTheWinner(parade);
    // Both unpaid horses go, and each place has its XP already: only their coins are still due.
    for (const [placement, { owner, horse }] of [second, third].entries()) {
      await prisma.horse.delete({ where: { id: horse.id } });
      const reason = ownerPlacementXpReason(placement + 2, horse.name, 'Dressage', parade.showId);
      await prisma.xpEvent.create({ data: { userId: owner.id, amount: 10, reason } });
    }
    await prisma.show.update({ where: { id: parade.showId }, data: { executionAttempts: 0 } });
    const show = await prisma.show.findUnique({ where: { id: parade.showId } });

    expect(await recordFailedPayout(show)).toBe('counted');
    expect(await prisma.show.findUnique({ where: { id: parade.showId } })).toMatchObject({
      executionAttempts: 1,
      prizeEscrow: 150,
    });
  }, 180_000);

  it("gives a vanished placing's entrant its owner XP (15 for second), exactly once, on the nightly recovery", async () => {
    const parade = await buildParade();
    const { second, third } = await payOnlyTheWinner(parade);
    const secondXp = await xpOf(second.owner.id);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await run(parade.showId);

    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    expect(await xpEventsOf(second.owner.id)).toBe(1);
    await run(parade.showId);
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    expect(await xpEventsOf(second.owner.id)).toBe(1);
  }, 180_000);

  it("gives the owner XP once across the failed nightly run and the owner's Run Show", async () => {
    const parade = await buildParade();
    const { first, second, third } = await payOnlyTheWinner(parade);
    const secondXp = await xpOf(second.owner.id);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await prisma.show.update({ where: { id: parade.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: first.owner.id, role: 'owner' };

    expect(await testRunQuarantinedShow(parade.showId, { actor })).toMatchObject({ passed: true });
    expect(await xpOf(second.owner.id)).toBe(secondXp); // the test run keeps nothing
    expect(await runQuarantinedShow(parade.showId, { actor })).toMatchObject({ status: 'completed' });
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    await run(parade.showId); // a further nightly pass
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    expect(await xpEventsOf(second.owner.id)).toBe(1);
  }, 180000);

  it('repairs the owner XP of a vanished placing paid by the first deploy (ledger row horseGone, no XpEvent), once, with no extra coins', async () => {
    const parade = await buildParade();
    const { second, third } = await payOnlyTheWinner(parade);
    const secondXp = await xpOf(second.owner.id);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poison(third.horse.id, 0);
    await run(parade.showId);
    const secondWallet = await moneyOf(second.owner.id);
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);

    // The state cb8e52ada left: the payout row is there (horseGone: true), the XP never granted,
    // and the show finished (staging cleared), so the recovery never revisits it.
    await prisma.xpEvent.deleteMany({ where: { userId: second.owner.id, reason: { startsWith: 'Parade ' } } });
    await prisma.user.update({ where: { id: second.owner.id }, data: { xp: secondXp } });
    const ledger = await prisma.userTransaction.findMany({
      where: { userId: second.owner.id, category: 'showPayoutPrize', metadata: { path: ['horseGone'], equals: true } },
    });
    expect(ledger).toHaveLength(1);

    expect(await repairVanishedShareOwnerXp({ showIds: [parade.showId] })).toBe(1);
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    expect(await xpEventsOf(second.owner.id)).toBe(1);
    expect(await moneyOf(second.owner.id)).toBe(secondWallet); // no second payout
    expect(await repairVanishedShareOwnerXp({ showIds: [parade.showId] })).toBe(0);
    expect(await xpOf(second.owner.id)).toBe(secondXp + 15);
    expect(await xpEventsOf(second.owner.id)).toBe(1);
  }, 180_000);
});
