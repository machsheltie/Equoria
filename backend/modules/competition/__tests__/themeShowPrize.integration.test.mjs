/**
 * themeShowPrize.integration.test.mjs (Equoria-4m2ca.7, Q-DESK-586 A, 1067 A)
 *
 * The hourly theme job gives first place of a theme show the piece planned for that show, once,
 * after every placing of the show is paid, and tells the player. The winner is recorded even when
 * the show has no piece.
 *
 * The settlement cases open, enter and run real event Parades; the others start from the rows a
 * settlement leaves. Failures are real: a number at the top of the Int range that overflows inside
 * Postgres, or a record id already in the player's inventory. Real database, no mocks. The years
 * 2073 and 2074 belong to this file. The job works on every theme show, so this suite runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveEligibleGroom, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { runSeasonalThemeParades } from '../../../services/jobs/seasonalThemeParadesJob.mjs';
import { allTackItems, isThemeItemReleasable } from '../../economy/index.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { giveThemeShowPrizes } from '../index.mjs';
import { createEventParade } from '../shows/eventParadeService.mjs';
import { fakeRes } from './helpers/fundedShowFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-4m2ca7';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const intMax = 2147483647;
const saddle = allTackItems().find(item => item.category === 'saddle' && isThemeItemReleasable(item.id));
const bridle = allTackItems().find(item => item.category === 'bridle' && isThemeItemReleasable(item.id));
const unreleased = allTackItems().find(item => !isThemeItemReleasable(item.id));

const f = createRunOwnerFixtures(prefix);
const barrierClient = createBarrierClient();
const themeIds = [];
let nextPosition = 1;

/** The plan rows go with each test: the job would try an unfinished one again in the next. */
async function clearPlans() {
  const ofThemes = { where: { themeId: { in: themeIds } } };
  await prisma.seasonalThemeShow.deleteMany(ofThemes);
  await prisma.newsItem.deleteMany({ where: { title: { contains: prefix } } });
  await prisma.show.deleteMany({ where: { name: { startsWith: `${prefix} Theme` } } });
  await prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } });
  themeIds.length = 0;
}

afterEach(clearPlans, 60_000);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => f.cleanup(), 'fixtures');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 60_000);

async function makeTheme(monthKey, data = {}) {
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey, name: `${prefix} Theme`, status: 'published', publishedAt: new Date(), ...data },
  });
  themeIds.push(theme.id);
  return theme;
}

const planData = (themeId, showId, prizeItemId = saddle.id) => ({
  themeId,
  showId,
  prizeItemId,
  openingDay: 1,
  showType: 'parade',
  discipline: 'Dressage',
  position: nextPosition++,
  levelMin: 1,
  levelMax: 999,
  entryFee: 0,
});
const makePlan = (...args) => prisma.seasonalThemeShow.create({ data: planData(...args) });
const planOf = ({ id }) => prisma.seasonalThemeShow.findUnique({ where: { id } });

const showData = extra => ({
  name: `${prefix}-${uid()}`,
  discipline: 'Dressage',
  showType: 'parade',
  entryFee: 0,
  levelMin: 1,
  levelMax: 999,
  prize: 0,
  runDate: new Date('2073-02-08T17:00:00Z'),
  status: 'completed',
  ...extra,
});

/** A show as its settlement leaves it: completed, nothing staged, first place's material row. */
async function settledShow(themeId, prizeItemId = saddle.id) {
  const show = await prisma.show.create({ data: showData() });
  f.ids.show.push(show.id);
  const winner = await f.makePlayer();
  const horse = await f.makeHorse(winner, 80);
  await prisma.craftingMaterialEntry.create({
    data: {
      userId: winner.id,
      material: 'pearlThread',
      quantity: 3,
      source: 'themeShow',
      sourceKey: `themeShow:${show.id}:1`,
      showId: show.id,
      horseId: horse.id,
      placement: 1,
    },
  });
  return { show, winner, horse, plan: await makePlan(themeId, show.id, prizeItemId) };
}

/** An event Parade of March 2073 opened by the game's own code, really entered, not yet run. */
async function enteredParade({ count = 3 } = {}) {
  const opened = new Date('2073-03-10T16:00:00Z');
  const theme = await makeTheme('2073-03');
  const show = await createEventParade(
    { name: `${prefix}-${uid()}`, discipline: 'Dressage', entryFee: 0 },
    { now: opened },
  );
  f.ids.show.push(show.id);
  const plan = await makePlan(theme.id, show.id);
  // Entry asks today's clock, so the Parade is open to entries around today while they are made.
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - hourMs), closeDate: new Date(Date.now() + 7 * dayMs) },
  });
  const players = [];
  const horses = [];
  for (let i = 0; i < count; i++) {
    const player = await f.makePlayer();
    const horse = await f.makeHorse(player, 95 - i * 13);
    await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, f.ids.rider);
    await giveEligibleGroom(prisma, { horseId: horse.id, userId: player.id }, f.ids.groom);
    const res = fakeRes();
    await enterCompetitionShow({ user: { id: player.id }, body: { horseId: horse.id, showId: show.id } }, res);
    expect(res.statusCode).toBe(201);
    players.push(player);
    horses.push(horse);
  }
  const { openDate, closeDate } = show;
  await prisma.show.update({ where: { id: show.id }, data: { openDate, closeDate } });
  const runAt = new Date(closeDate.getTime() + hourMs);
  return { kind: 'parade', id: show.id, name: show.name, plan, players, horses, runAt };
}

const inventoryOf = async ({ id }) =>
  (await prisma.user.findUnique({ where: { id }, select: { settings: true } })).settings?.inventory ?? [];
const pieceIdsOf = async player => (await inventoryOf(player)).map(record => record.itemId);
const noticesTo = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id, type: 'themeShowPrize' } })).map(n => n.payload);
const spoil = (horse, horseXp) => prisma.horse.update({ where: { id: horse.id }, data: { horseXp } });
const nothingGiven = { winnerUserId: null, winnerHorseId: null, winnerHorseName: null, prizeGivenAt: null };
const april = new Date('2073-04-20T16:00:00Z');

describe('first place of a settled theme show gets its piece', () => {
  it('once, dated, with one notice, though the month is over; second and third get none', async () => {
    const parade = await enteredParade();
    const [first, second, third] = parade.players;
    await giveThemeShowPrizes({ now: april });
    expect(await planOf(parade.plan)).toMatchObject(nothingGiven); // not run yet

    expect(await f.runShow(parade, parade.runAt)).toBeNull();
    // April's run: the theme and the show are March's.
    await runSeasonalThemeParades({ now: april });

    expect(await planOf(parade.plan)).toMatchObject({
      winnerUserId: first.id,
      winnerHorseId: parade.horses[0].id,
      winnerHorseName: parade.horses[0].name,
      prizeGivenAt: april,
      tokenGivenAt: null,
    });
    const recordId = `themeShow-${parade.plan.id}`;
    expect(await inventoryOf(first)).toEqual([
      expect.objectContaining({
        id: recordId,
        itemId: saddle.id,
        name: saddle.name,
        quantity: 1,
        origin: 'themeShowPrize',
        originRef: String(parade.plan.id),
        equippedToHorseId: null,
      }),
    ]);
    const notice = { showName: parade.name, horseName: parade.horses[0].name, itemName: saddle.name };
    expect(await noticesTo(first)).toEqual([notice]);

    await runSeasonalThemeParades({ now: new Date(april.getTime() + hourMs) });
    expect(await pieceIdsOf(first)).toEqual([saddle.id]);
    expect(await noticesTo(first)).toEqual([notice]);
    expect((await planOf(parade.plan)).prizeGivenAt).toEqual(april);
    for (const player of [second, third]) {
      expect(await inventoryOf(player)).toEqual([]);
      expect(await noticesTo(player)).toEqual([]);
    }
  }, 180_000);

  it('not while a placing is still unpaid; the player who entered the horse gets it, not its buyer', async () => {
    const parade = await enteredParade();
    const [entrant, , third] = parade.players;
    const [horse, , unpaid] = parade.horses;
    await spoil(unpaid, intMax);
    expect((await f.runShow(parade, parade.runAt))?.message).toMatch(/out of range/);
    // Sold only now: a sale takes the horse's rider and groom, and so its first place.
    const buyer = await f.makePlayer(200);
    await f.buy(buyer, horse);

    await giveThemeShowPrizes({ now: april });
    expect(await planOf(parade.plan)).toMatchObject(nothingGiven);
    expect(await inventoryOf(entrant)).toEqual([]);

    await spoil(unpaid, 0);
    expect(await f.runShow(parade, new Date(parade.runAt.getTime() + dayMs))).toBeNull();
    const renamed = `${prefix}-renamed-${uid()}`;
    await prisma.horse.update({ where: { id: horse.id }, data: { name: renamed } });
    await giveThemeShowPrizes({ now: april });

    expect(await pieceIdsOf(entrant)).toEqual([saddle.id]);
    expect(await inventoryOf(buyer)).toEqual([]);
    expect(await inventoryOf(third)).toEqual([]);
    expect(await planOf(parade.plan)).toMatchObject({ winnerUserId: entrant.id, winnerHorseName: renamed });
    expect(await noticesTo(entrant)).toEqual([{ showName: parade.name, horseName: renamed, itemName: saddle.name }]);
  }, 180_000);

  it('a Parade nobody entered finishes with no winner and no piece', async () => {
    const parade = await enteredParade({ count: 0 });
    expect(await f.runShow(parade, parade.runAt)).toBeNull();
    expect((await prisma.show.findUnique({ where: { id: parade.id } })).status).toBe('completed');
    await giveThemeShowPrizes({ now: april });
    expect(await planOf(parade.plan)).toMatchObject(nothingGiven);
  }, 60_000);

  it('a cancelled show gives nothing, even one with a first place on record', async () => {
    const theme = await makeTheme('2073-02');
    const { show, winner, plan } = await settledShow(theme.id);
    await prisma.show.update({ where: { id: show.id }, data: { status: 'cancelled' } });
    await giveThemeShowPrizes({ now: april });
    expect(await planOf(plan)).toMatchObject(nothingGiven);
    expect(await inventoryOf(winner)).toEqual([]);
  }, 60_000);

  it('a horse that is gone by then leaves its name empty', async () => {
    const theme = await makeTheme('2073-02');
    const { show, winner, horse, plan } = await settledShow(theme.id);
    await prisma.horse.delete({ where: { id: horse.id } });
    await giveThemeShowPrizes({ now: april });
    expect(await planOf(plan)).toMatchObject({
      winnerUserId: winner.id,
      winnerHorseId: horse.id,
      winnerHorseName: null,
      prizeGivenAt: april,
    });
    expect(await noticesTo(winner)).toEqual([{ showName: show.name, horseName: null, itemName: saddle.name }]);
  }, 60_000);

  it('a show with no piece records its winner without a notice; a piece planned afterwards is given', async () => {
    const theme = await makeTheme('2073-02');
    const { winner, horse, plan } = await settledShow(theme.id, null);
    await giveThemeShowPrizes({ now: april });
    const recorded = { winnerUserId: winner.id, winnerHorseId: horse.id, winnerHorseName: horse.name };
    expect(await planOf(plan)).toMatchObject({ ...recorded, prizeGivenAt: null });
    expect(await inventoryOf(winner)).toEqual([]);
    expect(await noticesTo(winner)).toEqual([]);

    await prisma.seasonalThemeShow.update({ where: { id: plan.id }, data: { prizeItemId: bridle.id } });
    await giveThemeShowPrizes({ now: april });
    expect(await planOf(plan)).toMatchObject({ ...recorded, prizeGivenAt: april });
    expect(await pieceIdsOf(winner)).toEqual([bridle.id]);
    expect(await noticesTo(winner)).toHaveLength(1);
  }, 60_000);
});

describe('one piece, all of it or none', () => {
  it('two runs that meet on the plan row give one piece', async () => {
    const theme = await makeTheme('2073-02');
    const { winner, plan } = await settledShow(theme.id);
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "SeasonalThemeShow" WHERE "id" = ${plan.id} FOR UPDATE`,
    );
    const runs = Promise.allSettled([giveThemeShowPrizes({ now: april }), giveThemeShowPrizes({ now: april })]);
    try {
      await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    } finally {
      await barrier.release();
    }
    expect((await runs).map(run => run.reason ?? run.value).sort((a, b) => a.given - b.given)).toEqual([
      { given: 0 },
      { given: 1 },
    ]);
    expect(await pieceIdsOf(winner)).toEqual([saddle.id]);
    expect(await noticesTo(winner)).toHaveLength(1);
  }, 60_000);

  it('a purchase made while the piece is given is kept beside it', async () => {
    const theme = await makeTheme('2073-02');
    const { winner, plan } = await settledShow(theme.id);
    const bought = { id: `${prefix}-bought`, itemId: bridle.id, quantity: 1 };
    // The shop holds the player's row first, as every inventory writer does.
    const barrier = await openRowLockBarrier(barrierClient, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${winner.id} FOR UPDATE`;
      await tx.user.update({ where: { id: winner.id }, data: { settings: { inventory: [bought] } } });
    });
    const running = giveThemeShowPrizes({ now: april });
    try {
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      // It waits for the player holding no plan row: the lock order is player, then plan.
      await prisma.$queryRaw`SELECT "id" FROM "SeasonalThemeShow" WHERE "id" = ${plan.id} FOR UPDATE NOWAIT`;
    } finally {
      await barrier.release();
      await running;
    }
    expect((await inventoryOf(winner)).map(record => record.id)).toEqual([bought.id, `themeShow-${plan.id}`]);
  }, 60_000);

  it('a refused grant leaves no winner, date or notice, holds back no other show, and the next run gives it', async () => {
    const theme = await makeTheme('2073-02');
    const refused = await settledShow(theme.id);
    const other = await settledShow(theme.id, bridle.id);
    // The grant refuses a record id the inventory already holds: the last write before the date.
    const inTheWay = { id: `themeShow-${refused.plan.id}`, itemId: bridle.id, quantity: 1 };
    const store = inventory =>
      prisma.user.update({ where: { id: refused.winner.id }, data: { settings: { inventory } } });
    await store([inTheWay]);

    await expect(giveThemeShowPrizes({ now: april })).rejects.toThrow(/inventory grant was refused/);
    expect(await planOf(refused.plan)).toMatchObject(nothingGiven);
    expect(await inventoryOf(refused.winner)).toEqual([inTheWay]);
    expect(await noticesTo(refused.winner)).toEqual([]);
    expect(await pieceIdsOf(other.winner)).toEqual([bridle.id]);

    await store([]);
    expect(await giveThemeShowPrizes({ now: april })).toEqual({ given: 1 });
    expect(await pieceIdsOf(refused.winner)).toEqual([saddle.id]);
    expect(await noticesTo(refused.winner)).toHaveLength(1);
  }, 60_000);

  it('a piece that may not reach a player yet is not given', async () => {
    const theme = await makeTheme('2073-02');
    const { winner, plan } = await settledShow(theme.id, unreleased.id);
    await expect(giveThemeShowPrizes({ now: april })).rejects.toThrow(unreleased.name);
    expect(await planOf(plan)).toMatchObject(nothingGiven);
    expect(await inventoryOf(winner)).toEqual([]);
  }, 60_000);
});

describe('the hourly job', () => {
  // 00:04 Eastern on January 1, 2074: the month's set opens in this run.
  const firstRun = new Date('2074-01-01T05:04:00.000Z');
  const januaryParades = () =>
    prisma.show.findMany({ where: { name: { startsWith: `${prefix} Theme` } }, select: { id: true } });
  const january = paradeDisciplines => makeTheme('2074-01', { paradeDisciplines, paradeEntryFee: 40 });

  it('a prize that fails holds back neither the Parades nor the News, and the run fails', async () => {
    const past = await makeTheme('2073-02');
    const { plan } = await settledShow(past.id, unreleased.id);
    const theme = await january(['Dressage', 'Racing']);

    await expect(runSeasonalThemeParades({ now: firstRun })).rejects.toThrow(unreleased.name);
    expect(await planOf(plan)).toMatchObject(nothingGiven);
    expect(await januaryParades()).toHaveLength(2);
    expect(await prisma.newsItem.findMany({ where: { title: { contains: theme.name } } })).toHaveLength(1);
  }, 60_000);

  it('Parades that fail to open hold back no prize, and the run fails', async () => {
    const past = await makeTheme('2073-02');
    const { winner } = await settledShow(past.id);
    await january(['Dressage', 'noSuchDiscipline']);

    await expect(runSeasonalThemeParades({ now: firstRun })).rejects.toMatchObject({ code: 'invalidEventParade' });
    expect(await pieceIdsOf(winner)).toEqual([saddle.id]);
  }, 60_000);

  it('a hundred shows nobody won do not keep the next winner waiting', async () => {
    const theme = await makeTheme('2073-02');
    const empty = await prisma.show.createManyAndReturn({
      data: Array.from({ length: 100 }, () => showData()),
      select: { id: true },
    });
    f.ids.show.push(...empty.map(show => show.id));
    await prisma.seasonalThemeShow.createMany({ data: empty.map(show => planData(theme.id, show.id)) });
    const { winner } = await settledShow(theme.id);

    expect(await giveThemeShowPrizes({ now: april })).toEqual({ given: 1 });
    expect(await pieceIdsOf(winner)).toEqual([saddle.id]);
  }, 60_000);
});
