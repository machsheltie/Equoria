/**
 * The leaderboards while a show is still paying its placements (Equoria-g31m4).
 *
 * A show's results count once every placement is paid, then all together (owner ruling
 * Q-DESK-1053 A). Every board follows that, in both periods, by the same rule as the horse's
 * visit page, its leaderboard profile and the player's public profile, so the pages agree at
 * every step. Real settlement, real reads, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { getHorseVisit } from '../app/queries/horseVisitQuery.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { computePlacementAwards } from '../modules/competition/rules/competitionRewards.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { clearStagedOrdering } from '../modules/competition/shows/showSettlementRecovery.mjs';
import { loadPlayerStanding } from '../modules/leaderboards/index.mjs';
import {
  boardNames,
  boardPeriods,
  loadBoard,
  loadPlayerStandings,
  playerBoardNames,
} from '../modules/leaderboards/services/boardService.mjs';
import { getHorseProfileForLeaderboard } from '../modules/leaderboards/services/leaderboardCompetitionQueries.mjs';
import { levelForXp } from '../modules/users/index.mjs';
import { getPublicPlayerProfileByUsername } from '../modules/users/services/publicPlayerProfileService.mjs';
import { addHorseMonthlyTotals, addPlayerMonthlyTotals, disciplineWinsCategory } from '../utils/monthlyTotals.mjs';

const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-g31m4-${uid()}`;
const discipline = 'Dressage';
const everyone = { take: 100000, skip: 0 };
const intMax = 2147483647;

const fx = createFundedShowFixtures('TestFixture-g31m4');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];

/** `{ 'horsePoints overall': 110, ... }` for one horse or player; null where it is not on the board. */
async function boardFigures(kind, id, now = new Date()) {
  const figures = {};
  for (const name of boardNames.filter(board => (kind === 'player') === board.startsWith('player'))) {
    for (const period of boardPeriods) {
      const { entries, total } = await loadBoard(name, period, everyone, { discipline, now });
      expect(total).toBe(entries.length);
      const entry = entries.find(e => (kind === 'player' ? e.ownerId : e.horseId) === id);
      figures[`${name} ${period}`] = entry?.primaryStat ?? null;
    }
  }
  return figures;
}

/** The visit page, the leaderboard profile and the Overall boards say the same about a horse. */
async function expectPagesAgree(horseId, viewerId) {
  const figures = await boardFigures('horse', horseId);
  const { showRecord } = await getHorseVisit(horseId, viewerId);
  const profile = await getHorseProfileForLeaderboard(horseId);
  expect({
    points: figures['horsePoints overall'] ?? 0,
    wins: figures['horseWins overall'] ?? 0,
    earnings: figures['horseEarnings overall'] ?? 0,
  }).toEqual({
    points: showRecord.points,
    wins: showRecord.wins,
    earnings: profile.totalEarnings,
  });
  expect(profile.competitionResults.filter(r => r.placement === 1)).toHaveLength(showRecord.wins);
}

/** The level any player sees on this player's public profile. */
const publicLevel = async user => (await getPublicPlayerProfileByUsername(user.username)).level;

async function makeHorse(label, userId, figures) {
  const horse = await createTestHorse(prisma, {
    name: `${prefix}-${label}`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId,
  });
  horseIds.push(horse.id);
  await prisma.horse.update({ where: { id: horse.id }, data: figures });
  return horse;
}

async function makeShow(state = {}) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      discipline,
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 500,
      runDate: new Date(),
      ...state,
    },
  });
  showIds.push(show.id);
  return show;
}

const resultRow = (show, horseId, entrantUserId, fields) => ({
  showId: show.id,
  showName: show.name,
  horseId,
  entrantUserId,
  discipline,
  score: 70,
  runDate: new Date(),
  ...fields,
});

beforeAll(() => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => fx.cleanup(), 'shows run by the game');
});

afterAll(() => cleanup.run(), 60000);

describe('a show the game runs, whose payout stops part of the way', () => {
  it('counts on every board once, when its last placement is paid', async () => {
    const show = await fx.buildClosedShow({ prize: 1000, entryFee: 100, entrantCount: 3 });
    for (const { owner, horse } of show.entrants) {
      await prisma.user.update({ where: { id: owner.id }, data: { xp: 92, level: 1 } });
      await prisma.horse.update({ where: { id: horse.id }, data: { horseXp: 100, totalEarnings: 1000 } });
      await addPlayerMonthlyTotals(prisma, owner.id, { xp: 5, earnings: 200, shows: 3 });
      await addHorseMonthlyTotals(prisma, horse.id, { points: 20, earnings: 200, shows: 3 });
    }
    const [stuck, ...paid] = show.entrants;
    const read = async () =>
      Promise.all(
        paid.map(async ({ owner, horse }) => ({
          horse: await boardFigures('horse', horse.id),
          player: await boardFigures('player', owner.id),
          standing: (await loadPlayerStanding('playerEarnings', owner.id)).primaryStat,
          level: await publicLevel(owner),
        })),
      );
    /** The game's own run of this show: null when it finished, or what stopped it. */
    const run = () =>
      executeClosedShows({ body: { showIds: [show.showId] } }, null).then(
        () => null,
        error => error,
      );
    const expectAgreement = async () => {
      for (const { owner, horse } of paid) {
        await expectPagesAgree(horse.id, stuck.owner.id);
        const figures = await boardFigures('player', owner.id);
        expect(await publicLevel(owner)).toBe(levelForXp(figures['playerXp overall']));
      }
    };
    const before = await read();
    await expectAgreement();

    // One horse's winnings cannot take a prize, so its own payout really fails.
    await prisma.horse.update({ where: { id: stuck.horse.id }, data: { totalEarnings: intMax } });
    expect(await run()).not.toBeNull();
    const results = await prisma.competitionResult.findMany({ where: { showId: show.showId } });
    expect(results.map(r => r.horseId).sort()).toEqual(paid.map(e => e.horse.id).sort());
    expect(await read()).toEqual(before);
    await expectAgreement();

    // Held for staff: still nothing.
    await prisma.show.update({ where: { id: show.showId }, data: { status: 'quarantined' } });
    expect(await read()).toEqual(before);
    await expectAgreement();

    // The owner's own list of their horse's shows has its result all along, and their own
    // progress has the level it brought.
    const [{ owner, horse }] = paid;
    const ownGet = path =>
      request(app)
        .get(`/api/v1${path}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${generateTestToken({ id: owner.id, email: owner.email, role: 'user' })}`);
    const ownList = await ownGet(`/competition/results/horse/${horse.id}`);
    expect((await ownGet(`/users/${owner.id}/progress`)).body.data.level).toBe(2);
    expect((await ownGet(`/users/public/${owner.username}`)).body.data.player.level).toBe(1);
    const own = results.find(r => r.horseId === horse.id);
    expect(ownList.body.data).toEqual([
      expect.objectContaining({ placement: own.placement, winnings: Number(own.prizeWon) }),
    ]);

    // The cause is fixed and the next run finishes the show; a run after that adds nothing.
    await prisma.horse.update({ where: { id: stuck.horse.id }, data: { totalEarnings: 1000 } });
    await prisma.show.update({
      where: { id: show.showId },
      data: { status: 'completed', executedAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    for (let i = 0; i < 2; i += 1) {
      expect(await run()).toBeNull();
      const after = await read();
      paid.forEach((entrant, index) => {
        const { placement, prizeWon, horsePointsAwarded } = results.find(r => r.horseId === entrant.horse.id);
        const prize = Number(prizeWon);
        const { userXp } = computePlacementAwards(placement);
        const wins = placement === 1 ? 1 : null;
        expect(prize).toBeGreaterThan(0);
        expect(after[index]).toEqual({
          horse: {
            'horsePoints overall': 100 + horsePointsAwarded,
            'horsePoints monthly': 20 + horsePointsAwarded,
            'horseEarnings overall': 1000 + prize,
            'horseEarnings monthly': 200 + prize,
            'horseWins overall': wins,
            'horseWins monthly': wins,
            'horseWinPercentage overall': null,
            'horseWinPercentage monthly': null,
            'discipline overall': wins,
            'discipline monthly': wins,
          },
          player: {
            'playerXp overall': 92 + userXp,
            'playerXp monthly': 5 + userXp,
            'playerEarnings overall': 1000 + prize,
            'playerEarnings monthly': 200 + prize,
            'playerWins overall': wins,
            'playerWins monthly': wins,
            'playerWinPercentage overall': null,
            'playerWinPercentage monthly': null,
          },
          standing: 1000 + prize,
          level: 2,
        });
      });
      await expectAgreement();
    }
  }, 120000);
});

describe('a sold horse with 99 counted shows and two that are still settling', () => {
  const lastMonth = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  let countedShows;

  beforeAll(async () => {
    const names = Array.from({ length: 99 }, (_, i) => `${prefix}-counted-${i}`);
    await prisma.show.createMany({
      data: names.map(name => ({
        name,
        discipline,
        levelMin: 1,
        levelMax: 5,
        entryFee: 0,
        prize: 0,
        runDate: lastMonth,
        status: 'completed',
      })),
    });
    countedShows = await prisma.show.findMany({ where: { name: { in: names } }, select: { id: true, name: true } });
    showIds.push(...countedShows.map(s => s.id));
  });

  it.each([['completed'], ['quarantined']])(
    'status %s: each show joins the month and the player it belongs to when it settles',
    async status => {
      const seller = await fx.makeUser(0, 'seller');
      const buyer = await fx.makeUser(0, 'buyer');
      const horse = await makeHorse(`sold-${status}`, buyer.id, { horseXp: 113, totalEarnings: 1400 });
      const staged = { status, stagedOrdering: [{ horseId: horse.id, userId: seller.id, placement: 1 }] };
      const thisMonths = await makeShow(staged);
      const lastMonths = await makeShow(staged);
      await prisma.competitionResult.createMany({
        data: [
          ...countedShows.map(show => resultRow(show, horse.id, seller.id, { placement: 2, prizeWon: 0 })),
          resultRow(thisMonths, horse.id, seller.id, { placement: 1, prizeWon: 250, horsePointsAwarded: 10 }),
          resultRow(lastMonths, horse.id, seller.id, {
            placement: 3,
            prizeWon: 150,
            horsePointsAwarded: 3,
            runDate: lastMonth,
            createdAt: lastMonth,
          }),
        ],
      });
      // The Monthly totals as the settlements left them: 99 shows and one win this month.
      await prisma.user.update({ where: { id: seller.id }, data: { xp: 30 } });
      const win = { shows: 100, wins: 1, earnings: 250 };
      const third = { shows: 1, earnings: 150 };
      await addPlayerMonthlyTotals(prisma, seller.id, { ...win, xp: 20 });
      await addPlayerMonthlyTotals(prisma, seller.id, { ...third, xp: 10 }, lastMonth);
      await addHorseMonthlyTotals(prisma, horse.id, { ...win, points: 10, [disciplineWinsCategory(discipline)]: 1 });
      await addHorseMonthlyTotals(prisma, horse.id, { ...third, points: 3 }, lastMonth);

      const horseBoards = (points, earnings, wins, percentage) => ({
        'horsePoints overall': points[0],
        'horsePoints monthly': points[1],
        'horseEarnings overall': earnings[0],
        'horseEarnings monthly': earnings[1],
        'horseWins overall': wins,
        'horseWins monthly': wins,
        'horseWinPercentage overall': percentage,
        'horseWinPercentage monthly': percentage,
        'discipline overall': wins,
        'discipline monthly': wins,
      });
      const sellerBoards = (xp, earnings, wins, percentage) => ({
        'playerXp overall': xp,
        'playerXp monthly': xp,
        'playerEarnings overall': earnings,
        'playerEarnings monthly': earnings,
        'playerWins overall': wins,
        'playerWins monthly': wins,
        'playerWinPercentage overall': percentage,
        'playerWinPercentage monthly': percentage,
      });

      expect(await boardFigures('horse', horse.id)).toEqual(horseBoards([100, null], [1000, null], null, null));
      expect(await boardFigures('player', seller.id)).toEqual(sellerBoards(null, null, null, null));
      expect((await boardFigures('player', buyer.id))['playerEarnings overall']).toBe(1000);
      expect(await loadPlayerStanding('playerWins', seller.id)).toBeNull();
      expect((await boardFigures('horse', horse.id, lastMonth))['horsePoints monthly']).toBeNull();
      await expectPagesAgree(horse.id, seller.id);

      await clearStagedOrdering(thisMonths.id);
      expect(await boardFigures('horse', horse.id)).toEqual(horseBoards([110, 10], [1250, 250], 1, 1));
      expect(await boardFigures('player', seller.id)).toEqual(sellerBoards(20, 250, 1, 1));
      expect((await boardFigures('player', buyer.id))['playerEarnings overall']).toBe(1000);
      expect((await loadPlayerStanding('playerWins', seller.id)).primaryStat).toBe(1);
      expect((await boardFigures('horse', horse.id, lastMonth))['horsePoints monthly']).toBeNull();
      await expectPagesAgree(horse.id, seller.id);

      await clearStagedOrdering(lastMonths.id);
      expect((await boardFigures('horse', horse.id))['horsePoints overall']).toBe(113);
      expect((await boardFigures('horse', horse.id))['horsePoints monthly']).toBe(10);
      const then = await boardFigures('horse', horse.id, lastMonth);
      expect(then).toMatchObject({ 'horsePoints monthly': 3, 'horseEarnings monthly': 150 });
      expect((await boardFigures('player', seller.id, lastMonth))['playerXp monthly']).toBe(10);
      await expectPagesAgree(horse.id, seller.id);
    },
    120000,
  );
});

describe('the level on a public profile while a show is settling', () => {
  const first = { placement: 1, horsePointsAwarded: 10 };
  it.each([
    ['a win that crossed the level', { xp: 102, level: 2 }, [first], 1],
    ['a third place that landed on the level', { xp: 100, level: 2 }, [{ placement: 3 }], 1],
    ['a fourth place, which earns no player XP', { xp: 100, level: 2 }, [{ placement: 4 }], 2],
    ['a win that crossed nothing', { xp: 180, level: 2 }, [first], 2],
    ['two shows settling at once', { xp: 235, level: 3 }, [first, first], 2],
    [
      'a Parade win: only its Horse Points are doubled',
      { xp: 120, level: 2 },
      [{ ...first, horsePointsAwarded: 20 }],
      2,
    ],
    ['a result with no recorded entrant', { xp: 105, level: 2 }, [{ placement: 2, entrantUserId: null }], 1],
    ['a level above the one the XP gives', { xp: 102, level: 7 }, [first], 7],
  ])('%s', async (label, stored, results, shown) => {
    const player = await fx.makeUser(0, 'player');
    await prisma.user.update({ where: { id: player.id }, data: stored });
    const horse = await makeHorse(`level-${uid()}`, player.id, { horseXp: 100 });
    const shows = [];
    for (const result of results) {
      const show = await makeShow({ status: 'completed', stagedOrdering: [{ horseId: horse.id, userId: player.id }] });
      await prisma.competitionResult.create({ data: resultRow(show, horse.id, player.id, result) });
      shows.push(show);
    }
    const boardXp = async () => (await boardFigures('player', player.id))['playerXp overall'];

    expect(await publicLevel(player)).toBe(shown);
    if (stored.level === levelForXp(stored.xp)) {
      expect(levelForXp(await boardXp())).toBe(shown);
    }
    const points = results.reduce((sum, r) => sum + (r.horsePointsAwarded ?? 0), 0);
    expect((await boardFigures('horse', horse.id))['horsePoints overall']).toBe(100 - points);

    for (const show of shows) {
      await clearStagedOrdering(show.id);
    }
    expect(await publicLevel(player)).toBe(stored.level);
    expect(await boardXp()).toBe(stored.xp);
  });
});

describe("a placement is paid while the horse's or its owner's figures are read", () => {
  it.each([
    [
      'visit page',
      async (horseId, options) => {
        const { showRecord } = await getHorseVisit(horseId, 'nobody', options);
        return { points: showRecord.points, wins: showRecord.wins };
      },
      { points: 100, wins: 0 },
    ],
    [
      'leaderboard profile',
      async (horseId, options) => {
        const profile = await getHorseProfileForLeaderboard(horseId, options);
        return { earnings: profile.totalEarnings, results: profile.competitionResults.length };
      },
      { earnings: 1000, results: 0 },
    ],
    [
      'public player profile',
      async (horseId, options, owner) => {
        const { level } = await getPublicPlayerProfileByUsername(owner.username, options);
        return { level };
      },
      { level: 2 },
    ],
  ])('the %s is read from one view', async (label, readFigures, figures) => {
    const owner = await fx.makeUser(0, 'owner');
    await prisma.user.update({ where: { id: owner.id }, data: { xp: 100, level: 2 } });
    const horse = await makeHorse(`one-view-${uid()}`, owner.id, { horseXp: 100, totalEarnings: 1000 });
    const show = await makeShow({
      status: 'completed',
      stagedOrdering: [{ horseId: horse.id, userId: owner.id, placement: 1 }],
    });
    // The real client with one hook: once the horse or the player has been read, a placement
    // commits on another connection before the next read starts.
    let payments = 0;
    const payAfter = async ({ args, query }) => {
      const row = await query(args);
      await prisma.$transaction([
        prisma.competitionResult.create({
          data: resultRow(show, horse.id, owner.id, { placement: 1, prizeWon: 250, horsePointsAwarded: 10 }),
        }),
        prisma.horse.update({
          where: { id: horse.id },
          data: { horseXp: { increment: 10 }, totalEarnings: { increment: 250 } },
        }),
        prisma.user.update({ where: { id: owner.id }, data: { xp: { increment: 20 } } }),
      ]);
      payments += 1;
      return row;
    };
    const client = prisma.$extends({ query: { horse: { findUnique: payAfter }, user: { findFirst: payAfter } } });

    expect(await readFigures(horse.id, { client }, owner)).toEqual(figures);
    expect(payments).toBe(1);
    expect(await readFigures(horse.id, {}, owner)).toEqual(figures);
  });
});

describe('a show settles while a board reply is being read', () => {
  /**
   * The real client with one hook: `step` commits on another connection after the first board
   * query, and before any later one runs.
   */
  function clientWith(step) {
    let queries = 0;
    let stepped;
    const afterStep = new Promise(resolve => {
      stepped = resolve;
    });
    const client = prisma.$extends({
      query: {
        async $queryRaw({ args, query }) {
          queries += 1;
          if (queries > 1) {
            await afterStep;
            return query(args);
          }
          try {
            const rows = await query(args);
            await step();
            return rows;
          } finally {
            stepped();
          }
        },
      },
    });
    return { client, queries: () => queries };
  }

  const pointsBoard = options => loadBoard('horsePoints', 'overall', everyone, options);

  it('a page and its total: the horse is in neither, then in both', async () => {
    const owner = await fx.makeUser(0, 'owner');
    const horse = await makeHorse(`page-total-${uid()}`, owner.id, { horseXp: 10 });
    const show = await makeShow({ status: 'completed', stagedOrdering: [{ horseId: horse.id, userId: owner.id }] });
    await prisma.competitionResult.create({
      data: resultRow(show, horse.id, owner.id, { placement: 1, horsePointsAwarded: 10 }),
    });
    const { client, queries } = clientWith(() => clearStagedOrdering(show.id));

    const during = await pointsBoard({ client });
    // The page and its total are one statement (Equoria-yaagy.6), so no show settles between them.
    expect(queries()).toBe(1);
    expect(during.total).toBe(during.entries.length);
    expect(during.entries.map(e => e.horseId)).not.toContain(horse.id);

    const after = await pointsBoard({});
    expect(after.total).toBe(during.total + 1);
    expect(after.entries.find(e => e.horseId === horse.id)?.primaryStat).toBe(10);
  });

  it('the names on a page are of the same moment as its places', async () => {
    const owner = await fx.makeUser(0, 'owner');
    const buyer = await fx.makeUser(0, 'buyer');
    const horse = await makeHorse(`named-${uid()}`, owner.id, { horseXp: 10 });
    const { client } = clientWith(() =>
      prisma.horse.update({ where: { id: horse.id }, data: { name: `${prefix}-renamed`, userId: buyer.id } }),
    );
    const entryOf = board => board.entries.find(e => e.horseId === horse.id);

    expect(entryOf(await pointsBoard({ client }))).toMatchObject({
      horseName: horse.name,
      ownerId: owner.id,
      ownerName: owner.username,
    });
    expect(entryOf(await pointsBoard({}))).toMatchObject({
      horseName: `${prefix}-renamed`,
      ownerId: buyer.id,
      ownerName: buyer.username,
    });
  });

  it('your rankings: the show is in none of them, then in all', async () => {
    const player = await fx.makeUser(0, 'player');
    const horse = await makeHorse(`rankings-${uid()}`, player.id, { totalEarnings: 250 });
    const show = await makeShow({ status: 'completed', stagedOrdering: [{ horseId: horse.id, userId: player.id }] });
    await prisma.competitionResult.create({
      data: resultRow(show, horse.id, player.id, { placement: 1, prizeWon: 250 }),
    });
    const { client, queries } = clientWith(() => clearStagedOrdering(show.id));
    const places = standings =>
      Object.fromEntries(playerBoardNames.map((name, i) => [name, standings[i]?.primaryStat ?? null]));
    const settled = { playerXp: null, playerEarnings: 250, playerWins: 1, playerWinPercentage: null };

    await prisma.user.update({ where: { id: player.id }, data: { xp: 0 } });
    expect(places(await loadPlayerStandings(player.id, { client }))).toEqual({
      playerXp: null,
      playerEarnings: null,
      playerWins: null,
      playerWinPercentage: null,
    });
    expect(queries()).toBe(playerBoardNames.length);
    expect(places(await loadPlayerStandings(player.id))).toEqual(settled);

    const res = await request(app)
      .get(`/api/v1/leaderboards/user-summary/${player.id}`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email, role: 'user' })}`);
    expect(res.status).toBe(200);
    expect(res.body.rankings.map(r => [r.category, r.primaryStat])).toEqual([
      ['playerEarnings', 250],
      ['playerWins', 1],
    ]);
  });
});
