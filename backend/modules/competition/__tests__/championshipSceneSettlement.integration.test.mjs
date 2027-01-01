/**
 * A first Championship win reaches a page that is open while its show settles, and its scene is
 * never marked seen for a title that is being taken back (Equoria-km1aw, Codex round km1aw-r1).
 *
 * The page listens to its player's live events and reads its profile again at each
 * competitionPlacement. So a listener here asks, at each of those events, which scenes wait: the
 * page has the scene when the answer to the last one names the horse. Real entries, settlement,
 * event bus and database; a settlement is made to fail inside PostgreSQL, never by a timer.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import {
  championshipScenesSeenKey,
  getChampionshipScenes,
  markChampionshipSceneSeen,
} from '../services/championshipScene.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import {
  createMajorEventFixtures,
  letGracePass,
  readShow,
  run,
  runPayingNobody,
  runPayingOnlyTheWinner,
  savedRanking,
  setWinnings,
} from './helpers/majorEventFixtures.mjs';
import { majorEventColumns } from './helpers/prestigeRankFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-km1aw-f1';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const fx = createMajorEventFixtures(prefix);
const market = createRunOwnerFixtures(`${prefix}-market`);
const barrierClient = createBarrierClient();
const stopListening = [];

afterEach(() => {
  stopListening.splice(0).forEach(stop => stop());
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await barrierClient.$disconnect();
  await market.cleanup();
  await fx.cleanup();
}, 120000);

/** The smallest field that gives a title: five horses of five owners. */
const buildChampionship = () => fx.buildEvent({ entryFee: 250, entrantCount: 5 });

const scenesOf = async userId => (await getChampionshipScenes(userId)).map(scene => scene.horseId);

/** An open page of this player: which horses' scenes wait, as asked at each event it heard. */
function openPageOf(userId) {
  const answers = [];
  stopListening.push(
    subscribeUserEvents(userId, ({ type }) => {
      if (type === 'competitionPlacement') {
        answers.push(scenesOf(userId));
      }
    }),
  );
  return () => Promise.all(answers);
}

const noticesOf = userId => prisma.notification.count({ where: { userId, type: 'competitionPlacement' } });

const quarantine = ({ showId }) =>
  prisma.show.update({ where: { id: showId }, data: { status: 'quarantined', executionAttempts: 3 } });

describe('a win that settles while its owner has a page open', () => {
  it('is told to the winner once the last placing is paid, and to nobody else', async () => {
    const event = await buildChampionship();
    const pages = new Map(event.entrants.map(({ owner }) => [owner.id, openPageOf(owner.id)]));

    expect(await run(event)).toBeNull();

    const results = await prisma.competitionResult.findMany({
      where: { showId: event.showId },
      select: { horseId: true, placement: true },
    });
    const winnerHorseId = results.find(({ placement }) => placement === 1).horseId;
    const winner = event.entrants.find(({ horse }) => horse.id === winnerHorseId).owner;
    const heard = await pages.get(winner.id)();
    expect(heard.at(-1)).toEqual([winnerHorseId]);
    expect(heard).toHaveLength(2);
    // The second is a live event only: the bell holds one notice of the win.
    expect(await noticesOf(winner.id)).toBe(1);

    pages.delete(winner.id);
    const others = await Promise.all([...pages.values()].map(answers => answers()));
    // Second and third place hear of their placing; no scene waits for them.
    expect(others.map(answers => answers.length).sort()).toEqual([0, 0, 1, 1]);
    expect(others.flat(2)).toEqual([]);
  }, 180_000);

  it('is not told while a placing has failed and rolled back; the night that pays it tells it', async () => {
    const event = await buildChampionship();
    const ranking = await runPayingNobody(event);
    const [{ owner: winner, horse }] = ranking;
    const page = openPageOf(winner.id);

    // The winner is paid now; second and third fail and roll back. A third such night would
    // quarantine the show.
    await setWinnings([ranking[0]], 0);
    expect(await run(event)).not.toBeNull();
    expect(await readShow(event.showId)).toMatchObject({
      status: 'completed',
      stagedOrdering: expect.any(Array),
    });
    expect(await page()).toEqual([[]]);

    await setWinnings(ranking.slice(1), 0);
    await letGracePass(event);
    expect(await run(event)).toBeNull();
    expect(await page()).toEqual([[], [horse.id]]);
  }, 180_000);

  it('is not told when the step that finishes the show rolls back', async () => {
    const event = await buildChampionship();
    const pages = new Map(event.entrants.map(({ owner }) => [owner.id, openPageOf(owner.id)]));
    // Before the last placing the show's row is held the way finishing the show needs it; paying a
    // placing without a prize does not need it. PostgreSQL then cancels the finishing step itself.
    let placings = 0;
    let armed;
    const lastPlacing = new Promise(resolve => {
      armed = resolve;
    });
    const settling = executeClosedShows({ body: { showIds: [event.showId] } }, null, {
      statGainRng: () => 0.99,
      beforePlacing: async () => {
        placings += 1;
        if (placings === event.entrants.length) {
          const barrier = await holdLock(
            barrierClient,
            tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${event.showId} FOR NO KEY UPDATE`,
          );
          armed(barrier);
        }
      },
    }).then(
      () => null,
      error => error,
    );
    const barrier = await Promise.race([
      lastPlacing,
      settling.then(error => {
        throw error ?? new Error('the show settled before its last placing');
      }),
    ]);
    try {
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      const [{ query }] = await barrierClient.$queryRaw`
        SELECT "query" FROM pg_stat_activity WHERE pid = ${pid}::int`;
      expect(query).toMatch(/SELECT "status" FROM "shows"/);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int) AS cancelled`;
      // The run ends while the row is still held: nothing after the cancelled step needed it.
      expect(await settling).not.toBeNull();
    } finally {
      await barrier.release();
      await settling;
    }

    const [{ owner: winner, horse }] = await savedRanking(event);
    // Its placing was told as ever, and no answer named the horse.
    expect(await pages.get(winner.id)()).toEqual([[]]);

    await letGracePass(event);
    expect(await run(event)).toBeNull();
    expect(await pages.get(winner.id)()).toEqual([[], [horse.id]]);
  }, 180_000);

  it("is told when the owner's Run Show pays the rest, not by a test run or a Run Show that fails", async () => {
    const event = await buildChampionship();
    const ranking = await runPayingOnlyTheWinner(event);
    const [{ owner: winner, horse }] = ranking;
    await setWinnings(ranking.slice(1), 0);
    await quarantine(event);
    const actor = { id: winner.id, role: 'owner' };
    const page = openPageOf(winner.id);

    expect(await testRunQuarantinedShow(event.showId, { actor })).toMatchObject({ passed: true });
    // Everything is paid and the show is finished, and then the transaction fails.
    await expect(
      runQuarantinedShow(event.showId, {
        actor,
        afterSettle: async () => {
          throw new Error('fails after the settlement, before the commit');
        },
      }),
    ).rejects.toMatchObject({ code: 'settlementFailed' });
    expect(await readShow(event.showId)).toMatchObject({ status: 'quarantined' });
    expect(await page()).toEqual([]);

    expect(await testRunQuarantinedShow(event.showId, { actor })).toMatchObject({ passed: true });
    expect(await runQuarantinedShow(event.showId, { actor })).toMatchObject({ status: 'completed' });
    expect(await page()).toEqual([[horse.id]]);
  }, 180_000);

  it('is told to the owner on the night when another player had entered the horse', async () => {
    const show = await market.dueShow('conformation');
    await prisma.show.update({
      where: { id: show.id },
      data: {
        hostUserId: null,
        createdByUserId: null,
        ...majorEventColumns({
          eventClass: 'championship',
          showType: 'conformation',
          discipline: 'Conformation',
        }),
      },
    });
    const [horse] = show.horses;
    const [entrant] = show.players;
    const buyer = await market.makePlayer(100);
    await market.buy(buyer, horse);
    const buyersPage = openPageOf(buyer.id);
    const entrantsPage = openPageOf(entrant.id);

    expect(await market.runShow(show)).toBeNull();

    expect(await buyersPage()).toEqual([[horse.id]]);
    expect(await entrantsPage()).toEqual([[]]);
  }, 180_000);
});

describe('marking a scene seen while its title is being taken back', () => {
  it('waits for the title, and writes nothing when it is gone', async () => {
    const event = await buildChampionship();
    expect(await run(event)).toBeNull();
    const { horseId } = await prisma.competitionResult.findFirstOrThrow({
      where: { showId: event.showId, placement: 1 },
      select: { horseId: true },
    });
    const player = event.entrants.find(({ horse }) => horse.id === horseId).owner;
    expect(await scenesOf(player.id)).toEqual([horseId]);

    const barrier = await holdLock(barrierClient, tx => tx.horsePrestigeAward.deleteMany({ where: { horseId } }));
    let marking;
    try {
      marking = markChampionshipSceneSeen(player.id, horseId);
      await Promise.race([marking, barrier.waitForQueued(1)]);
    } finally {
      await barrier.release();
    }
    expect(await marking).toBe(false);
    const { settings } = await prisma.user.findUniqueOrThrow({
      where: { id: player.id },
      select: { settings: true },
    });
    expect(settings?.[championshipScenesSeenKey]).toBeUndefined();
  }, 180_000);
});
