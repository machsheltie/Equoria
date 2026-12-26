/**
 * vanishedPlacingNotice.integration.test.mjs (Equoria-ct49n)
 *
 * A placed horse that is gone before its show pays out: the player who entered it is told what
 * the place won, with the ordinary placing notice, once. By the nightly recovery and by the
 * owner's Run Show; never by a test run, a rolled back payout or a run that finds it settled.
 *
 * Real DB, the real executor and quarantine tools; suite-owned rows, every run named by show id.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { settleVanishedShare } from '../shows/vanishedShare.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  intMax,
  cleanUpShows,
  buildRegularShow,
  poisonXp,
  run,
  payOnlyTheWinner,
  payoutsTo,
  ownerXp,
  once,
  placingNotices,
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

const buildFreeShow = () => buildRegularShow(3, null, 0);
const deleteHorse = entrant => prisma.horse.delete({ where: { id: entrant.horse.id } });
const setXp = (entrant, xp) => prisma.user.update({ where: { id: entrant.owner.id }, data: { xp } });
const quarantine = showId =>
  prisma.show.update({ where: { id: showId }, data: { status: 'quarantined', executionAttempts: 3 } });

/** The ordinary notice of a place, as a horse that is still there gets it. */
const noticeOf = async (show, { horse }, placement, prizeWon) => ({
  horseName: horse.name,
  placement,
  discipline: 'Dressage',
  showName: (await readShow(show.showId)).name,
  prizeWon,
});

describe.each([...showTypes, ['free player-hosted show', buildFreeShow]])(
  '%s: the player of a placed horse that is gone is told what it won (Equoria-ct49n)',
  (_name, build) => {
    it('the nightly recovery tells them once, however often the show is recovered', async () => {
      const show = await build();
      const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
      await deleteHorse(second);
      const told = [await noticeOf(show, second, '2nd', show.prize * 0.3)];

      // Third still fails, so the show keeps its ranking and is recovered again.
      await resetTries(show.showId);
      await run(show.showId);
      expect(await placingNotices(second.owner.id)).toEqual(told);
      await run(show.showId);
      expect(await placingNotices(second.owner.id)).toEqual(told);

      await poisonXp(third.horse.id, 0);
      await resetTries(show.showId);
      await run(show.showId);
      await run(show.showId);
      expect((await readShow(show.showId)).stagedOrdering).toBeNull();
      expect(await placingNotices(second.owner.id)).toEqual(told);
      expect(await placingNotices(first.owner.id)).toHaveLength(1);
      expect(await placingNotices(third.owner.id)).toHaveLength(1);
    }, 180_000);

    it("the owner's Run Show tells them once; a test run and a Run Show that rolls back tell nobody", async () => {
      const show = await build();
      const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
      await deleteHorse(second);
      await poisonXp(third.horse.id, 0);
      await quarantine(show.showId);
      const actor = { id: first.owner.id, role: 'owner' };

      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
      const afterSettle = async tx => {
        await tx.$queryRaw`SELECT 1 / 0`;
      };
      await expect(runQuarantinedShow(show.showId, { actor, afterSettle })).rejects.toMatchObject({
        code: 'settlementFailed',
      });
      expect(await placingNotices(second.owner.id)).toEqual([]);

      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
      expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed', settled: 2 });
      const told = [await noticeOf(show, second, '2nd', show.prize * 0.3)];
      expect(await placingNotices(second.owner.id)).toEqual(told);

      await expect(runQuarantinedShow(show.showId, { actor })).rejects.toMatchObject({ code: 'showNotQuarantined' });
      await run(show.showId); // a further nightly pass
      expect(await placingNotices(second.owner.id)).toEqual(told);
      expect(await placingNotices(third.owner.id)).toHaveLength(1);
    }, 180_000);

    it('a payout that rolls back tells nobody; the next one, which gives it all, tells them once', async () => {
      const show = await build();
      const { second, third } = await payOnlyTheWinner(show, poisonXp);
      await deleteHorse(second);
      await poisonXp(third.horse.id, 0);
      await setXp(second, intMax); // the place's experience cannot be added
      await resetTries(show.showId);
      await run(show.showId);
      expect(await placingNotices(second.owner.id)).toEqual([]);

      await setXp(second, 0);
      await run(show.showId);
      expect(await ownerXp(second.owner.id)).toEqual(once(15));
      expect(await placingNotices(second.owner.id)).toEqual([await noticeOf(show, second, '2nd', show.prize * 0.3)]);
    }, 180_000);

    it('two recoveries at once tell them once', async () => {
      const show = await build();
      const { second } = await payOnlyTheWinner(show, poisonXp);
      await deleteHorse(second);
      await prisma.show.update({
        where: { id: show.showId },
        data: { executionAttempts: 0, executedAt: new Date(Date.now() - 3_600_000) },
      });
      const recover = () =>
        executeClosedShows({ body: { showIds: [show.showId] } }, null).then(
          () => 'finished',
          () => 'third unpaid',
        );
      expect(await raceBehindLock(barrierClient, userRowLock(second.owner.id), [recover, recover])).toEqual([
        'third unpaid',
        'third unpaid',
      ]);
      expect(await placingNotices(second.owner.id)).toHaveLength(1);
    }, 180_000);

    it('a winner settled with its horse there, whose horse is deleted afterwards, is not told again', async () => {
      const show = await build();
      const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
      const told = [await noticeOf(show, first, '1st', show.prize * 0.5)];
      expect(await placingNotices(first.owner.id)).toEqual(told);
      await deleteHorse(first);
      await poisonXp(second.horse.id, 0);
      await resetTries(show.showId);
      await run(show.showId); // third still fails
      expect(await placingNotices(first.owner.id)).toEqual(told);

      await poisonXp(third.horse.id, 0);
      await quarantine(show.showId);
      const actor = { id: first.owner.id, role: 'owner' };
      await testRunQuarantinedShow(show.showId, { actor });
      await runQuarantinedShow(show.showId, { actor });
      expect(await placingNotices(first.owner.id)).toEqual(told);
    }, 180_000);
  },
);

describe('a gone placing whose coins were paid without the experience (Equoria-0mnse)', () => {
  it('a payout that finds the coins paid gives the missing experience and sends no second notice', async () => {
    const show = await buildRegularShow();
    const { second, third } = await payOnlyTheWinner(show, poisonXp);
    const { stagedOrdering } = await readShow(show.showId);
    await deleteHorse(second);
    await poisonXp(third.horse.id, 0);
    await run(show.showId);
    const told = await placingNotices(second.owner.id);
    expect(told).toHaveLength(1);
    await prisma.xpEvent.deleteMany({ where: { userId: second.owner.id } });
    await setXp(second, 0);

    const staged = stagedOrdering.find(s => s.horseId === second.horse.id);
    expect(await settleVanishedShare(await readShow(show.showId), staged, show.prize * 0.3, 0)).toBe(0);
    expect(await ownerXp(second.owner.id)).toEqual(once(15));
    expect(await payoutsTo(show.showId, second.owner.id)).toHaveLength(1);
    expect(await placingNotices(second.owner.id)).toEqual(told);
  }, 180_000);
});
