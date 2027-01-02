/**
 * One call opens the month's Registry Championships (Equoria-2xni0.6).
 *
 * Q-DESK-1082 B: "once a month, for each breed where five different players own a horse that could
 * enter in the same age class"; Q-DESK-1245 A: "on the first Monday of each month"; Q-DESK-1083 A:
 * 250 EQ.
 *
 * Real code and database, no mocks. Every week lies in 2038 or 2039, which belong to this file, and
 * the breeds are the test's own, so no other suite's horse is counted.
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { openRegistryChampionships } from '../shows/registryChampionshipService.mjs';
import { conformationScope, giveRank, riddenScope } from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-2xni06';
const rows = schemaRows(prefix);
const barrierClient = createBarrierClient();

// Monday November 1, 2038, 00:45 Eastern (EDT, UTC-4). The clocks go back on Sunday the 7th.
const firstMonday = new Date('2038-11-01T04:00:00.000Z');
const mondayRun = new Date('2038-11-01T04:45:00.000Z');
const thursdayRun = new Date('2038-11-04T04:45:00.000Z');

/** The names of this file's shows that the call opened. */
async function run(now = mondayRun, first = firstMonday) {
  const { opened } = await openRegistryChampionships({ now, firstMonday: first });
  return opened.map(({ name }) => name).filter(name => name.startsWith(prefix));
}
const nameFor = (breed, week = 'November 1, 2038') => `${breed.name} Registry Championship, week of ${week}`;

const showsOf = breed =>
  prisma.show.findMany({
    where: { registryBreedId: breed.id },
    omit: { prestigeEventClass: false, prestigeOccurrenceKey: false, registryBreedId: false },
    orderBy: { id: 'asc' },
  });

/** A horse that could enter a Registry Championship of its breed at `now`, unless told otherwise. */
async function addHorse(breed, { age = 8, now = mondayRun, rank = 'accomplished', scope, player, ...data } = {}) {
  const owner = player ?? (await rows.player());
  const horse = await rows.horse({
    breedId: breed.id,
    userId: owner.id,
    age,
    dateOfBirth: birthDateForAge(age, now),
    ...data,
  });
  await giveRank(horse.id, rank, scope ?? conformationScope);
  return { horse, owner };
}

async function addHorses(breed, count, options) {
  const added = [];
  for (let i = 0; i < count; i += 1) {
    added.push(await addHorse(breed, options));
  }
  return added;
}

const conduct = (userId, kind) =>
  prisma.conductRecord.create({
    data: {
      userId,
      kind,
      reason: 'registry opening test',
      issuedById: userId,
      issuedByRole: 'owner',
      ...(kind === 'freeze' && { freezeDays: 7, endsAt: new Date('2039-12-01T00:00:00Z') }),
    },
  });

const clearShows = () =>
  prisma.show.deleteMany({
    where: {
      prestigeEventClass: 'registryChampionship',
      OR: [{ prestigeOccurrenceKey: { contains: '/2038-' } }, { prestigeOccurrenceKey: { contains: '/2039-' } }],
    },
  });

beforeEach(async () => {
  await clearShows();
  // The fields of the cases before this one would open again.
  await prisma.horse.deleteMany({ where: { id: { in: rows.ids.horses } } });
});
afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearShows, 'shows of 2038 and 2039');
  cleanup.add(() => rows.cleanUp(), 'players, horses and breeds');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 60000);

describe('a breed with five players in one age class', () => {
  it.each([
    // [the clocks, opens, closes at the same Eastern time seven days later, key date, name date]
    ['back', '2038-11-01T04:45:00.000Z', '2038-11-08T05:45:00.000Z', '2038-11-01', 'November 1, 2038'],
    ['forward', '2039-03-07T05:45:00.000Z', '2039-03-14T04:45:00.000Z', '2039-03-07', 'March 7, 2039'],
  ])('opens one show at 250 EQ for seven days, also when the clocks go %s', async (_, opens, closes, date, week) => {
    const breed = await rows.breed();
    const now = new Date(opens);
    await addHorses(breed, 5, { now });

    expect(await run(now)).toEqual([nameFor(breed, week)]);
    const shows = await showsOf(breed);
    expect(shows).toHaveLength(1);
    expect(shows[0]).toMatchObject({
      name: nameFor(breed, week),
      prestigeEventClass: 'registryChampionship',
      prestigeOccurrenceKey: `registryChampionship/${date}/conformation/${breed.id}`,
      registryBreedId: breed.id,
      showType: 'conformation',
      discipline: 'Conformation',
      entryFee: 250,
      prize: 0,
      prizeEscrow: 0,
      feeEscrow: 0,
      levelMin: 1,
      levelMax: 999,
      status: 'open',
      openDate: now,
      closeDate: new Date(closes),
      runDate: new Date(closes),
      hostUserId: null,
      createdByUserId: null,
      createdByClubId: null,
    });
  });

  it('is counted by the class each horse shows in on the show night', async () => {
    const [veterans, adults] = [await rows.breed(), await rows.breed()];
    await addHorses(veterans, 4, { age: 16 });
    await addHorses(adults, 4, { age: 8 });
    // Both are 14 today and 15, a Veteran, seven days later.
    await addHorse(veterans, { age: 14 });
    await addHorse(adults, { age: 14 });
    expect(await run()).toEqual([nameFor(veterans)]);
  });
});

describe('a breed without them opens nothing', () => {
  it.each([
    ['four players', breed => addHorses(breed, 4)],
    [
      'five horses of four players',
      async breed => {
        const [{ owner }] = await addHorses(breed, 4);
        await addHorse(breed, { player: owner });
      },
    ],
    [
      'five players spread over two age classes',
      async breed => {
        await addHorses(breed, 4, { age: 8 });
        await addHorse(breed, { age: 17 });
      },
    ],
    [
      'a fifth horse below the rank',
      async breed => {
        await addHorses(breed, 4);
        await addHorse(breed, { rank: 'recognized' });
      },
    ],
    [
      'a fifth horse with the rank in another competition',
      async breed => {
        await addHorses(breed, 4);
        await addHorse(breed, { rank: 'legendary', scope: riddenScope('Dressage') });
      },
    ],
  ])('%s', async (_name, fill) => {
    const breed = await rows.breed();
    await fill(breed);
    expect(await run()).toEqual([]);
    // One more player with a horse that counts, and it opens: only the count was missing.
    await addHorse(breed);
    expect(await run()).toEqual([nameFor(breed)]);
  });

  it('a retired horse is not counted', async () => {
    const breed = await rows.breed();
    await addHorses(breed, 4, { age: 18 });
    await addHorse(breed, { age: 21 });
    expect(await run()).toEqual([]);
    await addHorse(breed, { age: 18 });
    expect(await run()).toEqual([nameFor(breed)]);
  });

  it('a horse that its registry does not take is not counted: a Camarillo that is not white', async () => {
    const camarillo = await prisma.breed.findFirstOrThrow({ where: { name: 'Camarillo White Horse' } });
    const coat = allele => ({
      colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: allele },
    });
    await addHorses(camarillo, 4, coat('W4/w'));
    await addHorse(camarillo, coat('w/w'));
    await run();
    expect(await showsOf(camarillo)).toEqual([]);
    await addHorse(camarillo, coat('W4/w'));
    await run();
    expect(await showsOf(camarillo)).toHaveLength(1);
  });

  it('a banned player cannot enter and is not counted; one whose ban was lifted, or who is frozen, is', async () => {
    const breed = await rows.breed();
    const [{ owner: banned }, { owner: frozen }] = await addHorses(breed, 5);
    await conduct(frozen.id, 'freeze');
    await conduct(banned.id, 'ban');
    expect(await run()).toEqual([]);
    await conduct(banned.id, 'lift');
    expect(await run()).toEqual([nameFor(breed)]);
  });
});

describe('the days they open on', () => {
  it("only in the week of the month's first Monday, by the Eastern clock", async () => {
    const breed = await rows.breed();
    await addHorses(breed, 5);
    // Sunday October 31, 23:59 Eastern: already November in UTC.
    expect(await run(new Date('2038-11-01T03:59:59.000Z'), new Date('2038-10-04T04:00:00.000Z'))).toEqual([]);
    // The second Monday of November, and the third.
    expect(await run(new Date('2038-11-08T05:00:00.000Z'))).toEqual([]);
    expect(await run(new Date('2038-11-15T05:45:00.000Z'))).toEqual([]);
    // Sunday November 7, 23:59 Eastern: the same week still, an hour longer since the clocks went back.
    expect(await run(new Date('2038-11-08T04:59:59.000Z'))).toEqual([nameFor(breed)]);
  });

  it('not in a week that begins in one month and ends in the next', async () => {
    const breed = await rows.breed();
    const februaryFirst = new Date('2039-02-01T17:00:00.000Z');
    await addHorses(breed, 5, { now: februaryFirst });
    // January 31, 2039 is a Monday, the fifth of its month.
    expect(await run(new Date('2039-01-31T05:45:00.000Z'))).toEqual([]);
    expect(await run(februaryFirst)).toEqual([]);
    expect(await run(new Date('2039-02-07T05:45:00.000Z'))).toEqual([nameFor(breed, 'February 7, 2039')]);
  });

  it('never while no first Monday is set, and not before it', async () => {
    const breed = await rows.breed();
    await addHorses(breed, 5);
    expect(await run(mondayRun, null)).toEqual([]);
    expect(await run(mondayRun, new Date('2038-12-06T05:00:00.000Z'))).toEqual([]);
    await expect(openRegistryChampionships({ now: mondayRun })).rejects.toThrow(/first registry Monday/);
    expect(await showsOf(breed)).toEqual([]);
  });
});

describe('each event opens once', () => {
  it('a later run opens none again: still open, cancelled and renamed, or its horses sold', async () => {
    const [open, cancelled] = [await rows.breed(), await rows.breed()];
    const field = await addHorses(open, 5);
    await addHorses(cancelled, 5);
    expect(await run()).toHaveLength(2);
    await prisma.show.updateMany({
      where: { registryBreedId: cancelled.id },
      data: { status: 'cancelled', name: `${prefix} renamed ${cancelled.id}` },
    });
    await prisma.horse.updateMany({
      where: { id: { in: field.map(({ horse }) => horse.id) } },
      data: { userId: field[0].owner.id },
    });
    const before = [await showsOf(open), await showsOf(cancelled)];

    expect(await run(thursdayRun)).toEqual([]);
    expect([await showsOf(open), await showsOf(cancelled)]).toEqual(before);
  });

  it('four runs at the same moment open one show for each breed between them', async () => {
    const breeds = [await rows.breed(), await rows.breed()];
    for (const breed of breeds) {
      await addHorses(breed, 5);
    }
    const names = (await Promise.all([run(), run(), run(), run()])).flat();
    expect(names.sort()).toEqual(breeds.map(breed => nameFor(breed)).sort());
    expect((await showsOf(breeds[0])).length).toBe(1);
    expect((await showsOf(breeds[1])).length).toBe(1);
  });

  it('a run that looked before another one wrote leaves the event to it', async () => {
    const breed = await rows.breed();
    await addHorses(breed, 5);
    const other = {
      name: `${prefix} other ${breed.id}`,
      showType: 'conformation',
      discipline: 'Conformation',
      levelMin: 1,
      levelMax: 999,
      entryFee: 250,
      prize: 0,
      runDate: thursdayRun,
      prestigeEventClass: 'registryChampionship',
      prestigeOccurrenceKey: `registryChampionship/2038-11-01/conformation/${breed.id}`,
      registryBreedId: breed.id,
    };
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: other }));
    const running = run();
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    expect(await running).toEqual([]);
    expect((await showsOf(breed)).map(({ name }) => name)).toEqual([other.name]);
  });
});

describe('a later call in the same week is a catch-up', () => {
  it('finishes a run that stopped halfway', async () => {
    const [kept, missing] = [await rows.breed(), await rows.breed()];
    await addHorses(kept, 5);
    await addHorses(missing, 5);
    await run();
    await prisma.show.deleteMany({ where: { registryBreedId: missing.id } });
    expect(await run(thursdayRun)).toEqual([nameFor(missing)]);
    expect(await showsOf(kept)).toHaveLength(1);
  });

  it('also opens a breed that has come to five players since Monday, for a full seven days', async () => {
    const breed = await rows.breed();
    await addHorses(breed, 4);
    expect(await run()).toEqual([]);
    await addHorse(breed, { now: thursdayRun });
    expect(await run(thursdayRun)).toEqual([nameFor(breed)]);
    const [show] = await showsOf(breed);
    expect(show).toMatchObject({
      prestigeOccurrenceKey: `registryChampionship/2038-11-01/conformation/${breed.id}`,
      openDate: thursdayRun,
      closeDate: new Date('2038-11-11T05:45:00.000Z'),
    });
  });
});
