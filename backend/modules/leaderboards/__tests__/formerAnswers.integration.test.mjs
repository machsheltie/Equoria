/**
 * The leaderboard queries that stay quick with hundreds of thousands of horses give the very
 * answers of the plain ones they replaced (Equoria-yaagy.6): every board, both periods, the whole
 * game and one group of players, pages from anywhere on the board, and the places of horses.
 *
 * The horses, shows and results are drawn, full of equal figures and of horses near the 100 shows
 * a win % needs. Real database; the two answers of each comparison are read in one snapshot, so
 * what else is in the database counts as well.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures } from '../../../__tests__/helpers/friendFixtures.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { boards, pageSql } from '../services/boardRecords.mjs';
import { inOneSnapshot } from '../services/boardService.mjs';
import { horsePageSql, ownPlacesSql } from '../services/horseBoardQueries.mjs';
import { formerBoardSql, formerPlacesSql } from './helpers/formerBoardSql.mjs';

const RUN = randomBytes(6).toString('hex');
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const month = gameMonthKey();
const lastMonth = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
const disciplines = ['Dressage', 'Show Jumping'];
const cleanup = createCleanupTracker();
const horseIds = [];
const showIds = [];
const clubIds = [];
let players;
let horseless;

// The same draw every time (mulberry32), so a failure can be repeated.
let state = 20261229;
const draw = below => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % below;
};
const pick = list => list[draw(list.length)];

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
  const f = friendFixtures('formerAnswers', cleanup);
  // The first four own the horses. The shows still paying take much off their figures of the
  // month, so those are high. The other three have no horse and nothing taken off: two are
  // level on every board, and the last has one show too few for a win %.
  const figures = [
    { xp: 9000, earnings: 40_000, shows: 900, wins: 400 },
    { xp: 7000, earnings: 30_000, shows: 800, wins: 300 },
    { xp: 7000, earnings: 30_000, shows: 800, wins: 300 },
    { xp: 5000, earnings: 20_000, shows: 700, wins: 350 },
    { xp: 6000, earnings: 25_000, shows: 100, wins: 40 },
    { xp: 6000, earnings: 25_000, shows: 100, wins: 40 },
    { xp: 6000, earnings: 25_000, shows: 99, wins: 60 },
  ];
  const everybody = [];
  for (const { xp } of figures) {
    everybody.push(await f.player({ xp }));
  }
  [players, horseless] = [everybody.slice(0, 4), everybody.slice(4)];
  await prisma.playerMonthlyTotal.createMany({
    data: figures.flatMap((totals, i) =>
      Object.entries(totals).map(([category, value]) => ({ month, category, playerId: everybody[i].id, value })),
    ),
  });
  for (const [i, member] of [players.slice(0, 2), players.slice(1)].entries()) {
    const { id } = await prisma.club.create({
      data: {
        name: `TestFixture-Former-${i}-${RUN}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'x',
        members: { create: member.map(({ id: userId }) => ({ userId })) },
      },
    });
    clubIds.push(id);
  }

  // The last twelve shows are still paying; the first three are deleted at the end.
  const shows = await prisma.show.createManyAndReturn({
    data: Array.from({ length: 150 }, (_, i) => ({
      name: `TestFixture-Former-show-${i}-${RUN}`,
      discipline: disciplines[i % 2],
      runDate: i % 5 === 0 ? lastMonth : new Date(),
      prize: 0,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
      ...(i >= 138 && { stagedOrdering: [] }),
    })),
    select: { id: true, name: true, discipline: true, runDate: true },
  });
  showIds.push(...shows.map(show => show.id));

  for (let i = 0; i < 48; i++) {
    const owner = pick(players);
    const made = await createTestHorse({
      name: `TestFixture-Former-${i}-${RUN}`,
      userId: owner.id,
      // Few values, so many horses are level; a sixth of them have none.
      horseXp: draw(6) * 40,
      totalEarnings: draw(6) * 150,
    });
    horseIds.push(made.id);
    // A third have 97 to 120 shows: once those still paying and those with no placement are
    // left out, they are on both sides of the 100 a win % needs.
    const entered = i % 3 === 0 ? 97 + draw(24) : draw(8);
    const first = draw(shows.length);
    const winsEvery = pick([1, 2, 2, 4, 1000]);
    const results = Array.from({ length: entered }, (_, k) => {
      const show = shows[(first + k) % shows.length];
      const placement = draw(40) === 0 ? null : k % winsEvery === 0 ? 1 : 2 + draw(5);
      return {
        horseId: made.id,
        // Sometimes another player's, from before a sale, or none at all.
        entrantUserId: draw(25) === 0 ? null : draw(6) === 0 ? pick(players).id : owner.id,
        showId: show.id,
        showName: show.name,
        discipline: show.discipline,
        placement,
        prizeWon: placement === null ? 0 : draw(3) * 50,
        horsePointsAwarded: pick([null, 0, 10, 20]),
        score: 100,
        runDate: show.runDate,
        // Some from before a horse's stored earnings took in its prizes (2026-10-23).
        createdAt: draw(8) === 0 ? new Date('2026-10-01T12:00:00Z') : show.runDate,
      };
    });
    await prisma.competitionResult.createMany({ data: results });

    // The month as the settlement would have written it, or level figures of the draw.
    const wins = results.filter(r => r.placement === 1).length;
    const totals = {
      shows: draw(4) === 0 ? 100 + draw(2) : results.length,
      wins: draw(4) === 0 ? 50 : wins,
      points: draw(5) * 30,
      earnings: draw(5) * 70,
      [disciplineWinsCategory('Dressage')]: draw(4),
    };
    totals.wins = Math.min(totals.wins, totals.shows);
    // The month before has other figures in every category; no board of this month may show them.
    await prisma.horseMonthlyTotal.createMany({
      data: Object.entries(totals).flatMap(([category, value]) => [
        ...(value > 0 ? [{ month, category, horseId: made.id, value }] : []),
        { month: gameMonthKey(lastMonth), category, horseId: made.id, value: value + 1 + (i % 9) },
      ]),
    });
  }
  // Exactly the 100 shows a win % needs, all placed and paid, twice and level; and one too few.
  for (const entered of [100, 100, 99]) {
    const made = await createTestHorse({
      name: `TestFixture-Former-exact-${horseIds.length}-${RUN}`,
      userId: players[0].id,
      horseXp: 80,
      totalEarnings: 150,
    });
    horseIds.push(made.id);
    await prisma.competitionResult.createMany({
      data: shows.slice(10, 10 + entered).map((show, k) => ({
        horseId: made.id,
        entrantUserId: players[0].id,
        showId: show.id,
        showName: show.name,
        discipline: show.discipline,
        placement: 1 + (k % 2),
        score: 100,
        runDate: show.runDate,
      })),
    });
  }
  await prisma.horse.updateMany({ where: { id: { in: horseIds.slice(5, 9) } }, data: { userId: players[3].id } });
  await prisma.show.deleteMany({ where: { id: { in: showIds.slice(0, 3) } } });
}, 120_000);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 120_000);

const numbers = row => ({
  subjectId: row.subjectId,
  value: Number(row.value),
  wins: Number(row.wins),
  shows: Number(row.shows),
});
const placed = (row, share) => ({
  ...numbers(row),
  rank: row.rank,
  horseName: row.horseName,
  aheadId: row.aheadId,
  aheadName: row.aheadName,
  aheadValue: row.aheadValue === null ? null : Number(row.aheadValue),
  ...(share && { aheadWins: row.aheadWins, aheadShows: row.aheadShows }),
});

const cases = Object.keys(boards).flatMap(name =>
  ['overall', 'monthly'].flatMap(period =>
    ['everyone', 'friends']
      .filter(scope => scope === 'everyone' || boards[name].kind !== 'club')
      .map(scope => [name, period, scope]),
  ),
);

describe('the answers of the queries these replaced', () => {
  it('the draw has what makes boards differ', async () => {
    const mine = { where: { horseId: { in: horseIds } } };
    const horses = await prisma.horse.findMany({ where: { id: { in: horseIds } }, select: { horseXp: true } });
    expect(new Set(horses.map(h => h.horseXp)).size).toBeLessThan(8);
    const counts = await prisma.competitionResult.groupBy({ by: ['horseId'], ...mine, _count: { placement: true } });
    const shows = counts.map(c => c._count.placement);
    expect(shows.some(n => n < 100 && n > 90)).toBe(true);
    expect(shows.some(n => n >= 100)).toBe(true);
    for (const where of [
      { placement: null },
      { entrantUserId: null, placement: 1 },
      { entrantUserId: { not: null }, prizeWon: { gt: 0 }, createdAt: { lt: new Date('2026-10-23T09:11:30Z') } },
      { show: { stagedOrdering: { not: Prisma.DbNull } }, prizeWon: { gt: 0 } },
    ]) {
      expect(await prisma.competitionResult.count({ where: { ...mine.where, ...where } })).toBeGreaterThan(3);
    }
  });

  it.each(cases)(
    '%s %s %s',
    async (name, period, scope) => {
      const context = {
        period,
        month,
        discipline: 'Dressage',
        playerIds: scope === 'friends' ? [...players.slice(0, 3), ...horseless].map(p => p.id) : undefined,
      };
      const isHorses = boards[name].kind === 'horse';
      const share = boards[name].stat === 'winPercentage';
      // Each comparison reads the board as it was counted before and what is asked of it now in
      // one snapshot, its own: the two cannot differ by what happens between them. One snapshot
      // for a whole case held up to 60 queries against Prisma's time limit for a transaction,
      // which it once passed (Equoria-hk1me).
      const compare = comparison =>
        inOneSnapshot(async tx => {
          const former = (await tx.$queryRaw(formerBoardSql(name, context))).map(numbers);
          expect(former.length).toBeGreaterThan(1);
          await comparison(tx, former);
          return former.length;
        });

      const page = isHorses ? horsePageSql : pageSql;
      // The windows are told from the board's size in the snapshot that reads them.
      const comparePage = windowOf =>
        compare(async (tx, former) => {
          const [take, skip] = windowOf(former.length);
          const rows = await tx.$queryRaw(page(name, context, { take, skip }));
          expect(rows.map(row => row.total)).toEqual(rows.map(() => former.length));
          const entries = rows.filter(row => row.subjectId !== null).map(numbers);
          expect({ take, skip, entries }).toEqual({ take, skip, entries: former.slice(skip, skip + take) });
        });

      const size = await comparePage(length => [length + 10, 0]);
      for (const windowOf of [
        () => [3, 0],
        ...Array.from({ length: Math.min(size, 12) }, (_, i) => () => [5, i + 1]),
        length => [7, Math.floor(length / 2)],
        length => [10, Math.max(length - 4, 0)],
        length => [10, length],
        length => [10, length + 25],
      ]) {
        await comparePage(windowOf);
      }

      if (isHorses) {
        const group = context.playerIds ?? players.map(p => p.id);
        const owned = await prisma.horse.findMany({
          where: { id: { in: horseIds }, userId: { in: group } },
          select: { id: true },
        });
        const all = owned.map(horse => horse.id);
        for (const idsOf of [
          () => all,
          ...all.slice(0, 12).map(id => () => [id]),
          () => all.filter((_, i) => i % 3 === 0),
          former => [former[0].subjectId],
        ]) {
          await compare(async (tx, former) => {
            const ids = idsOf(former);
            const [was, is] = [
              await tx.$queryRaw(formerPlacesSql(name, context, ids)),
              await tx.$queryRaw(ownPlacesSql(name, context, ids)),
            ];
            expect(is.map(row => placed(row, share))).toEqual(was.map(row => placed(row, share)));
          });
        }
      }
    },
    60_000,
  );
});
