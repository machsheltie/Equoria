/**
 * Naming the breeders of standing in each breed (Equoria-2xni0.4; Q-DESK-765 A, 1081 A, 1128 A):
 * who gets the credit, which results count, once each and for good.
 *
 * Real database, no mocks. Every run is handed this file's own players. A show's result is a ledger
 * row stored directly: no Registry Championship can be run yet. Results written by a real settlement
 * are in competition/__tests__/breederStandingSettlement.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkMemory } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { nameBreederStandings } from '../index.mjs';

const rows = schemaRows('TestFixture-2xni04');
const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
cleanup.add(() => rows.cleanUp(), 'rows'); // standings go with their player

afterEach(checkMemory);
afterAll(() => cleanup.run(), 60_000);

const day = number => new Date(Date.UTC(2026, 5, number, 8));
const run = (...players) => nameBreederStandings({ userIds: players.map(({ id }) => id) });
const none = { named: 0 };

const bred = (breeder, breed, extra) => rows.horse({ breederId: breeder.id, breedId: breed?.id ?? null, ...extra });
const makeShow = extra => rows.show({ discipline: 'Conformation', showType: 'conformation', ...extra });

/** One Conformation result, at a finished show of its own unless `show` is given. */
async function addResult(horse, eventClass = 'regular', placement = 1, { show, client = prisma, ...extra } = {}) {
  const event = eventClass !== 'regular' && {
    prestigeEventClass: eventClass,
    prestigeOccurrenceKey: rows.name(),
    ...(eventClass === 'registryChampionship' && { registryBreedId: horse.breedId }),
  };
  const { id: showId } = show ?? (await makeShow({ ...event }));
  return client.horsePrestigeEvent.create({
    data: {
      horseId: horse.id,
      showId,
      discipline: 'Conformation',
      showType: 'conformation',
      eventClass,
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      placement,
      prestigeValid: true,
      placementBase: 0,
      fieldWeight: 1,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: 0,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 0,
      prestigeAwarded: 0,
      rulesVersion: 'test',
      settledAt: day(1),
      ...extra,
    },
    select: { id: true },
  });
}

/** `count` new horses of the breeder, each with a win at a regular Conformation Show. */
async function winners(breeder, breed, count, extra) {
  const horses = [];
  for (let i = 0; i < count; i += 1) {
    const horse = await bred(breeder, breed, extra);
    await addResult(horse);
    horses.push(horse);
  }
  return horses;
}

/** A player with `count` winning horses in a breed of their own; three earn Established. */
async function breederWith(count) {
  const [breeder, breed] = [await rows.player(), await rows.breed()];
  return { breeder, breed, horses: await winners(breeder, breed, count) };
}

/** Everything stored for these players, evidence too. */
const storedFor = (...players) =>
  prisma.breederStanding.findMany({
    where: { userId: { in: players.map(({ id }) => id) } },
    omit: { evidence: false },
    orderBy: { id: 'asc' },
  });
const standingsOf = async (...players) =>
  (await storedFor(...players)).map(row => [row.userId, row.breedId, row.standing]);

describe('which breeders are named', () => {
  it('names a breeder Established in the breed, with the results that earned it', async () => {
    const [breeder, breed] = [await rows.player(), await rows.breed()];
    const results = {};
    for (const [settledOn, eventClass, placement] of [
      [3, 'regular', 3],
      [1, 'seasonalEvent', 2],
      [2, 'regular', 1],
    ]) {
      const horse = await bred(breeder, breed);
      const { id } = await addResult(horse, eventClass, placement, { settledAt: day(settledOn) });
      results[settledOn] = { prestigeEventId: id, horseId: horse.id };
    }
    expect(await run(breeder)).toEqual({ named: 1 });
    expect(await storedFor(breeder)).toEqual([
      {
        id: expect.any(Number),
        userId: breeder.id,
        breedId: breed.id,
        standing: 'established',
        evidence: { results: [results[1], results[2], results[3]] },
        rulesVersion: 'standing.1',
        reachedAt: day(3),
        createdAt: expect.anything(),
      },
    ]);
    // No ruling asks for a notice: the registry book tells the breeder.
    expect(await prisma.notification.count({ where: { userId: breeder.id } })).toBe(0);
  });

  it('names Respected and then Celebrated as Registry Championships are won, each once', async () => {
    const { breeder, breed, horses } = await breederWith(3);
    expect(await run(breeder)).toEqual({ named: 1 });
    await addResult(horses[0], 'qualifier', 3);
    await addResult(horses[1], 'championship', 1);
    expect(await run(breeder)).toEqual(none);
    await addResult(horses[2], 'registryChampionship', 1);
    expect(await run(breeder)).toEqual({ named: 1 });
    await addResult(horses[0], 'registryChampionship', 1);
    expect(await run(breeder)).toEqual({ named: 1 });
    expect(await run(breeder)).toEqual(none);
    expect(await standingsOf(breeder)).toEqual(
      ['established', 'respected', 'celebrated'].map(standing => [breeder.id, breed.id, standing]),
    );
  });

  it('names every level at once when nights were missed', async () => {
    const { breeder, horses } = await breederWith(3);
    await addResult(horses[0], 'championship', 1);
    await addResult(horses[1], 'registryChampionship', 1);
    await addResult(horses[2], 'registryChampionship', 1);
    expect(await run(breeder)).toEqual({ named: 3 });
  });

  it('counts one horse once, however many podiums it has', async () => {
    const { breeder, horses } = await breederWith(2);
    await addResult(horses[0]);
    expect(await run(breeder)).toEqual(none);
  });

  const aloneInItsClass = { prestigeValid: false, fieldSize: 1, distinctOwnerCount: 1 };
  it.each([
    ['a horse alone in its class', 'regular', 1, aloneInItsClass],
    ['a Registry Championship win in too small a class', 'registryChampionship', 1, { prestigeValid: false }],
    ['a ridden win', 'regular', 1, { showType: 'ridden', discipline: 'Dressage' }],
    ['a Parade win', 'seasonalEvent', 1, { showType: 'parade', discipline: 'Parade' }],
    ['fourth place', 'regular', 4, {}],
  ])('does not count %s', async (_label, eventClass, placement, extra) => {
    const { breeder, breed } = await breederWith(2);
    await addResult(await bred(breeder, breed), eventClass, placement, extra);
    expect(await run(breeder)).toEqual(none);
  });

  it("credits the breeder of a horse sold before its podium, not its buyer or its dam's earlier owner", async () => {
    const [breeder, buyer, damSeller] = [await rows.player(), await rows.player(), await rows.player()];
    const breed = await rows.breed();
    const dam = await bred(damSeller, breed, { userId: breeder.id });
    for (let i = 0; i < 3; i += 1) {
      const horse = await bred(breeder, breed, { damId: dam.id, userId: buyer.id });
      await addResult(horse, 'regular', 1, { runOwnerId: buyer.id });
    }
    expect(await run(breeder, buyer, damSeller)).toEqual({ named: 1 });
    expect(await standingsOf(breeder, buyer, damSeller)).toEqual([[breeder.id, breed.id, 'established']]);
  });

  it('never adds horses of two breeds together, and names a breeder in each breed they earn', async () => {
    const breeder = await rows.player();
    const [first, second] = [await rows.breed(), await rows.breed()];
    await winners(breeder, first, 2);
    await winners(breeder, second, 2);
    expect(await run(breeder)).toEqual(none);
    await winners(breeder, first, 1);
    await winners(breeder, second, 1);
    expect(await run(breeder)).toEqual({ named: 2 });
    expect(await standingsOf(breeder)).toEqual([first, second].map(({ id }) => [breeder.id, id, 'established']));
  });

  it('leaves out a horse with no breed until its breed is repaired', async () => {
    const { breeder, breed } = await breederWith(2);
    const [horse] = await winners(breeder, null, 1);
    const { breeder: another } = await breederWith(3);
    expect(await run(breeder, another)).toEqual({ named: 1 });
    expect(await standingsOf(breeder)).toEqual([]);

    await prisma.horse.update({ where: { id: horse.id }, data: { breedId: breed.id } });
    expect(await run(breeder, another)).toEqual({ named: 1 });
    expect(await standingsOf(breeder)).toEqual([[breeder.id, breed.id, 'established']]);
  });

  it('counts a Camarillo White Horse only when it is white', async () => {
    const breed = await prisma.breed.findUniqueOrThrow({ where: { name: 'Camarillo White Horse' } });
    const coat = pattern => ({ colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: pattern } });
    const breeder = await rows.player();
    await winners(breeder, breed, 2, coat('W4/w'));
    await winners(breeder, breed, 1, coat('w/w'));
    expect(await run(breeder)).toEqual(none);
    await winners(breeder, breed, 1, coat('W4/w'));
    expect(await run(breeder)).toEqual({ named: 1 });
  });
});

describe('results that are not final', () => {
  it('waits for a show that is still paying its placings', async () => {
    const { breeder, breed } = await breederWith(2);
    const show = await makeShow({ stagedOrdering: [{ placement: 5 }] });
    await addResult(await bred(breeder, breed), 'regular', 1, { show });
    expect(await run(breeder)).toEqual(none);

    await prisma.$executeRaw`UPDATE "shows" SET "stagedOrdering" = NULL WHERE "id" = ${show.id}`;
    expect(await run(breeder)).toEqual({ named: 1 });
  });

  it('counts nothing from a settlement that is still open or was rolled back', async () => {
    const { breeder, breed } = await breederWith(2);
    const [horse, show] = [await bred(breeder, breed), await makeShow()];
    const settlement = prisma.$transaction(
      async tx => {
        await addResult(horse, 'regular', 1, { show, client: tx });
        expect(await run(breeder)).toEqual(none);
        throw new Error('rolled back');
      },
      { timeout: 30_000 },
    );
    await expect(settlement).rejects.toThrow('rolled back');
    expect(await run(breeder)).toEqual(none);
  });
});

describe('a banned breeder (Q-DESK-1128 A)', () => {
  const conduct = (player, kind) =>
    prisma.conductRecord.create({
      data: {
        userId: player.id,
        kind,
        reason: 'breeder standing test',
        issuedById: player.id,
        issuedByRole: 'admin',
        ...(kind === 'freeze' && { freezeDays: 7, endsAt: new Date(Date.now() + 86_400_000) }),
      },
    });

  it('is named the first night after the ban ends, and keeps what was reached before it', async () => {
    const { breeder, breed, horses } = await breederWith(3);
    await run(breeder);
    await conduct(breeder, 'ban');
    await addResult(horses[0], 'qualifier', 1);
    await addResult(horses[1], 'qualifier', 1);
    await addResult(horses[2], 'registryChampionship', 1);
    const { breeder: another } = await breederWith(3);
    expect(await run(breeder, another)).toEqual({ named: 1 });
    expect(await standingsOf(breeder)).toEqual([[breeder.id, breed.id, 'established']]);

    await conduct(breeder, 'lift');
    expect(await run(breeder, another)).toEqual({ named: 1 });
    expect(await standingsOf(breeder)).toEqual(
      ['established', 'respected'].map(standing => [breeder.id, breed.id, standing]),
    );
  });

  it('is not a frozen one: a freeze holds nothing back', async () => {
    const { breeder } = await breederWith(3);
    await conduct(breeder, 'freeze');
    expect(await run(breeder)).toEqual({ named: 1 });
  });
});

describe('once each and for good', () => {
  const lockPlayer = player => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;

  it('names once when run twice, and when two runs meet', async () => {
    const [again, raced] = [await breederWith(3), await breederWith(3)];
    expect(await run(again.breeder)).toEqual({ named: 1 });
    await winners(again.breeder, again.breed, 1);
    expect(await run(again.breeder)).toEqual(none);

    // Both runs have judged the breeder before either writes: the first to write waits on the
    // breed's row, and the second waits on the first's row of the same standing.
    const lockBreed = tx => tx.$queryRaw`SELECT "id" FROM "breeds" WHERE "id" = ${raced.breed.id} FOR UPDATE`;
    const answers = await raceBehindLock(barrierClient, lockBreed, [
      () => run(raced.breeder),
      () => run(raced.breeder),
    ]);
    expect(answers.map(({ named }) => named).toSorted()).toEqual([0, 1]);
    for (const { breeder, breed } of [again, raced]) {
      expect(await standingsOf(breeder)).toEqual([[breeder.id, breed.id, 'established']]);
    }
  }, 60_000);

  it('names the other breeders when one fails, reports it, and makes it up the next night', async () => {
    const [failing, other] = [await breederWith(3), await breederWith(3)];
    // The run waits for this player's row, and there the database ends that statement.
    const barrier = await holdLock(barrierClient, lockPlayer(failing.breeder));
    const outcome = run(failing.breeder, other.breeder).catch(error => error);
    try {
      await barrier.waitForQueued(1);
      await barrierClient.$queryRaw`
        SELECT pg_cancel_backend(pid) FROM pg_stat_activity
        WHERE ${barrier.pid}::int = ANY (pg_blocking_pids(pid))`;
      expect(await outcome).toBeInstanceOf(AggregateError);
    } finally {
      await barrier.release();
    }
    const { errors, message } = await outcome;
    expect(errors).toHaveLength(1);
    expect(message).toContain(`player ${failing.breeder.id}, breed ${failing.breed.id}`);
    expect(await standingsOf(failing.breeder, other.breeder)).toEqual([
      [other.breeder.id, other.breed.id, 'established'],
    ]);

    expect(await run(failing.breeder, other.breeder)).toEqual({ named: 1 });
    expect(await standingsOf(failing.breeder)).toEqual([[failing.breeder.id, failing.breed.id, 'established']]);
  }, 60_000);

  it('keeps a standing when the horses are sold and retired and their shows are gone', async () => {
    const { breeder, horses } = await breederWith(3);
    const buyer = await rows.player();
    await run(breeder);
    const before = await storedFor(breeder);
    expect(before).toHaveLength(1);

    const ids = { in: horses.map(({ id }) => id) };
    await prisma.horse.updateMany({ where: { id: ids }, data: { userId: buyer.id, age: 21 } });
    await prisma.show.deleteMany({ where: { prestigeEvents: { some: { horseId: ids } } } });
    expect(await prisma.horsePrestigeEvent.count({ where: { horseId: ids } })).toBe(0);

    expect(await run(breeder, buyer)).toEqual(none);
    expect(await storedFor(breeder, buyer)).toEqual(before);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
