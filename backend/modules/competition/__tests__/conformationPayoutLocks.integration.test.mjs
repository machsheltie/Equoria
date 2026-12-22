/**
 * A paid Conformation settlement beside everything else that moves the same players'
 * coins (Equoria-cjz1j.1). Its placings pay the entrants, so it locks every entrant's
 * User row before it claims the show, in the order every other payout takes its rows:
 * players, show, horses, grooms, escrow account, Monthly totals.
 *
 * Each interleaving is forced, not timed: a second client holds a row one side needs,
 * the others are started and seen queued behind it (pg_blocking_pids), and releasing
 * lets them all finish, or deadlock.
 *
 * Real entry transactions, real settlement, real nightly executor and Run Show, real DB.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  expectNothingHeld,
  experience,
  experienceOf,
  ledgerOf,
  moneyOf,
  prizesOf,
  readShow,
  resultsOf,
  winningsOf,
} from './helpers/conformationPayoutFixtures.mjs';

const startMoney = 1000;
const fee = 100;
const riddenPrize = 10 * fee;
// One entrant in the ridden show: first place takes half, the rest goes back to its host.
const riddenShare = riddenPrize / 2;

const fixtures = createConformationPayoutFixtures('TestFixture-cjz1jlock');
const ridden = createFundedShowFixtures('TestFixture-cjz1jridden');
const actor = { id: randomUUID(), role: 'owner' };
const savedCommitSha = process.env.RAILWAY_GIT_COMMIT_SHA;
const noStatGain = () => 0.99;
let barrierClient;

/** Start a promise and capture its outcome instead of throwing. */
const outcomeOf = promise =>
  promise.then(
    result => ({ result }),
    error => ({ error }),
  );
const settle = (show, now = new Date()) => outcomeOf(executeConformationShow(show.id, { now, rng: evenLuck }));
const userLock = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
const groomLock = groomId => tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groomId} FOR UPDATE`;

/** Hold `lock`; `queued(n)` waits until n of this file's own sessions wait behind it. */
async function hold(lock) {
  const ownPids = await appPoolSessionPids(prisma);
  const barrier = await holdLock(barrierClient, lock);
  return {
    release: barrier.release,
    queued: count => waitForBlockedSessions(barrierClient, barrier.pid, count, 15000, { among: ownPids }),
  };
}

/** A player whose horse is entered in a ridden show and, with its groom, in a Conformation Show. */
async function horseInBothShows(money) {
  const { creator: host, showId: riddenShowId } = await ridden.createFundedShow({ prize: riddenPrize, entryFee: fee });
  const { owner, horse } = await ridden.makeEntrant(money);
  expect((await ridden.enter(riddenShowId, { owner, horse })).statusCode).toBe(201);
  await ridden.close(riddenShowId);
  const groom = await fixtures.assignGroom(owner, horse);
  const show = await fixtures.makeShow(fee);
  await fixtures.enter(show, { owner, horse, groom });
  await fixtures.close(show);
  return { host, owner, horse, groom, riddenShowId, show };
}

async function expectBothPaid({ host, owner, horse, riddenShowId, show }) {
  await expectNothingHeld(riddenShowId);
  await expectNothingHeld(show.id);
  expect(await prizesOf(riddenShowId)).toEqual([riddenShare]);
  expect(await prizesOf(show.id)).toEqual([fee]);
  expect(await winningsOf(horse.id)).toBe(riddenShare + fee);
  expect(await experienceOf(owner.id)).toMatchObject({ events: [20, 20] });
  // The host has the unpaid half of the prize and the ridden entry fee.
  expect(await moneyOf(host.id)).toBe(riddenPrize - riddenShare + fee);
}

beforeAll(() => {
  process.env.RAILWAY_GIT_COMMIT_SHA = 'feed5eed33333333333333333333333333333333';
  barrierClient = createBarrierClient();
});

afterAll(async () => {
  if (savedCommitSha === undefined) {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
  } else {
    process.env.RAILWAY_GIT_COMMIT_SHA = savedCommitSha;
  }
  await barrierClient.$disconnect();
  await prisma.staffActionLog.deleteMany({ where: { actorId: actor.id } });
  await fixtures.cleanup();
  await ridden.cleanup();
}, 60000);

describe('a paid Conformation settlement beside other coin movements', () => {
  it('two runs at once pay once', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, fee);
    const barrier = await hold(horseRowLock(entrants[0].horse.id));
    let runs;
    try {
      runs = [settle(show), settle(show)];
      await barrier.queued(2);
    } finally {
      await barrier.release();
    }
    const outcomes = await Promise.all(runs);

    expect(outcomes.filter(o => o.result)).toHaveLength(1);
    expect(outcomes.find(o => o.error).error.message).toBe('Show already executed');
    expect(await Promise.all(entrants.map(e => moneyOf(e.owner.id)))).toEqual([1050, 990, 960]);
    expect(await experienceOf(entrants[0].owner.id)).toEqual(experience(20));
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([150, 90, 60]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('an entry that lands as the show closes is judged and paid with the rest', async () => {
    const show = await fixtures.makeShow(fee);
    const early = await fixtures.makeEntrant({ score: 60 });
    const late = await fixtures.makeEntrant({ score: 90 });
    await fixtures.enter(show, early);

    // The settlement has read its entrants and waits for the first player's row, before
    // it claims the show. The late entry commits meanwhile: the run must start over.
    const barrier = await hold(userLock(early.owner.id));
    let settling;
    try {
      settling = settle(show, new Date(show.closeDate.getTime() + 1000));
      await barrier.queued(1);
      await fixtures.enter(show, late);
    } finally {
      await barrier.release();
    }

    expect((await settling).error).toBeUndefined();
    expect((await resultsOf(show.id)).map(r => r.horseId)).toEqual([late.horse.id, early.horse.id]);
    expect(await moneyOf(late.owner.id)).toBe(startMoney - fee + 125);
    expect(await moneyOf(early.owner.id)).toBe(startMoney - fee + 75);
    expect(await experienceOf(late.owner.id)).toEqual(experience(20));
    await expectNothingHeld(show.id);
  }, 120000);

  it('a ridden payout and an entry for the same player and horse: all three finish', async () => {
    const both = await horseInBothShows(3 * fee);
    const { owner, horse, groom, riddenShowId, show } = both;
    const nextShow = await fixtures.makeShow(fee);

    // The settlement holds the player, the show and the horse, and waits for the groom.
    const barrier = await hold(groomLock(groom.id));
    let settling;
    let paying;
    let entering;
    try {
      settling = settle(show);
      await barrier.queued(1);
      paying = outcomeOf(
        executeClosedShows({ body: { showIds: [riddenShowId] } }, undefined, { statGainRng: noStatGain }),
      );
      await barrier.queued(2);
      entering = outcomeOf(fixtures.enter(nextShow, { owner, horse, groom }));
      await barrier.queued(3);
    } finally {
      await barrier.release();
    }
    const outcomes = await Promise.all([settling, paying, entering]);

    expect(outcomes.map(o => o.error)).toEqual([undefined, undefined, undefined]);
    await expectBothPaid(both);
    expect(await moneyOf(owner.id)).toBe(riddenShare + fee);
    expect((await readShow(nextShow.id)).feeEscrow).toBe(fee);
  }, 120000);

  it('Run Show for the same player and horse: both finish', async () => {
    const both = await horseInBothShows(2 * fee);
    const { owner, horse, riddenShowId, show } = both;
    await prisma.show.update({
      where: { id: riddenShowId },
      data: {
        status: 'quarantined',
        executionAttempts: 3,
        stagedOrdering: [
          { horseId: horse.id, userId: owner.id, horseName: horse.name, score: 77, placement: 1, riderId: null },
        ],
      },
    });
    const testRun = await testRunQuarantinedShow(riddenShowId, { actor, statGainRng: noStatGain });
    expect(testRun.passed).toBe(true);

    // Run Show holds the player's row and waits for the horse; the settlement waits for
    // the player before it has claimed or locked anything Run Show wants.
    const barrier = await hold(horseRowLock(horse.id));
    let running;
    let settling;
    try {
      running = outcomeOf(runQuarantinedShow(riddenShowId, { actor, statGainRng: noStatGain }));
      await barrier.queued(1);
      settling = settle(show);
      await barrier.queued(2);
    } finally {
      await barrier.release();
    }
    const outcomes = await Promise.all([running, settling]);

    expect(outcomes.map(o => o.error)).toEqual([undefined, undefined]);
    await expectBothPaid(both);
    expect(await moneyOf(owner.id)).toBe(riddenShare + fee);
  }, 120000);

  it('a settling horse does not hold up its buyer, who enters it in another show', async () => {
    const { show, entrants } = await fixtures.makeDueShow(1, fee);
    const [{ horse, groom }] = entrants;
    const buyer = await fixtures.makePlayer(startMoney);
    await prisma.groomAssignment.updateMany({ where: { foalId: horse.id }, data: { isActive: false } });
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    const buyerGroom = await fixtures.assignGroom(buyer, horse);
    const nextShow = await fixtures.makeShow(fee);

    const barrier = await hold(groomLock(groom.id));
    let settling;
    try {
      settling = settle(show);
      await barrier.queued(1);
      // The settlement holds the horse; the entry only references it, so it goes through.
      await fixtures.enter(nextShow, { owner: buyer, horse, groom: buyerGroom });
      expect((await readShow(show.id)).status).toBe('open');
    } finally {
      await barrier.release();
    }
    expect((await settling).error).toBeUndefined();
    await expectNothingHeld(show.id);
    expect(await moneyOf(buyer.id)).toBe(startMoney - fee);
  }, 120000);
});
