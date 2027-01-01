/**
 * Events the nightly job opened, from the first entry to the last coin (Equoria-3siaj.7; owner
 * rulings Q-DESK-766, 767, 771, 772, 1058 and 1062).
 *
 * The job's own shows, the live entry handlers and the nightly run; real database, no mocks. The
 * weeks lie in 2041, which belongs to this file. A show is moved to a closing seven days from now
 * before a horse enters (a horse would be too old in 2041); its class and key stay the job's.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { runMajorEvents } from '../../../services/jobs/majorEventsJob.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkMemory, rankNamesOf, seedLedger } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { createConformationPayoutFixtures, evenLuck, moneyOf } from './helpers/conformationPayoutFixtures.mjs';
import {
  coinsOf,
  createMajorEventFixtures,
  expectNothingHeld,
  expectPaidOnce,
  readShow,
  resultsOf,
  run,
} from './helpers/majorEventFixtures.mjs';
import { conformationScope, giveRank, riddenScope } from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-3siaj7p';
const dayMs = 24 * 60 * 60 * 1000;
const ridden = createMajorEventFixtures(prefix);
const conformation = createConformationPayoutFixtures(prefix);
const earlierShowIds = [];

// Monday June 3, 2041, 0:00 and 0:47 Eastern (EDT, UTC-4).
const firstMondays = { weekly: new Date('2041-06-03T04:00:00.000Z'), invitational: null };
const mondayNight = new Date('2041-06-03T04:47:00.000Z');
const nextMondayNight = new Date('2041-06-10T04:47:00.000Z');

async function clearShows() {
  const shows = await prisma.show.findMany({
    where: { prestigeOccurrenceKey: { contains: '/2041-' } },
    select: { id: true },
  });
  const ids = shows.map(({ id }) => id);
  await releaseShowEscrow(ids);
  await prisma.competitionResult.deleteMany({ where: { showId: { in: ids } } });
  await prisma.showEntry.deleteMany({ where: { showId: { in: ids } } });
  await prisma.show.deleteMany({ where: { id: { in: ids } } });
}

/** The job's show for this key, now taking entries for seven days from today. */
async function takeEntries(key) {
  const { id } = await prisma.show.findFirstOrThrow({
    where: { prestigeOccurrenceKey: key },
    select: { id: true },
  });
  const closeDate = new Date(Date.now() + 7 * dayMs);
  await prisma.show.update({ where: { id }, data: { openDate: new Date(), closeDate, runDate: closeDate } });
  return readShow(id);
}

const ledgerOf = showId => prisma.$queryRaw`
  SELECT "horseId", "eventClass", "prestigeOccurrenceKey", "runOwnerId", "ranAt" IS NOT NULL AS "dated"
  FROM "horse_prestige_events" WHERE "showId" = ${showId}`;
const titlesOf = entrants => prisma.$queryRaw`
  SELECT "horseId", "awardKey", "prestigeAwarded" FROM "horse_prestige_awards"
  WHERE "kind" = 'title' AND "horseId" = ANY(${entrants.map(({ horse }) => horse.id)}::int[])`;

/** The entrants in the order they placed. */
async function placingsOf(event) {
  const results = await resultsOf(event);
  return results.map(({ horseId }) => event.entrants.find(({ horse }) => horse.id === horseId));
}

beforeAll(async () => {
  await clearShows();
  expect((await runMajorEvents({ now: mondayNight, firstMondays })).opened).toHaveLength(50);
}, 60000);
afterEach(checkMemory);
afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearShows, 'shows of 2041');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: earlierShowIds } } }), 'earlier shows');
  cleanup.add(() => ridden.cleanup(), 'ridden players and horses');
  cleanup.add(() => conformation.cleanup(), 'Conformation players and horses');
  await cleanup.run();
}, 120000);

/** Five players, each with a horse of this rank in Dressage and exactly the fee. */
async function dressageField(rank, fee, known = []) {
  const entrants = [...known];
  while (entrants.length < 5) {
    const entrant = await ridden.funded.makeEntrant(fee);
    await giveRank(entrant.horse.id, rank, riddenScope('Dressage'));
    entrants.push(entrant);
  }
  return entrants;
}

async function runWithField(showId, entrants) {
  const event = { showId, entrants };
  for (const entrant of entrants) {
    expect((await ridden.funded.enter(showId, entrant)).statusCode).toBe(201);
  }
  await ridden.funded.close(showId);
  const coins = await coinsOf(event);
  expect(await run(event)).toBeNull();
  expect(await coinsOf(event)).toBe(coins);
  await expectNothingHeld(event);
  return placingsOf(event);
}

describe('a horse climbs through the events the job opened', () => {
  it('wins the Qualifier, reaches Accomplished, and may then enter the Championship, which gives its title', async () => {
    const qualifier = await takeEntries('qualifier/2041-06-03/ridden/Dressage');
    const championship = await takeEntries('championship/2041-06-03/ridden/Dressage');
    const field = await dressageField('recognized', 100);
    // Enough Prestige for Accomplished: only a Qualifier win is missing.
    for (const { horse } of field) {
      await seedLedger(prefix, earlierShowIds, horse.id, [
        {
          showType: 'ridden',
          discipline: 'Dressage',
          eventClass: 'regular',
          prestigeOccurrenceKey: null,
          placement: 1,
          prestigeValid: true,
          points: 1000,
          settledAt: new Date(Date.now() - 30 * dayMs),
        },
      ]);
    }
    // The rank refuses it, not the fee: this player holds 100 EQ and the Championship asks 250.
    const refused = await ridden.funded.enter(championship.id, field[0]);
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toMatchObject({ code: 'prestigeRankRequired' });
    expect((await readShow(championship.id)).feeEscrow).toBe(0);

    const [winner, ...others] = await runWithField(qualifier.id, field);

    await expectPaidOnce({ showId: qualifier.id }, [winner, ...others], [250, 150, 100]);
    const ledger = await ledgerOf(qualifier.id);
    expect(ledger).toHaveLength(5);
    for (const { owner, horse } of field) {
      expect(ledger).toContainEqual({
        horseId: horse.id,
        eventClass: 'qualifier',
        prestigeOccurrenceKey: 'qualifier/2041-06-03/ridden/Dressage',
        runOwnerId: owner.id,
        dated: true,
      });
    }
    const accomplished = async ({ horse }) =>
      (await rankNamesOf(horse.id)).filter(name => name === 'ridden/Dressage accomplished');
    expect(await accomplished(winner)).toHaveLength(1);
    for (const other of others) {
      expect(await accomplished(other)).toEqual([]);
    }

    // The winner's 250 EQ are its Championship fee.
    const champions = await dressageField('accomplished', 250, [winner]);
    const ranking = await runWithField(championship.id, champions);

    await expectPaidOnce({ showId: championship.id }, ranking, [625, 375, 250]);
    expect(await titlesOf(champions)).toEqual([
      { horseId: ranking[0].horse.id, awardKey: 'championship/ridden/Dressage', prestigeAwarded: 50 },
    ]);
  }, 180000);
});

describe('a Conformation Championship the job opened', () => {
  it('each age class shares its own fees, and only the class of five gives a title', async () => {
    const show = await takeEntries('championship/2041-06-03/conformation/Conformation');
    const enterClass = async (years, scores) => {
      const entrants = [];
      for (const score of scores) {
        const horse = { dateOfBirth: birthDateForAge(years), age: years };
        const entrant = await conformation.makeEntrant({ score, money: 250, horse });
        await giveRank(entrant.horse.id, 'accomplished', conformationScope);
        await conformation.enter(show, entrant);
        entrants.push(entrant);
      }
      return entrants;
    };
    const five = await enterClass(8, [95, 80, 65, 50, 35]);
    const four = await enterClass(1, [95, 80, 65, 50]);
    await conformation.close(show);
    const event = { showId: show.id, entrants: [...five, ...four] };
    expect(await coinsOf(event)).toBe(2250);

    await executeConformationShow(show.id, { now: new Date(), rng: evenLuck });

    const walletsOf = entrants => Promise.all(entrants.map(({ owner }) => moneyOf(owner.id)));
    expect(await walletsOf(five)).toEqual([625, 375, 250, 0, 0]);
    expect(await walletsOf(four)).toEqual([500, 300, 200, 0]);
    await expectNothingHeld(event);
    expect(await titlesOf(event.entrants)).toEqual([
      {
        horseId: five[0].horse.id,
        awardKey: 'championship/conformation/Conformation',
        prestigeAwarded: 50,
      },
    ]);
  }, 180000);
});

describe('events nobody entered', () => {
  it('ridden and Conformation end with nothing held, and the next week still opens', async () => {
    for (const key of ['qualifier/2041-06-03/ridden/Reining', 'qualifier/2041-06-03/conformation/Conformation']) {
      const { id: showId } = await takeEntries(key);
      await ridden.funded.close(showId);
      expect(await run({ showId })).toBeNull();
      await expectNothingHeld({ showId });
      expect(await resultsOf({ showId })).toEqual([]);
    }

    expect((await runMajorEvents({ now: nextMondayNight, firstMondays })).opened).toHaveLength(50);
  }, 120000);
});
