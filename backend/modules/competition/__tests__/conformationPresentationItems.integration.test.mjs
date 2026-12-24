/**
 * The four grooming products in a Conformation Show (Equoria-gfgdh; owner ruling
 * Q-DESK-975 A): Coat Oil 4, Mane and Tail Conditioner 3, Braiding Bands 3 and
 * Whitener 3 fill the Items part of Presentation, at most 10 points together. A
 * product counts on the day it is used and the next six, in Eastern game days, judged
 * on the night the show was due. Parades and ridden shows do not read them.
 *
 * Real settlement, real paid entries, real database. The products are written on the
 * horse's tack document as `groomingProducts.<key>.usedAt`; nothing in the game writes
 * them yet. The only seam is the luck source.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import {
  calculateConformationShowScore,
  executeConformationShow,
  settleDueConformationShows,
} from '../services/conformationShowService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  moneyOf,
  readShow,
  regions,
  resultsOf,
} from './helpers/conformationPayoutFixtures.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';

const prefix = 'TestFixture-gfgdh';
const fixtures = createConformationPayoutFixtures(prefix);
const ridden = createFundedShowFixtures(`${prefix}r`);
const own = createCleanupTracker();
const uid = () => randomBytes(5).toString('hex');

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const today = gameDayIndex(new Date());
/** An instant on an Eastern game day: `hours` after its midnight. */
const at = (dayIndex, hours) => new Date(startOfGameDayIndex(dayIndex).getTime() + hours * hourMs);
const noonOf = dayIndex => at(dayIndex, 12);
/** The products a horse carries, each used at the instant given. */
const used = products =>
  Object.fromEntries(Object.entries(products).map(([key, when]) => [key, { usedAt: when.toISOString() }]));
const allFour = when => used({ coatOil: when, maneTailConditioner: when, braidingBands: when, whitener: when });

/** Enter horses with these tack documents in one paid game show; `close` makes it due tonight. */
async function showWith(tacks, { entryFee = 20 } = {}) {
  const show = await fixtures.makeShow(entryFee);
  const entrants = [];
  for (const tack of tacks) {
    const entrant = await fixtures.makeEntrant({ horse: { tack } });
    await fixtures.enter(show, entrant);
    entrants.push(entrant);
  }
  await fixtures.close(show);
  return { show, entrants };
}

/** The stored score inputs of each entrant, in the order entered. */
async function inputsOf(show, entrants) {
  const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
  return entrants.map(({ horse }) => {
    const row = byHorse.get(horse.id);
    return { ...row.scoreInputs, score: Number(row.score) };
  });
}

/** Everything in Presentation but the Items part, from the stored parts. */
const presentationWithoutItems = i =>
  i.showHandling.points + i.turnout.points + i.readiness.familiarityPoints + i.readiness.foalPoints;

afterAll(async () => {
  await own.run();
  await ridden.cleanup();
  await fixtures.cleanup();
}, 120000);

describe('grooming products fill the Items part of Presentation (Q-DESK-975)', () => {
  it('1. Coat Oil active on the show night gives 4, and the stored score matches a recalculation', async () => {
    const { show, entrants } = await showWith([
      { groomingProducts: used({ coatOil: noonOf(today - 1) }) },
      { saddle: 'dressage-saddle' },
    ]);
    await executeConformationShow(show.id, { rng: evenLuck });

    const [oiled, untreated] = await inputsOf(show, entrants);
    expect(oiled.itemsPoints).toBe(4);
    expect(oiled.items).toEqual({ points: 4, products: ['coatOil'] });
    expect(oiled.presentation).toBeCloseTo(presentationWithoutItems(oiled) + 4, 9);
    // 0.5x70 + 0.2x69.5 + 0.15xPresentation + 10 + 0.05x50, then health 0% and luck 6%.
    const base = 35 + 13.9 + 0.15 * (presentationWithoutItems(oiled) + 4) + 10 + 2.5;
    expect(oiled.base).toBeCloseTo(base, 9);
    expect(oiled.score).toBe(Math.round(base * 1.06));

    // An untreated horse still scores 0 there.
    expect(untreated.itemsPoints).toBe(0);
    expect(untreated.presentation).toBeCloseTo(presentationWithoutItems(untreated), 9);
    for (const stored of [oiled, untreated]) {
      expect(calculateConformationShowScore(stored)).toMatchObject({
        finalScore: stored.score,
        itemsPoints: stored.itemsPoints,
      });
    }
  }, 120000);

  it('2. all four give 10, not 13, and the halter and lead rope still add their points on top', async () => {
    const { show, entrants } = await showWith([
      { halter: 'show-halter', leadRope: 'show-lead-rope', groomingProducts: allFour(noonOf(today - 1)) },
    ]);
    await executeConformationShow(show.id, { rng: evenLuck });

    const [stored] = await inputsOf(show, entrants);
    expect(stored.itemsPoints).toBe(10);
    expect(stored.presentation).toBeCloseTo(presentationWithoutItems(stored) + 10, 9);
    expect(stored.tackPoints).toBe(10);
    expect(stored.score).toBe(Math.round((stored.base + 10) * 1.06));
  }, 120000);

  it('3. counts from the day of use through six days later, in Eastern days', async () => {
    // The show is due tonight, so `today` is its run date. 11:30 pm Eastern is already the
    // next date in UTC, so a week counted in UTC gets the second and third horse wrong.
    const { show, entrants } = await showWith([
      { groomingProducts: used({ coatOil: at(today - 6, 0.5) }) },
      { groomingProducts: used({ coatOil: at(today - 6, -0.5) }) },
      { groomingProducts: used({ coatOil: at(today + 1, -0.5) }) },
      { groomingProducts: used({ coatOil: at(today + 1, 0.5) }) },
    ]);
    await executeConformationShow(show.id, { rng: evenLuck });

    const points = (await inputsOf(show, entrants)).map(i => i.itemsPoints);
    // Six days before; seven days before; the run date itself; the day after it.
    expect(points).toEqual([4, 0, 4, 0]);
  }, 120000);

  it('4. a run two days late gives the same points for products used before the scheduled night', async () => {
    const scheduled = today - 2;
    // Six days before the scheduled night (eight before the late run), and the day after it.
    const tack = { groomingProducts: used({ coatOil: noonOf(scheduled - 6), whitener: noonOf(scheduled + 1) }) };
    const itemsAt = async now => {
      const { show, entrants } = await showWith([tack]);
      const closeDate = noonOf(scheduled - 1);
      await prisma.show.update({
        where: { id: show.id },
        data: { openDate: noonOf(scheduled - 8), closeDate, runDate: closeDate },
      });
      await executeConformationShow(show.id, { now, rng: evenLuck });
      return (await inputsOf(show, entrants))[0].items;
    };
    const onTime = await itemsAt(at(scheduled, 3));
    const late = await itemsAt(at(scheduled + 2, 3));
    expect(onTime).toEqual({ points: 4, products: ['coatOil'] });
    expect(late).toEqual(onTime);
  }, 120000);

  it('5. a held class keeps the points of its run night; one frozen without product data gets 0', async () => {
    const treated = { groomingProducts: used({ coatOil: noonOf(today - 1) }) };
    const holdOne = async () => {
      const { show, entrants } = await showWith([treated, treated]);
      const [, broken] = entrants;
      await prisma.horse.update({ where: { id: broken.horse.id }, data: { conformationScores: { head: 60 } } });
      expect(await settleDueConformationShows({ showIds: [show.id], rng: evenLuck })).toBe(0);
      expect((await readShow(show.id)).stagedOrdering.kind).toBe('conformationHold');
      return { show, entrants };
    };
    const release = async ({ show, entrants }) => {
      await prisma.horse.update({ where: { id: entrants[1].horse.id }, data: { conformationScores: regions(60) } });
      const now = new Date(Date.now() + dayMs);
      expect(await settleDueConformationShows({ now, showIds: [show.id], rng: evenLuck })).toBe(1);
      return (await inputsOf(show, entrants)).map(i => i.itemsPoints);
    };

    // During the hold one horse gains every product and the other loses its own.
    const kept = await holdOne();
    const [first, second] = kept.entrants;
    await prisma.horse.update({
      where: { id: first.horse.id },
      data: { tack: { groomingProducts: allFour(new Date()) } },
    });
    await prisma.horse.update({ where: { id: second.horse.id }, data: { tack: {} } });
    expect(await release(kept)).toEqual([4, 4]);

    // A class held before products existed recorded none.
    const old = await holdOne();
    const { stagedOrdering } = await readShow(old.show.id);
    await prisma.show.update({
      where: { id: old.show.id },
      data: {
        stagedOrdering: {
          ...stagedOrdering,
          entries: stagedOrdering.entries.map(({ items: _items, ...entry }) => entry),
        },
      },
    });
    expect(await release(old)).toEqual([0, 0]);
  }, 180000);

  it('6. a withdrawn horse gets its fee back; its products and the inventory do not change', async () => {
    const entryFee = 75;
    const tack = { halter: 'show-halter', groomingProducts: allFour(noonOf(today - 1)) };
    const { show, entrants } = await showWith([{}, tack], { entryFee });
    const [, lost] = entrants;
    const inventory = [{ id: 'coat-oil-1', itemId: 'coat-oil', category: 'grooming', name: 'Coat Oil', quantity: 2 }];
    await prisma.user.update({ where: { id: lost.owner.id }, data: { settings: { inventory } } });
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: { walk: 70 } } });

    const runNight = new Date();
    expect(await executeConformationShow(show.id, { now: runNight, rng: evenLuck })).toEqual([]);
    const deadline = new Date(runNight.getTime() + 7 * dayMs + 60 * 1000);
    await executeConformationShow(show.id, { now: deadline, rng: evenLuck });

    const row = (await resultsOf(show.id)).find(r => r.horseId === lost.horse.id);
    expect(row).toMatchObject({ placement: null, scoreInputs: { withdrawn: true } });
    expect(await moneyOf(lost.owner.id)).toBe(1000);
    const horse = await prisma.horse.findUnique({ where: { id: lost.horse.id }, select: { tack: true } });
    expect(horse.tack).toEqual(tack);
    const user = await prisma.user.findUnique({ where: { id: lost.owner.id }, select: { settings: true } });
    expect(user.settings.inventory).toEqual(inventory);
  }, 120000);

  it('7. a Parade and a ridden show score the same with and without the products', async () => {
    const products = allFour(new Date());
    const owner = await ridden.makeUser(0, 'paradeowner');
    const runs = { scoreRng: () => 0.5, statGainRng: () => 0.999 };
    const makeHorse = async (userId, tack, extra = {}) => {
      const horse = await createTestHorse(prisma, {
        name: `${prefix}-t7-${uid()}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(),
        age: 7,
        userId,
        ...careForHealth('Very Good'),
        temperament: 'Calm',
        bondScore: 60,
        conformationScores: regions(72),
        gaitScores: { walk: 70, trot: 69, canter: 70, gallop: 69, gaiting: null },
        tack,
        ...extra,
      });
      own.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), `horse ${horse.id}`);
      return horse;
    };
    const scoreOf = async showId => {
      const [row] = await prisma.competitionResult.findMany({ where: { showId } });
      return { score: Number(row.score), scoreInputs: row.scoreInputs };
    };

    const parade = async tack => {
      const horse = await makeHorse(owner.id, tack);
      const show = await prisma.show.create({
        data: {
          name: `${prefix}-parade-${uid()}`,
          discipline: 'Dressage',
          showType: 'parade',
          entryFee: 0,
          levelMin: 0,
          levelMax: 999,
          prize: 0,
          status: 'open',
          openDate: noonOf(today - 8),
          closeDate: noonOf(today - 1),
          runDate: noonOf(today - 1),
          createdByUserId: owner.id,
        },
      });
      own.add(() => prisma.show.deleteMany({ where: { id: show.id } }), `parade ${show.id}`);
      await prisma.showEntry.create({
        data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 },
      });
      await executeClosedShows({ body: { showIds: [show.id] } }, null, runs);
      return scoreOf(show.id);
    };
    const paradeTack = { decorations: ['show-ribbon'] };
    const plainParade = await parade(paradeTack);
    expect(plainParade.score).toBeGreaterThan(0);
    expect(await parade({ ...paradeTack, groomingProducts: products })).toEqual(plainParade);

    const rideShow = async tack => {
      const { showId } = await ridden.createFundedShow({ prize: 1000, entryFee: 100 });
      const rider = await ridden.makeUser(100, 'entrant');
      const horse = await makeHorse(rider.id, tack, { precision: 80, flexibility: 70, obedience: 60 });
      await giveEligibleRider(
        prisma,
        { horseId: horse.id, userId: rider.id, rider: { personality: 'methodical', starLevel: 'expert' } },
        own,
      );
      expect((await ridden.enter(showId, { owner: rider, horse })).statusCode).toBe(201);
      await ridden.close(showId);
      await executeClosedShows({ body: { showIds: [showId] } }, null, runs);
      return (await scoreOf(showId)).score;
    };
    const riddenTack = { saddle: 'dressage-saddle', bridle: 'double-bridle' };
    const plainRidden = await rideShow(riddenTack);
    expect(plainRidden).toBeGreaterThan(0);
    expect(await rideShow({ ...riddenTack, groomingProducts: products })).toBe(plainRidden);
  }, 180000);

  it('8. unreadable product data scores 0, and the show still settles and pays', async () => {
    const goodDate = noonOf(today - 1).toISOString();
    const { show, entrants } = await showWith([
      { groomingProducts: used({ coatOil: noonOf(today - 1) }) },
      [],
      { groomingProducts: null },
      { groomingProducts: 'coatOil' },
      { groomingProducts: [{ usedAt: goodDate }] },
      { groomingProducts: { coatOil: null, whitener: goodDate, braidingBands: {}, maneTailConditioner: [] } },
      { groomingProducts: { coatOil: { usedAt: 'yesterday' }, whitener: { usedAt: 20261224 } } },
      { groomingProducts: { hoofPolish: { usedAt: goodDate }, constructor: { usedAt: goodDate } } },
    ]);
    expect(await settleDueConformationShows({ showIds: [show.id], rng: evenLuck })).toBe(1);

    const stored = await inputsOf(show, entrants);
    expect(stored.map(i => i.itemsPoints)).toEqual([4, 0, 0, 0, 0, 0, 0, 0]);
    expect(await readShow(show.id)).toMatchObject({ status: 'completed', feeEscrow: 0 });
    const paid = (await resultsOf(show.id)).reduce((sum, r) => sum + Number(r.prizeWon ?? 0), 0);
    expect(paid).toBe(8 * 20);
  }, 180000);
});
