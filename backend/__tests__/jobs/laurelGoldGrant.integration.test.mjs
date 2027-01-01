/**
 * Equoria-hmm14.6: Laurel Gold for the overall Prestige ranks a horse reached (Q-DESK-981 A,
 * Q-DESK-1056 A), given by the nightly job from the permanent rank rows.
 *
 * Once for each horse and rank, to the player who owned the horse at the run that completed the
 * rank. An old result does not say who that was; there the player who entered the horse has it.
 *
 * Real database, real job, no mocks. The grant is always handed its horses: without them it
 * pays the whole game.
 *
 * Game-wide suite lock exclusive: one test locks the whole table of pieces.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { checkMemory, createPrestigeStable, rankNamesOf } from '../helpers/prestigeRankStore.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../helpers/rowLockBarrier.mjs';
import { catchUpHorsePrestigeRanks } from '../../modules/horses/index.mjs';
import {
  championship,
  inHand,
  invitational,
  points,
  qualifier,
  registry,
  seasonal,
} from '../../modules/horses/__tests__/prestigeLedgerRows.mjs';
import { lockUserRowsTx } from '../../modules/competition/shows/showEscrowTx.mjs';
import { grantLaurelGold } from '../../modules/crafting/index.mjs';
import { themedPlayer } from '../../modules/crafting/__tests__/helpers/themedPlayers.mjs';

const fx = createPrestigeStable('TestFixture-hmm146');
const players = createCleanupTracker();
const barrierClient = createBarrierClient();
const ranAt = new Date('2027-01-05T08:00:00.000Z');

afterEach(checkMemory);

afterAll(async () => {
  try {
    await fx.cleanup(); // ledger rows go with their show, ranks with their horse, pieces with their player
    await players.run();
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

const idsOf = horses => ({ horseIds: horses.map(({ id }) => id) });
const grant = (...horses) => {
  const { horseIds } = idsOf(horses);
  return grantLaurelGold({ horseIds });
};
const given = (ranksPaid, piecesGiven, failed = []) => ({ ranksPaid, piecesGiven, failed });
const userLock =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;

/** Results of the horse in shows it ran for `runOwner`, and the ranks they complete. */
async function ran(horse, facts, ...results) {
  const rowIds = await fx.seed(horse, ...results);
  await prisma.horsePrestigeEvent.updateMany({ where: { id: { in: rowIds } }, data: facts });
  await catchUpHorsePrestigeRanks({ horseIds: [horse.id] });
  return rowIds;
}
const ranFor = (owner, horse, ...results) => ran(horse, { runOwnerId: owner.id, ranAt }, ...results);

/** The horse's Laurel Gold rows, in the order they were written. */
const goldOf = horse =>
  prisma.craftingMaterialEntry.findMany({
    where: { horseId: horse.id, source: 'prestigeRank' },
    orderBy: { id: 'asc' },
  });
const paidFor = async horse =>
  (await goldOf(horse)).map(({ userId, sourceKey, quantity }) => [userId, sourceKey, quantity]);
const key = (horse, rank) => `prestige:${horse.id}:${rank}`;

/** An owner with a horse that has just reached Recognized for them. */
async function recognized() {
  const owner = await fx.makePlayer();
  const horse = await fx.makeHorse(owner);
  await ranFor(owner, horse, points(300));
  return { owner, horse };
}

describe('Laurel Gold for a new overall Prestige rank', () => {
  it('gives 3, 5, 7, 10, 15 and 20 pieces, 60 in a whole career, and nothing for a discipline', async () => {
    const owner = await fx.makePlayer();
    const horse = await fx.makeHorse(owner);
    await ranFor(
      owner,
      horse,
      points(20000),
      seasonal(1),
      qualifier(1),
      championship(1),
      invitational(1),
      invitational(1),
      invitational(1),
      registry(2),
      championship(1, inHand),
    );
    expect(await grant(horse)).toEqual(given(6, 60));

    const rows = await goldOf(horse);
    expect(Object.fromEntries(rows.map(r => [r.sourceKey, r.quantity]))).toEqual({
      [key(horse, 'recognized')]: 3,
      [key(horse, 'accomplished')]: 5,
      [key(horse, 'distinguished')]: 7,
      [key(horse, 'elite')]: 10,
      [key(horse, 'renowned')]: 15,
      [key(horse, 'legendary')]: 20,
    });
    for (const row of rows) {
      expect(row).toMatchObject({ userId: owner.id, material: 'laurelGold', source: 'prestigeRank' });
    }
  }, 60000);

  it('gives both when one result completes two ranks, and names the show', async () => {
    const owner = await fx.makePlayer();
    const horse = await fx.makeHorse(owner);
    const [rowId] = await ranFor(owner, horse, qualifier(1, { points: 1000 }));
    expect(await grant(horse)).toEqual(given(2, 8));
    const { showId } = await prisma.horsePrestigeEvent.findUnique({ where: { id: rowId } });
    expect((await goldOf(horse)).map(r => r.showId)).toEqual([showId, showId]);
  }, 60000);

  it('gives nothing for a rank in one kind of competition alone', async () => {
    const owner = await fx.makePlayer();
    const horse = await fx.makeHorse(owner);
    await ranFor(owner, horse, points(15, inHand));
    expect(await rankNamesOf(horse.id)).toEqual(['conformation/Conformation recognized']);
    expect(await grant(horse)).toEqual(given(0, 0));
    expect(await goldOf(horse)).toEqual([]);
  }, 60000);
});

describe('once for each horse and rank', () => {
  it('a second night gives nothing, and a later rank gives only its own', async () => {
    const { owner, horse } = await recognized();
    expect(await grant(horse)).toEqual(given(1, 3));
    expect(await grant(horse)).toEqual(given(0, 0));

    await ranFor(owner, horse, qualifier(1, { points: 700 }));
    expect(await grant(horse)).toEqual(given(1, 5));
    expect(await paidFor(horse)).toEqual([
      [owner.id, key(horse, 'recognized'), 3],
      [owner.id, key(horse, 'accomplished'), 5],
    ]);
  }, 60000);

  it('two runs at once pay each rank once', async () => {
    const owner = await fx.makePlayer();
    const horse = await fx.makeHorse(owner);
    await ranFor(owner, horse, qualifier(1, { points: 1000 }));
    const reports = await raceBehindLock(barrierClient, userLock(owner), [() => grant(horse), () => grant(horse)]);
    expect(reports.map(r => r.piecesGiven).toSorted()).toEqual([0, 8]);
    expect(reports.flatMap(r => r.failed)).toEqual([]);
    expect(await goldOf(horse)).toHaveLength(2);
  }, 60000);

  it('a run that stopped halfway is finished by the next one', async () => {
    const [first, second] = [await recognized(), await recognized()];
    expect(await grant(first.horse)).toEqual(given(1, 3));
    expect(await grant(first.horse, second.horse)).toEqual(given(1, 3));
    expect(await goldOf(first.horse)).toHaveLength(1);
    expect(await paidFor(second.horse)).toEqual([[second.owner.id, key(second.horse, 'recognized'), 3]]);
  }, 60000);

  it('pays only the horses it is handed; an empty list is nobody', async () => {
    const [asked, other] = [await recognized(), await recognized()];
    expect(await grantLaurelGold({ horseIds: [] })).toEqual(given(0, 0));
    expect(await grant(asked.horse)).toEqual(given(1, 3));
    expect(await goldOf(other.horse)).toEqual([]);
    await expect(grantLaurelGold({ horseIds: undefined })).rejects.toThrow(TypeError);
  }, 60000);
});

describe('who receives it', () => {
  it('the owner at the run, also when the horse was sold before the night; later nothing is added', async () => {
    const { owner: seller, horse } = await recognized();
    const buyer = await fx.makePlayer();
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    expect(await grant(horse)).toEqual(given(1, 3));

    await prisma.horse.update({
      where: { id: horse.id },
      data: { age: 21, dateOfBirth: birthDateForAge(21) },
    });
    expect(await grant(horse)).toEqual(given(0, 0));
    expect(await paidFor(horse)).toEqual([[seller.id, key(horse, 'recognized'), 3]]);
  }, 60000);

  it('each owner their own rank, when the horse was sold between two of them', async () => {
    const { owner: seller, horse } = await recognized();
    const buyer = await fx.makePlayer();
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    await ranFor(buyer, horse, qualifier(1, { points: 700 }));
    expect(await grant(horse)).toEqual(given(2, 8));
    expect((await paidFor(horse)).toSorted((a, b) => a[2] - b[2])).toEqual([
      [seller.id, key(horse, 'recognized'), 3],
      [buyer.id, key(horse, 'accomplished'), 5],
    ]);
  }, 60000);

  /** What an old result says of who entered the horse. */
  async function entered(player, horse, rowId) {
    const { showId } = await prisma.horsePrestigeEvent.findUnique({ where: { id: rowId } });
    await prisma.competitionResult.create({
      data: {
        horseId: horse.id,
        showId,
        showName: 'An old show',
        discipline: 'Dressage',
        score: 50,
        placement: 1,
        runDate: ranAt,
        entrantUserId: player.id,
      },
    });
  }

  it('an old result that names no owner and no run time: the player who entered the horse', async () => {
    const [entrant, today] = [await fx.makePlayer(), await fx.makePlayer()];
    const horse = await fx.makeHorse(today);
    const [rowId] = await ran(horse, {}, points(300));
    expect(await grant(horse)).toEqual(given(0, 0)); // nobody is named at all: never a guess
    await entered(entrant, horse, rowId);
    expect(await grant(horse)).toEqual(given(1, 3));
    expect(await paidFor(horse)).toEqual([[entrant.id, key(horse, 'recognized'), 3]]);
  }, 60000);

  it('a run time without an owner: nobody owned the horse, so nobody is paid', async () => {
    const entrant = await fx.makePlayer();
    const horse = await fx.makeHorse(entrant);
    const [rowId] = await ran(horse, { ranAt }, points(300));
    await entered(entrant, horse, rowId);
    expect(await grant(horse)).toEqual(given(0, 0));
    expect(await goldOf(horse)).toEqual([]);
  }, 60000);

  it('an owner whose account is gone is skipped, never replaced, and the others are paid', async () => {
    const entrant = await fx.makePlayer();
    const orphan = await fx.makeHorse(entrant);
    const [rowId] = await ranFor({ id: 'TestFixture-hmm146-gone' }, orphan, points(300));
    await entered(entrant, orphan, rowId);
    const { horse } = await recognized();
    expect(await grant(orphan, horse)).toEqual(given(1, 3));
    expect(await goldOf(orphan)).toEqual([]);
  }, 60000);

  it('an owner whose account goes while the grant waits for it stops nothing', async () => {
    const { owner, horse } = await recognized();
    const next = await recognized();
    let holder;
    const barrier = await holdLock(barrierClient, tx => {
      holder = tx;
      return userLock(owner)(tx);
    });
    const running = grant(horse, next.horse);
    try {
      await barrier.waitForQueued(1);
      await holder.horse.update({ where: { id: horse.id }, data: { userId: null } });
      await holder.user.delete({ where: { id: owner.id } });
    } finally {
      await barrier.release();
    }
    expect(await running).toEqual(given(1, 3));
    expect(await goldOf(horse)).toEqual([]);
  }, 60000);
});

describe('the nightly job', () => {
  const nightly = (...horses) => {
    const { horseIds } = idsOf(horses);
    return cronJobService.runPrestigeRankCatchUp({ horseIds });
  };

  it('gives a missed rank and its Laurel Gold the same night, and pays a rank from before', async () => {
    const before = await recognized();
    const owner = await fx.makePlayer();
    const missed = await fx.makeHorse(owner);
    const [rowId] = await fx.seed(missed, points(300));
    await prisma.horsePrestigeEvent.update({
      where: { id: rowId },
      data: { runOwnerId: owner.id, ranAt },
    });
    await nightly(before.horse, missed);
    await nightly(before.horse, missed);
    expect(await paidFor(before.horse)).toEqual([[before.owner.id, key(before.horse, 'recognized'), 3]]);
    expect(await paidFor(missed)).toEqual([[owner.id, key(missed, 'recognized'), 3]]);
  }, 60000);

  it('still pays the others when a horse cannot be judged, and reports the error', async () => {
    const { owner, horse } = await recognized();
    const broken = await fx.makeHorse(owner);
    await fx.seed(broken, points(300, { discipline: 'Dresage' }));
    await expect(nightly(broken, horse)).rejects.toThrow(new RegExp(`judged: 1\\. First, horse ${broken.id}: `));
    expect(await goldOf(horse)).toHaveLength(1);
  }, 60000);

  it('one horse that cannot be paid stops no other, is reported, and is paid the next night', async () => {
    const [first, second] = [await recognized(), await recognized()];
    const barrier = await holdLock(barrierClient, userLock(first.owner));
    const running = nightly(first.horse, second.horse).then(
      () => 'success',
      error => error.message,
    );
    try {
      await barrier.waitForQueued(1);
      const [waiting] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${waiting}::int)`;
      expect(await running).toMatch(
        new RegExp(`Laurel Gold could not be given: 1\\. First, horse ${first.horse.id}: `),
      );
    } finally {
      await barrier.release();
    }
    expect(await goldOf(first.horse)).toEqual([]);
    expect(await goldOf(second.horse)).toHaveLength(1);

    await nightly(first.horse, second.horse);
    expect(await goldOf(first.horse)).toHaveLength(1);
    expect(await goldOf(second.horse)).toHaveLength(1);
  }, 60000);

  it('names a horse that cannot be judged also when the Laurel Gold fails before its first horse', async () => {
    const { owner, horse } = await recognized();
    const broken = await fx.makeHorse(owner);
    await fx.seed(broken, points(300, { discipline: 'Dresage' }));
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$executeRaw`LOCK TABLE "crafting_material_entries" IN ACCESS EXCLUSIVE MODE`,
    );
    const running = nightly(broken, horse).then(
      () => 'success',
      error => error.message,
    );
    try {
      await barrier.waitForQueued(1);
      const [waiting] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${waiting}::int)`;
      const message = await running;
      expect(message).toMatch(new RegExp(`judged: 1\\. First, horse ${broken.id}: `));
      expect(message).toMatch(/Laurel Gold could not be given: .*cancel/s);
    } finally {
      await barrier.release();
    }
    expect(await goldOf(horse)).toEqual([]);
  }, 60000);
});

describe('beside the player', () => {
  it('is on the Crafting page by its name, is spent like any piece, and never comes back', async () => {
    const player = await themedPlayer(players);
    const horse = await fx.makeHorse(player);
    await ranFor(player, horse, qualifier(1, { points: 1000 }));
    await grant(horse);
    const themed = async () => (await player.get('/api/v1/crafting/materials')).body.data.themed;
    expect(await themed()).toEqual([{ material: 'laurelGold', name: 'Laurel Gold', quantity: 8 }]);

    expect((await player.craft('basic-halter-laurelGold', 8)).status).toBe(200);
    expect(await grant(horse)).toEqual(given(0, 0));
    expect(await themed()).toEqual([{ material: 'laurelGold', name: 'Laurel Gold', quantity: 7 }]);
  }, 60000);

  it('waits for a craft that has counted the pieces, so the craft answers with the true rest', async () => {
    const player = await themedPlayer(players, { pieces: { laurelGold: 1 } });
    const horse = await fx.makeHorse(player);
    await ranFor(player, horse, points(300));

    // The craft pays its fee to this account after it has counted its piece: it stops there, its
    // transaction open and its player locked.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'burn' FOR UPDATE`,
    );
    let craft;
    let paying;
    let first;
    try {
      craft = Promise.resolve(player.craft('basic-halter-laurelGold', 1).then(answer => answer));
      await barrier.waitForQueued(1);
      paying = grant(horse);
      first = await Promise.race([
        paying.then(() => 'paid beside the craft'),
        barrier.waitForQueued(2).then(
          () => 'waits for the craft',
          error => error.message,
        ),
      ]);
    } finally {
      await barrier.release();
    }
    const { status, body } = await craft;
    expect(await paying).toEqual(given(1, 3));
    expect(status).toBe(200);
    expect(body.data.remainingPieces).toMatchObject({ material: 'laurelGold', quantity: 0 });
    expect((await player.now()).pieces).toEqual({ laurelGold: 3 });
    expect(first).toBe('waits for the craft');
  }, 60000);

  it('locks two owners of one horse in the order every payout does, whatever the ids look like', async () => {
    // Capital before small, as lockUserRowsTx sorts; a dictionary order has them the other way.
    const tag = `${process.pid}-${Date.now()}`;
    const [early, late] = [`TestFixture-hmm146-Z-${tag}`, `TestFixture-hmm146-a-${tag}`];
    for (const id of [early, late]) {
      await prisma.user.create({
        data: {
          id,
          username: `TFhmm146-${id.slice(19)}`,
          email: `${id}@test.local`,
          password: 'irrelevant-hash',
          firstName: 'Order',
          lastName: 'Owner',
        },
      });
      players.add(() => prisma.user.deleteMany({ where: { id } }), 'owner with an id of another form');
    }
    const horse = await fx.makeHorse({ id: late });
    await ranFor({ id: late }, horse, points(300));
    await ranFor({ id: early }, horse, qualifier(1, { points: 700 }));

    // A payout holds the first player and is about to take the second. The grant must queue for
    // the first with nothing in its hands, or each would hold what the other needs.
    let payout;
    const barrier = await holdLock(barrierClient, tx => {
      payout = tx;
      return lockUserRowsTx(tx, [early]);
    });
    const paying = grant(horse);
    try {
      await barrier.waitForQueued(1);
      await lockUserRowsTx(payout, [early, late]);
    } finally {
      await barrier.release();
    }
    expect(await paying).toEqual(given(2, 8));
  }, 60000);

  it('and a trainer hired for the same horse by the same player at that moment both finish', async () => {
    const player = await themedPlayer(players);
    const horse = await fx.makeHorse(player);
    await ranFor(player, horse, points(300));
    const marketplaceId = `mid-hmm146-${horse.id}`;
    const offers = [
      {
        marketplaceId,
        firstName: 'Laurel',
        lastName: 'Trainer',
        personality: 'disciplined',
        skillLevel: 'experienced',
        speciality: 'jumping',
        sessionRate: 120,
        experience: 5,
        bio: 'hmm146 fixture',
      },
    ];
    await prisma.staffMarketplaceState.create({
      data: { userId: player.id, staffType: 'trainer', offers, refreshCount: 0 },
    });

    // The hire holds the player and waits for the horse; the grant then meets the player.
    const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
    let hire;
    let paying;
    try {
      hire = Promise.resolve(
        player.post('/api/v1/trainers/marketplace/hire', { marketplaceId, horseId: horse.id }).then(answer => answer),
      );
      await barrier.waitForQueued(1);
      paying = grant(horse);
      // It waits behind the hire, or is done: either way they have met.
      await Promise.race([paying, barrier.waitForQueued(2, 5000)]);
    } finally {
      await barrier.release();
    }
    expect((await hire).status).toBe(201);
    expect(await paying).toEqual(given(1, 3));
  }, 60000);
});
// title probe
