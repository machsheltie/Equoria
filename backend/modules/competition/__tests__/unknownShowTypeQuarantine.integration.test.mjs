/**
 * A show that cannot be scored is quarantined after 3 failed nightly tries (Equoria-72jy8).
 *
 * isRiddenShowType throws on a showType outside ridden, conformation and parade
 * (Equoria-nt94k). No writer produces one, but a hand edit could. The nightly run
 * scores a show BEFORE it claims it, so such a show used to stay 'open' and fail
 * every night: never counted, never quarantined, the cron run red for ever, out of
 * reach of the owner's quarantine tools, and an empty one never refunded its host.
 * Now a failed scoring of a due 'open' show is one failed try, counted in
 * Show.executionAttempts like a stranding (Equoria-c7mx0.1) or an unpaid placing
 * (Equoria-o1vns); the third quarantines it. No money moves on any try.
 *
 * Real controllers fund and enter the shows, the real executor runs; the bad
 * showType is written the way a hand edit would, straight to the row. Once
 * quarantined, the empty show is in reach of the owner's Test run and Run Show,
 * which give its host the prize back (planQuarantinedSettlement needs no scoring
 * for a show nobody entered).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../index.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';

const fixtures = createFundedShowFixtures('TestFixture-72jy8');
const prize = 500;
const entryFee = 50;
const unknownShowType = 'exhibition';
let entered;
let empty;
let enteredMoney;
let emptyMoney;
let owner;

const showIds = () => [entered.showId, empty.showId];

const run = () => executeClosedShows({ body: { showIds: showIds() } }, undefined);

/** True when the run rethrew a failure (the cron records it as a failed run). */
async function runFails() {
  try {
    await run();
    return false;
  } catch (error) {
    expect(error.message).toMatch(/Unknown showType/);
    return true;
  }
}

const showState = showId =>
  prisma.show.findUnique({
    where: { id: showId },
    select: {
      status: true,
      executionAttempts: true,
      prizeEscrow: true,
      feeEscrow: true,
      stagedOrdering: true,
      executedAt: true,
      _count: { select: { competitionResults: true } },
    },
  });

const failureRows = showId =>
  prisma.cronRunLog.findMany({
    where: { jobName: 'showFailure', summary: { path: ['showId'], equals: showId } },
    orderBy: { id: 'asc' },
  });

/** Nothing settled: escrow whole, no results, no staged ordering, suite money where it was. */
async function expectUntouched(show, money, { status, executionAttempts }) {
  expect(await showState(show.showId)).toEqual({
    status,
    executionAttempts,
    prizeEscrow: prize,
    feeEscrow: entryFee * show.entrants.length,
    stagedOrdering: null,
    executedAt: null,
    _count: { competitionResults: 0 },
  });
  expect(await fixtures.heldMoney(show)).toBe(money);
}

beforeAll(async () => {
  entered = await fixtures.buildClosedShow({ prize, entryFee, entrantCount: 1 });
  empty = await fixtures.buildClosedShow({ prize, entryFee, entrantCount: 0 });
  // A hand SQL edit, the case the bead names: no writer produces this value.
  await prisma.show.updateMany({
    where: { id: { in: showIds() } },
    data: { showType: unknownShowType },
  });
  enteredMoney = await fixtures.heldMoney(entered);
  emptyMoney = await fixtures.heldMoney(empty);
  owner = await fixtures.makeUser(0, 'owner');
}, 60_000);

afterAll(async () => {
  const tracker = createCleanupTracker();
  tracker.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: {
          jobName: 'showFailure',
          OR: showIds().map(id => ({ summary: { path: ['showId'], equals: id } })),
        },
      }),
    'show failure rows',
  );
  tracker.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: owner?.id ?? 'none' } }), 'owner tool uses');
  // Whatever a failed run left in escrow goes back out of the shared singleton
  // before the rows go (a settled show releases nothing, Equoria-r3mv2).
  tracker.add(() => releaseShowEscrow(showIds()), 'show escrow');
  tracker.add(() => fixtures.cleanup(), 'funded show fixtures');
  await tracker.run();
}, 60_000);

describe('Equoria-72jy8 — a show with an unknown showType is quarantined after 3 failed nightly tries', () => {
  it('each failed run is one counted try; the shows stay open and no money moves', async () => {
    expect(await runFails()).toBe(true);
    await expectUntouched(entered, enteredMoney, { status: 'open', executionAttempts: 1 });
    await expectUntouched(empty, emptyMoney, { status: 'open', executionAttempts: 1 });

    expect(await runFails()).toBe(true);
    await expectUntouched(entered, enteredMoney, { status: 'open', executionAttempts: 2 });
    await expectUntouched(empty, emptyMoney, { status: 'open', executionAttempts: 2 });
  }, 90_000);

  it('the third failed try quarantines both, and no later run selects them', async () => {
    expect(await runFails()).toBe(true);
    await expectUntouched(entered, enteredMoney, { status: 'quarantined', executionAttempts: 3 });
    await expectUntouched(empty, emptyMoney, { status: 'quarantined', executionAttempts: 3 });

    // Quiet from here: the nightly run no longer throws and changes nothing.
    expect(await runFails()).toBe(false);
    await expectUntouched(entered, enteredMoney, { status: 'quarantined', executionAttempts: 3 });
    await expectUntouched(empty, emptyMoney, { status: 'quarantined', executionAttempts: 3 });
  }, 90_000);

  it('every failed try was recorded for Diagnose with the showType error (Equoria-yqi49)', async () => {
    for (const showId of showIds()) {
      const failures = await failureRows(showId);
      expect(failures).toHaveLength(3);
      for (const failure of failures) {
        expect(failure.summary).toMatchObject({ showId, source: 'nightlyRun' });
        expect(failure.errorMessage).toMatch(/Unknown showType: "exhibition"/);
      }
    }
  });

  it("the owner's Test run and Run Show now reach the empty show and give its host the prize back", async () => {
    const actor = { id: owner.id, role: 'owner' };
    const hostBefore = await fixtures.heldMoney({ ...empty, entrants: [] });

    const testRun = await testRunQuarantinedShow(empty.showId, { actor });
    expect(testRun.passed).toBe(true);
    await runQuarantinedShow(empty.showId, { actor });

    expect(await showState(empty.showId)).toMatchObject({
      status: 'completed',
      prizeEscrow: 0,
      feeEscrow: 0,
      _count: { competitionResults: 0 },
    });
    const host = await prisma.user.findUnique({
      where: { id: empty.creator.id },
      select: { money: true },
    });
    expect(Number(host.money)).toBe(hostBefore);
  }, 90_000);

  it('with the showType corrected and the show handed back, the executor settles the entered show', async () => {
    // Not a resolution feature (the owner's Run Show is): it shows the hold was
    // the showType alone, and drains the suite's own escrow the normal way.
    await prisma.show.update({
      where: { id: entered.showId },
      data: { showType: 'ridden', status: 'open', executionAttempts: 0 },
    });
    await executeClosedShows({ body: { showIds: [entered.showId] } }, undefined);
    expect(await showState(entered.showId)).toMatchObject({
      status: 'completed',
      prizeEscrow: 0,
      feeEscrow: 0,
      stagedOrdering: null,
      _count: { competitionResults: 1 },
    });
  }, 90_000);
});
