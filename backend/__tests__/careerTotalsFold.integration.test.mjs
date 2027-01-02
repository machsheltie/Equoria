/**
 * The stored career totals hold every settled result exactly once (Equoria-yaagy.7), also when a
 * result with a lower id is committed after one with a higher id, and the fold that fills them
 * gives way to settlements. Real database, real settlements, real second connections; no mocks.
 *
 * Game-wide suite lock exclusive: the fold adds every result in the database and takes the results
 * table for a moment.
 *
 * @gameWideLock exclusive
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import {
  appPoolSessionPids,
  blockedSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from './helpers/rowLockBarrier.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
} from '../modules/competition/__tests__/helpers/conformationPayoutFixtures.mjs';
import { executeConformationShow } from '../modules/competition/services/conformationShowService.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../modules/competition/shows/showQuarantineResolution.mjs';
import { foldCareerTotals, rebuildCareerTotals, recountCareerTotalsTx } from '../modules/leaderboards/index.mjs';
import { rebuildAlone } from '../scripts/rebuildCareerTotals.mjs';
import { jobNameToLockKey, withAdvisoryLock } from '../utils/cronLock.mjs';
import { countedInFull, lastResultCounted, stored, storedAndNewer } from './helpers/careerCounts.mjs';

const tag = randomBytes(4).toString('hex');
const ridden = createFundedShowFixtures('TestFixture-careerFold');
const inHand = createConformationPayoutFixtures('TestFixture-careerFoldHand');
const showIds = [];
const savedCommitSha = process.env.RAILWAY_GIT_COMMIT_SHA;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const once = { tries: 1 };
const givesWay = /gave way/;
/** Tries on without a pause; a try that waits for a held lock takes half a second. */
const keepsTrying = { tries: 40, pause: async () => {} };
const holdMark = tx => tx.$queryRaw`SELECT 1 FROM "careerTotalsMark" WHERE "id" = 1 FOR UPDATE`;
let first;
let second;

beforeAll(() => {
  process.env.RAILWAY_GIT_COMMIT_SHA = 'feed5eed44444444444444444444444444444444';
  [first, second] = [createBarrierClient(), createBarrierClient()];
});
beforeEach(() => foldCareerTotals());
afterEach(() => expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes));
afterAll(async () => {
  if (savedCommitSha === undefined) {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
  } else {
    process.env.RAILWAY_GIT_COMMIT_SHA = savedCommitSha;
  }
  await first.$disconnect();
  await second.$disconnect();
  await prisma.show.deleteMany({ where: { id: { in: showIds } } });
  await inHand.cleanup();
  await ridden.cleanup();
}, 120_000);

const subjectsOf = (...entrants) => ({
  playerIds: entrants.map(({ owner }) => owner.id),
  horseIds: entrants.map(({ horse }) => horse.id),
});

/** A show of its own for one result, and the result's row. */
async function newResult({ owner, horse }, fields = {}) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-careerFold-${tag}-${showIds.length}`,
      discipline: 'Dressage',
      runDate: new Date(),
      prize: 0,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
    },
  });
  showIds.push(show.id);
  return {
    showId: show.id,
    showName: show.name,
    discipline: show.discipline,
    runDate: show.runDate,
    horseId: horse.id,
    entrantUserId: owner.id,
    placement: 1,
    prizeWon: 50,
    score: 80,
    ...fields,
  };
}
const write = (data, client = prisma) => client.competitionResult.create({ data, select: { id: true } });
const settled = async (entrant, fields) => write(await newResult(entrant, fields));

/** The tables and the results after the mark give the full count, and so do the tables alone once folded. */
async function expectCountedOnce(subjects) {
  const full = await countedInFull(subjects);
  expect(await storedAndNewer(subjects)).toEqual(full);
  await foldCareerTotals();
  expect(await stored(subjects)).toEqual(full);
  return full;
}

/** Start work and keep its outcome, so that a refusal is never an unhandled one. */
const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error }),
  );
const entrants = async count => {
  const made = [];
  for (let i = 0; i < count; i += 1) {
    made.push(await ridden.makeEntrant(1_000));
  }
  return made;
};

describe('real settlements', () => {
  it('ridden, Conformation, Parade and Run Show results are all counted once', async () => {
    const show = await ridden.buildClosedShow({ prize: 1000, entryFee: 100, entrantCount: 3 });
    const conformation = await inHand.makeDueShow(2, 100);
    const subjects = subjectsOf(...show.entrants, ...conformation.entrants);
    await executeClosedShows({ body: { showIds: [show.showId] } }, null);
    expect((await countedInFull(subjects)).players).toHaveLength(3);
    await expectCountedOnce(subjects);

    await executeConformationShow(conformation.show.id, { now: new Date(), rng: evenLuck });
    const closeDate = new Date(Date.now() - 60 * 60 * 1000);
    const parade = await prisma.show.create({
      data: {
        name: `TestFixture-careerFold-parade-${tag}`,
        discipline: 'Eventing',
        showType: 'parade',
        entryFee: 0,
        levelMin: 0,
        levelMax: 999,
        prize: 0,
        runDate: closeDate,
        status: 'open',
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate,
        createdByUserId: show.creator.id,
      },
    });
    showIds.push(parade.id);
    await prisma.showEntry.createMany({
      data: show.entrants.map(({ owner, horse }) => ({
        showId: parade.id,
        horseId: horse.id,
        userId: owner.id,
        feePaid: 0,
      })),
    });
    await executeClosedShows({ body: { showIds: [parade.id] } }, null);
    const afterFour = await expectCountedOnce(subjects);
    expect(afterFour.horses.map(({ shows }) => shows).sort()).toEqual([1, 1, 2, 2, 2]);

    const [{ owner, horse }] = show.entrants;
    const stuck = await ridden.createFundedShow({ prize: 1000, entryFee: 100 });
    await prisma.user.update({ where: { id: owner.id }, data: { money: 100 } });
    expect((await ridden.enter(stuck.showId, { owner, horse })).statusCode).toBe(201);
    await ridden.close(stuck.showId);
    const placing = {
      horseId: horse.id,
      userId: owner.id,
      horseName: horse.name,
      score: 77,
      placement: 1,
      riderId: null,
    };
    await prisma.show.update({
      where: { id: stuck.showId },
      data: { status: 'quarantined', executionAttempts: 3, stagedOrdering: [placing] },
    });
    const tools = { actor: { id: randomUUID(), role: 'owner' }, statGainRng: () => 0.99 };
    expect((await testRunQuarantinedShow(stuck.showId, tools)).passed).toBe(true);
    await runQuarantinedShow(stuck.showId, tools);
    const all = await expectCountedOnce(subjects);
    expect(all.horses.find(({ id }) => id === horse.id).shows).toBe(3);

    await foldCareerTotals();
    expect(await stored(subjects)).toEqual(all);
  }, 180_000);

  it('a horse sold before the show runs, and renamed, counts for the player who entered it', async () => {
    const show = await ridden.buildClosedShow({ prize: 1000, entryFee: 100, entrantCount: 1 });
    const [seller] = show.entrants;
    const buyer = await ridden.makeUser(0, 'buyer');
    await prisma.horse.update({
      where: { id: seller.horse.id },
      data: { userId: buyer.id, name: `TestFixture-careerFold-renamed-${tag}` },
    });
    await executeClosedShows({ body: { showIds: [show.showId] } }, null);
    await expectCountedOnce({ playerIds: [seller.owner.id, buyer.id], horseIds: [seller.horse.id] });
    const { players, prizes } = await stored({
      playerIds: [seller.owner.id, buyer.id],
      horseIds: [seller.horse.id],
    });
    expect(players).toEqual([{ id: seller.owner.id, wins: 1, shows: 1 }]);
    expect(prizes.map(p => p.entrantUserId)).toEqual([seller.owner.id]);
  }, 120_000);
});

describe('what counts', () => {
  it('a withdrawn horse and a placing that was rolled back count for nothing', async () => {
    const [entrant] = await entrants(1);
    await settled(entrant, { placement: null, prizeWon: 0 });
    const rolledBack = await newResult(entrant);
    await expect(
      prisma.$transaction(async tx => {
        await write(rolledBack, tx);
        throw new Error('the placing failed');
      }),
    ).rejects.toThrow('the placing failed');
    await foldCareerTotals();
    expect(await stored(subjectsOf(entrant))).toEqual({ players: [], horses: [], prizes: [] });

    await settled(entrant, { placement: 2 });
    const { players } = await expectCountedOnce(subjectsOf(entrant));
    expect(players).toEqual([{ id: entrant.owner.id, wins: 0, shows: 1 }]);
  }, 60_000);

  it('cents stay exact, and the prizes from before the stored earnings are kept apart', async () => {
    const [entrant] = await entrants(1);
    const before = new Date('2026-10-23T09:11:29.999Z');
    const since = new Date('2026-10-23T09:11:30.000Z');
    for (const [prizeWon, createdAt] of [
      [33.37, before],
      [0.1, since],
      [0.2, since],
      [66.67, new Date()],
    ]) {
      await settled(entrant, { prizeWon, createdAt });
      await foldCareerTotals();
    }
    const { prizes } = await expectCountedOnce(subjectsOf(entrant));
    expect(prizes).toEqual([
      { horseId: entrant.horse.id, entrantUserId: entrant.owner.id, amount: '100.34', sinceTracked: '66.97' },
    ]);
  }, 60_000);

  it('a result that names no entrant is in the totals of the horse alone', async () => {
    const [entrant] = await entrants(1);
    await settled(entrant, { entrantUserId: null });
    await foldCareerTotals();
    expect(await stored(subjectsOf(entrant))).toEqual({
      players: [],
      horses: [{ id: entrant.horse.id, wins: 1, shows: 1 }],
      prizes: [],
    });
  }, 60_000);

  it('many small steps give what one gives', async () => {
    const [one, two] = await entrants(2);
    for (const placement of [1, 2, 1, null, 3]) {
      await settled(one, { placement });
      await settled(two, { placement });
    }
    expect((await foldCareerTotals({ resultsPerStep: 3 })).results).toBe(10);
    const subjects = subjectsOf(one, two);
    expect(await stored(subjects)).toEqual(await countedInFull(subjects));
  }, 60_000);

  it('the totals and the mark are written by one transaction', async () => {
    const [entrant] = await entrants(1);
    await settled(entrant);
    await foldCareerTotals();
    const writers = await prisma.$queryRaw`
      SELECT xmin::text AS "writer" FROM "careerTotalsMark"
      UNION ALL SELECT xmin::text FROM "playerCareerTotals" WHERE "playerId" = ${entrant.owner.id}
      UNION ALL SELECT xmin::text FROM "horseCareerTotals" WHERE "horseId" = ${entrant.horse.id}
      UNION ALL SELECT xmin::text FROM "horseEntrantPrizes" WHERE "horseId" = ${entrant.horse.id}`;
    expect(writers).toEqual(Array(4).fill(writers[0]));
  }, 60_000);
});

describe('beside settlements still under way', () => {
  it('a lower id committed after a higher one: the fold gives way, then counts both once', async () => {
    const [late, early] = await entrants(2);
    const subjects = subjectsOf(late, early);
    const [lateRow, mark] = [await newResult(late), await lastResultCounted()];
    let lateId;
    let outcome;
    let meanwhile;
    const settling = await openRowLockBarrier(first, async tx => {
      lateId = (await write(lateRow, tx)).id;
    });
    try {
      const { id: earlyId } = await settled(early);
      expect(lateId).toBeLessThan(earlyId);
      outcome = await outcomeOf(foldCareerTotals(once));
      meanwhile = { mark: await lastResultCounted(), ...(await stored(subjects)) };
      // Meanwhile a board reads the one result there is.
      expect(await storedAndNewer(subjects)).toEqual(await countedInFull(subjects));
    } finally {
      await settling.release();
    }
    // First of all: the late result is in the totals. A fold that moved the mark past it loses it here.
    const { players } = await expectCountedOnce(subjects);
    expect(players).toHaveLength(2);
    expect(outcome.error?.message).toMatch(givesWay);
    expect(meanwhile).toEqual({ mark, players: [], horses: [], prizes: [] });
    await foldCareerTotals();
    expect((await stored(subjects)).players).toEqual(players);
  }, 60_000);

  it('a lower id committed while the fold waits for it is counted by that very fold', async () => {
    const [late, early] = await entrants(2);
    const lateRow = await newResult(late);
    const settling = await openRowLockBarrier(first, tx => write(lateRow, tx));
    let folding;
    try {
      await settled(early);
      folding = outcomeOf(foldCareerTotals({ tries: 40, pauseMs: 1 }));
      await waitForBlockedSessions(second, settling.pid, 1);
    } finally {
      await settling.release();
    }
    expect((await folding).value.results).toBe(2);
    const subjects = subjectsOf(late, early);
    expect(await stored(subjects)).toEqual(await countedInFull(subjects));
  }, 60_000);

  it('two settlements, one waiting for the horse of the other: the fold gives way and both finish', async () => {
    const [one, two] = await entrants(2);
    const [rowOne, rowTwo] = [await newResult(one), await newResult(two)];
    const lockHorseTwo = tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${two.horse.id} FOR NO KEY UPDATE`;
    const long = { maxWait: 20_000, timeout: 60_000 };
    const gate = () => {
      let open;
      return { opened: new Promise(resolve => (open = resolve)), open: value => open(value) };
    };
    const [oneHasWritten, twoHasHorse, foldWaits, oneWaits] = [gate(), gate(), gate(), gate()];
    const pidOf = async tx => (await tx.$queryRaw`SELECT pg_backend_pid()::int AS "pid"`)[0].pid;
    const settlingOne = outcomeOf(
      first.$transaction(async tx => {
        await write(rowOne, tx);
        oneHasWritten.open(await pidOf(tx));
        await foldWaits.opened;
        await lockHorseTwo(tx);
      }, long),
    );
    const settlingTwo = outcomeOf(
      second.$transaction(async tx => {
        await lockHorseTwo(tx);
        twoHasHorse.open(await pidOf(tx));
        await oneWaits.opened;
        // Queues behind the fold, which waits for the other settlement, which waits for this one.
        await write(rowTwo, tx);
      }, long),
    );
    const [onePid, twoPid] = [await oneHasWritten.opened, await twoHasHorse.opened];
    const folding = outcomeOf(foldCareerTotals(once));
    await waitForBlockedSessions(prisma, onePid, 1);
    foldWaits.open();
    await waitForBlockedSessions(prisma, twoPid, 1);
    oneWaits.open();
    expect((await settlingOne).error).toBeUndefined();
    expect((await settlingTwo).error).toBeUndefined();
    expect((await folding).error?.message).toMatch(givesWay);
    const { players } = await expectCountedOnce(subjectsOf(one, two));
    expect(players).toHaveLength(2);
  }, 90_000);

  it('a horse somebody holds: the fold gives way at once, adds nothing, and goes on later', async () => {
    const [entrant] = await entrants(1);
    await settled(entrant);
    const mark = await lastResultCounted();
    const holder = await openRowLockBarrier(
      first,
      tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${entrant.horse.id} FOR UPDATE`,
    );
    let folding;
    try {
      await expect(foldCareerTotals(once)).rejects.toThrow(givesWay);
      expect(await lastResultCounted()).toBe(mark);
      folding = outcomeOf(foldCareerTotals({ tries: 200, pauseMs: 50 }));
    } finally {
      await holder.release();
    }
    expect((await folding).value.results).toBe(1);
    await expectCountedOnce(subjectsOf(entrant));
  }, 60_000);

  it('a settlement need not wait for a fold that is adding', async () => {
    const [entrant, other] = await entrants(2);
    await settled(entrant);
    await foldCareerTotals();
    await settled(entrant);
    const row = await newResult(other);
    const holder = await openRowLockBarrier(
      first,
      tx => tx.$queryRaw`SELECT 1 FROM "horseCareerTotals" WHERE "horseId" = ${entrant.horse.id} FOR UPDATE`,
    );
    let foldEnded = false;
    const folding = outcomeOf(foldCareerTotals(once)).then(outcome => {
      foldEnded = true;
      return outcome;
    });
    try {
      await waitForBlockedSessions(second, holder.pid, 1);
      await write(row, second);
      expect(foldEnded).toBe(false);
      expect((await folding).error?.message).toMatch(givesWay);
    } finally {
      await holder.release();
    }
    await expectCountedOnce(subjectsOf(entrant, other));
  }, 60_000);

  it('a fold that is killed halfway has moved neither the totals nor the mark', async () => {
    const [entrant] = await entrants(1);
    const subjects = subjectsOf(entrant);
    await settled(entrant);
    await foldCareerTotals();
    await settled(entrant);
    const [before, mark] = [await stored(subjects), await lastResultCounted()];
    // The player's row is written first, then the fold meets this one.
    const holder = await openRowLockBarrier(
      first,
      tx => tx.$queryRaw`SELECT 1 FROM "horseCareerTotals" WHERE "horseId" = ${entrant.horse.id} FOR UPDATE`,
    );
    try {
      const folding = outcomeOf(foldCareerTotals(once));
      await waitForBlockedSessions(second, holder.pid, 1);
      const [pid] = await blockedSessionPids(second, holder.pid);
      await second.$queryRaw`SELECT pg_terminate_backend(${pid}::int)`;
      const { error } = await folding;
      expect(error).toBeDefined();
      expect(error.message).not.toMatch(givesWay);
    } finally {
      await holder.release();
    }
    expect(await lastResultCounted()).toBe(mark);
    expect(await stored(subjects)).toEqual(before);
    await expectCountedOnce(subjects);
  }, 60_000);
});

describe('what is in the way', () => {
  it.each([
    [
      'horse',
      ({ horse }) =>
        tx =>
          tx.$queryRaw`SELECT 1 FROM "horses" WHERE "id" = ${horse.id} FOR UPDATE`,
    ],
    [
      'player',
      ({ owner }) =>
        tx =>
          tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`,
    ],
  ])(
    'the fold does not wait for a %s: it is refused the row',
    async (_who, lockOf) => {
      const [entrant] = await entrants(1);
      await settled(entrant);
      const holder = await openRowLockBarrier(first, lockOf(entrant));
      let outcome;
      try {
        outcome = await outcomeOf(foldCareerTotals(once));
      } finally {
        await holder.release();
      }
      // A wait that ran out says "canceling statement due to lock timeout" in its place.
      expect(outcome.error?.cause?.meta?.message).toMatch(/could not obtain lock on row/);
      await expectCountedOnce(subjectsOf(entrant));
    },
    60_000,
  );

  it('only tries in a row are counted: one that added a result begins the count again', async () => {
    const three = await entrants(3);
    for (const entrant of three) {
      await settled(entrant);
    }
    const holdHorse = ({ horse }) =>
      openRowLockBarrier(first, tx => tx.$queryRaw`SELECT 1 FROM "horses" WHERE "id" = ${horse.id} FOR UPDATE`);
    const pauses = [];
    let holder = await holdHorse(three[0]);
    // In each pause the horse in the way is let go and the next one taken.
    const pause = async ms => {
      pauses.push(ms);
      await holder.release();
      holder = three[pauses.length] ? await holdHorse(three[pauses.length]) : null;
    };
    try {
      const folded = await foldCareerTotals({ tries: 2, resultsPerStep: 1, pauseMs: 10, pause });
      expect(folded).toEqual({ results: 3, tries: 4 });
    } finally {
      await holder?.release();
    }
    expect(pauses).toEqual([10, 10, 10]);
    await expectCountedOnce(subjectsOf(...three));
  }, 60_000);

  it('a clean-up of the results table is waited out, and results are written meanwhile', async () => {
    const [entrant, other] = await entrants(2);
    await settled(entrant);
    const row = await newResult(other);
    // The lock an autovacuum has; only Postgres' own ends for a waiting lock, after a second.
    const cleanUp = await openRowLockBarrier(
      first,
      tx => tx.$executeRaw`LOCK TABLE "competition_results" IN SHARE UPDATE EXCLUSIVE MODE`,
    );
    const pauses = [];
    let released = false;
    const release = async () => {
      if (!released) {
        released = true;
        await cleanUp.release();
      }
    };
    const pause = async ms => {
      pauses.push(ms);
      if (pauses.length === 1) {
        await write(row, second);
      } else if (pauses.length === 5) {
        await release();
      }
    };
    try {
      expect(await foldCareerTotals({ pause })).toEqual({ results: 2, tries: 6 });
    } finally {
      await release();
    }
    // Longer than the 129 seconds one took at 2.3 million results.
    expect(pauses).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
    await expectCountedOnce(subjectsOf(entrant, other));
  }, 60_000);

  it('no free connection is something in the way too, not the end of the run', async () => {
    const [entrant] = await entrants(1);
    await settled(entrant);
    const connections = await appPoolSessionPids(prisma);
    const taken = await Promise.all(connections.map(() => openRowLockBarrier(prisma, async () => {})));
    let giveBack = () => {
      giveBack = async () => {};
      return Promise.all(taken.map(connection => connection.release()));
    };
    try {
      const folded = await foldCareerTotals({ tries: 2, pause: () => giveBack() });
      expect(folded).toEqual({ results: 1, tries: 2 });
    } finally {
      await giveBack();
    }
    await expectCountedOnce(subjectsOf(entrant));
  }, 60_000);
});

// Each test holds the mark until both are seen waiting, so the two overlap every time. Without the
// lock on the mark both would go on from the same one.
describe('two at once', () => {
  it('two folds count every result once', async () => {
    const [entrant] = await entrants(1);
    const subjects = subjectsOf(entrant);
    await settled(entrant);
    await foldCareerTotals();
    await settled(entrant);
    await settled(entrant, { placement: 2 });
    const holder = await openRowLockBarrier(first, holdMark);
    let folding;
    try {
      folding = [outcomeOf(foldCareerTotals(keepsTrying)), outcomeOf(foldCareerTotals(keepsTrying))];
      await waitForBlockedSessions(second, holder.pid, 2);
    } finally {
      await holder.release();
    }
    const outcomes = await Promise.all(folding);
    expect(await stored(subjects)).toEqual(await countedInFull(subjects));
    expect(outcomes.map(({ error }) => error)).toEqual([undefined, undefined]);
    expect(outcomes.reduce((sum, { value }) => sum + value.results, 0)).toBe(2);
  }, 90_000);

  it('a rebuild and a fold count every result once', async () => {
    const [entrant] = await entrants(1);
    const subjects = subjectsOf(entrant);
    await settled(entrant);
    await foldCareerTotals();
    await settled(entrant, { placement: 2 });
    const holder = await openRowLockBarrier(first, holdMark);
    let rebuilding;
    let folding;
    try {
      // The rebuild first: once it has emptied the tables, a fold beside it must not go on.
      rebuilding = outcomeOf(rebuildCareerTotals(keepsTrying));
      await waitForBlockedSessions(second, holder.pid, 1);
      folding = outcomeOf(foldCareerTotals(keepsTrying));
      await waitForBlockedSessions(second, holder.pid, 2);
    } finally {
      await holder.release();
    }
    const outcomes = [await rebuilding, await folding];
    expect(await stored(subjects)).toEqual(await countedInFull(subjects));
    expect(outcomes.map(({ error }) => error)).toEqual([undefined, undefined]);
  }, 90_000);

  it('the rebuild script refuses while the job runs, and the job does not run beside it', async () => {
    const [entrant] = await entrants(1);
    const subjects = subjectsOf(entrant);
    await settled(entrant);
    await foldCareerTotals();
    const [before, mark] = [await stored(subjects), await lastResultCounted()];
    const jobName = 'careerTotalsFold';
    const job = await openRowLockBarrier(
      first,
      tx => tx.$queryRaw`SELECT pg_advisory_xact_lock(${jobNameToLockKey(jobName)}::bigint)::text`,
    );
    try {
      await expect(rebuildAlone()).rejects.toThrow('Nothing was written');
      expect([await stored(subjects), await lastResultCounted()]).toEqual([before, mark]);
    } finally {
      await job.release();
    }

    const holder = await openRowLockBarrier(first, holdMark);
    let rebuilding;
    try {
      rebuilding = outcomeOf(rebuildAlone());
      await waitForBlockedSessions(second, holder.pid, 1);
      const beside = await withAdvisoryLock(jobName, () => 'ran');
      expect(beside).toEqual({ acquired: false, result: null });
    } finally {
      await holder.release();
    }
    expect((await rebuilding).error).toBeUndefined();
    expect(await stored(subjects)).toEqual(before);
  }, 120_000);
});

describe('counting again', () => {
  it('a rebuild gives the folded tables, and is right again for a player whose horse is gone', async () => {
    const [entrant, other] = await entrants(2);
    const subjects = subjectsOf(entrant, other);
    await settled(entrant);
    await settled({ owner: entrant.owner, horse: other.horse }, { prizeWon: 12.34 });
    await settled(other, { placement: 3 });
    const folded = await expectCountedOnce(subjects);
    await rebuildCareerTotals();
    expect(await stored(subjects)).toEqual(folded);

    await prisma.horse.delete({ where: { id: other.horse.id } });
    const { horses, prizes } = await stored(subjects);
    expect(horses.map(({ id }) => id)).toEqual([entrant.horse.id]);
    expect(prizes).toHaveLength(1);
    await rebuildCareerTotals();
    expect((await stored(subjects)).players).toEqual([{ id: entrant.owner.id, wins: 1, shows: 1 }]);
  }, 90_000);

  it('a recount of some players and horses leaves the mark and everybody else alone', async () => {
    const [entrant, other] = await entrants(2);
    const { id } = await settled(entrant);
    await settled(entrant, { placement: 2 });
    await settled({ owner: other.owner, horse: entrant.horse });
    await settled(other);
    await foldCareerTotals();
    const [mark, othersBefore] = [await lastResultCounted(), await stored(subjectsOf(other))];
    await prisma.competitionResult.delete({ where: { id } });
    await settled(entrant, { placement: 4 });
    await prisma.$transaction(tx => recountCareerTotalsTx(tx, subjectsOf(entrant)));
    expect(await lastResultCounted()).toBe(mark);
    expect(await stored(subjectsOf(other))).toEqual(othersBefore);
    expect((await stored(subjectsOf(entrant))).players).toEqual([{ id: entrant.owner.id, wins: 0, shows: 1 }]);
    await expectCountedOnce(subjectsOf(entrant, other));
  }, 90_000);
});
