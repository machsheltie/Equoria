/**
 * freeShowVanishedXp.integration.test.mjs (Equoria-82aqy)
 *
 * A placed horse that is gone before its placing is settled earns its player the experience for
 * that place (20/15/10) in a show with no fee and no prize too, once, on the nightly recovery, a
 * retry and the owner's Run Show (owner ruling Q-DESK-987 A). No coin moves for it.
 *
 * The failure that leaves a show half settled is real: a horse's own experience sits at the Int
 * maximum, so its settlement overflows inside Postgres and rolls back. Real DB, the real
 * executor and quarantine tools; suite-owned rows, every run named by show id.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow, latestToolUse } from '../shows/showQuarantineResolution.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { planRecoveredPlacings, vanishedShareJobs } from '../shows/vanishedShare.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  intMax,
  cleanUpShows,
  moneyOf,
  buildRegularShow,
  buildShowRow,
  poisonXp,
  run,
  stageFailedRun,
  payOnlyTheWinner,
  payoutsTo,
  ownerXp,
  once,
  resetTries,
  userRowLock,
  readShow,
} from './helpers/vanishedShareFixtures.mjs';

const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanUpShows();
}, 60000);

const noXp = { xp: 0, events: [] };
const deleteHorse = entrant => prisma.horse.delete({ where: { id: entrant.horse.id } });

const buildFreeShow = (entrantCount = 3) => buildRegularShow(entrantCount, null, 0);
const buildFreeParade = (entrantCount = 3) => buildShowRow({ entrantCount, showType: 'parade' });

/** Two recoveries of the show, both planned before either pays `entrant`. */
async function recoverTwiceAtOnce(showId, entrant) {
  await prisma.show.update({
    where: { id: showId },
    data: { executionAttempts: 0, executedAt: new Date(Date.now() - 3_600_000) },
  });
  const recover = () =>
    executeClosedShows({ body: { showIds: [showId] } }, null).then(
      () => 'finished',
      () => 'a placing unpaid',
    );
  return raceBehindLock(barrierClient, userRowLock(entrant.owner.id), [recover, recover]);
}

/** The player got the experience for the place, by one event, and no coin. */
async function expectOnlyXp(show, entrant, amount, moneyBefore) {
  expect(await ownerXp(entrant.owner.id)).toEqual(once(amount));
  expect(await moneyOf(entrant.owner.id)).toBe(moneyBefore);
  expect(await payoutsTo(show.showId, entrant.owner.id)).toHaveLength(0);
}

describe.each([
  ['free player-hosted show', buildFreeShow],
  ['free Parade', buildFreeParade],
])('%s: a placed horse gone before it is settled (Q-DESK-987 A)', (_name, build) => {
  it('the nightly recovery gives the experience for the place once, also when the show is recovered again', async () => {
    const show = await build();
    expect(await readShow(show.showId)).toMatchObject({ prize: 0, prizeEscrow: 0, entryFee: 0 });
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    const secondMoney = await moneyOf(second.owner.id);
    await deleteHorse(second);

    // Third still fails, so the show keeps its ranking and plans second place again every time.
    await resetTries(show.showId);
    await run(show.showId);
    await expectOnlyXp(show, second, 15, secondMoney);
    await run(show.showId);
    await expectOnlyXp(show, second, 15, secondMoney);

    await poisonXp(third.horse.id, 0);
    await resetTries(show.showId);
    await run(show.showId);
    expect(await readShow(show.showId)).toMatchObject({ status: 'completed', stagedOrdering: null });
    await expectOnlyXp(show, second, 15, secondMoney);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    expect(await ownerXp(third.owner.id)).toEqual(once(10));
  }, 180_000);

  it('two recoveries that both planned the placing before either gave it anything give it once', async () => {
    const show = await build();
    const { second } = await payOnlyTheWinner(show, poisonXp);
    const secondMoney = await moneyOf(second.owner.id);
    await deleteHorse(second);

    expect(await recoverTwiceAtOnce(show.showId, second)).toEqual(['a placing unpaid', 'a placing unpaid']);
    await expectOnlyXp(show, second, 15, secondMoney);
  }, 180_000);

  it("the owner's Run Show gives it once; Diagnose lists the placing and the test run keeps nothing", async () => {
    const show = await build();
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    const secondMoney = await moneyOf(second.owner.id);
    await deleteHorse(second);
    await poisonXp(third.horse.id, 0);
    await prisma.show.update({ where: { id: show.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: first.owner.id, role: 'owner' };

    const { report } = await diagnoseQuarantinedShow(show.showId);
    expect(report).toContain(
      `- Placement 2: horse ${second.horse.id} (gone), owner account ${second.owner.id}, prize 0`,
    );
    expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true, prizeToPlacings: 0 });
    expect(await ownerXp(second.owner.id)).toEqual(noXp);

    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 2 });
    await expectOnlyXp(show, second, 15, secondMoney);
    await run(show.showId); // a further nightly pass
    await expectOnlyXp(show, second, 15, secondMoney);
  }, 180_000);

  it("a settled winner whose horse is deleted later is not listed or counted by the owner's tools (Equoria-gs41g)", async () => {
    const show = await build();
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    await deleteHorse(first);
    await poisonXp(second.horse.id, 0);
    await poisonXp(third.horse.id, 0);
    await prisma.show.update({ where: { id: show.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: second.owner.id, role: 'owner' };

    const tested = await testRunQuarantinedShow(show.showId, { actor });
    expect(tested.placements.map(p => p.placement).sort()).toEqual([2, 3]);
    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 2 });
    const { after } = await latestToolUse(show.showId);
    expect(after.settledPlacements.map(p => p.placement).sort()).toEqual([2, 3]);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
  }, 180_000);

  it('Run Show refuses a test run made before a late recovery gave the experience (Equoria-gs41g)', async () => {
    const show = await build();
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    const secondMoney = await moneyOf(second.owner.id);
    await deleteHorse(second);
    await poisonXp(third.horse.id, 0);
    // A nightly recovery that planned the place, and is still running when the show is quarantined.
    const row = await readShow(show.showId);
    const plan = await planRecoveredPlacings(row, row.stagedOrdering.ordering ?? row.stagedOrdering);
    const [late, ...others] = vanishedShareJobs(row, plan).filter(job => job.staged.horseId === second.horse.id);
    expect(others).toEqual([]);
    await prisma.show.update({ where: { id: show.showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: first.owner.id, role: 'owner' };

    const tested = await testRunQuarantinedShow(show.showId, { actor });
    expect(tested.placements.map(p => p.placement).sort()).toEqual([2, 3]);
    await late.run();
    await expectOnlyXp(show, second, 15, secondMoney);
    const before = await readShow(show.showId);
    expect(before).toMatchObject({ status: 'quarantined', stagedOrdering: expect.anything() });

    await expect(runQuarantinedShow(show.showId, { actor })).rejects.toMatchObject({
      statusCode: 409,
      code: 'testRunStale',
      message: 'The show changed since its test run. Test run it again.',
    });
    expect(await readShow(show.showId)).toEqual(before);
    expect(await ownerXp(third.owner.id)).toEqual(noXp);

    const again = await testRunQuarantinedShow(show.showId, { actor });
    expect(again.placements.map(p => p.placement)).toEqual([3]);
    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 1 });
    const { after } = await latestToolUse(show.showId);
    expect(after.settledPlacements.map(p => p.placement)).toEqual([3]);
    await expectOnlyXp(show, second, 15, secondMoney);
    expect(await ownerXp(third.owner.id)).toEqual(once(10));
  }, 180_000);

  it('a recovery that cannot write the experience leaves the placing to the next one, which gives it once', async () => {
    const show = await build();
    const { second, third } = await payOnlyTheWinner(show, poisonXp);
    const secondMoney = await moneyOf(second.owner.id);
    await deleteHorse(second);
    await poisonXp(third.horse.id, 0);
    await resetTries(show.showId);
    await prisma.user.update({ where: { id: second.owner.id }, data: { xp: intMax } });
    await run(show.showId);
    expect(await ownerXp(second.owner.id)).toEqual({ xp: intMax, events: [] });
    expect((await readShow(show.showId)).stagedOrdering).not.toBeNull();

    await prisma.user.update({ where: { id: second.owner.id }, data: { xp: 0 } });
    await run(show.showId);
    expect((await readShow(show.showId)).stagedOrdering).toBeNull();
    await expectOnlyXp(show, second, 15, secondMoney);
  }, 180_000);

  it('a winner settled with its horse there, whose horse is deleted afterwards, gets no second experience', async () => {
    const show = await build();
    const { first, second } = await payOnlyTheWinner(show, poisonXp);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    await deleteHorse(first);
    await poisonXp(second.horse.id, 0);
    await resetTries(show.showId);
    await run(show.showId); // third still fails
    await run(show.showId);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
  }, 180_000);

  it('fourth place earns no experience, there or gone, and does not keep the show from finishing', async () => {
    const show = await build(4);
    const placed = await stageFailedRun(show, poisonXp);
    const fourth = placed[3];
    await deleteHorse(fourth);
    for (const entrant of placed.slice(0, 3)) {
      await poisonXp(entrant.horse.id, 0);
    }
    await run(show.showId);
    expect((await readShow(show.showId)).stagedOrdering).toBeNull();
    expect(await Promise.all(placed.map(e => ownerXp(e.owner.id)))).toEqual([once(20), once(15), once(10), noXp]);
  }, 180_000);
});

describe('a gone winner whose own share rounds down to nothing', () => {
  /** One entrant, a prize of 1 in escrow: half of it is no coin, so the whole prize is unpaid. */
  async function goneWinnerOfOneCoin() {
    const show = await buildShowRow({ entrantCount: 1, prize: 1 });
    const [winner] = await stageFailedRun(show, poisonXp);
    const [host] = show.others;
    const before = { host: await moneyOf(host.id), winner: await moneyOf(winner.owner.id) };
    await deleteHorse(winner);
    await resetTries(show.showId);
    return { show, winner, host, before };
  }

  async function expectReturnedOnce({ show, winner, host, before }) {
    expect((await readShow(show.showId)).prizeEscrow).toBe(0);
    expect(await moneyOf(host.id)).toBe(before.host + 1);
    await expectOnlyXp(show, winner, 20, before.winner);
  }

  it('its unpaid share goes back to the host once, not again on a retry', async () => {
    const state = await goneWinnerOfOneCoin();
    const staged = (await readShow(state.show.showId)).stagedOrdering;
    await run(state.show.showId);
    await expectReturnedOnce(state);
    // The retry of a run that died before it could clear the saved ranking.
    await prisma.show.update({ where: { id: state.show.showId }, data: { stagedOrdering: staged } });
    await run(state.show.showId);
    await expectReturnedOnce(state);
  }, 180_000);

  it("the owner's Run Show returns it once, and counts the winner", async () => {
    const state = await goneWinnerOfOneCoin();
    const { showId } = state.show;
    await prisma.show.update({ where: { id: showId }, data: { status: 'quarantined', executionAttempts: 3 } });
    const actor = { id: state.host.id, role: 'owner' };
    expect(await testRunQuarantinedShow(showId, { actor })).toMatchObject({ passed: true, unpaidPrizeShareToHost: 1 });
    expect(await runQuarantinedShow(showId, { actor })).toMatchObject({ status: 'completed', settled: 1 });
    await expectReturnedOnce(state);
  }, 180_000);

  it('two recoveries at once return it once', async () => {
    const state = await goneWinnerOfOneCoin();
    await recoverTwiceAtOnce(state.show.showId, state.winner);
    await expectReturnedOnce(state);
  }, 180_000);
});

describe('a show with a prize is unchanged', () => {
  it('second place gone is paid its share and its experience once; fourth place gone gets neither', async () => {
    const show = await buildRegularShow(4);
    const placed = await stageFailedRun(show, poisonXp);
    const [first, second, third, fourth] = placed;
    const moneyBefore = await Promise.all(placed.map(e => moneyOf(e.owner.id)));
    await deleteHorse(second);
    await deleteHorse(fourth);
    await poisonXp(first.horse.id, 0);
    await poisonXp(third.horse.id, 0);
    await run(show.showId);
    await run(show.showId);

    expect(await readShow(show.showId)).toMatchObject({ prizeEscrow: 0, feeEscrow: 0, stagedOrdering: null });
    expect(await Promise.all(placed.map(e => moneyOf(e.owner.id)))).toEqual([
      moneyBefore[0] + show.prize * 0.5,
      moneyBefore[1] + show.prize * 0.3,
      moneyBefore[2] + show.prize * 0.2,
      moneyBefore[3],
    ]);
    expect(await Promise.all(placed.map(e => ownerXp(e.owner.id)))).toEqual([once(20), once(15), once(10), noXp]);
  }, 180_000);
});
