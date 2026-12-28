/**
 * gamePaidPrize.integration.test.mjs (Equoria-4m2ca.6; Q-DESK-583 A, 981 A, 586 A, 487)
 *
 * A ridden theme show pays 10 times its fee, 50/30/20, from coins held when it opens. The entry
 * fees leave the game, what nobody wins is burned after everyone is paid, and Horse Points are
 * doubled. Nothing in the game opens such a show yet (Equoria-4m2ca.10), so each is made here as
 * the opener will make it, then entered, run, recovered, cancelled and Run Show'd through the
 * game's own code. Failures are real: a number at the top of the Int range overflows inside
 * Postgres and rolls the placing back.
 *
 * A burn leaves no ledger row, so it is counted on the game's own burn and escrow accounts, which
 * every show pays into. This file therefore runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { allTackItems, isThemeItemReleasable } from '../../economy/index.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { giveThemeShowPrizes } from '../index.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createEscrowedShowRow } from './helpers/escrowedShowRow.mjs';
import { fakeRes, moneyOf } from './helpers/fundedShowFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-4m2ca6';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const intMax = 2147483647;
const fee = 100;
/** A March of long ago: the month's material is Emerald Braid, whenever the show settles. */
const openedAt = new Date('2019-03-10T16:00:00Z');

const f = createRunOwnerFixtures(prefix);
const barrierClient = createBarrierClient();
const themeIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  const ofThemes = { where: { themeId: { in: themeIds } } };
  cleanup.add(() => prisma.seasonalThemeShow.deleteMany(ofThemes), 'plan rows');
  cleanup.add(() => prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } }), 'themes');
  cleanup.add(() => f.cleanup(), 'fixtures');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 120_000);

/** A show the game holds, its prize of 10 times the fee in escrow, open to entries. */
async function makeShow({ entryFee = fee, showType = 'ridden', discipline = 'Dressage', eventClass }) {
  const closeDate = new Date(Date.now() + 7 * dayMs);
  const show = await createEscrowedShowRow(prisma, {
    name: `${prefix}-${uid()}`,
    discipline,
    showType,
    entryFee,
    prize: entryFee * 10,
    levelMin: 1,
    levelMax: 999,
    status: 'open',
    openDate: new Date(Date.now() - hourMs),
    closeDate,
    runDate: closeDate,
    ...(eventClass
      ? {
          prestigeEventClass: eventClass,
          prestigeOccurrenceKey: `${eventClass}/${prefix}-${uid()}/${showType}/${discipline}`,
        }
      : {}),
  });
  f.ids.show.push(show.id);
  return show;
}

/**
 * A theme show entered by `entrants` players with one horse each, which place in order of entry,
 * and closed an hour ago. Each player holds exactly the fee and has none left after entering.
 * `eventClass` null makes it an old show whose host is gone.
 */
async function themeShow({ entrants = 4, entryFee = fee, eventClass = 'seasonalEvent' } = {}) {
  const show = await makeShow({ entryFee, eventClass });
  const players = [];
  const horses = [];
  for (let i = 0; i < entrants; i += 1) {
    const player = await f.makePlayer(entryFee);
    const horse = await f.makeHorse(player, 95 - i * 13);
    await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, f.ids.rider);
    const res = fakeRes();
    await enterCompetitionShow({ user: { id: player.id }, body: { horseId: horse.id, showId: show.id } }, res);
    expect(res.statusCode).toBe(201);
    players.push(player);
    horses.push(horse);
  }
  const closeDate = new Date(Date.now() - hourMs);
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: openedAt, closeDate, runDate: closeDate },
  });
  return { id: show.id, name: show.name, players, horses };
}

/** The nightly run of this one show; the error it ended with, or null. */
async function runShow({ id }, { statRoll = 0.99 } = {}) {
  try {
    await executeClosedShows({ body: { showIds: [id] } }, null, {
      scoreRng: () => 0.5,
      statGainRng: () => statRoll,
    });
    return null;
  } catch (error) {
    return error;
  }
}

/** A recovery waits half an hour after the run that stopped. */
const letGracePass = ({ id }) =>
  prisma.show.update({ where: { id }, data: { executedAt: new Date(Date.now() - hourMs) } });

const spoil = (horse, horseXp) => prisma.horse.update({ where: { id: horse.id }, data: { horseXp } });
const readShow = ({ id }) => prisma.show.findUnique({ where: { id } });
const heldBy = async show => {
  const { prizeEscrow, feeEscrow } = await readShow(show);
  return { prize: prizeEscrow, fees: feeEscrow };
};
const nothing = { prize: 0, fees: 0 };

async function accounts() {
  const rows = await prisma.systemAccount.findMany({
    where: { name: { in: ['showEscrow', 'burn'] } },
    select: { name: true, balance: true },
  });
  const of = name => Number(rows.find(row => row.name === name)?.balance ?? 0);
  return { escrow: of('showEscrow'), burn: of('burn') };
}

/** What `action` moved into the burn account and out of the show escrow account. */
async function coinsMoved(action) {
  const before = await accounts();
  const result = await action();
  const after = await accounts();
  return { result, burned: after.burn - before.burn, fromEscrow: before.escrow - after.escrow };
}

const walletsOf = async ({ players }) => {
  const wallets = [];
  for (const { id } of players) {
    wallets.push(await moneyOf(id));
  }
  return wallets;
};

const horsePointsOf = async ({ id, horses }) => {
  const results = await prisma.competitionResult.findMany({ where: { showId: id } });
  const month = gameMonthKey(new Date());
  const points = { horse: [], result: [], board: [] };
  for (const horse of horses) {
    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    const board = await prisma.horseMonthlyTotal.findUnique({
      where: { monthCategoryHorseId: { month, category: 'points', horseId: horse.id } },
    });
    points.horse.push(row.horseXp);
    points.result.push(results.find(r => r.horseId === horse.id)?.horsePointsAwarded ?? null);
    points.board.push(board?.value ?? 0);
  }
  return points;
};
const eachPlace = points => ({ horse: points, result: points, board: points });

const playerXpOf = async ({ players }) => {
  const given = [];
  for (const { id } of players) {
    const rows = await prisma.xpEvent.findMany({ where: { userId: id } });
    given.push(rows.map(row => row.amount));
  }
  return given;
};

const materialOf = async ({ id }) => {
  const rows = await prisma.craftingMaterialEntry.findMany({
    where: { showId: id },
    orderBy: { placement: 'asc' },
  });
  return rows.map(r => [r.placement, r.userId, r.material, r.quantity]);
};

/** The Head Admin's test run of a quarantined show, with the options her Run Show then takes. */
async function quarantined(show) {
  await prisma.show.update({
    where: { id: show.id },
    data: { status: 'quarantined', executionAttempts: 3 },
  });
  const actor = await f.makePlayer();
  const options = {
    actor: { id: actor.id, role: 'owner' },
    scoreRng: () => 0.5,
    statGainRng: () => 0.99,
  };
  expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({ passed: true });
  return options;
}

describe('a ridden theme show pays its prize and keeps nothing', () => {
  it('pays 500, 300 and 200; the fees leave the game; Horse Points double and player XP does not', async () => {
    const show = await themeShow();

    const moved = await coinsMoved(() => runShow(show));

    expect(moved.result).toBeNull();
    expect(await walletsOf(show)).toEqual([500, 300, 200, 0]);
    expect(await heldBy(show)).toEqual(nothing);
    expect(moved.burned).toBe(400);
    expect(moved.fromEscrow).toBe(1400);
    expect(await horsePointsOf(show)).toEqual(eachPlace([20, 10, 6, 2]));
    expect(await playerXpOf(show)).toEqual([[20], [15], [10], []]);
    expect(await materialOf(show)).toEqual(
      [3, 2, 1].map((pieces, i) => [i + 1, show.players[i].id, 'emeraldBraid', pieces]),
    );
    expect((await readShow(show)).stagedOrdering).toBeNull();
  }, 180_000);

  it.each([
    [1, [500], 500],
    [2, [500, 300], 200],
  ])(
    'with %i horse(s) pays %j and burns the %i nobody won',
    async (entrants, prizes, unwon) => {
      const show = await themeShow({ entrants });

      const moved = await coinsMoved(() => runShow(show));

      expect(moved.result).toBeNull();
      expect(await walletsOf(show)).toEqual(prizes);
      expect(await heldBy(show)).toEqual(nothing);
      expect(moved.burned).toBe(unwon + entrants * fee);
    },
    180_000,
  );

  it('that nobody entered burns its whole prize, once', async () => {
    const show = await themeShow({ entrants: 0 });

    expect(await coinsMoved(() => runShow(show))).toEqual({
      result: null,
      burned: 1000,
      fromEscrow: 1000,
    });
    expect(await heldBy(show)).toEqual(nothing);
    expect((await coinsMoved(() => runShow(show))).burned).toBe(0);
  }, 180_000);

  it('keeps the ordinary +1 stat roll', async () => {
    const show = await themeShow({ entrants: 1 });

    expect(await runShow(show, { statRoll: 0 })).toBeNull();

    const result = await prisma.competitionResult.findFirst({ where: { showId: show.id } });
    expect(result.statGains).toMatchObject({ gain: 1 });
  }, 180_000);

  it('with a fee of 0 has no coins to pay or burn, and still doubles Horse Points', async () => {
    const show = await themeShow({ entrants: 2, entryFee: 0 });

    expect(await coinsMoved(() => runShow(show))).toEqual({
      result: null,
      burned: 0,
      fromEscrow: 0,
    });

    expect(await walletsOf(show)).toEqual([0, 0]);
    expect(await horsePointsOf(show)).toEqual(eachPlace([20, 10]));
    expect(await materialOf(show)).toHaveLength(2);
  }, 180_000);
});

describe('the unwon prize is burned only once everyone is paid', () => {
  it('a failed second place keeps its share held; two recoveries at once pay it and burn the rest once', async () => {
    const show = await themeShow({ entrants: 2 });
    await spoil(show.horses[1], intMax);

    const stopped = await coinsMoved(() => runShow(show));

    expect(stopped.result?.message).toMatch(/out of range/);
    expect(await walletsOf(show)).toEqual([500, 0]);
    expect(await heldBy(show)).toEqual({ prize: 500, fees: 0 });
    expect(stopped.burned).toBe(200); // the fees; none of the prize

    await spoil(show.horses[1], 0);
    await letGracePass(show);
    const recovered = await coinsMoved(() => Promise.all([runShow(show), runShow(show)]));

    expect(recovered.result).toEqual([null, null]);
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await heldBy(show)).toEqual(nothing);
    expect(recovered.burned).toBe(200);
    expect(await horsePointsOf(show)).toEqual(eachPlace([20, 10]));
    expect((await readShow(show)).stagedOrdering).toBeNull();
  }, 180_000);

  it('a winner gone before payout: the entrant gets the coins and the material, the rest burns', async () => {
    const show = await themeShow({ entrants: 2 });
    await spoil(show.horses[0], intMax);
    await spoil(show.horses[1], intMax);
    expect(await runShow(show)).not.toBeNull();
    await prisma.horse.delete({ where: { id: show.horses[0].id } });
    await spoil(show.horses[1], 0);
    await letGracePass(show);

    const moved = await coinsMoved(() => runShow(show));

    expect(moved.result).toBeNull();
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await materialOf(show)).toEqual([
      [1, show.players[0].id, 'emeraldBraid', 3],
      [2, show.players[1].id, 'emeraldBraid', 2],
    ]);
    expect(await heldBy(show)).toEqual(nothing);
    expect(moved.burned).toBe(200);
  }, 180_000);
});

describe('a cancelled show burns its prize', () => {
  it('gives every fee back, also for a horse deleted since, and burns 1,000 once', async () => {
    const show = await themeShow({ entrants: 3 });
    await prisma.horse.delete({ where: { id: show.horses[2].id } });

    const moved = await coinsMoved(() => cancelShowByOwner(show.id));

    expect(moved.result).toMatchObject({ refundedEntries: 3, feesRefunded: 300 });
    expect(await walletsOf(show)).toEqual([100, 100, 100]);
    expect(await heldBy(show)).toEqual(nothing);
    expect(moved.burned).toBe(1000);
    const again = await coinsMoved(() => cancelShowByOwner(show.id).catch(error => error.code));
    expect(again).toEqual({ result: 'showAlreadyCancelled', burned: 0, fromEscrow: 0 });
  }, 180_000);

  it('a team show of the game too', async () => {
    const show = await makeShow({ showType: 'team', discipline: 'Jousting', eventClass: 'seasonalEvent' });

    const moved = await coinsMoved(() => cancelShowByOwner(show.id));

    expect(moved.burned).toBe(1000);
    expect(await heldBy(show)).toEqual(nothing);
  }, 180_000);
});

describe("the Head Admin's Run Show of a theme show", () => {
  it('a test run leaves everything; Run Show pays the field and burns the fees and the rest', async () => {
    const show = await themeShow({ entrants: 2 });
    const tried = await coinsMoved(() => quarantined(show));

    expect(tried).toMatchObject({ burned: 0, fromEscrow: 0 });
    expect(await heldBy(show)).toEqual({ prize: 1000, fees: 200 });
    expect(await materialOf(show)).toEqual([]);

    const moved = await coinsMoved(() => runQuarantinedShow(show.id, tried.result));

    expect(moved.result).toMatchObject({ status: 'completed', settled: 2 });
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await heldBy(show)).toEqual(nothing);
    expect(moved.burned).toBe(400);
    expect(await horsePointsOf(show)).toEqual(eachPlace([20, 10]));
  }, 180_000);

  it('that nobody entered burns its whole prize', async () => {
    const show = await themeShow({ entrants: 0 });
    const options = await quarantined(show);

    const moved = await coinsMoved(() => runQuarantinedShow(show.id, options));

    expect(moved.burned).toBe(1000);
    expect(await heldBy(show)).toEqual(nothing);
  }, 180_000);

  it('takes the escrow account before the burn account, as the nightly run does', async () => {
    const show = await themeShow({ entrants: 1 });
    const options = await quarantined(show);
    const lockAccount = (tx, name) =>
      tx.$queryRawUnsafe('SELECT "name" FROM "system_accounts" WHERE "name" = $1 FOR UPDATE NOWAIT', name);
    const escrowHeld = await holdLock(barrierClient, tx => lockAccount(tx, 'showEscrow'));
    let settled;
    try {
      // Settled, never rejected, until it is read below, once the lock is let go.
      settled = Promise.allSettled([runQuarantinedShow(show.id, options)]);
      await escrowHeld.waitForQueued(1);
      // Waiting for the escrow account, it must not already hold the burn account.
      await expect(barrierClient.$transaction(tx => lockAccount(tx, 'burn'))).resolves.toHaveLength(1);
    } finally {
      await escrowHeld.release();
    }
    expect(await settled).toMatchObject([{ status: 'fulfilled', value: { status: 'completed' } }]);
  }, 180_000);
});

describe('the first place of a ridden theme show is on record', () => {
  it('its planned theme piece is given to the winner once', async () => {
    const theme = await prisma.seasonalTheme.create({
      data: { monthKey: '2019-03', name: `${prefix} theme`, status: 'published', publishedAt: new Date() },
    });
    themeIds.push(theme.id);
    const saddle = allTackItems().find(item => item.category === 'saddle' && isThemeItemReleasable(item.id));
    const show = await themeShow({ entrants: 2 });
    const plan = await prisma.seasonalThemeShow.create({
      data: {
        themeId: theme.id,
        showId: show.id,
        prizeItemId: saddle.id,
        openingDay: 1,
        showType: 'ridden',
        discipline: 'Dressage',
        position: 1,
        levelMin: 1,
        levelMax: 999,
        entryFee: fee,
      },
    });
    expect(await runShow(show)).toBeNull();

    await giveThemeShowPrizes({});
    await giveThemeShowPrizes({});

    expect(await prisma.seasonalThemeShow.findUnique({ where: { id: plan.id } })).toMatchObject({
      winnerUserId: show.players[0].id,
      winnerHorseId: show.horses[0].id,
    });
    const winner = await prisma.user.findUnique({ where: { id: show.players[0].id } });
    expect(winner.settings.inventory.map(record => record.itemId)).toEqual([saddle.id]);
  }, 180_000);
});

describe('what is not a theme show settles as before', () => {
  it('an old show whose host is gone keeps its unwon prize held and doubles nothing', async () => {
    const show = await themeShow({ entrants: 2, eventClass: null });

    const moved = await coinsMoved(() => runShow(show));

    expect(moved.result).toBeNull();
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await heldBy(show)).toEqual({ prize: 200, fees: 0 });
    expect(moved.burned).toBe(200);
    expect(await horsePointsOf(show)).toEqual(eachPlace([10, 5]));
    expect(await materialOf(show)).toEqual([]);
  }, 180_000);
});

describe('holding the prize of new shows', () => {
  it('puts the total it is given into the show escrow account, and does nothing for 0', async () => {
    const { holdGamePaidPrizeInTx } = await import('../shows/gamePaidPrize.mjs');
    const rolledBack = new Error('rolled back on purpose');
    const balanceIn = async tx =>
      Number((await tx.systemAccount.findUnique({ where: { name: 'showEscrow' } })).balance);

    await expect(
      prisma.$transaction(async tx => {
        const before = await balanceIn(tx);
        await holdGamePaidPrizeInTx(tx, 3000);
        await holdGamePaidPrizeInTx(tx, 0);
        expect((await balanceIn(tx)) - before).toBe(3000);
        throw rolledBack;
      }),
    ).rejects.toBe(rolledBack);
  });
});
