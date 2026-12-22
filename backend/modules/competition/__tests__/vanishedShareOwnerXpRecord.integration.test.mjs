/**
 * vanishedShareOwnerXpRecord.integration.test.mjs (Equoria-74dda fix 1, Codex r80)
 *
 * A placed horse gone before payout earns its player the experience for the place, once per
 * show and place (owner ruling Q-DESK-972 A). When the show's escrow cannot cover the share there
 * is no ledger row to say what was given, so the XP event itself has to: it names its show, and
 * the same player's same place in another show, with a horse of the same name in the same
 * discipline, neither withholds this show's XP nor lets it be given twice.
 *
 * Real DB, the real executor and quarantine tools; suite-owned rows, every run named by show id.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  intMax,
  cleanUpShows,
  dressageStats,
  makeEntrant,
  buildRegularShow,
  poison,
  run,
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

/**
 * A later show, settled whole by the real executor, in which `entrant`'s player takes second
 * place in the same discipline with another horse of the same name.
 */
async function settleLaterShowWithSamePlace(entrant) {
  const winner = await makeEntrant(dressageStats(5000));
  const sameName = await makeEntrant({ owner: entrant.owner, name: entrant.horse.name, ...dressageStats(1000) });
  const last = await makeEntrant(dressageStats(1));
  const later = await buildRegularShow(3, [winner, sameName, last]);
  await run(later.showId);
  const result = await prisma.competitionResult.findFirst({
    where: { showId: later.showId, horseId: sameName.horse.id },
    select: { placement: true, entrantUserId: true },
  });
  expect(result).toEqual({ placement: 2, entrantUserId: entrant.owner.id });
}

/** Second place's owner XP event as the payout worded it before it named its show. */
const oldWording = entrant => `2nd place with horse ${entrant.horse.name} in Dressage`;

/** Every XP event the player has, worded as before the fix; `timestamp` moves them as well. */
const asBeforeTheFix = (entrant, timestamp) =>
  prisma.xpEvent.updateMany({
    where: { userId: entrant.owner.id },
    data: { reason: oldWording(entrant), ...(timestamp ? { timestamp } : {}) },
  });

/**
 * A show whose escrow holds nothing for second place, handed to `body` with its horse still
 * there. Third place fails every run (its XP overflows), so the show keeps its staged ordering
 * and each run plans second place again.
 */
async function withEmptyEscrow(build, body) {
  const show = await build();
  const { second, third } = await payOnlyTheWinner(show);
  await prisma.user.update({ where: { id: third.owner.id }, data: { xp: intMax } });
  const { prizeEscrow: held } = await readShow(show.showId);
  await prisma.show.update({ where: { id: show.showId }, data: { prizeEscrow: 0 } });
  try {
    await body({ show, second, third });
    expect(await payoutsTo(show.showId, second.owner.id)).toHaveLength(0);
  } finally {
    // The coins this test took out of the show's column, so the cleanup releases them.
    await prisma.show.update({ where: { id: show.showId }, data: { prizeEscrow: { increment: held } } });
  }
}

/** Second place settled by the ordinary payout: no coins (the escrow is empty), 15 XP. */
async function settleSecondForNoCoins(show, second) {
  await poison(second.horse.id, 0);
  await run(show.showId);
  expect(await ownerXp(second.owner.id)).toEqual(once(15));
}

const deleteHorse = entrant => prisma.horse.delete({ where: { id: entrant.horse.id } });

describe.each(showTypes)('%s: the owner XP of a vanished placing that got no coins (Equoria-74dda)', (_name, build) => {
  it.each([
    ['nightly recovery, then a rerun', 'nightly'],
    ['two overlapping recoveries, then a rerun', 'overlap'],
    ["owner's Run Show", 'runShow'],
  ])(
    "a later show's event for the same place, horse name and discipline does not withhold this show's XP (%s)",
    async (_how, how) => {
      await withEmptyEscrow(build, async ({ show, second, third }) => {
        await deleteHorse(second);
        await settleLaterShowWithSamePlace(second);
        expect(await ownerXp(second.owner.id)).toEqual(once(15)); // the later show's own

        await resetTries(show.showId);
        if (how === 'nightly') {
          await run(show.showId);
        } else if (how === 'overlap') {
          await prisma.show.update({
            where: { id: show.showId },
            data: { executedAt: new Date(Date.now() - 3_600_000) },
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
        } else {
          await prisma.user.update({ where: { id: third.owner.id }, data: { xp: 0 } });
          await prisma.show.update({
            where: { id: show.showId },
            data: { status: 'quarantined', executionAttempts: 3 },
          });
          const actor = { id: third.owner.id, role: 'owner' };
          expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
          expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
        }
        expect(await ownerXp(second.owner.id)).toEqual({ xp: 30, events: [15, 15] });

        if (how !== 'runShow') {
          await resetTries(show.showId);
          await run(show.showId);
          expect(await ownerXp(second.owner.id)).toEqual({ xp: 30, events: [15, 15] });
        }
      });
    },
    240_000,
  );

  it("a place this show's own payout gave the XP for is not given again, also with a later show's event beside it", async () => {
    await withEmptyEscrow(build, async ({ show, second }) => {
      await settleSecondForNoCoins(show, second);
      await deleteHorse(second);
      await settleLaterShowWithSamePlace(second);
      await resetTries(show.showId);
      await run(show.showId);
      await run(show.showId);
      expect(await ownerXp(second.owner.id)).toEqual({ xp: 30, events: [15, 15] });
    });
  }, 240_000);

  describe('XP events from before the payout named its show', () => {
    it("this show's own old event: not given again", async () => {
      await withEmptyEscrow(build, async ({ show, second }) => {
        await settleSecondForNoCoins(show, second);
        await asBeforeTheFix(second);
        await deleteHorse(second);
        await resetTries(show.showId);
        await run(show.showId);
        expect(await ownerXp(second.owner.id)).toEqual(once(15));
      });
    }, 180_000);

    it.each([
      ['since this show ran could be its own: withheld', false, once(15)],
      ['from before this show ran cannot be: given, once', true, { xp: 30, events: [15, 15] }],
    ])(
      "another show's old event %s",
      async (_when, beforeThisShow, expected) => {
        await withEmptyEscrow(build, async ({ show, second }) => {
          await deleteHorse(second);
          await settleLaterShowWithSamePlace(second);
          await asBeforeTheFix(second, beforeThisShow ? new Date(Date.now() - 24 * 3_600_000) : null);
          await resetTries(show.showId);
          await run(show.showId);
          await run(show.showId);
          expect(await ownerXp(second.owner.id)).toEqual(expected);
        });
      },
      240_000,
    );
  });
});
