/**
 * Equoria-jyf8c.5: the Prestige ranks a horse is given when a result is written, and by the
 * nightly catch-up. A rank is stored once, for good, on the ledger row that completed it.
 *
 * Points: Q-DESK-766 (300, 1,000, 2,500, 5,000, 10,000, 20,000) and Q-DESK-988 A (Conformation
 * 15, 50, 125, ...). Title points count (Q-DESK-772). What each rank asks for besides points is
 * in horsePrestigeRankRules.test.mjs.
 *
 * Real database, no mocks. `settle` calls the one function every settlement path uses; the
 * shows that really run are in competition/__tests__/prestigeRankSettlement. The catch-up is
 * always handed its horses: without them it judges the whole game.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  checkMemory,
  createPrestigeStable,
  factsOf,
  rankNamesOf,
  ranksOf,
} from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { registryBreedFor } from '../../../__tests__/helpers/schemaRows.mjs';
import { catchUpHorsePrestigeRanks, recordHorsePrestigeTx } from '../index.mjs';
import { judgeHorsePrestigeRanksTx } from '../services/horsePrestigeRanks.mjs';
import {
  championship,
  conformation,
  dressage,
  inHand,
  invitational,
  jumping,
  points,
  qualifier,
  reining,
  seasonal,
  settled,
  times,
} from './prestigeLedgerRows.mjs';

const prefix = 'TestFixture-jyf8c5';
const uid = () => randomBytes(5).toString('hex');
const fx = createPrestigeStable(prefix);
const barrierClient = createBarrierClient();
let owner;

beforeAll(async () => {
  owner = await fx.makePlayer();
}, 60000);

afterEach(checkMemory);

afterAll(async () => {
  try {
    await fx.cleanup(); // ledger rows go with their show, ranks with their horse
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

const newHorse = () => fx.makeHorse(owner);
const { seed } = fx;

/** A finished show of the game, not settled for anybody. */
async function finishedShow({ eventClass = 'regular', showType = 'ridden', discipline = 'Dressage' } = {}) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${uid()}`,
      discipline,
      showType,
      entryFee: 0,
      levelMin: 1,
      levelMax: 1,
      prize: 0,
      runDate: new Date(),
      status: 'completed',
      prestigeEventClass: eventClass,
      prestigeOccurrenceKey: eventClass === 'regular' ? null : `${eventClass}/${prefix}-${uid()}`,
      ...(await registryBreedFor(eventClass)),
    },
  });
  fx.ids.show.push(show.id);
  return show;
}

/** The horse's result in `show`, five horses of five owners, for recordHorsePrestigeTx. */
const resultIn = (show, horse, { placement = 1, settledAt = settled(10) } = {}) => ({
  show,
  field: Array.from({ length: 5 }, (_, i) => ({
    horseId: i + 1 === placement ? horse.id : -(i + 1),
    ownerId: `owner${i}`,
    placement: i + 1,
  })),
  horseId: horse.id,
  settledAt,
});

/** Write one result as a settlement does; returns the id of its ledger row. */
async function settle(horse, kind = {}, result = {}) {
  const show = await finishedShow(kind);
  await prisma.$transaction(tx => recordHorsePrestigeTx(tx, resultIn(show, horse, result)));
  const row = await prisma.horsePrestigeEvent.findFirst({ where: { showId: show.id, horseId: horse.id } });
  return row.id;
}

const settleAll = async (horse, kinds) => {
  for (const [kind, result] of kinds) {
    await settle(horse, kind, result);
  }
};

const catchUp = (...horses) => catchUpHorsePrestigeRanks({ horseIds: horses.map(({ id }) => id) });
const summary = (horsesScanned, horsesUpdated, ranksReached, failed = []) => ({
  horsesScanned,
  horsesUpdated,
  ranksReached,
  failed,
});

const overall = 'overall';
const names = (scope, ...ranks) => ranks.map(rank => `${scope} ${rank}`);
const fiveRanks = ['recognized', 'accomplished', 'distinguished', 'elite', 'renowned'];

/** Points for everything, and results that make the horse Renowned on the last row. */
const renownedCareer = () => [
  points(20000),
  seasonal(1),
  qualifier(1),
  championship(1),
  seasonal(1),
  seasonal(1),
  invitational(1),
];

describe('a result that is written', () => {
  it('at 299 gives nothing, and at 300 Recognized in its discipline and overall, nowhere else', async () => {
    const short = await newHorse();
    await seed(short, points(289));
    await settle(short); // a plain win of five is 10
    expect(await ranksOf(short.id)).toEqual([]);

    const horse = await newHorse();
    await seed(horse, points(290));
    const settledAt = new Date('2026-12-20T08:00:00.000Z');
    const prestigeEventId = await settle(horse, {}, { settledAt });
    const rank = {
      horseId: horse.id,
      rank: 'recognized',
      prestigeEventId,
      prestigeTotal: 300,
      evidence: { results: [], freshMajor: null },
      legendaryPath: null,
      rulesVersion: 'ranks.1',
      reachedAt: settledAt,
    };
    expect(factsOf(await ranksOf(horse.id))).toEqual([
      { ...rank, scopeKey: dressage, showType: 'ridden', discipline: 'Dressage' },
      { ...rank, scopeKey: overall, showType: null, discipline: null },
    ]);
  }, 60000);

  it('in another discipline gives no rank in this one', async () => {
    const horse = await newHorse();
    await seed(horse, points(290));
    await settle(horse, { discipline: 'Reining' });
    expect(await rankNamesOf(horse.id)).toEqual(names(overall, 'recognized'));
  }, 60000);

  it('Conformation has its own points, and its shows add up whatever discipline they name', async () => {
    const [short, horse] = [await newHorse(), await newHorse()];
    const asDressage = { showType: 'conformation', discipline: 'Dressage' };
    await seed(short, points(4, inHand));
    await settle(short, asDressage);
    expect(await ranksOf(short.id)).toEqual([]);

    await seed(horse, points(5, inHand));
    await settle(horse, asDressage);
    expect(await ranksOf(horse.id)).toMatchObject([
      { scopeKey: conformation, showType: 'conformation', discipline: 'Conformation', prestigeTotal: 15 },
    ]);
  }, 60000);

  it('Parades of different disciplines add up to one Parade rank', async () => {
    const horse = await newHorse();
    const parade = discipline => ({ showType: 'parade', discipline });
    await seed(horse, points(145, parade('Dressage')), points(145, parade('Reining')));
    await settle(horse, parade('Racing'));
    expect(await ranksOf(horse.id)).toMatchObject([
      { scopeKey: 'parade/Parade', showType: 'parade', discipline: 'Parade', prestigeTotal: 300 },
      { scopeKey: overall, prestigeTotal: 300 },
    ]);
  }, 60000);

  it('counts the title it earns: 17 placing points and 50 for the title carry 240 over 300', async () => {
    const horse = await newHorse();
    await seed(horse, points(240));
    const prestigeEventId = await settle(horse, { eventClass: 'championship' });
    expect(await ranksOf(horse.id)).toMatchObject([
      { scopeKey: dressage, rank: 'recognized', prestigeEventId, prestigeTotal: 307 },
      { scopeKey: overall, rank: 'recognized', prestigeEventId, prestigeTotal: 307 },
    ]);
  }, 60000);

  it('can give two ranks at once, lowest first, and says which result filled the second', async () => {
    const horse = await newHorse();
    const prestigeEventId = await settle(horse, { ...inHand, eventClass: 'championship' });
    const ranks = await ranksOf(horse.id);
    expect(ranks).toMatchObject([
      { scopeKey: conformation, rank: 'recognized', prestigeEventId, prestigeTotal: 67 },
      { scopeKey: conformation, rank: 'accomplished', prestigeEventId, prestigeTotal: 67 },
    ]);
    expect(ranks[1].evidence.results).toMatchObject([
      { prestigeEventId, eventClass: 'championship', placement: 1, showType: 'conformation' },
    ]);
  }, 60000);

  it('two ranks in a row may name the same result: each list proves its own rank', async () => {
    const horse = await newHorse();
    await seed(horse, points(1000), championship(1));
    await catchUp(horse);
    await seed(horse, points(1500));
    await settle(horse, { eventClass: 'qualifier' });
    // The Championship made it Accomplished. Once a Qualifier can stand for that, it is free for
    // the next rank, and the first list is never rewritten.
    const inDressage = (await ranksOf(horse.id)).filter(r => r.scopeKey === dressage);
    expect(inDressage.map(r => r.rank)).toEqual(['recognized', 'accomplished', 'distinguished']);
    expect(inDressage[2].evidence.results).toEqual(inDressage[1].evidence.results);
    expect(inDressage[1].evidence.results).toHaveLength(1);
  }, 60000);

  it('without a title or credential still gives the rank its points carry it over', async () => {
    const horse = await newHorse();
    await seed(horse, points(975), qualifier(1));
    await catchUp(horse);
    await settle(horse); // 985
    await settle(horse); // 996, the second win in a row
    expect(await rankNamesOf(horse.id)).toEqual([...names(dressage, 'recognized'), ...names(overall, 'recognized')]);
    const prestigeEventId = await settle(horse); // 1,008
    expect((await ranksOf(horse.id)).slice(2)).toMatchObject([
      { scopeKey: dressage, rank: 'accomplished', prestigeEventId, prestigeTotal: 1008 },
      { scopeKey: overall, rank: 'accomplished', prestigeEventId, prestigeTotal: 1008 },
    ]);
  }, 60000);

  it('is judged after every row with a lower number, whatever the times say', async () => {
    const horse = await newHorse();
    const rows = await seed(horse, ...renownedCareer().map(row => ({ ...row, settledAt: settled(20) })));
    await catchUp(horse);
    // The result that made it Renowned is a major event, but not a new one after Renowned.
    const ranks = await ranksOf(horse.id);
    expect(ranks.map(r => `${r.scopeKey} ${r.rank}`)).toEqual(
      fiveRanks.flatMap(rank => [...names(dressage, rank), ...names(overall, rank)]),
    );
    expect(ranks.at(-1)).toMatchObject({ rank: 'renowned', prestigeEventId: rows.at(-1) });

    // A later row is, also when its time is earlier.
    const later = await settle(horse, { eventClass: 'prestigeInvitational' }, { placement: 2, settledAt: settled(2) });
    expect((await ranksOf(horse.id)).slice(ranks.length)).toMatchObject([
      { scopeKey: dressage, rank: 'legendary', prestigeEventId: later, legendaryPath: 'majorEventLegend' },
      { scopeKey: overall, rank: 'legendary', prestigeEventId: later, legendaryPath: 'majorEventLegend' },
    ]);
  }, 60000);

  it('a plain win that makes a third kind Distinguished also completes an overall Legendary', async () => {
    const horse = await newHorse();
    const twoResults = kind => [qualifier(1, kind), championship(1, kind)];
    await seed(
      horse,
      points(18000),
      ...twoResults({}),
      points(2500, jumping),
      ...twoResults(jumping),
      points(2495, reining),
      ...twoResults(reining),
      ...times(3, () => invitational(1)),
      invitational(1, jumping),
      invitational(2),
    );
    await catchUp(horse);
    const before = await ranksOf(horse.id);
    expect(before.filter(r => r.scopeKey === overall).at(-1).rank).toBe('renowned');

    const prestigeEventId = await settle(horse, { discipline: 'Reining' });
    expect((await ranksOf(horse.id)).slice(before.length)).toMatchObject([
      { scopeKey: 'ridden/Reining', rank: 'distinguished', prestigeEventId, prestigeTotal: 2505 },
      { scopeKey: overall, rank: 'legendary', prestigeEventId, legendaryPath: 'multiDisciplineGreat' },
    ]);
  }, 60000);

  it("judges its own horse by its own results, and never another horse's", async () => {
    const [horse, star] = [await newHorse(), await newHorse()];
    await seed(star, points(5000), qualifier(1), championship(1));
    await seed(horse, points(290));
    await seed(star, points(5000), championship(1));
    const prestigeEventId = await settle(horse);
    expect(await rankNamesOf(horse.id)).toEqual([...names(dressage, 'recognized'), ...names(overall, 'recognized')]);
    expect(await ranksOf(star.id)).toEqual([]);

    // The horse is the one on the ledger row; judging that row again gives nothing more.
    expect(await prisma.$transaction(tx => judgeHorsePrestigeRanksTx(tx, { prestigeEventId }))).toEqual([]);
    const [unjudged] = await seed(star, points(1));
    const given = await prisma.$transaction(tx => judgeHorsePrestigeRanksTx(tx, { prestigeEventId: unjudged }));
    expect(new Set(given.map(r => r.horseId))).toEqual(new Set([star.id]));
    expect(await ranksOf(star.id)).toHaveLength(given.length);
    expect(await ranksOf(horse.id)).toHaveLength(2);
  }, 60000);

  it('that is not in the ledger cannot be judged', async () => {
    await expect(
      prisma.$transaction(tx => judgeHorsePrestigeRanksTx(tx, { prestigeEventId: 2147483647 })),
    ).rejects.toThrow('2147483647');
  });

  it('and rolled back leaves no ledger row, no title and no rank', async () => {
    const horse = await newHorse();
    await seed(horse, points(290));
    const show = await finishedShow({ eventClass: 'championship' });
    let seenInside;
    await expect(
      prisma.$transaction(async tx => {
        await recordHorsePrestigeTx(tx, resultIn(show, horse));
        seenInside = [
          await tx.horsePrestigeEvent.count({ where: { showId: show.id } }),
          await tx.horsePrestigeAward.count({ where: { horseId: horse.id } }),
          await tx.horsePrestigeRank.count({ where: { horseId: horse.id } }),
        ];
        throw new Error('the settlement failed after the rank');
      }),
    ).rejects.toThrow('the settlement failed after the rank');
    expect(seenInside).toEqual([1, 1, 2]);
    expect(await prisma.horsePrestigeEvent.count({ where: { showId: show.id } })).toBe(0);
    expect(await prisma.horsePrestigeAward.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await ranksOf(horse.id)).toEqual([]);

    await settle(horse);
    expect(await rankNamesOf(horse.id)).toEqual([...names(dressage, 'recognized'), ...names(overall, 'recognized')]);
  }, 60000);

  it('a clash on the number of a rank fails the settlement instead of losing the rank', async () => {
    const [holder, horse] = [await newHorse(), await newHorse()];
    await seed(holder, points(290));
    await settle(holder);
    const [{ id }] = await ranksOf(holder.id);
    await seed(horse, points(290));
    const show = await finishedShow();

    // The id sequence behind its rows, as a badly restored database would have it. ALTER SEQUENCE
    // is transactional and this transaction always rolls back, so the sequence is never left so.
    await expect(
      prisma.$transaction(async tx => {
        await tx.$executeRawUnsafe(`ALTER SEQUENCE "horse_prestige_ranks_id_seq" RESTART WITH ${Number(id)}`);
        await recordHorsePrestigeTx(tx, resultIn(show, horse));
        throw new Error('the settlement went through without the rank');
      }),
    ).rejects.toMatchObject({ meta: { code: '23505' } });

    expect(await prisma.horsePrestigeEvent.count({ where: { showId: show.id } })).toBe(0);
    await settle(horse);
    expect(await ranksOf(horse.id)).toHaveLength(2);
  }, 60000);
});

describe('the catch-up', () => {
  it('gives the ranks that judging every show gave, evidence and dates included, and gives them once', async () => {
    const horse = await newHorse();
    await seed(horse, points(20000));
    await settleAll(horse, [
      [{ eventClass: 'seasonalChampionship' }],
      [{ eventClass: 'qualifier' }],
      [{ eventClass: 'championship' }],
      [{ eventClass: 'prestigeInvitational' }],
      [{ eventClass: 'prestigeInvitational' }],
      [{ eventClass: 'prestigeInvitational' }],
      [{ eventClass: 'registryChampionship' }, { placement: 2 }],
      [{ showType: 'conformation', discipline: 'Conformation', eventClass: 'championship' }],
    ]);
    const live = await ranksOf(horse.id);
    expect(live.map(r => `${r.scopeKey} ${r.rank}`).toSorted()).toEqual(
      [
        ...names(dressage, ...fiveRanks, 'legendary'),
        ...names(overall, ...fiveRanks, 'legendary'),
        ...names(conformation, 'recognized', 'accomplished'),
      ].toSorted(),
    );

    await prisma.horsePrestigeRank.deleteMany({ where: { horseId: horse.id } });
    expect(await catchUp(horse)).toEqual(summary(1, 1, live.length));
    const caughtUp = await ranksOf(horse.id);
    expect(factsOf(caughtUp)).toEqual(factsOf(live));

    expect(await catchUp(horse)).toEqual(summary(1, 0, 0));
    expect(await ranksOf(horse.id)).toEqual(caughtUp);
  }, 60000);

  it('leaves a horse alone that has the points and no result to go with them', async () => {
    const [ready, short] = [await newHorse(), await newHorse()];
    await seed(ready, points(300));
    await seed(short, points(299));
    expect(await catchUp(ready, short)).toEqual(summary(2, 1, 2));
    await seed(ready, points(5000));
    expect(await catchUp(ready, short)).toEqual(summary(2, 0, 0));
    expect(await ranksOf(ready.id)).toHaveLength(2);
    expect(await ranksOf(short.id)).toEqual([]);
  }, 60000);

  it('two at once give each rank once', async () => {
    const horse = await newHorse();
    await seed(horse, points(1000), qualifier(1));
    const reports = await raceBehindLock(barrierClient, horseRowLock(horse.id), [
      () => catchUp(horse),
      () => catchUp(horse),
    ]);
    expect(reports.map(r => r.ranksReached).toSorted()).toEqual([0, 4]);
    expect(reports.flatMap(r => r.failed)).toEqual([]);
    expect(await ranksOf(horse.id)).toHaveLength(4);
  }, 60000);

  it('beside a settlement of the same horse waits for it and gives nothing twice', async () => {
    const horse = await newHorse();
    await seed(horse, points(300));
    const show = await finishedShow();
    const settlement = await holdLock(barrierClient, tx => recordHorsePrestigeTx(tx, resultIn(show, horse)));
    const running = catchUp(horse);
    try {
      await settlement.waitForQueued(1);
    } finally {
      await settlement.release();
    }
    expect(await running).toEqual(summary(1, 0, 0));
    expect(await rankNamesOf(horse.id)).toEqual([...names(dressage, 'recognized'), ...names(overall, 'recognized')]);
  }, 60000);

  it('reaches a horse that retired at 21 and one that was sold', async () => {
    const [retired, sold] = [await newHorse(), await newHorse()];
    await seed(retired, points(300));
    await seed(sold, points(300));
    await prisma.horse.update({ where: { id: retired.id }, data: { age: 21, dateOfBirth: birthDateForAge(21) } });
    const buyer = await fx.makePlayer();
    await prisma.horse.update({ where: { id: sold.id }, data: { userId: buyer.id } });
    expect(await catchUp(retired, sold)).toEqual(summary(2, 2, 4));
    expect(await ranksOf(retired.id)).toHaveLength(2);
    expect(await ranksOf(sold.id)).toHaveLength(2);
  }, 60000);

  it('skips a horse that was deleted after it was listed, and goes on', async () => {
    const [gone, next] = [await newHorse(), await newHorse()];
    await seed(gone, points(300));
    await seed(next, points(300));
    let holder;
    const barrier = await holdLock(barrierClient, tx => {
      holder = tx;
      return horseRowLock(gone.id)(tx);
    });
    const running = catchUp(gone, next);
    try {
      await barrier.waitForQueued(1);
      await holder.horse.delete({ where: { id: gone.id } });
    } finally {
      await barrier.release();
    }
    expect(await running).toEqual(summary(2, 1, 2));
    expect(await ranksOf(next.id)).toHaveLength(2);
  }, 60000);

  it('names each horse it could not judge, does the others, and finishes after the repair', async () => {
    const horses = [await newHorse(), await newHorse(), await newHorse(), await newHorse()];
    const [first, keyless, misspelled, last] = horses;
    await seed(first, points(300));
    const [, keylessRow] = await seed(keyless, points(1000), qualifier(1, { prestigeOccurrenceKey: null }));
    const [misspelledRow] = await seed(misspelled, points(300, { discipline: 'Dresage' }));
    await seed(last, points(300));

    const report = await catchUp(...horses);
    expect(report).toEqual(
      summary(4, 2, 4, [
        { horseId: keyless.id, message: expect.stringContaining('without occurrence key') },
        { horseId: misspelled.id, message: expect.stringContaining('No Prestige scope for') },
      ]),
    );
    expect(await ranksOf(first.id)).toHaveLength(2);
    expect(await ranksOf(last.id)).toHaveLength(2);
    expect(await ranksOf(keyless.id)).toEqual([]);

    // The scheduled job is not a success then: the run is recorded as failed.
    const horseIds = horses.map(({ id }) => id);
    await expect(cronJobService.runPrestigeRankCatchUp({ horseIds })).rejects.toThrow(
      new RegExp(`judged: 2.*horse ${keyless.id}:.*without occurrence key`),
    );

    await prisma.horsePrestigeEvent.update({
      where: { id: keylessRow },
      data: { prestigeOccurrenceKey: `qualifier/${prefix}-${uid()}` },
    });
    await prisma.horsePrestigeEvent.update({ where: { id: misspelledRow }, data: { discipline: 'Dressage' } });
    expect(await cronJobService.runPrestigeRankCatchUp({ horseIds })).toEqual(summary(4, 2, 6));
    expect(await ranksOf(keyless.id)).toHaveLength(4);
    expect(await ranksOf(misspelled.id)).toHaveLength(2);
  }, 60000);

  it('goes through every page, and stopping halfway costs nothing', async () => {
    const horses = [];
    for (let i = 0; i < 5; i += 1) {
      const horse = await newHorse();
      await seed(horse, points(300));
      horses.push(horse);
    }
    // What a run that stopped after two horses leaves behind.
    expect(await catchUp(...horses.slice(0, 2))).toEqual(summary(2, 2, 4));
    const horseIds = horses.map(({ id }) => id);
    expect(await catchUpHorsePrestigeRanks({ horseIds, pageSize: 2 })).toEqual(summary(5, 3, 6));
    for (const horse of horses) {
      expect(await ranksOf(horse.id)).toHaveLength(2);
    }
  }, 60000);

  it('an empty list is nobody, and anything but a list is refused', async () => {
    const horse = await newHorse();
    await seed(horse, points(300));
    expect(await catchUpHorsePrestigeRanks({ horseIds: [] })).toEqual(summary(0, 0, 0));
    for (const horseIds of [horse.id, null, undefined, String(horse.id)]) {
      await expect(catchUpHorsePrestigeRanks({ horseIds })).rejects.toThrow('horseIds');
    }
    expect(await ranksOf(horse.id)).toEqual([]);
  }, 60000);

  it('a rank stays when its show is deleted, and is neither given again nor taken', async () => {
    const horse = await newHorse();
    await seed(horse, points(200));
    const prestigeEventId = (await seed(horse, points(100)))[0];
    await catchUp(horse);
    const before = await ranksOf(horse.id);
    expect(before.map(r => r.prestigeEventId)).toEqual([prestigeEventId, prestigeEventId]);

    const { showId } = await prisma.horsePrestigeEvent.findUnique({ where: { id: prestigeEventId } });
    await prisma.show.delete({ where: { id: showId } });
    expect(await catchUp(horse)).toEqual(summary(1, 0, 0));
    await seed(horse, points(500));
    expect(await catchUp(horse)).toEqual(summary(1, 0, 0));
    expect(await ranksOf(horse.id)).toEqual(before.map(rank => ({ ...rank, prestigeEventId: null })));
  }, 60000);
});
