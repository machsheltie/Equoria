/**
 * themeShowMaterials.integration.test.mjs (Equoria-hmm14.2, Q-DESK-981 A)
 *
 * The top three of a theme show take home 3, 2 and 1 pieces of the month's material, in the same
 * transaction as their prize, once, on every way a Parade can settle. The month is the Eastern
 * month the show opened in, whenever it settles.
 *
 * Each event Parade is opened by the game's own code on a chosen day of a far-off year, entered
 * through the real entry, and run at its own closing time. Failures are real: a number at the top
 * of the Int range overflows inside Postgres and rolls the placing back. Suite-owned rows only.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { giveEligibleGroom, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { grantThemeShowMaterialTx } from '../../crafting/index.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { createEventParade } from '../shows/eventParadeService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { findPartiallySettledShowIds } from '../shows/showSettlementRecovery.mjs';
import { fakeRes, moneyOf } from './helpers/fundedShowFixtures.mjs';
import { brokenGaits, createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-hmm142';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const intMax = 2147483647;
const startMoney = 200;
const fee = 100;

const f = createRunOwnerFixtures(prefix);
const themeIds = new Map();

afterAll(async () => {
  await f.cleanup();
  await prisma.seasonalTheme.deleteMany({ where: { id: { in: [...themeIds.values()] } } });
}, 60000);

/** The published theme of a month, made once. */
async function publishTheme(monthKey, craftingMaterial = null) {
  if (!themeIds.has(monthKey)) {
    const { id } = await prisma.seasonalTheme.create({
      data: { monthKey, name: `${prefix} ${monthKey}`, status: 'published', publishedAt: new Date(), craftingMaterial },
    });
    themeIds.set(monthKey, id);
  }
}

/**
 * An event Parade opened at `openedAt`, entered by `count` players with one horse each, which
 * place in order of entry. `runAt` is just after it closes; no other show here is named in a run.
 */
async function eventParade({ openedAt, count = 4, entryFee = fee, craftingMaterial }) {
  const opened = new Date(openedAt);
  await publishTheme(gameMonthKey(opened), craftingMaterial);
  const show = await createEventParade(
    { name: `${prefix}-${uid()}`, discipline: 'Dressage', entryFee },
    { now: opened },
  );
  f.ids.show.push(show.id);
  // Entry asks today's clock, so the Parade is open to entries around today while they are made.
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - hourMs), closeDate: new Date(Date.now() + 7 * dayMs) },
  });
  const players = [];
  const horses = [];
  for (let i = 0; i < count; i++) {
    const player = await f.makePlayer(startMoney);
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
  return {
    kind: 'parade',
    id: show.id,
    name: show.name,
    players,
    horses,
    runAt: new Date(closeDate.getTime() + hourMs),
  };
}

const later = (parade, days) => new Date(parade.runAt.getTime() + days * dayMs);
const rowsOf = showId =>
  prisma.craftingMaterialEntry.findMany({
    where: { showId },
    orderBy: { placement: 'asc' },
    omit: { id: true, createdAt: true },
  });
const piecesHeldBy = async players => {
  const held = [];
  for (const { id } of players) {
    const rows = await prisma.craftingMaterialEntry.findMany({ where: { userId: id } });
    held.push(rows.reduce((sum, row) => sum + row.quantity, 0));
  }
  return held;
};
const placesOf = async parade => {
  const results = await prisma.competitionResult.findMany({ where: { showId: parade.id } });
  return parade.horses.map(horse => results.find(r => r.horseId === horse.id)?.placement ?? null);
};
const noticesTo = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id, type: 'competitionPlacement' } })).map(n => n.payload);
/** The run ends with the overflow a spoiled number causes, and nothing else. */
const expectOverflow = async parade => {
  const error = await f.runShow(parade, parade.runAt);
  expect(error?.message).toMatch(/out of range/);
};
const spoil = (horse, horseXp) => prisma.horse.update({ where: { id: horse.id }, data: { horseXp } });
const deleteHorse = horse => prisma.horse.delete({ where: { id: horse.id } });
const isFinished = async parade => {
  const show = await prisma.show.findUnique({ where: { id: parade.id } });
  const owed = await findPartiallySettledShowIds({ now: later(parade, 30), showIds: [parade.id] });
  return show.status === 'completed' && show.stagedOrdering === null && owed.length === 0;
};

describe("an event Parade gives its top three the month's material", () => {
  it('3, 2 and 1 pieces and nothing for 4th, one record for each place, with coins and Horse Points as before', async () => {
    const parade = await eventParade({ openedAt: '2071-03-10T16:00:00Z' });
    expect(await f.runShow(parade, parade.runAt)).toBeNull();

    // The winner's theme piece is given from these rows (Equoria-4m2ca.7): every field counts.
    const row = (place, quantity) => ({
      userId: parade.players[place - 1].id,
      material: 'emeraldBraid',
      quantity,
      source: 'themeShow',
      sourceKey: `themeShow:${parade.id}:${place}`,
      showId: parade.id,
      horseId: parade.horses[place - 1].id,
      placement: place,
    });
    expect(await rowsOf(parade.id)).toEqual([row(1, 3), row(2, 2), row(3, 1)]);
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);

    expect(await placesOf(parade)).toEqual([1, 2, 3, 4]);
    const money = [];
    for (const { id } of parade.players) {
      money.push(await moneyOf(id));
    }
    expect(money).toEqual([300, 220, 180, 100]); // the pot of 400, shared 50/30/20
    const results = await prisma.competitionResult.findMany({
      where: { showId: parade.id },
      orderBy: { placement: 'asc' },
    });
    expect(results.map(r => r.horsePointsAwarded)).toEqual([20, 10, 6, 2]);
  }, 180_000);

  it('the placing notice carries the name players read and the count, never the code', async () => {
    const parade = await eventParade({ openedAt: '2071-04-10T16:00:00Z' });
    await f.runShow(parade, parade.runAt);

    const notice = (i, placement, prizeWon, materialCount) => ({
      horseName: parade.horses[i].name,
      placement,
      discipline: 'Dressage',
      showName: parade.name,
      prizeWon,
      materialName: 'Pearl Thread',
      materialCount,
    });
    expect(await noticesTo(parade.players[0])).toEqual([notice(0, '1st', 200, 3)]);
    expect(await noticesTo(parade.players[1])).toEqual([notice(1, '2nd', 120, 2)]);
    expect(await noticesTo(parade.players[2])).toEqual([notice(2, '3rd', 80, 1)]);
    expect(await noticesTo(parade.players[3])).toEqual([]);
  }, 180_000);

  it('a theme with another material gives that one', async () => {
    const parade = await eventParade({ openedAt: '2071-05-10T16:00:00Z', count: 1, craftingMaterial: 'amberBeads' });
    await f.runShow(parade, parade.runAt);

    expect((await rowsOf(parade.id)).map(r => [r.material, r.quantity])).toEqual([['amberBeads', 3]]);
    expect((await noticesTo(parade.players[0]))[0]).toMatchObject({ materialName: 'Amber Beads', materialCount: 3 });
  }, 180_000);
});

describe('the month is the Eastern one the Parade opened in', () => {
  it.each([
    ['opened December 28, settled in January', '2071-12-28T17:00:00Z', 'snowflakeLace'],
    ['opened December 31 at 10 pm Eastern, January in UTC', '2072-01-01T03:00:00Z', 'snowflakeLace'],
    ['opened December 31 at 11:59:59 pm Eastern', '2072-01-01T04:59:59Z', 'snowflakeLace'],
    ['opened January 1 at midnight Eastern', '2072-01-01T05:00:00Z', 'starlightSilver'],
  ])(
    '%s',
    async (_name, openedAt, material) => {
      const parade = await eventParade({ openedAt, count: 1 });
      expect(gameMonthKey(parade.runAt)).toBe('2072-01');
      expect(await f.runShow(parade, parade.runAt)).toBeNull();
      expect((await rowsOf(parade.id)).map(r => [r.material, r.quantity])).toEqual([[material, 3]]);
    },
    180_000,
  );
});

describe('each place gets its pieces once', () => {
  it('a half-settled Parade gives the rest at its recovery, and settling again adds nothing', async () => {
    const parade = await eventParade({ openedAt: '2071-06-10T16:00:00Z' });
    await spoil(parade.horses[1], intMax);
    await spoil(parade.horses[2], intMax);
    await expectOverflow(parade);
    expect(await piecesHeldBy(parade.players)).toEqual([3, 0, 0, 0]);

    await spoil(parade.horses[1], 0);
    await spoil(parade.horses[2], 0);
    expect(await f.runShow(parade, later(parade, 1))).toBeNull();
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
    expect(await isFinished(parade)).toBe(true);

    expect(await f.runShow(parade, later(parade, 2))).toBeNull();
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);

    // Even asked again for a place that has its pieces, by whatever path.
    const show = await prisma.show.findUnique({ where: { id: parade.id } });
    const again = { show, userId: parade.players[0].id, horseId: parade.horses[0].id, placement: 1 };
    expect(await prisma.$transaction(tx => grantThemeShowMaterialTx(tx, again))).toBeNull();
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
  }, 180_000);

  it('a failure at the last step of a placing leaves no result, coins, pieces or notice', async () => {
    const parade = await eventParade({ openedAt: '2071-07-10T16:00:00Z' });
    const [winner] = parade.players;
    // The Monthly boards are the last thing a placing writes; one more show overflows this row.
    const boardRow = { month: gameMonthKey(parade.runAt), category: 'shows', playerId: winner.id };
    await prisma.playerMonthlyTotal.create({ data: { ...boardRow, value: intMax } });
    await expectOverflow(parade);

    expect(await placesOf(parade)).toEqual([null, 2, 3, 4]);
    expect(await piecesHeldBy(parade.players)).toEqual([0, 2, 1, 0]);
    expect(await moneyOf(winner.id)).toBe(startMoney - fee);
    expect(await noticesTo(winner)).toEqual([]);

    await prisma.playerMonthlyTotal.deleteMany({ where: boardRow });
    expect(await f.runShow(parade, later(parade, 1))).toBeNull();
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
    expect(await moneyOf(winner.id)).toBe(startMoney - fee + 200);
  }, 180_000);

  it("the Head Admin's test run leaves nothing; Run Show then gives the pieces and their notices", async () => {
    const parade = await eventParade({ openedAt: '2071-08-10T16:00:00Z' });
    await prisma.show.update({ where: { id: parade.id }, data: { status: 'quarantined', executionAttempts: 3 } });
    const rolls = { scoreRng: () => 0.5, statGainRng: () => 0.99 };
    const options = { actor: { id: parade.players[3].id, role: 'owner' }, now: parade.runAt, ...rolls };

    expect(await testRunQuarantinedShow(parade.id, options)).toMatchObject({ passed: true });
    expect(await rowsOf(parade.id)).toEqual([]);

    expect(await runQuarantinedShow(parade.id, options)).toMatchObject({ status: 'completed', settled: 4 });
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
    expect((await noticesTo(parade.players[1]))[0]).toMatchObject({ materialName: 'Copper Studs', materialCount: 2 });
  }, 180_000);
});

describe('who gets the pieces', () => {
  it('a withdrawn horse gets none, and the next horses get the pieces of their true places', async () => {
    const parade = await eventParade({ openedAt: '2071-09-10T16:00:00Z', count: 5 });
    const [, withdrawn, , gone] = parade.horses;
    await prisma.horse.update({ where: { id: withdrawn.id }, data: { gaitScores: brokenGaits } });
    expect(await f.runShow(parade, parade.runAt)).toBeNull(); // held
    expect(await rowsOf(parade.id)).toEqual([]);

    // A horse deleted during the hold keeps its recorded place: its entrant gets the pieces.
    await deleteHorse(gone);
    expect(await f.runShow(parade, later(parade, 8))).toBeNull();
    expect(await piecesHeldBy(parade.players)).toEqual([3, 0, 2, 1, 0]);
    expect(await isFinished(parade)).toBe(true);
  }, 180_000);

  it('a horse sold after entry: the player who entered it, not its new owner', async () => {
    const parade = await eventParade({ openedAt: '2071-10-10T16:00:00Z', count: 2 });
    const buyer = await f.makePlayer(startMoney);
    await f.buy(buyer, parade.horses[1]);
    expect(await f.runShow(parade, parade.runAt)).toBeNull();

    expect(await placesOf(parade)).toEqual([1, 2]);
    expect(await piecesHeldBy([...parade.players, buyer])).toEqual([3, 2, 0]);
  }, 180_000);

  it.each([
    ['with a fee', fee, '2071-11-10T16:00:00Z'],
    ['with a fee of 0', 0, '2071-11-11T16:00:00Z'],
  ])(
    'a horse gone before its payout, %s: its entrant, once, and the Parade then finishes',
    async (_name, entryFee, openedAt) => {
      const parade = await eventParade({ openedAt, entryFee });
      const [paid, unpaid] = parade.horses;
      await spoil(unpaid, intMax);
      await expectOverflow(parade);
      expect(await piecesHeldBy(parade.players)).toEqual([3, 0, 1, 0]);

      // The winner's horse goes too: its result row with it, but its player was already given all.
      await deleteHorse(paid);
      await deleteHorse(unpaid);
      expect(await f.runShow(parade, later(parade, 1))).toBeNull();
      expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
      expect((await rowsOf(parade.id))[1]).toMatchObject({
        sourceKey: `themeShow:${parade.id}:2`,
        userId: parade.players[1].id,
        horseId: unpaid.id,
      });
      expect(await isFinished(parade)).toBe(true);

      expect(await f.runShow(parade, later(parade, 2))).toBeNull();
      expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
    },
    180_000,
  );
});

describe('a gone horse of a theme show: its player reads the pieces in the notice (Equoria-ct49n)', () => {
  const rolls = { scoreRng: () => 0.5, statGainRng: () => 0.99 };

  it.each([
    ['the nightly recovery', fee, '2073-11-10T16:00:00Z', false],
    ['the nightly recovery, with a fee of 0', 0, '2073-11-11T16:00:00Z', false],
    ["the owner's Run Show", fee, '2073-11-12T16:00:00Z', true],
    ["the owner's Run Show, with a fee of 0", 0, '2073-11-13T16:00:00Z', true],
  ])(
    '%s',
    async (_name, entryFee, openedAt, byOwner) => {
      const parade = await eventParade({ openedAt, entryFee, craftingMaterial: 'amberBeads' });
      const [paid, unpaid] = parade.horses;
      await spoil(unpaid, intMax);
      await expectOverflow(parade);
      const winnerTold = await noticesTo(parade.players[0]);
      expect(winnerTold).toHaveLength(1);
      await deleteHorse(paid);
      await deleteHorse(unpaid);

      if (byOwner) {
        await prisma.show.update({ where: { id: parade.id }, data: { status: 'quarantined', executionAttempts: 3 } });
        const options = { actor: { id: parade.players[3].id, role: 'owner' }, now: later(parade, 1), ...rolls };
        expect(await testRunQuarantinedShow(parade.id, options)).toMatchObject({ passed: true });
        expect(await noticesTo(parade.players[1])).toEqual([]);
        expect(await runQuarantinedShow(parade.id, options)).toMatchObject({ status: 'completed', settled: 1 });
      } else {
        expect(await f.runShow(parade, later(parade, 1))).toBeNull();
      }
      expect(await f.runShow(parade, later(parade, 2))).toBeNull();

      expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
      expect(await noticesTo(parade.players[1])).toEqual([
        {
          horseName: unpaid.name,
          placement: '2nd',
          discipline: 'Dressage',
          showName: parade.name,
          prizeWon: entryFee === 0 ? 0 : 120,
          materialName: 'Amber Beads',
          materialCount: 2,
        },
      ]);
      expect(await noticesTo(parade.players[0])).toEqual(winnerTold);
    },
    180_000,
  );
});

describe('a gone horse of a theme show whose pieces were given after the test run (Equoria-gs41g)', () => {
  it('Run Show refuses the old test run; after a new one the pieces are not given again', async () => {
    const parade = await eventParade({ openedAt: '2073-10-10T16:00:00Z', entryFee: 0 });
    await spoil(parade.horses[1], intMax);
    await expectOverflow(parade);
    await deleteHorse(parade.horses[1]);
    await prisma.show.update({ where: { id: parade.id }, data: { status: 'quarantined', executionAttempts: 3 } });
    const options = { actor: { id: parade.players[3].id, role: 'owner' }, now: later(parade, 1) };
    expect(await testRunQuarantinedShow(parade.id, options)).toMatchObject({ passed: true });
    expect(await piecesHeldBy(parade.players)).toEqual([3, 0, 1, 0]);

    // The pieces alone, without the experience: they count by themselves.
    const show = await prisma.show.findUnique({ where: { id: parade.id } });
    const second = { show, userId: parade.players[1].id, horseId: parade.horses[1].id, placement: 2 };
    expect(await prisma.$transaction(tx => grantThemeShowMaterialTx(tx, second))).toMatchObject({ count: 2 });

    await expect(runQuarantinedShow(parade.id, options)).rejects.toMatchObject({
      statusCode: 409,
      code: 'testRunStale',
    });
    expect((await prisma.show.findUnique({ where: { id: parade.id } })).status).toBe('quarantined');
    expect(await prisma.xpEvent.count({ where: { userId: parade.players[1].id } })).toBe(0);

    expect(await testRunQuarantinedShow(parade.id, options)).toMatchObject({ passed: true });
    expect(await runQuarantinedShow(parade.id, options)).toMatchObject({ status: 'completed', settled: 1 });
    expect(await piecesHeldBy(parade.players)).toEqual([3, 2, 1, 0]);
    expect(await prisma.xpEvent.count({ where: { userId: parade.players[1].id } })).toBe(1);
  }, 180_000);
});

describe('every other show gives none', () => {
  /** Settled with all three places filled; the pieces its players hold, and its notices' material. */
  async function settleAndRead(show) {
    expect(await f.runShow(show)).toBeNull();
    expect(await placesOf(show)).toEqual([1, 2, 3]);
    const [first] = await noticesTo(show.players[0]);
    expect(first).toMatchObject({ placement: '1st' });
    expect(first).not.toHaveProperty('materialName');
    expect(first).not.toHaveProperty('materialCount');
    expect(await rowsOf(show.id)).toEqual([]);
    return piecesHeldBy(show.players);
  }
  const threeHorses = { horses: 3, entrants: 3 };
  const noPieces = [0, 0, 0];

  it('a club Parade and a player-hosted Parade', async () => {
    const hosted = await f.dueShow('parade', threeHorses);
    expect(await settleAndRead(hosted)).toEqual(noPieces);

    const club = await f.dueShow('club', threeHorses);
    await prisma.show.update({ where: { id: club.id }, data: { showType: 'parade' } });
    expect(await settleAndRead(club)).toEqual(noPieces);
  }, 180_000);

  it.each(['ridden', 'conformation'])(
    'a %s show, held by the game itself',
    async kind => {
      const show = await f.dueShow(kind, threeHorses);
      await prisma.show.update({ where: { id: show.id }, data: { createdByUserId: null, hostUserId: null } });
      expect(await settleAndRead(show)).toEqual(noPieces);
    },
    180_000,
  );
});
