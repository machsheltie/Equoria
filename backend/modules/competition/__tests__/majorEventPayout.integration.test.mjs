/**
 * A Qualifier, Championship or Prestige Invitational pays its entry fees to the placed horses,
 * once, on every settlement path (Equoria-3siaj.4; owner ruling Q-DESK-1062: "all the fees go
 * back out, split 50/30/20 ... No new money enters the game").
 *
 * Coins are counted: the players' wallets plus the show's own two escrow columns are the same
 * before and after, and the show ends with nothing. Burned fees leave no ledger row, so only that
 * total can show them. Real entries, real settlement, real database; a payment is made to fail
 * inside Postgres, and an overlap is forced with a real row lock, never a timer.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { defaultTestBreedId } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { moneyOf } from './helpers/fundedShowFixtures.mjs';
import {
  coinsOf,
  createMajorEventFixtures,
  expectNothingHeld,
  expectPaidOnce,
  letGracePass,
  payoutsTo,
  readShow,
  resultsOf,
  run,
  runPayingNobody,
  runPayingOnlyTheWinner,
  savedRanking,
  setWinnings,
} from './helpers/majorEventFixtures.mjs';
import { createConformationPayoutFixtures, evenLuck, prizesOf } from './helpers/conformationPayoutFixtures.mjs';
import { conformationScope, giveRank, registryChampionshipColumns } from './helpers/prestigeRankFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';

const prefix = 'TestFixture-3siaj4';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const fx = createMajorEventFixtures(prefix);
const conformation = createConformationPayoutFixtures(`${prefix}-conf`);
const market = createRunOwnerFixtures(`${prefix}-market`);
const barrierClient = createBarrierClient();

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await barrierClient.$disconnect();
  await conformation.cleanup();
  await market.cleanup(); // the sold horse, before the player who sold it
  await fx.cleanup();
}, 120000);

const showRowLock =
  ({ showId }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${showId} FOR UPDATE`;
const playerRowsLock =
  ({ entrants }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ANY(${entrants.map(e => e.owner.id)}) FOR UPDATE`;
const horseIdsOf = ranking => ranking.map(e => e.horse.id);
const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error }),
  );
const quarantine = ({ showId }) =>
  prisma.show.update({ where: { id: showId }, data: { status: 'quarantined', executionAttempts: 3 } });

describe('the nightly run', () => {
  it('12 horses in a Championship at 250 EQ share 3,000 EQ: 1,500, 900 and 600', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 12 });
    expect(await coinsOf(event)).toBe(3000);

    expect(await run(event)).toBeNull();

    const results = await resultsOf(event);
    expect(results.map(r => r.prize)).toEqual([1500, 900, 600, ...Array(9).fill(0)]);
    const ranking = results.map(r => event.entrants.find(e => e.horse.id === r.horseId));
    await expectPaidOnce(event, ranking, [1500, 900, 600]);
    expect(await payoutsTo(event, ranking[3])).toEqual([]);
    expect(await coinsOf(event)).toBe(3000);
    await expectNothingHeld(event);

    // The awards are the ordinary ones: Horse Points 10/5/3/1, and the class weighs in Prestige
    // (10, 6 and 4 x 1.10 for the field x 1.65 for a Championship).
    const horses = await prisma.horse.findMany({
      where: { id: { in: horseIdsOf(ranking) } },
      select: { id: true, horseXp: true, totalEarnings: true },
    });
    const byId = new Map(horses.map(h => [h.id, h]));
    expect(horseIdsOf(ranking).map(id => byId.get(id).horseXp)).toEqual([10, 5, 3, ...Array(9).fill(1)]);
    expect(horseIdsOf(ranking).map(id => Number(byId.get(id).totalEarnings))).toEqual(results.map(r => r.prize));
    const prestige = await prisma.horsePrestigeEvent.findMany({
      where: { showId: event.showId },
      orderBy: { placement: 'asc' },
      select: { eventClass: true, prestigeAwarded: true },
    });
    expect(prestige.slice(0, 4)).toEqual(
      [18, 11, 7, 0].map(prestigeAwarded => ({ eventClass: 'championship', prestigeAwarded })),
    );

    // A second run finds nothing to pay.
    await letGracePass(event);
    expect(await run(event)).toBeNull();
    await expectPaidOnce(event, ranking, [1500, 900, 600]);
  }, 180_000);

  it.each([
    ['championship', 250, [250]],
    ['qualifier', 100, [125, 75]],
    ['championship', 250, [313, 187]],
    ['prestigeInvitational', 500, [750, 450, 300]],
    // Equoria-2xni0.6: the game opens these in Conformation only; a ridden one still burns nothing.
    ['registryChampionship', 250, [375, 225, 150]],
  ])(
    'a short %s at %i EQ pays its whole pot: %j',
    async (eventClass, entryFee, prizes) => {
      const event = await fx.buildEvent({ eventClass, entryFee, entrantCount: prizes.length });
      expect(await run(event)).toBeNull();

      const results = await resultsOf(event);
      expect(results.map(r => r.prize)).toEqual(prizes);
      const ranking = results.map(r => event.entrants.find(e => e.horse.id === r.horseId));
      await expectPaidOnce(event, ranking, prizes);
      expect(await coinsOf(event)).toBe(prizes.length * entryFee);
      await expectNothingHeld(event);
      // Fewer than five horses: prizes, but no Prestige (Q-DESK-767).
      const prestige = await prisma.horsePrestigeEvent.findMany({ where: { showId: event.showId } });
      expect(prestige.map(p => [p.prestigeValid, p.prestigeAwarded])).toEqual(prizes.map(() => [false, 0]));
    },
    120_000,
  );

  it('an event nobody entered ends with nothing held and nobody paid', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 0 });
    expect(await run(event)).toBeNull();
    await expectNothingHeld(event);
    expect(await resultsOf(event)).toEqual([]);
  }, 60_000);

  it('two runs at once pay each place once', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 3 });
    expect(await raceBehindLock(barrierClient, showRowLock(event), [() => run(event), () => run(event)])).toEqual([
      null,
      null,
    ]);
    const results = await resultsOf(event);
    const ranking = results.map(r => event.entrants.find(e => e.horse.id === r.horseId));
    await expectPaidOnce(event, ranking, [375, 225, 150]);
    expect(await coinsOf(event)).toBe(750);
    await expectNothingHeld(event);
  }, 120_000);
});

describe('a run that stopped after its first payment', () => {
  // Two horses are the short field: the share of the horse still to pay must not be stranded.
  it.each([
    [2, [313, 187]],
    [4, [500, 300, 200]],
  ])(
    '%i horses: two recoveries at once finish it, and each place is paid once',
    async (entrantCount, prizes) => {
      const event = await fx.buildEvent({ entryFee: 250, entrantCount });
      const ranking = await runPayingOnlyTheWinner(event);
      expect(await payoutsTo(event, ranking[0])).toEqual([prizes[0]]);
      expect(await payoutsTo(event, ranking[1])).toEqual([]);
      expect(await coinsOf(event)).toBe(entrantCount * 250);

      await setWinnings(ranking.slice(1), 0);
      expect(await raceBehindLock(barrierClient, playerRowsLock(event), [() => run(event), () => run(event)])).toEqual([
        null,
        null,
      ]);

      await expectPaidOnce(event, ranking, prizes);
      expect((await resultsOf(event)).slice(0, prizes.length).map(r => r.prize)).toEqual(prizes);
      expect(await coinsOf(event)).toBe(entrantCount * 250);
      await expectNothingHeld(event);

      await letGracePass(event);
      expect(await run(event)).toBeNull();
      await expectPaidOnce(event, ranking, prizes);
    },
    180_000,
  );

  it('a placed horse that is gone still pays the player who entered it, once', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 2 });
    const ranking = await runPayingNobody(event);
    await prisma.horse.delete({ where: { id: ranking[0].horse.id } });
    await setWinnings([ranking[1]], 0);

    expect(await run(event)).toBeNull();
    await expectPaidOnce(event, ranking, [313, 187]);
    expect(await coinsOf(event)).toBe(500);
    await expectNothingHeld(event);

    await letGracePass(event);
    expect(await run(event)).toBeNull();
    await expectPaidOnce(event, ranking, [313, 187]);
    const { xp } = await prisma.user.findUnique({ where: { id: ranking[0].owner.id }, select: { xp: true } });
    expect(xp).toBe(20);
  }, 180_000);

  it('a placed horse sold before the payout pays the player who entered it, not the buyer', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 3 });
    const ranking = await runPayingNobody(event);
    await setWinnings(ranking, 0);
    const [buyer] = await market.makePlayers(1);
    await market.buy(buyer, ranking[0].horse);
    market.ids.horse.push(ranking[0].horse.id);
    const [sellerHad, buyerHad] = [await moneyOf(ranking[0].owner.id), await moneyOf(buyer.id)];

    expect(await run(event)).toBeNull();
    expect(await payoutsTo(event, ranking[0])).toEqual([375]);
    expect(await moneyOf(ranking[0].owner.id)).toBe(sellerHad + 375);
    expect(await payoutsTo(event, { owner: buyer })).toEqual([]);
    expect(await moneyOf(buyer.id)).toBe(buyerHad);
    expect(await moneyOf(ranking[1].owner.id)).toBe(225);
    expect(await moneyOf(ranking[2].owner.id)).toBe(150);
    await expectNothingHeld(event);
  }, 180_000);
});

describe('a quarantined event', () => {
  it('never paid: Diagnose and Test run plan the same prizes, and two Run Shows pay them once', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 2 });
    await quarantine(event);
    const actor = { id: event.entrants[0].owner.id, role: 'owner' };

    const tested = await testRunQuarantinedShow(event.showId, { actor });
    expect(tested).toMatchObject({
      passed: true,
      kind: 'unexecuted',
      prizeToPlacings: 500,
      unpaidPrizeShareToHost: 0,
      entryFeesToHost: 0,
      coinsIn: 500,
      coinsOut: 500,
    });
    expect(tested.placements.map(p => p.prize)).toEqual([313, 187]);
    expect(await readShow(event.showId)).toMatchObject({ status: 'quarantined', feeEscrow: 500, prizeEscrow: 0 });
    const { report } = await diagnoseQuarantinedShow(event.showId);
    expect(report).toMatch(/Placement 1: .*prize 313\n- Placement 2: .*prize 187\n/);
    expect(report).toContain('Unpaid prize share back to host: 0; entry fees to host: 0');

    const ranking = await savedRanking(event);
    const outcomes = await raceBehindLock(barrierClient, playerRowsLock(event), [
      () => outcomeOf(runQuarantinedShow(event.showId, { actor })),
      () => outcomeOf(runQuarantinedShow(event.showId, { actor })),
    ]);
    expect(outcomes.filter(o => o.value)).toEqual([
      { value: { showId: event.showId, status: 'completed', settled: 2 } },
    ]);
    expect(outcomes.find(o => o.error).error).toMatchObject({ statusCode: 409, code: 'showNotQuarantined' });
    await expectPaidOnce(event, ranking, [313, 187]);
    expect(await coinsOf(event)).toBe(500);
    await expectNothingHeld(event);
  }, 180_000);

  it('half paid: Run Show pays only what is left', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 2 });
    const ranking = await runPayingOnlyTheWinner(event);
    await setWinnings([ranking[1]], 0);
    await quarantine(event);
    const actor = { id: ranking[0].owner.id, role: 'owner' };

    expect(await testRunQuarantinedShow(event.showId, { actor })).toMatchObject({
      passed: true,
      kind: 'halfSettled',
      prizeToPlacings: 187,
      unpaidPrizeShareToHost: 0,
      entryFeesToHost: 0,
    });
    expect(await runQuarantinedShow(event.showId, { actor })).toMatchObject({ status: 'completed', settled: 1 });
    await expectPaidOnce(event, ranking, [313, 187]);
    expect(await coinsOf(event)).toBe(500);
    await expectNothingHeld(event);
  }, 180_000);
});

describe('a cancelled event', () => {
  it('gives every fee back once, and a run already waiting for it pays nothing', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 3 });
    const held = await holdLock(barrierClient, showRowLock(event));
    let cancelling;
    let running;
    try {
      cancelling = outcomeOf(cancelShowByOwner(event.showId));
      await held.waitForQueued(1);
      running = run(event);
      await held.waitForQueued(2);
    } finally {
      await held.release();
    }
    expect(await cancelling).toEqual({
      value: { showId: event.showId, refundedEntries: 3, feesRefunded: 750, prizeReturned: 0 },
    });
    expect(await running).toBeNull();

    expect(await readShow(event.showId)).toMatchObject({ status: 'cancelled', prizeEscrow: 0, feeEscrow: 0 });
    for (const entrant of event.entrants) {
      expect(await moneyOf(entrant.owner.id)).toBe(250);
      expect(await payoutsTo(event, entrant)).toEqual([]);
    }
    expect(await resultsOf(event)).toEqual([]);
    expect(await run(event)).toBeNull();
    expect(await coinsOf(event)).toBe(750);
  }, 120_000);

  it('an event that has paid can no longer be cancelled', async () => {
    const event = await fx.buildEvent({ entryFee: 250, entrantCount: 1 });
    expect(await run(event)).toBeNull();
    await expect(cancelShowByOwner(event.showId)).rejects.toMatchObject({ code: 'showAlreadyRun' });
    expect(await coinsOf(event)).toBe(250);
  }, 60_000);
});

describe('an old show whose host is gone is not an event: its fees still burn', () => {
  /** A player's show, prize 1,000 and three fees of 100 in escrow, whose host was then erased. */
  async function hostGoneShow() {
    const show = await fx.funded.buildClosedShow({ prize: 1000, entryFee: 100, entrantCount: 3 });
    await prisma.show.update({
      where: { id: show.showId },
      data: { hostUserId: null, createdByUserId: null },
    });
    expect(await coinsOf(show)).toBe(1300);
    return show;
  }

  /** The placings share the prize and the total falls by exactly the fees. */
  async function expectFeesBurned(show, ranking) {
    await expectPaidOnce(show, ranking, [500, 300, 200]);
    expect(await coinsOf(show)).toBe(1000);
    await expectNothingHeld(show);
  }

  it('in the nightly run', async () => {
    const show = await hostGoneShow();
    expect(await run(show)).toBeNull();
    const ranking = (await resultsOf(show)).map(r => show.entrants.find(e => e.horse.id === r.horseId));
    await expectFeesBurned(show, ranking);
  }, 120_000);

  it('in a recovery, which still finishes', async () => {
    const show = await hostGoneShow();
    const ranking = await runPayingOnlyTheWinner(show);
    await setWinnings(ranking.slice(1), 0);
    expect(await run(show)).toBeNull();
    await expectFeesBurned(show, ranking);
  }, 120_000);

  it('in Run Show', async () => {
    const show = await hostGoneShow();
    await quarantine(show);
    const actor = { id: show.entrants[0].owner.id, role: 'owner' };
    expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({
      passed: true,
      prizeToPlacings: 1000,
      entryFeesToHost: 300,
    });
    const ranking = await savedRanking(show);
    expect(await runQuarantinedShow(show.showId, { actor })).toMatchObject({ status: 'completed' });
    await expectFeesBurned(show, ranking);
  }, 120_000);
});

describe('a Conformation Championship', () => {
  it('pays each age class its own fees, with the ordinary Horse Points', async () => {
    const show = await conformation.makeShow(250);
    const aged = years => ({ dateOfBirth: birthDateForAge(years), age: years });
    const entrants = [];
    for (const [years, score] of [
      [8, 95],
      [8, 75],
      [8, 55],
      [1, 70],
    ]) {
      const entrant = await conformation.makeEntrant({ score, money: 250, horse: aged(years) });
      await conformation.enter(show, entrant);
      entrants.push(entrant);
    }
    await prisma.show.update({
      where: { id: show.id },
      data: {
        prestigeEventClass: 'championship',
        prestigeOccurrenceKey: `championship/${prefix}-${show.id}/conformation/Conformation`,
      },
    });
    await conformation.close(show);
    const event = { showId: show.id, entrants };
    expect(await coinsOf(event)).toBe(1000);

    await executeConformationShow(show.id, { now: new Date(), rng: evenLuck });

    expect(await Promise.all(entrants.map(e => moneyOf(e.owner.id)))).toEqual([375, 225, 150, 250]);
    expect((await prizesOf(show.id)).sort((a, b) => b - a)).toEqual([375, 250, 225, 150]);
    expect(await coinsOf(event)).toBe(1000);
    await expectNothingHeld(event);
    const horses = await prisma.horse.findMany({
      where: { id: { in: horseIdsOf(entrants) } },
      orderBy: { id: 'asc' },
      select: { horseXp: true },
    });
    expect(horses.map(h => h.horseXp)).toEqual([10, 5, 3, 10]);
  }, 120_000);
});

describe('a Registry Championship (Equoria-2xni0.6)', () => {
  it('has a winner in each age class, paid from its own fees, and pays who entered a horse since sold', async () => {
    const breedId = await defaultTestBreedId(prisma);
    const show = await conformation.makeShow(250, registryChampionshipColumns(breedId));
    const entrants = [];
    for (const [years, score] of [
      [8, 95],
      [8, 75],
      [8, 55],
      [1, 70],
    ]) {
      const horse = { breed: { connect: { id: breedId } }, dateOfBirth: birthDateForAge(years), age: years };
      const entrant = await conformation.makeEntrant({ score, money: 250, horse });
      await giveRank(entrant.horse.id, 'accomplished', conformationScope);
      await conformation.enter(show, entrant);
      entrants.push(entrant);
    }
    const event = { showId: show.id, entrants };
    expect(await readShow(show.id)).toMatchObject({ prizeEscrow: 0, feeEscrow: 1000 });
    const buyer = await conformation.makePlayer(0);
    await prisma.horse.update({ where: { id: entrants[0].horse.id }, data: { userId: buyer.id } });
    await conformation.close(show);

    await executeConformationShow(show.id, { now: new Date(), rng: evenLuck });

    expect(await Promise.all(entrants.map(e => moneyOf(e.owner.id)))).toEqual([375, 225, 150, 250]);
    expect(await moneyOf(buyer.id)).toBe(0);
    expect((await resultsOf(event)).map(r => r.placement)).toEqual([1, 1, 2, 3]);
    await expectNothingHeld(event);
  }, 120_000);
});
