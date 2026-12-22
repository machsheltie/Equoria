/**
 * A Conformation Show's placings pay coins and player experience (Equoria-cjz1j.1;
 * owner rulings Q-DESK-881, Q-DESK-986, Q-DESK-1054).
 *
 * The game's own Conformation Show (no host, no creator, no club) pays every entry fee
 * back out, 50/30/20, a short field sharing the whole pot like a game Parade; every
 * Conformation Show gives the top three players 20/15/10 experience. Settlement used
 * to burn those fees and give no experience. A show that holds no fees moves no coins.
 *
 * Real entry transaction, real settlement, real database; the luck source is the only
 * seam. Failures are forced inside Postgres, never by a stand-in.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeConformationShow, settleDueConformationShows } from '../services/conformationShowService.mjs';
import { repairVanishedShareOwnerXp } from '../shows/vanishedShare.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  expectNothingHeld,
  experience,
  experienceOf,
  ledgerOf,
  moneyOf,
  monthlyEarningsOf,
  prizesOf,
  readShow,
  regions,
  resultsOf,
  winningsOf,
} from './helpers/conformationPayoutFixtures.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const intMax = 2147483647;
const startMoney = 1000;
const fee = 100;

const fixtures = createConformationPayoutFixtures('TestFixture-cjz1jpay');
const settle = (show, now = new Date()) => executeConformationShow(show.id, { now, rng: evenLuck });

afterAll(() => fixtures.cleanup(), 60000);

describe('the held fees go back out to the top three', () => {
  it('five horses: 250/150/100, with every record of the prize agreeing', async () => {
    const { show, entrants } = await fixtures.makeDueShow(5, fee);

    await settle(show);

    expect((await resultsOf(show.id)).map(r => r.horseId)).toEqual(entrants.map(e => e.horse.id));
    expect(await prizesOf(show.id)).toEqual([250, 150, 100, 0, 0]);
    const won = [250, 150, 100, 0, 0];
    for (const [i, { owner, horse }] of entrants.entries()) {
      expect(await moneyOf(owner.id)).toBe(startMoney - fee + won[i]);
      expect(await winningsOf(horse.id)).toBe(won[i]);
      expect(await monthlyEarningsOf(owner.id)).toBe(won[i]);
      expect(await ledgerOf(show.id, 'showPayoutPrize', owner.id)).toEqual(won[i] ? [won[i]] : []);
    }
    // What the entries put into the escrow account is what the prizes took out of it.
    expect(await ledgerOf(show.id, 'showEntryFeeEscrow')).toEqual([100, 100, 100, 100, 100]);
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([250, 150, 100]);
    await expectNothingHeld(show.id);
  }, 120000);

  it.each([
    [2, fee, [125, 75]],
    [1, fee, [100]],
    // 99 EQ: 30% and 20% round down to 29 and 19, and the winner takes the rest.
    [3, 33, [51, 29, 19]],
  ])(
    '%i horse(s) at %i EQ pay out the whole pot',
    async (count, entryFee, expected) => {
      const { show, entrants } = await fixtures.makeDueShow(count, entryFee);

      await settle(show);

      expect(await prizesOf(show.id)).toEqual(expected);
      expect(expected.reduce((sum, p) => sum + p, 0)).toBe(count * entryFee);
      for (const [i, { owner }] of entrants.entries()) {
        expect(await moneyOf(owner.id)).toBe(startMoney - entryFee + expected[i]);
      }
      await expectNothingHeld(show.id);
    },
    120000,
  );
});

describe('player experience', () => {
  it('is 20, 15 and 10 for the top three, once each, and none for fourth; Horse Points are not doubled', async () => {
    const { show, entrants } = await fixtures.makeDueShow(5, fee);

    await settle(show);

    const earned = await Promise.all(entrants.map(e => experienceOf(e.owner.id)));
    expect(earned).toEqual([experience(20), experience(15), experience(10), experience(), experience()]);
    expect((await resultsOf(show.id)).map(r => r.horsePointsAwarded)).toEqual([10, 5, 3, 1, 1]);
    // The nightly repair of placings whose horse was gone finds nothing to give again.
    expect(await repairVanishedShareOwnerXp({ showIds: [show.id] })).toBe(0);
    expect(await experienceOf(entrants[0].owner.id)).toEqual(experience(20));
  }, 120000);

  it('one player with two placed horses gets both prizes and both awards', async () => {
    const show = await fixtures.makeShow(fee);
    const first = await fixtures.makeEntrant({ score: 95 });
    const second = await fixtures.makeEntrant({ score: 80, owner: first.owner });
    const third = await fixtures.makeEntrant({ score: 65 });
    for (const entrant of [first, second, third]) {
      await fixtures.enter(show, entrant);
    }
    await fixtures.close(show);

    await settle(show);

    expect(await moneyOf(first.owner.id)).toBe(startMoney - 2 * fee + 150 + 90);
    expect(await monthlyEarningsOf(first.owner.id)).toBe(240);
    expect(await experienceOf(first.owner.id)).toEqual(experience(20, 15));
    expect(await experienceOf(third.owner.id)).toEqual(experience(10));
    await expectNothingHeld(show.id);
  }, 120000);
});

describe('who is paid', () => {
  it('a horse sold after entry: the seller gets the coins and experience, the horse keeps its winnings', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, fee);
    const buyer = await fixtures.makePlayer(startMoney);
    const [{ owner: seller, horse }] = entrants;
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });

    await settle(show);

    expect(await moneyOf(seller.id)).toBe(startMoney - fee + 150);
    expect(await experienceOf(seller.id)).toEqual(experience(20));
    expect(await moneyOf(buyer.id)).toBe(startMoney);
    expect(await experienceOf(buyer.id)).toEqual(experience());
    expect(await winningsOf(horse.id)).toBe(150);
    expect((await resultsOf(show.id))[0].entrantUserId).toBe(seller.id);
  }, 120000);

  it('a horse withdrawn after the hold has its fee back in full, and the rest share what is left', async () => {
    const { show, entrants } = await fixtures.makeDueShow(4, fee);
    const [lost, ...kept] = entrants;
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: { walk: 70 } } });

    const runNight = new Date();
    expect(await settle(show, runNight)).toEqual([]);
    expect(await readShow(show.id)).toMatchObject({ status: 'closed', feeEscrow: 4 * fee });
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);

    await settle(show, new Date(runNight.getTime() + 7 * dayMs + 60 * 1000));

    expect(await moneyOf(lost.owner.id)).toBe(startMoney);
    expect(await experienceOf(lost.owner.id)).toEqual(experience());
    expect(await Promise.all(kept.map(e => moneyOf(e.owner.id)))).toEqual([1050, 990, 960]);
    const withdrawn = (await resultsOf(show.id)).find(r => r.horseId === lost.horse.id);
    expect(withdrawn).toMatchObject({ placement: null, prizeWon: null });
    await expectNothingHeld(show.id);
  }, 120000);

  it('every horse withdrawn: all fees go back and the show completes', async () => {
    const { show, entrants } = await fixtures.makeDueShow(2, fee);
    for (const { horse } of entrants) {
      await prisma.horse.update({ where: { id: horse.id }, data: { gaitScores: { walk: 70 } } });
    }
    const runNight = new Date();
    await settle(show, runNight);
    expect(await settle(show, new Date(runNight.getTime() + 7 * dayMs + 60 * 1000))).toEqual([]);

    for (const { owner } of entrants) {
      expect(await moneyOf(owner.id)).toBe(startMoney);
    }
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('a horse gone during the hold keeps its place: its entrant is paid and the show completes', async () => {
    const { show, entrants } = await fixtures.makeDueShow(4, fee);
    const [gone, second, broken, fourth] = entrants;
    await prisma.horse.update({ where: { id: broken.horse.id }, data: { conformationScores: { head: 60 } } });
    const runNight = new Date();
    await settle(show, runNight);
    await prisma.horse.delete({ where: { id: gone.horse.id } });
    await prisma.horse.update({ where: { id: broken.horse.id }, data: { conformationScores: regions(65) } });

    await settle(show, new Date(runNight.getTime() + dayMs));

    expect(await moneyOf(gone.owner.id)).toBe(startMoney - fee + 200);
    expect(await experienceOf(gone.owner.id)).toEqual(experience(20));
    expect((await resultsOf(show.id)).map(r => [r.horseId, r.placement, Number(r.prizeWon)])).toEqual([
      [second.horse.id, 2, 120],
      [broken.horse.id, 3, 80],
      [fourth.horse.id, 4, 0],
    ]);
    // The nightly repair must not give the entrant's experience a second time.
    expect(await repairVanishedShareOwnerXp({ showIds: [show.id] })).toBe(0);
    expect(await experienceOf(gone.owner.id)).toEqual(experience(20));
    await expectNothingHeld(show.id);
  }, 120000);
});

describe('exactly once', () => {
  it('a failure after the first payment leaves everything as it was; the next run pays once', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, fee);
    const [first, second, third] = entrants;
    // The second horse's lifetime winnings are at the Int maximum: adding its prize
    // overflows inside Postgres, after the winner has been paid.
    await prisma.horse.update({ where: { id: second.horse.id }, data: { totalEarnings: intMax } });

    const failure = await settle(show).then(
      () => null,
      error => error.message,
    );
    expect(failure).toMatch(/int4|integer|out of range/i);

    expect(await readShow(show.id)).toMatchObject({ status: 'open', feeEscrow: 3 * fee, prizeEscrow: 0, prize: 0 });
    expect(await resultsOf(show.id)).toEqual([]);
    for (const { owner } of entrants) {
      expect(await moneyOf(owner.id)).toBe(startMoney - fee);
      expect(await experienceOf(owner.id)).toEqual(experience());
    }
    expect(await winningsOf(first.horse.id)).toBe(0);
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);

    await prisma.horse.update({ where: { id: second.horse.id }, data: { totalEarnings: 0 } });
    // The nightly job picks the show up again by itself.
    expect(await settleDueConformationShows({ showIds: [show.id], rng: evenLuck })).toBe(1);
    expect(await settleDueConformationShows({ showIds: [show.id], rng: evenLuck })).toBe(0);
    await expect(settle(show)).rejects.toThrow('Show already executed');

    expect(await moneyOf(first.owner.id)).toBe(startMoney - fee + 150);
    expect(await moneyOf(second.owner.id)).toBe(startMoney - fee + 90);
    expect(await moneyOf(third.owner.id)).toBe(startMoney - fee + 60);
    expect(await experienceOf(first.owner.id)).toEqual(experience(20));
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([150, 90, 60]);
    await expectNothingHeld(show.id);
  }, 120000);

  it('an escrow that cannot cover the prizes pays nobody', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, fee);
    const [first, , third] = entrants;
    await prisma.horse.update({ where: { id: third.horse.id }, data: { gaitScores: { walk: 70 } } });
    const runNight = new Date();
    await settle(show, runNight);
    // The show holds less than the fee it must give back.
    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: fee - 1 } });
    try {
      await expect(settle(show, new Date(runNight.getTime() + 7 * dayMs + 60 * 1000))).rejects.toThrow(/fees/);
      expect(await readShow(show.id)).toMatchObject({ status: 'closed', feeEscrow: fee - 1, prizeEscrow: 0 });
      expect(await moneyOf(first.owner.id)).toBe(startMoney - fee);
      expect(await moneyOf(third.owner.id)).toBe(startMoney - fee);
      expect(await resultsOf(show.id)).toEqual([]);
    } finally {
      await prisma.show.updateMany({ where: { id: show.id, status: 'closed' }, data: { feeEscrow: 3 * fee } });
    }
  }, 120000);
});

describe('shows that hold no fees, or whose fees belong to a creator', () => {
  it('a free show moves no coins and records no prize, but gives experience', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, 0);

    await settle(show);

    expect(await prizesOf(show.id)).toEqual([null, null, null]);
    for (const { owner, horse } of entrants) {
      expect(await moneyOf(owner.id)).toBe(startMoney);
      expect(await winningsOf(horse.id)).toBe(0);
      expect(await prisma.userTransaction.count({ where: { userId: owner.id } })).toBe(0);
    }
    expect(await experienceOf(entrants[0].owner.id)).toEqual(experience(20));
    expect((await readShow(show.id)).prize).toBe(0);
    await expectNothingHeld(show.id);
  }, 120000);

  it('a horse gone from a free show still earns its player the experience for its place (Q-DESK-987)', async () => {
    const { show, entrants } = await fixtures.makeDueShow(3, 0);
    const [gone, second, broken] = entrants;
    await prisma.horse.update({ where: { id: broken.horse.id }, data: { conformationScores: { head: 60 } } });
    const runNight = new Date();
    await settle(show, runNight);
    await prisma.horse.delete({ where: { id: gone.horse.id } });
    await prisma.horse.update({ where: { id: broken.horse.id }, data: { conformationScores: regions(65) } });

    await settle(show, new Date(runNight.getTime() + dayMs));

    expect(await experienceOf(gone.owner.id)).toEqual(experience(20));
    expect(await experienceOf(second.owner.id)).toEqual(experience(15));
    expect(await experienceOf(broken.owner.id)).toEqual(experience(10));
    expect(await moneyOf(gone.owner.id)).toBe(startMoney);
    expect((await resultsOf(show.id)).map(r => [r.horseId, r.placement, r.prizeWon])).toEqual([
      [second.horse.id, 2, null],
      [broken.horse.id, 3, null],
    ]);
    // The nightly repair must not give it a second time.
    expect(await repairVanishedShareOwnerXp({ showIds: [show.id] })).toBe(0);
    expect(await experienceOf(gone.owner.id)).toEqual(experience(20));
    await expectNothingHeld(show.id);
  }, 120000);

  it('a show with a creator still sends its fees to the creator', async () => {
    const creator = await fixtures.makePlayer(startMoney);
    const { show, entrants } = await fixtures.makeDueShow(3, fee, { createdByUserId: creator.id });

    await settle(show);

    expect(await moneyOf(creator.id)).toBe(startMoney + 3 * fee);
    expect(await prizesOf(show.id)).toEqual([null, null, null]);
    expect(await moneyOf(entrants[0].owner.id)).toBe(startMoney - fee);
    expect(await ledgerOf(show.id, 'showPayoutPrize')).toEqual([]);
    expect(await experienceOf(entrants[0].owner.id)).toEqual(experience(20));
    await expectNothingHeld(show.id);
  }, 120000);
});
