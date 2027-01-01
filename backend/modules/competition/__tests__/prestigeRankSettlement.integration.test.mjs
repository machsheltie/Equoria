/**
 * Equoria-jyf8c.5: a show that runs gives its horses the Prestige ranks they reach, in the same
 * transaction as the result, once and for good. It changes nothing else about the show.
 *
 * Real runs, real routes, real database, no mocks. The winner has earlier results in the ledger,
 * just short of a rank. Which points and results a rank asks for, and the nightly catch-up, are
 * in horses/__tests__/horsePrestigeRanks and horsePrestigeRankRules.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createBarrierClient, horseRowLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { checkMemory, ranksOf, seedLedger } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { listHorsePrestigeLedger, recordHorsePrestigeTx } from '../../horses/index.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createRunOwnerFixtures, ledgerOf } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-jyf8c5run';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const intMax = 2147483647;
const dressage = 'ridden/Dressage';
const conformation = 'conformation/Conformation';

/** An earlier result worth `amount`, settled before any show of this suite. */
const points = (amount, kind = {}) => ({
  showType: 'ridden',
  discipline: 'Dressage',
  eventClass: 'regular',
  prestigeOccurrenceKey: null,
  placement: 1,
  prestigeValid: true,
  points: amount,
  settledAt: new Date('2026-06-01T08:00:00.000Z'),
  ...kind,
});

const fx = createRunOwnerFixtures(prefix);
const barrierClient = createBarrierClient();

afterEach(checkMemory);

afterAll(async () => {
  try {
    await fx.cleanup(); // ledger rows go with their show, ranks with their horse
  } finally {
    await barrierClient.$disconnect();
  }
}, 180000);

const seed = (horse, ...results) => seedLedger(prefix, fx.ids.show, horse.id, results);

/** Make a due show one the game created for an event: no host, no creator, a class and a key. */
const makeGameEvent = (show, eventClass, data = {}) =>
  prisma.show.update({
    where: { id: show.id },
    data: {
      hostUserId: null,
      createdByUserId: null,
      prestigeEventClass: eventClass,
      prestigeOccurrenceKey: eventClass === 'regular' ? null : `${eventClass}/${prefix}-${uid()}`,
      ...data,
    },
  });

const ledgerRow = (show, horse) =>
  prisma.horsePrestigeEvent.findFirst({ where: { showId: show.id, horseId: horse.id } });

/** The ranks of a horse as [scope, rank, points]. */
const heldBy = async horse => (await ranksOf(horse.id)).map(r => [r.scopeKey, r.rank, r.prestigeTotal]);
const recognizedAt = total => [
  [dressage, 'recognized', total],
  ['overall', 'recognized', total],
];
const setEarnings = (horse, totalEarnings) => prisma.horse.update({ where: { id: horse.id }, data: { totalEarnings } });

/** A run that stopped long enough ago to be taken up again. */
const letRunBeTakenUp = show =>
  prisma.show.update({ where: { id: show.id }, data: { executedAt: new Date(Date.now() - hourMs) } });

describe('a show that runs and settles', () => {
  it.each([
    ['ridden', [points(290)], recognizedAt(300)],
    ['club', [points(290)], recognizedAt(300)],
    [
      'conformation',
      [points(5, { showType: 'conformation', discipline: 'Conformation' })],
      [[conformation, 'recognized', 15]],
    ],
    [
      'parade',
      [points(290, { showType: 'parade', discipline: 'Reining' })],
      [
        ['parade/Parade', 'recognized', 300],
        ['overall', 'recognized', 300],
      ],
    ],
  ])(
    '%s: the winner reaches its rank with this result, and nobody else gets one',
    async (kind, earlier, expected) => {
      const show = await fx.dueShow(kind);
      const [winner, ...others] = show.horses;
      await seed(winner, ...earlier);
      expect(await fx.runShow(show)).toBeNull();

      const row = await ledgerRow(show, winner);
      expect(row).toMatchObject({ placement: 1, prestigeAwarded: 10 });
      expect(await heldBy(winner)).toEqual(expected);
      for (const rank of await ranksOf(winner.id)) {
        expect(rank).toMatchObject({ prestigeEventId: row.id, reachedAt: row.settledAt });
      }
      for (const horse of others) {
        expect(await ranksOf(horse.id)).toEqual([]);
      }
    },
    120000,
  );

  it('a title won in the show counts toward the rank', async () => {
    const show = await fx.dueShow('ridden');
    await makeGameEvent(show, 'championship');
    const [winner] = show.horses;
    await seed(winner, points(240));
    expect(await fx.runShow(show)).toBeNull();
    expect(await heldBy(winner)).toEqual(recognizedAt(307));
  }, 120000);

  it('two shows of one horse settling at once give its rank once, on the later result', async () => {
    const player = await fx.makePlayer();
    const star = await fx.makeHorse(player, 100);
    await seed(star, points(285));
    const shows = [];
    for (let i = 0; i < 2; i += 1) {
      const show = await fx.dueShow('ridden', { horses: 4, entrants: 4 });
      await fx.enter('ridden', show.id, player, star);
      shows.push(show);
    }
    const ended = await raceBehindLock(
      barrierClient,
      horseRowLock(star.id),
      shows.map(show => () => fx.runShow(show)),
    );
    expect(ended).toEqual([null, null]);

    const rows = [await ledgerRow(shows[0], star), await ledgerRow(shows[1], star)].toSorted((a, b) => a.id - b.id);
    expect(rows.map(r => r.prestigeAwarded)).toEqual([10, 11]);
    expect(await heldBy(star)).toEqual(recognizedAt(306));
    expect((await ranksOf(star.id)).map(r => r.prestigeEventId)).toEqual([rows[1].id, rows[1].id]);
  }, 120000);

  it('a run that stopped at the winner leaves no rank, and its recovery and a replay give it once', async () => {
    const show = await fx.dueShow('ridden');
    const [winner] = show.horses;
    await seed(winner, points(290));
    // The winnings overflow after the ledger row and the ranks are written, so the placing rolls back.
    await setEarnings(winner, intMax);
    expect(await fx.runShow(show)).not.toBeNull();
    expect((await ledgerOf(show.id)).map(r => r.placement)).toEqual([2, 3, 4, 5]);
    expect(await ranksOf(winner.id)).toEqual([]);

    await setEarnings(winner, 0);
    await letRunBeTakenUp(show);
    expect(await fx.runShow(show)).toBeNull();
    const ranks = await ranksOf(winner.id);
    expect(await heldBy(winner)).toEqual(recognizedAt(300));

    // Run and settled again: result, ledger row and ranks already stand.
    expect(await fx.runShow(show)).toBeNull();
    const row = await prisma.show.findUnique({ where: { id: show.id } });
    const field = show.horses.map((horse, i) => ({ horseId: horse.id, ownerId: show.players[i].id, placement: i + 1 }));
    expect(
      await prisma.$transaction(tx =>
        recordHorsePrestigeTx(tx, { show: row, field, horseId: winner.id, settledAt: new Date() }),
      ),
    ).toBeNull();
    expect(await ranksOf(winner.id)).toEqual(ranks);
  }, 120000);

  it("the owner's test run gives no rank and Run Show gives it", async () => {
    const show = await fx.dueShow('ridden');
    await makeGameEvent(show, 'regular', { status: 'quarantined' });
    const [winner] = show.horses;
    await seed(winner, points(290));
    const actor = { id: (await fx.makePlayer()).id, role: 'owner' };
    expect(await testRunQuarantinedShow(show.id, { actor, scoreRng: () => 0.5 })).toMatchObject({ passed: true });
    expect(await ranksOf(winner.id)).toEqual([]);

    await runQuarantinedShow(show.id, { actor });
    expect((await heldBy(winner)).map(([scope, rank]) => [scope, rank])).toEqual([
      [dressage, 'recognized'],
      ['overall', 'recognized'],
    ]);
  }, 120000);

  it('the rank stays after a sale, later losses and retirement at 21', async () => {
    const show = await fx.dueShow('ridden');
    const [winner] = show.horses;
    await seed(winner, points(290));
    expect(await fx.runShow(show)).toBeNull();
    const ranks = await ranksOf(winner.id);
    expect(ranks).toHaveLength(2);

    const buyer = await fx.makePlayer(100);
    await fx.buy(buyer, winner);
    expect(await ranksOf(winner.id)).toEqual(ranks);

    const later = await fx.dueShow('ridden', { horses: 5, entrants: 5 });
    await prisma.horse.update({
      where: { id: winner.id },
      data: { speed: 1, stamina: 1, agility: 1, balance: 1, precision: 1, strength: 1 },
    });
    await fx.enter('ridden', later.id, buyer, winner);
    expect(await fx.runShow(later)).toBeNull();
    expect(await ledgerRow(later, winner)).toMatchObject({ placement: 6, prestigeAwarded: 0 });
    expect(await ranksOf(winner.id)).toEqual(ranks);

    await prisma.horse.update({ where: { id: winner.id }, data: { age: 21, dateOfBirth: birthDateForAge(21) } });
    expect(await ranksOf(winner.id)).toEqual(ranks);
  }, 180000);
});

describe('a rank changes nothing else', () => {
  it('scores, places, prizes, Horse Points, experience, streak and ledger are those of a horse that reaches none', async () => {
    const outcomeOf = async (earlierPoints, rankCount) => {
      const show = await fx.dueShow('ridden');
      await seed(show.horses[0], points(earlierPoints));
      expect(await fx.runShow(show)).toBeNull();
      expect(await ranksOf(show.horses[0].id)).toHaveLength(rankCount);

      const outcome = [];
      for (const [i, horse] of show.horses.entries()) {
        const result = await prisma.competitionResult.findUnique({
          where: { showIdHorseId: { showId: show.id, horseId: horse.id } },
          select: { score: true, placement: true, prizeWon: true, horsePointsAwarded: true, statGains: true },
        });
        const { rows } = await listHorsePrestigeLedger(horse.id, { limit: 50, offset: 0 });
        const {
          id: _id,
          showId: _showId,
          showName: _showName,
          settledAt: _settledAt,
          createdAt: _createdAt,
          ...ledger
        } = rows.at(-1);
        outcome.push({
          result: { ...result, score: Number(result.score), prizeWon: Number(result.prizeWon) },
          ledger,
          horse: await prisma.horse.findUnique({
            where: { id: horse.id },
            select: { horseXp: true, totalEarnings: true, currentTitle: true },
          }),
          player: await prisma.user.findUnique({
            where: { id: show.players[i].id },
            select: { money: true, xp: true, level: true },
          }),
          notices: (
            await prisma.notification.findMany({ where: { userId: show.players[i].id }, select: { type: true } })
          )
            .map(({ type }) => type)
            .toSorted(),
        });
      }
      return outcome;
    };
    const without = await outcomeOf(100, 0);
    expect(without[0]).toMatchObject({ result: { placement: 1, prizeWon: 500 }, ledger: { prestigeAwarded: 10 } });
    expect(await outcomeOf(290, 2)).toEqual(without);
  }, 120000);

  it('a winner with 9,000 earlier results is still paid, and judged by all of them', async () => {
    const show = await fx.dueShow('ridden');
    const [winner] = show.horses;
    await seed(
      winner,
      ...Array.from({ length: 9000 }, (_, i) =>
        points(1, { eventClass: 'qualifier', prestigeOccurrenceKey: `qualifier/${prefix}-${i}` }),
      ),
    );
    expect(await fx.runShow(show)).toBeNull();
    expect(await ledgerRow(show, winner)).toMatchObject({ placement: 1, prestigeAwarded: 10 });
    const places = await prisma.competitionResult.count({ where: { showId: show.id } });
    expect(places).toBe(5);
    const held = (await heldBy(winner)).filter(([scope]) => scope === dressage);
    expect(held).toEqual([
      [dressage, 'recognized', 300],
      [dressage, 'accomplished', 1000],
    ]);
  }, 180000);
});
