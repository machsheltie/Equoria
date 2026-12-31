/**
 * Breeder standing and the real Conformation settlement (Equoria-2xni0.4): the night names a breeder
 * from the results a settlement wrote, beside settlements and entries, and a standing changes nothing
 * else in the game (Q-DESK-765 A: "never a score or genetic bonus").
 *
 * Real entries, settlement, foaling and database. The only stand-in is the luck: the same rolls for
 * both of the players compared. Every run is handed this file's own players.
 */

import { describe, it, expect, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkMemory } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { createFoalFromPregnancy, nameBreederStandings } from '../../horses/index.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  experienceOf,
  moneyOf,
  readShow,
  resultsOf,
} from './helpers/conformationPayoutFixtures.mjs';

const entryFee = 100;
const dayMs = 86_400_000;
const fx = createConformationPayoutFixtures('TestFixture-2xni04set');
const barrierClient = createBarrierClient();
const foalIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: foalIds } } }), 'foals');
cleanup.add(() => fx.cleanup(), 'fixtures'); // standings go with their player

afterEach(() => {
  jest.restoreAllMocks();
  checkMemory();
});
afterAll(() => cleanup.run(), 60_000);

const run = (...players) => nameBreederStandings({ userIds: players.map(({ id }) => id) });
const settle = show => executeConformationShow(show.id, { rng: evenLuck });
const bredBy = breeder => ({ breeder: { connect: { id: breeder.id } } });

/** An entrant whose groom has no hidden skills: a new groom draws them at random. */
async function makeEntrant(options) {
  const entrant = await fx.makeEntrant(options);
  await prisma.groomGrowthProfile.create({ data: { groomId: entrant.groom.id, items: [] } });
  return entrant;
}

/**
 * A due show of five players' horses. The first `bredCount` were bred by `breeder` and finish
 * first; `leader` says more about the best of them.
 */
async function dueShow(breeder, bredCount, leader = {}) {
  const show = await fx.makeShow(entryFee);
  const entrants = [];
  for (let i = 0; i < 5; i += 1) {
    const { horse, ...options } = i === 0 ? leader : {};
    const entrant = await makeEntrant({
      ...options,
      score: 95 - i * 15,
      horse: { ...(i < bredCount && bredBy(breeder)), ...horse },
    });
    await fx.enter(show, entrant);
    entrants.push(entrant);
  }
  await fx.close(show);
  return { show, entrants };
}

async function standingsOf(player) {
  const found = await prisma.breederStanding.findMany({ where: { userId: player.id }, orderBy: { id: 'asc' } });
  return found.map(({ standing }) => standing);
}

describe('results as the settlement writes them', () => {
  it('names a breeder once from two shows that settle at the same moment', async () => {
    const breeder = await fx.makePlayer();
    await settle((await dueShow(breeder, 2)).show);
    expect(await run(breeder)).toEqual({ named: 0 });

    const [one, other] = [await dueShow(breeder, 1), await dueShow(breeder, 1)];
    await Promise.all([settle(one.show), settle(other.show)]);
    expect(await run(breeder)).toEqual({ named: 1 });
    expect(await run(breeder)).toEqual({ named: 0 });
    expect(await standingsOf(breeder)).toEqual(['established']);
  }, 120_000);

  it('runs beside a settlement and an entry of the same player, and all three finish', async () => {
    const breeder = await fx.makePlayer();
    await settle((await dueShow(breeder, 3)).show);

    const due = await dueShow(breeder, 1, { owner: breeder });
    const open = await fx.makeShow(entryFee);
    const entrant = await makeEntrant({ owner: breeder });
    const [named] = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${breeder.id} FOR UPDATE`,
      [() => run(breeder), () => settle(due.show), () => fx.enter(open, entrant)],
    );
    expect(named).toEqual({ named: 1 });
    expect(await standingsOf(breeder)).toEqual(['established']);
    expect((await readShow(due.show.id)).status).toBe('completed');
    expect(await prisma.showEntry.count({ where: { showId: open.id, horseId: entrant.horse.id } })).toBe(1);
  }, 120_000);
});

describe('what a standing changes in the game', () => {
  const horseFacts = {
    totalEarnings: true,
    titlePoints: true,
    currentTitle: true,
    horseXp: true,
    breedingValueBoost: true,
    studStatus: true,
    studFee: true,
  };
  const foalFacts = {
    sex: true,
    speed: true,
    stamina: true,
    agility: true,
    precision: true,
    conformationScores: true,
    gaitScores: true,
    temperament: true,
    colorGenotype: true,
    phenotype: true,
    epigeneticModifiers: true,
    breedingValueBoost: true,
  };

  // One coat for every parent: a made horse is given one at random, and a foal inherits it.
  const coat = fixtureColor();

  /** A breeder's own stallion wins a show, and then has a foal with a mare they bred. */
  async function season({ named }) {
    const breeder = await fx.makePlayer();
    await settle((await dueShow(breeder, 3)).show);
    if (named) {
      expect(await run(breeder)).toEqual({ named: 1 });
    }

    const stud = { ...coat, sex: 'Stallion', studStatus: studStatuses.public, studFee: 750 };
    const { show, entrants } = await dueShow(breeder, 1, { owner: breeder, horse: stud });
    await settle(show);
    const sireId = entrants[0].horse.id;

    const { horse: dam } = await fx.makeEntrant({ owner: breeder, horse: { ...coat, ...bredBy(breeder) } });
    await prisma.horse.update({
      where: { id: dam.id },
      data: {
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sireId,
        pregnancyFeedingsByTier: {},
        lastVettedDate: gameCalendarDate(new Date(), 0),
        lastFedDate: new Date(),
      },
    });
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const { foal } = await createFoalFromPregnancy({ damId: dam.id });
    jest.restoreAllMocks();
    foalIds.push(foal.id);

    return {
      standings: await standingsOf(breeder),
      outcome: {
        results: (await resultsOf(show.id)).map(({ placement, score, prizeWon }) => [
          placement,
          String(score),
          String(prizeWon),
        ]),
        prestige: await prisma.horsePrestigeEvent.findMany({
          where: { showId: show.id },
          orderBy: { placement: 'asc' },
          select: { placement: true, prestigeAwarded: true, repeatWinBonus: true },
        }),
        sire: await prisma.horse.findUnique({ where: { id: sireId }, select: horseFacts }),
        foal: await prisma.horse.findUnique({ where: { id: foal.id }, select: foalFacts }),
        coins: await moneyOf(breeder.id),
        experience: await experienceOf(breeder.id),
      },
    };
  }

  it('is nothing: scores, prizes, Prestige, the stud fee and a foal come out the same', async () => {
    const plain = await season({ named: false });
    const honored = await season({ named: true });
    expect(plain.standings).toEqual([]);
    expect(honored.standings).toEqual(['established']);
    expect(plain.outcome.results).toHaveLength(5);
    expect(plain.outcome.sire.studFee).toBe(750);
    expect(plain.outcome.foal.speed).toEqual(expect.any(Number));
    expect(honored.outcome).toEqual(plain.outcome);
  }, 180_000);

  it('is nothing on the night itself: the run writes the standing and no other row of the player', async () => {
    const breeder = await fx.makePlayer();
    const { show, entrants } = await dueShow(breeder, 3, { owner: breeder });
    await settle(show);
    const horseIds = { in: entrants.map(({ horse }) => horse.id) };
    const world = async () => ({
      player: await prisma.user.findUnique({ where: { id: breeder.id } }),
      horses: await prisma.horse.findMany({ where: { id: horseIds }, orderBy: { id: 'asc' } }),
      ledger: await prisma.horsePrestigeEvent.findMany({ where: { horseId: horseIds }, orderBy: { id: 'asc' } }),
      notices: await prisma.notification.count({ where: { userId: breeder.id } }),
      coins: await prisma.userTransaction.count({ where: { userId: breeder.id } }),
    });
    const before = await world();
    expect(await run(breeder)).toEqual({ named: 1 });
    expect(await world()).toEqual(before);
  }, 120_000);
});
// Named for one wide run, never to land (Equoria-dklvd.3).
