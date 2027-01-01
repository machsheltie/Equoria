/**
 * Equoria-jyf8c.8: a horse's first win of a titled event adds that title's Prestige once
 * (Q-DESK-772: Championship 50, Prestige Invitational and Registry Championship 75, Seasonal
 * Championship 100). A title is a kind of event in a kind of competition, not one occurrence
 * (Q-DESK-990). It needs a valid field (Q-DESK-767); club shows give none (Q-DESK-803).
 *
 * The award is its own row beside the ledger: the placing points, the repeat-win streak and
 * everything else a show pays are the same with and without it.
 *
 * Real runs, real routes, real database, no mocks. Every event has a key of its own. Where only
 * the ledger writer matters, `settle` calls the one function every settlement path uses.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createBarrierClient, horseRowLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { registryBreedFor } from '../../../__tests__/helpers/schemaRows.mjs';
import { computeHorsePrestige, listHorsePrestigeLedger, recordHorsePrestigeTx } from '../../horses/index.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createRunOwnerFixtures, ledgerOf } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-jyf8c8';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const intMax = 2147483647;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const fx = createRunOwnerFixtures(prefix);
const barrierClient = createBarrierClient();
let owner;

beforeAll(async () => {
  owner = await fx.makePlayer();
}, 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await fx.cleanup(); // ledger rows go with their show, awards with their ledger row
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

/** Every title the horse holds, as stored, oldest first. */
const awardsOf = horseId => prisma.$queryRaw`
  SELECT a."kind", a."awardKey", a."showType", a."discipline", a."prestigeAwarded",
         a."rulesVersion", a."awardedAt" = e."settledAt" AS "datedAsItsRow",
         e."showId", e."horseId" AS "ledgerHorseId"
  FROM "horse_prestige_awards" a
  JOIN "horse_prestige_events" e ON e."id" = a."prestigeEventId"
  WHERE a."horseId" = ${horseId} ORDER BY a."id"`;

const titlesOf = async horseId => (await awardsOf(horseId)).map(a => [a.awardKey, a.prestigeAwarded]);

const newKey = eventClass => (eventClass === 'regular' ? null : `${eventClass}/${prefix}-${uid()}`);

/** Make a due show one the game created for an event: no host, no creator, a class and a key. */
const makeGameEvent = async (show, eventClass, data = {}) =>
  prisma.show.update({
    where: { id: show.id },
    data: {
      hostUserId: null,
      createdByUserId: null,
      prestigeEventClass: eventClass,
      prestigeOccurrenceKey: newKey(eventClass),
      ...(await registryBreedFor(eventClass)),
      ...data,
    },
  });

/** A finished game show with no field of its own, for `settle`. */
async function finishedShow({ eventClass = 'championship', showType = 'ridden', discipline = 'Dressage' } = {}) {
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
      prestigeOccurrenceKey: newKey(eventClass),
    },
  });
  fx.ids.show.push(show.id);
  return show;
}

const fieldOf = (horseId, placement, horses, owners) =>
  Array.from({ length: horses }, (_, i) => ({
    horseId: i + 1 === placement ? horseId : -(i + 1),
    ownerId: `owner${i % owners}`,
    placement: i + 1,
  }));

/** Write the horse's result in `show` as a settlement does; returns the placing Prestige. */
const settle = (horse, show, { placement = 1, horses = 5, owners = 5, settledAt = new Date() } = {}) =>
  prisma.$transaction(tx =>
    recordHorsePrestigeTx(tx, {
      show,
      field: fieldOf(horse.id, placement, horses, owners),
      horseId: horse.id,
      settledAt,
    }),
  );

const setEarnings = (horse, totalEarnings) => prisma.horse.update({ where: { id: horse.id }, data: { totalEarnings } });

const readPrestige = async (user, horse) => {
  const res = await request(app)
    .get(`/api/v1/horses/${horse.id}/prestige`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`);
  expect(res.status).toBe(200);
  return res.body;
};

const titledClasses = [
  ['championship', 50, 17],
  ['prestigeInvitational', 75, 18],
  ['registryChampionship', 75, 18],
  ['seasonalChampionship', 100, 20],
];

describe('a titled event that runs and settles', () => {
  it.each([
    ...titledClasses.map(pay => ['ridden', 'Dressage', ...pay]),
    ['conformation', 'Conformation', ...titledClasses[0]],
    ['parade', 'Parade', ...titledClasses[0]],
  ])(
    '%s (%s), %s: the winner alone gets %i beside its placing points',
    async (kind, scope, eventClass, amount, placingPoints) => {
      const show = await fx.dueShow(kind);
      const { discipline } = await makeGameEvent(show, eventClass);
      expect(await fx.runShow(show)).toBeNull();

      const [winner, ...others] = show.horses;
      expect(await awardsOf(winner.id)).toEqual([
        {
          kind: 'title',
          awardKey: `${eventClass}/${kind}/${scope}`,
          showType: kind,
          discipline,
          prestigeAwarded: amount,
          rulesVersion: 'titles.1',
          datedAsItsRow: true,
          showId: show.id,
          ledgerHorseId: winner.id,
        },
      ]);
      for (const horse of others) {
        expect(await awardsOf(horse.id)).toEqual([]);
      }
      // The ledger row keeps the placing points alone; the totals hold both, once.
      expect((await ledgerOf(show.id))[0]).toMatchObject({ horseId: winner.id, prestigeAwarded: placingPoints });
      expect(await computeHorsePrestige(winner.id)).toBe(placingPoints + amount);
      expect((await readPrestige(owner, winner)).byType).toEqual([
        { showType: kind, discipline, prestige: placingPoints + amount },
      ]);
    },
    120000,
  );

  it.each([
    ['4 horses of 4 owners', { horses: 4, entrants: 4 }],
    ['5 horses entered by 4 players', { horses: 5, entrants: 4 }],
  ])(
    'a win against %s gives no title, and a later valid win still does',
    async (_label, field) => {
      const show = await fx.dueShow('ridden', field);
      await makeGameEvent(show, 'championship');
      expect(await fx.runShow(show)).toBeNull();
      const [winner] = show.horses;
      expect((await ledgerOf(show.id))[0]).toMatchObject({ horseId: winner.id, placement: 1, prestigeValid: false });
      expect(await awardsOf(winner.id)).toEqual([]);

      expect(await settle(winner, await finishedShow())).toBe(17);
      expect(await titlesOf(winner.id)).toEqual([['championship/ridden/Dressage', 50]]);
    },
    120000,
  );

  it('five entrants who are four owners at the run give no title', async () => {
    const show = await fx.dueShow('ridden');
    await makeGameEvent(show, 'championship');
    await fx.buy(show.players[0], show.horses[1]);
    expect(await fx.runShow(show)).toBeNull();
    expect((await ledgerOf(show.id))[0]).toMatchObject({ distinctOwnerCount: 4, prestigeValid: false });
    expect(await awardsOf(show.horses[0].id)).toEqual([]);
  }, 120000);

  it.each(['regular', 'showcase', 'championship'])(
    'a club show gives no title: %s',
    async kind => {
      const president = await fx.makePlayer();
      const club = await prisma.club.create({
        data: {
          name: `${prefix}-club-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'jyf8c.8 title test club',
          leaderId: president.id,
          treasuryBalance: 100_000,
        },
      });
      fx.ids.club.push(club.id);
      await prisma.clubMembership.create({ data: { clubId: club.id, userId: president.id, role: 'president' } });
      const { id } = await createClubShow({
        clubId: club.id,
        userId: president.id,
        name: `${prefix}-club-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
        kind,
      });
      fx.ids.show.push(id);
      const horses = [];
      for (const [i, player] of (await fx.makePlayers(5)).entries()) {
        const horse = await fx.makeHorse(player, 95 - i * 13);
        await fx.enter('club', id, player, horse);
        horses.push(horse);
      }
      const closeDate = new Date(Date.now() - hourMs);
      const openDate = new Date(closeDate.getTime() - 7 * 24 * hourMs);
      await prisma.show.update({ where: { id }, data: { openDate, closeDate, runDate: closeDate } });

      expect(await fx.runShow({ kind: 'club', id })).toBeNull();
      expect((await ledgerOf(id))[0]).toMatchObject({
        horseId: horses[0].id,
        prestigeValid: true,
        prestigeAwarded: 10,
      });
      expect(await awardsOf(horses[0].id)).toEqual([]);
    },
    120000,
  );
});

describe('one title, once', () => {
  it('the same title won again pays only placing points; another discipline or class is its own title', async () => {
    const horse = await fx.makeHorse(owner, 50);
    expect(await settle(horse, await finishedShow())).toBe(17);
    expect(await settle(horse, await finishedShow())).toBe(18); // +1 for the repeat win
    expect(await titlesOf(horse.id)).toEqual([['championship/ridden/Dressage', 50]]);

    await settle(horse, await finishedShow({ discipline: 'Show Jumping' }));
    await settle(horse, await finishedShow({ eventClass: 'prestigeInvitational' }));
    // Two riding disciplines of Conformation are still one kind of competition.
    await settle(horse, await finishedShow({ showType: 'conformation', discipline: 'Dressage' }));
    await settle(horse, await finishedShow({ showType: 'conformation', discipline: 'Racing' }));
    expect(await titlesOf(horse.id)).toEqual([
      ['championship/ridden/Dressage', 50],
      ['championship/ridden/Show Jumping', 50],
      ['prestigeInvitational/ridden/Dressage', 75],
      ['championship/conformation/Conformation', 50],
    ]);
  }, 60000);

  it('two horses each win the same title for themselves', async () => {
    const [first, second] = [await fx.makeHorse(owner, 50), await fx.makeHorse(owner, 50)];
    await settle(first, await finishedShow());
    await settle(second, await finishedShow());
    expect(await titlesOf(first.id)).toEqual([['championship/ridden/Dressage', 50]]);
    expect(await titlesOf(second.id)).toEqual([['championship/ridden/Dressage', 50]]);
  }, 60000);

  it.each([
    [2, 5, 5],
    [3, 5, 5],
    [1, 4, 4],
    [1, 5, 4],
  ])(
    'place %i of %i horses and %i owners gives none and uses none up',
    async (placement, horses, owners) => {
      const horse = await fx.makeHorse(owner, 50);
      await settle(horse, await finishedShow(), { placement, horses, owners });
      expect(await awardsOf(horse.id)).toEqual([]);
      await settle(horse, await finishedShow());
      expect(await titlesOf(horse.id)).toEqual([['championship/ridden/Dressage', 50]]);
    },
    60000,
  );

  it.each(['regular', 'seasonalEvent', 'qualifier'])(
    'a %s win gives none',
    async eventClass => {
      const horse = await fx.makeHorse(owner, 50);
      expect(await settle(horse, await finishedShow({ eventClass }))).toBeGreaterThan(0);
      expect(await awardsOf(horse.id)).toEqual([]);
    },
    60000,
  );

  it('a run that stopped at the winner leaves neither row, and its recovery and a replay leave one title', async () => {
    const show = await fx.dueShow('ridden');
    await makeGameEvent(show, 'championship');
    const [winner] = show.horses;
    // The winnings overflow after the ledger row and the title are written, so the placing rolls back.
    await setEarnings(winner, intMax);
    expect(await fx.runShow(show)).not.toBeNull();
    expect((await ledgerOf(show.id)).map(r => r.placement)).toEqual([2, 3, 4, 5]);
    expect(await awardsOf(winner.id)).toEqual([]);

    await setEarnings(winner, 0);
    await prisma.show.update({
      where: { id: show.id },
      data: { executedAt: new Date(Date.now() - hourMs) },
    });
    expect(await fx.runShow(show)).toBeNull();
    const awards = await awardsOf(winner.id);
    expect(awards).toMatchObject([{ awardKey: 'championship/ridden/Dressage', prestigeAwarded: 50, showId: show.id }]);

    // Run and settled again: both already stand.
    expect(await fx.runShow(show)).toBeNull();
    const row = await prisma.show.findUnique({ where: { id: show.id } });
    expect(await settle(winner, row)).toBeNull();
    expect(await awardsOf(winner.id)).toEqual(awards);
    expect(await computeHorsePrestige(winner.id)).toBe(67);
  }, 120000);

  it('a title rolled back with its transaction is still there to win', async () => {
    const horse = await fx.makeHorse(owner, 50);
    const show = await finishedShow();
    const input = { show, field: fieldOf(horse.id, 1, 5, 5), horseId: horse.id, settledAt: new Date() };
    let seenInside;
    await expect(
      prisma.$transaction(async tx => {
        await recordHorsePrestigeTx(tx, input);
        seenInside = await computeHorsePrestige(horse.id, tx);
        throw new Error('the settlement failed after the title');
      }),
    ).rejects.toThrow('the settlement failed after the title');
    expect(seenInside).toBe(67);
    expect(await ledgerOf(show.id)).toEqual([]);
    expect(await awardsOf(horse.id)).toEqual([]);

    await settle(horse, await finishedShow());
    expect(await titlesOf(horse.id)).toEqual([['championship/ridden/Dressage', 50]]);
  }, 60000);

  it("the owner's test run leaves no title and Run Show leaves one", async () => {
    const show = await fx.dueShow('ridden');
    await makeGameEvent(show, 'championship', { status: 'quarantined' });
    const [winner] = show.horses;
    const actor = { id: (await fx.makePlayer()).id, role: 'owner' };
    expect(await testRunQuarantinedShow(show.id, { actor, scoreRng: () => 0.5 })).toMatchObject({ passed: true });
    expect(await awardsOf(winner.id)).toEqual([]);

    await runQuarantinedShow(show.id, { actor });
    expect(await titlesOf(winner.id)).toEqual([['championship/ridden/Dressage', 50]]);
  }, 120000);

  it.each([
    ['the same title', 'Dressage', [['championship/ridden/Dressage', 50]]],
    [
      'two titles',
      'Show Jumping',
      [
        ['championship/ridden/Dressage', 50],
        ['championship/ridden/Show Jumping', 50],
      ],
    ],
  ])(
    'two shows that one horse wins, settling at once: %s',
    async (_label, secondDiscipline, titles) => {
      const player = await fx.makePlayer();
      const star = await fx.makeHorse(player, 100);
      const shows = [];
      for (const discipline of ['Dressage', secondDiscipline]) {
        const show = await fx.dueShow('ridden', { horses: 4, entrants: 4 });
        await fx.enter('ridden', show.id, player, star);
        await makeGameEvent(show, 'championship', { discipline });
        shows.push(show);
      }
      const ended = await raceBehindLock(
        barrierClient,
        horseRowLock(star.id),
        shows.map(show => () => fx.runShow(show)),
      );
      expect(ended).toEqual([null, null]);

      for (const show of shows) {
        expect((await ledgerOf(show.id))[0]).toMatchObject({ horseId: star.id, placement: 1, prestigeValid: true });
      }
      expect((await titlesOf(star.id)).sort()).toEqual(titles);
      // 17 and, for the second win in a row, 18 placing points.
      expect(await computeHorsePrestige(star.id)).toBe(35 + 50 * titles.length);
    },
    120000,
  );
});

describe('a title changes nothing else', () => {
  it('the streak and every ledger number are those of the same results without a title', async () => {
    const places = [1, 1, 2, 1, 1];
    const careerIn = async eventClass => {
      const horse = await fx.makeHorse(owner, 50);
      const returned = [];
      for (const [i, placement] of places.entries()) {
        const settledAt = new Date(Date.UTC(2026, 11, 1 + i, 12));
        returned.push(await settle(horse, await finishedShow({ eventClass }), { placement, settledAt }));
      }
      const { rows } = await listHorsePrestigeLedger(horse.id, { limit: 50, offset: 0 });
      expect(rows.map(r => r.prestigeAwarded)).toEqual(returned); // the writer answers placing points only
      return { horse, rows };
    };
    const titled = await careerIn('championship');
    const plain = await careerIn('regular');
    expect(titled.rows.map(r => r.prestigeAwarded)).toEqual([17, 18, 10, 17, 18]);
    expect(plain.rows.map(r => r.prestigeAwarded)).toEqual([10, 11, 6, 10, 11]);
    const sameInBoth = rows =>
      rows.map(r => ({
        placement: r.placement,
        prestigeValid: r.prestigeValid,
        placementBase: r.placementBase,
        fieldWeight: r.fieldWeight,
        levelWeight: r.levelWeight,
        repeatWinBonus: r.repeatWinBonus,
        streakBefore: r.streakBefore,
        streakAfter: r.streakAfter,
        rulesVersion: r.rulesVersion,
      }));
    expect(sameInBoth(titled.rows)).toEqual(sameInBoth(plain.rows));
    expect(await computeHorsePrestige(titled.horse.id)).toBe(80 + 50);
    expect(await computeHorsePrestige(plain.horse.id)).toBe(48);
  }, 60000);

  it('scores, prizes, Horse Points, experience and results are those of a winner who held the title already', async () => {
    const outcomeOf = async titleHeld => {
      const show = await fx.dueShow('ridden');
      if (titleHeld) {
        await settle(show.horses[0], await finishedShow(), { settledAt: new Date(Date.now() - 24 * hourMs) });
      }
      await makeGameEvent(show, 'championship');
      expect(await fx.runShow(show)).toBeNull();
      const paidHere = (await awardsOf(show.horses[0].id)).filter(a => a.showId === show.id);
      expect(paidHere).toHaveLength(titleHeld ? 0 : 1);

      const outcome = [];
      for (const [i, horse] of show.horses.entries()) {
        const result = await prisma.competitionResult.findUnique({
          where: { showIdHorseId: { showId: show.id, horseId: horse.id } },
          select: { score: true, placement: true, prizeWon: true, horsePointsAwarded: true, statGains: true },
        });
        outcome.push({
          result: { ...result, score: Number(result.score), prizeWon: Number(result.prizeWon) },
          horse: await prisma.horse.findUnique({
            where: { id: horse.id },
            select: { horseXp: true, totalEarnings: true, currentTitle: true },
          }),
          player: await prisma.user.findUnique({
            where: { id: show.players[i].id },
            select: { money: true, xp: true, level: true },
          }),
        });
      }
      return outcome;
    };
    const first = await outcomeOf(false);
    expect(first[0].result).toMatchObject({ placement: 1, prizeWon: 500 });
    expect(await outcomeOf(true)).toEqual(first);
  }, 120000);
});

describe('a fault in the award table', () => {
  it('an id collision fails the settlement instead of losing the title', async () => {
    const holder = await fx.makeHorse(owner, 50);
    const winner = await fx.makeHorse(owner, 50);
    await settle(holder, await finishedShow());
    const [{ id }] = await prisma.$queryRaw`
      SELECT "id" FROM "horse_prestige_awards" WHERE "horseId" = ${holder.id}`;
    const show = await finishedShow();

    // The id sequence behind its rows, as a badly restored database would have it. ALTER SEQUENCE
    // is transactional and this transaction always rolls back, so the sequence is never left so.
    await expect(
      prisma.$transaction(async tx => {
        await tx.$executeRawUnsafe(`ALTER SEQUENCE "horse_prestige_awards_id_seq" RESTART WITH ${Number(id)}`);
        const field = fieldOf(winner.id, 1, 5, 5);
        await recordHorsePrestigeTx(tx, { show, field, horseId: winner.id, settledAt: new Date() });
        throw new Error('the settlement went through without the title');
      }),
    ).rejects.toMatchObject({ meta: { code: '23505' } });

    // Nothing was left behind, so the same win settles whole afterwards.
    expect(await settle(winner, show)).toBe(17);
    expect(await titlesOf(winner.id)).toEqual([['championship/ridden/Dressage', 50]]);
  }, 60000);
});

describe('where titles are read', () => {
  it('the record lists them newest first, and total = shows + titles = sum of the types', async () => {
    const horse = await fx.makeHorse(owner, 50);
    const day = date => new Date(`2026-12-${date}T12:00:00.000Z`);
    const older = await finishedShow();
    const newer = await finishedShow({ eventClass: 'seasonalChampionship', discipline: 'Racing' });
    const plain = await finishedShow({ eventClass: 'regular' });
    // Written out of order, so "newest" is the settlement and not the id.
    await settle(horse, newer, { settledAt: day(22) });
    await settle(horse, older, { settledAt: day(20) });
    await settle(horse, plain, { placement: 2, settledAt: day(21) });

    const record = await readPrestige(owner, horse);
    expect(record.titles).toEqual([
      {
        showId: newer.id,
        showName: newer.name,
        eventClass: 'seasonalChampionship',
        showType: 'ridden',
        discipline: 'Racing',
        prestigeAwarded: 100,
        awardedAt: '2026-12-22T12:00:00.000Z',
      },
      {
        showId: older.id,
        showName: older.name,
        eventClass: 'championship',
        showType: 'ridden',
        discipline: 'Dressage',
        prestigeAwarded: 50,
        awardedAt: '2026-12-20T12:00:00.000Z',
      },
    ]);
    const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
    expect(record.shows).toHaveLength(3); // a show with a title is listed once, with its placing points
    expect(record.total).toBe(sum(record.shows, 'prestigeAwarded') + 150);
    expect(record.total).toBe(sum(record.byType, 'prestige'));
    expect(record.total).toBe(await computeHorsePrestige(horse.id));
  }, 60000);

  it('a horse without a title has no titles field', async () => {
    const horse = await fx.makeHorse(owner, 50);
    await settle(horse, await finishedShow(), { placement: 2 });
    expect(await readPrestige(owner, horse)).not.toHaveProperty('titles');
  }, 60000);

  it('a title from a show that is still paying shows only to the owner of the horse', async () => {
    const horse = await fx.makeHorse(owner, 50);
    const visitor = await fx.makePlayer();
    await settle(horse, await finishedShow({ discipline: 'Racing' }), { settledAt: new Date(Date.now() - hourMs) });
    const paying = await finishedShow();
    await settle(horse, paying);
    await prisma.show.update({
      where: { id: paying.id },
      data: { stagedOrdering: [{ horseId: horse.id, userId: owner.id, score: 71.5, placement: 1 }] },
    });

    const settledOnly = await readPrestige(visitor, horse);
    expect(settledOnly.titles.map(t => t.discipline)).toEqual(['Racing']);
    expect(settledOnly.byType).toEqual([{ showType: 'ridden', discipline: 'Racing', prestige: 67 }]);
    expect(settledOnly.total).toBe(67);
    expect(JSON.stringify(settledOnly)).not.toContain(paying.name);
    const own = await readPrestige(owner, horse);
    expect(own.titles.map(t => t.discipline)).toEqual(['Dressage', 'Racing']);
    expect(own.total).toBe(67 + 68);

    await prisma.$executeRaw`UPDATE "shows" SET "stagedOrdering" = NULL WHERE "id" = ${paying.id}`;
    expect(await readPrestige(visitor, horse)).toEqual(own);
  }, 60000);

  it('the staff ledger names each award on the row that earned it, and still counts rows', async () => {
    const horse = await fx.makeHorse(owner, 50);
    const [day1, day2] = [new Date('2026-12-20T12:00:00.000Z'), new Date('2026-12-21T12:00:00.000Z')];
    await settle(horse, await finishedShow(), { settledAt: day1 });
    await settle(horse, await finishedShow(), { settledAt: day2 });

    const { total, rows } = await listHorsePrestigeLedger(horse.id, { limit: 50, offset: 0 });
    expect(total).toBe(2);
    expect(rows.map(r => [r.prestigeAwarded, r.awards])).toEqual([
      [
        17,
        [
          {
            kind: 'title',
            awardKey: 'championship/ridden/Dressage',
            prestigeAwarded: 50,
            awardedAt: '2026-12-20T12:00:00.000Z',
          },
        ],
      ],
      [18, []],
    ]);
    const page = await listHorsePrestigeLedger(horse.id, { limit: 1, offset: 1 });
    expect([page.total, page.rows.map(r => r.awards)]).toEqual([2, [[]]]);
  }, 60000);

  it('a title stays with the horse after a sale and at 21', async () => {
    const seller = await fx.makePlayer();
    const buyer = await fx.makePlayer(100);
    const horse = await fx.makeHorse(seller, 50);
    await settle(horse, await finishedShow());
    const before = await readPrestige(seller, horse);
    expect(before.total).toBe(67);

    await fx.buy(buyer, horse);
    expect(await readPrestige(buyer, horse)).toEqual(before);
    await prisma.horse.update({
      where: { id: horse.id },
      data: { age: 21, dateOfBirth: birthDateForAge(21) },
    });
    expect(await readPrestige(buyer, horse)).toEqual(before);
    expect(await titlesOf(horse.id)).toEqual([['championship/ridden/Dressage', 50]]);
  }, 60000);
});
