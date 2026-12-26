/**
 * runShowPlansUnderLock.integration.test.mjs (Equoria-w2fll)
 *
 * The owner's Run Show and test run settle a quarantined show from a plan. A nightly payout that
 * was already running can still pay one of its placings while the tool waits for its locks, so
 * the plan that counts is made under the show row lock: a show that changed in that gap is
 * refused (409, test run it again) and nothing is settled from the old plan.
 *
 * The overlap is forced with a real row lock, never a timer. Real DB; suite-owned rows.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { settleEntryInTx } from '../shows/showExecutionService.mjs';
import { claimUnsettledPlacementTx } from '../shows/showSettlementRecovery.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  cleanUpShows,
  moneyOf,
  buildRegularShow,
  poison,
  poisonXp,
  payOnlyTheWinner,
  payoutsTo,
  ownerXp,
  once,
  userRowLock,
  readShow,
  showTypes,
} from './helpers/vanishedShareFixtures.mjs';

const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanUpShows();
}, 60000);

const quarantine = showId =>
  prisma.show.update({ where: { id: showId }, data: { status: 'quarantined', executionAttempts: 3 } });

/**
 * Start `tool` while the row of the first player it locks (they are locked in ascending id order)
 * is held, do `meanwhile` once the tool is queued there, then let it go on.
 */
async function changeWhileQueued(userIds, tool, meanwhile) {
  const [lowest] = [...userIds].sort();
  const held = await holdLock(barrierClient, userRowLock(lowest));
  let outcome;
  try {
    outcome = tool().then(
      value => ({ value }),
      error => ({ error }),
    );
    await held.waitForQueued(1);
    await meanwhile(lowest);
  } finally {
    await held.release();
  }
  return outcome;
}

/** The payout of one placing by a nightly run that began before the show was quarantined. */
async function payAsNightlyRun(showId, entrant, prize) {
  const show = await readShow(showId);
  const staged = show.stagedOrdering.find(s => s.horseId === entrant.horse.id);
  await poison(entrant.horse.id, 0);
  await prisma.$transaction(
    async tx => {
      expect(await claimUnsettledPlacementTx(tx, show, staged, 0)).toBe(true);
      await settleEntryInTx(tx, show, staged, { prize, unpaidPrizeShare: 0, now: new Date() });
    },
    { timeout: 30_000 },
  );
}

describe.each(showTypes)('%s: Run Show while a payout is still in flight', (_name, build) => {
  it('is refused with nothing changed; a new test run and Run Show then settle the rest', async () => {
    const show = await build();
    const { first, second, third } = await payOnlyTheWinner(show);
    await poison(second.horse.id, 0);
    await poison(third.horse.id, 0);
    await quarantine(show.showId);
    const actor = { id: first.owner.id, role: 'owner' };
    const placings = [
      { entrant: second, share: show.prize * 0.3, xp: 15, before: await moneyOf(second.owner.id) },
      { entrant: third, share: show.prize * 0.2, xp: 10, before: await moneyOf(third.owner.id) },
    ];
    expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });

    // The players Run Show locks: both entrants and, for a hosted show, the host.
    const locked = [second.owner.id, third.owner.id, ...(show.club ? [] : [show.others[0].id])];
    let paid;
    const outcome = await changeWhileQueued(
      locked,
      () => runQuarantinedShow(show.showId, { actor }),
      async lowest => {
        paid = placings.find(p => p.entrant.owner.id !== lowest);
        await payAsNightlyRun(show.showId, paid.entrant, paid.share);
      },
    );
    const unpaid = placings.find(p => p !== paid);

    expect(outcome.error).toMatchObject({ statusCode: 409, code: 'testRunStale' });
    expect(await readShow(show.showId)).toMatchObject({ status: 'quarantined', prizeEscrow: unpaid.share });
    expect(await moneyOf(paid.entrant.owner.id)).toBe(paid.before + paid.share);
    expect(await moneyOf(unpaid.entrant.owner.id)).toBe(unpaid.before);
    expect(await ownerXp(unpaid.entrant.owner.id)).toEqual({ xp: 0, events: [] });

    expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 1 });
    expect(await readShow(show.showId)).toMatchObject({ prizeEscrow: 0, feeEscrow: 0, stagedOrdering: null });
    for (const { entrant, share, xp, before } of placings) {
      expect(await moneyOf(entrant.owner.id)).toBe(before + share);
      expect(await payoutsTo(show.showId, entrant.owner.id)).toHaveLength(1);
      expect(await ownerXp(entrant.owner.id)).toEqual(once(xp));
    }
  }, 180_000);
});

describe('a quarantined show that never ran, whose horse is deleted while the tool waits (Equoria-gs41g)', () => {
  it.each([
    ['Run Show', runQuarantinedShow],
    ['a test run', testRunQuarantinedShow],
  ])(
    '%s is refused: test run it again; the next test run and Run Show settle who is left',
    async (_name, tool) => {
      const show = await buildRegularShow();
      const [gone, ...left] = show.entrants;
      await quarantine(show.showId);
      const actor = { id: gone.owner.id, role: 'owner' };
      const before = await Promise.all(show.entrants.map(e => moneyOf(e.owner.id)));
      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true, stagedNow: true });

      const outcome = await changeWhileQueued(
        [...show.entrants.map(e => e.owner.id), show.others[0].id],
        () => tool(show.showId, { actor }),
        () => prisma.horse.delete({ where: { id: gone.horse.id } }),
      );
      expect(outcome.error).toMatchObject({ statusCode: 409, code: 'testRunStale' });
      expect(outcome.error.message).toContain('Test run it again');
      expect(await readShow(show.showId)).toMatchObject({ status: 'quarantined', prizeEscrow: show.prize });
      expect(await Promise.all(show.entrants.map(e => moneyOf(e.owner.id)))).toEqual(before);

      // Run Show again, with the horse already gone, says the same and not "unreadable".
      await expect(runQuarantinedShow(show.showId, { actor })).rejects.toMatchObject({
        statusCode: 409,
        code: 'testRunStale',
      });

      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true, stagedNow: true });
      expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 2 });
      expect(await readShow(show.showId)).toMatchObject({ prizeEscrow: 0, feeEscrow: 0, stagedOrdering: null });
      const paid = (await Promise.all(left.map(e => moneyOf(e.owner.id)))).map((m, i) => m - before[i + 1]);
      expect(paid.sort((a, b) => b - a)).toEqual([show.prize * 0.5, show.prize * 0.3]);
      expect(await moneyOf(gone.owner.id)).toBe(before[0]);
    },
    180_000,
  );
});

describe('a free show whose settled winner is deleted while a test run waits', () => {
  it('the test run is refused, because the new plan names a player it has not locked, and gives nothing', async () => {
    const show = await buildRegularShow(3, null, 0);
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    await poisonXp(second.horse.id, 0);
    await poisonXp(third.horse.id, 0);
    await quarantine(show.showId);
    const actor = { id: first.owner.id, role: 'owner' };

    const outcome = await changeWhileQueued(
      [second.owner.id, third.owner.id, show.others[0].id],
      () => testRunQuarantinedShow(show.showId, { actor }),
      () => prisma.horse.delete({ where: { id: first.horse.id } }),
    );
    expect(outcome.error).toMatchObject({ statusCode: 409, code: 'testRunStale' });
    expect(await readShow(show.showId)).toMatchObject({ status: 'quarantined' });
    expect(await ownerXp(first.owner.id)).toEqual(once(20));

    // Nothing is in the way of the next one, and the winner still gets nothing more.
    expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
    expect(await ownerXp(third.owner.id)).toEqual(once(10));
  }, 180_000);
});
