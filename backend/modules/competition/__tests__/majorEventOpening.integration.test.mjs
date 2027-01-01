/**
 * One call opens a week's major events (Equoria-3siaj.5; owner rulings Q-DESK-771, 801, 1061,
 * 1062, 1063 and 487).
 *
 * Real code and the real database, no mocks. The line-up, fees and dates are typed in from the
 * rulings, never read from the rules file. Every week here lies in 2034, which belongs to this
 * file. A run that was killed leaves its shows behind, so they are cleared before each case too.
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { openMajorEvents } from '../shows/majorEventService.mjs';
import { openWeeklyConformationShows } from '../shows/weeklyConformationShowService.mjs';

const fixturePrefix = 'TestFixture-3siaj5';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

/** Q-DESK-1061: "every discipline and in Conformation". The 24 disciplines, typed in. */
const ridden = [
  'Western Pleasure',
  'Reining',
  'Cutting',
  'Barrel Racing',
  'Roping',
  'Team Penning',
  'Rodeo',
  'Hunter',
  'Saddleseat',
  'Endurance',
  'Eventing',
  'Dressage',
  'Show Jumping',
  'Vaulting',
  'Polo',
  'Cross Country',
  'Combined Driving',
  'Fine Harness',
  'Gaited',
  'Gymkhana',
  'Steeplechase',
  'Racing',
  'Harness Racing',
  'Pleasure Driving',
];

// Monday June 5, 2034, 00:45 Eastern (EDT, UTC-4): the first week's first run.
const firstMonday = new Date('2034-06-05T04:00:00.000Z');
const mondayRun = new Date('2034-06-05T04:45:00.000Z');
const laterRun = new Date('2034-06-06T04:45:00.000Z');
const nextMondayRun = new Date('2034-06-12T04:45:00.000Z');
const weeklyOnly = { weekly: firstMonday, invitational: null };

const run = (now = mondayRun, firstMondays = weeklyOnly) => openMajorEvents({ now, firstMondays });

const dressageKey = 'qualifier/2034-06-05/ridden/Dressage';
const dressageName = 'Dressage Qualifier, week of June 5, 2034';

/** The shared client leaves class and key out of a row, so they are named here. */
const eventSelect = {
  id: true,
  name: true,
  prestigeEventClass: true,
  prestigeOccurrenceKey: true,
  showType: true,
  discipline: true,
  levelMin: true,
  levelMax: true,
  entryFee: true,
  prize: true,
  prizeEscrow: true,
  feeEscrow: true,
  status: true,
  openDate: true,
  closeDate: true,
  runDate: true,
  hostUserId: true,
  createdByUserId: true,
  createdByClubId: true,
};
const eventsOfMonday = date =>
  prisma.show.findMany({
    where: { prestigeOccurrenceKey: { contains: `/${date}/` } },
    select: eventSelect,
    orderBy: { id: 'asc' },
  });
const storedEvents = () => eventsOfMonday('2034-06-05');
const eventOf = key => prisma.show.findFirst({ where: { prestigeOccurrenceKey: key }, select: eventSelect });
const idsOf = shows => shows.map(({ id }) => id).sort((a, b) => a - b);

/** What a week that opened at `openDate` must hold, one row for each show. */
function expectedWeek({ monday, weekOf, openDate, closeDate }) {
  const competitions = [...ridden.map(name => ['ridden', name]), ['conformation', 'Conformation']];
  const kinds = [
    ['qualifier', 'Qualifier', 100],
    ['championship', 'Championship', 250],
  ];
  return kinds.flatMap(([eventClass, word, entryFee]) =>
    competitions.map(([showType, discipline]) => ({
      name: `${discipline} ${word}, week of ${weekOf}`,
      prestigeEventClass: eventClass,
      prestigeOccurrenceKey: `${eventClass}/${monday}/${showType}/${discipline}`,
      showType,
      discipline,
      levelMin: 1,
      levelMax: 999,
      entryFee,
      prize: 0,
      prizeEscrow: 0,
      feeEscrow: 0,
      status: 'open',
      openDate,
      closeDate,
      runDate: closeDate,
      hostUserId: null,
      createdByUserId: null,
      createdByClubId: null,
    })),
  );
}
const byKey = (a, b) => (a.prestigeOccurrenceKey < b.prestigeOccurrenceKey ? -1 : 1);
const withoutIds = shows => shows.map(({ id: _id, ...show }) => show).sort(byKey);

async function playerShow(name) {
  const suffix = randomBytes(4).toString('hex');
  const { user } = await createTestUser({
    username: `${fixturePrefix}-${suffix}`,
    email: `${fixturePrefix}-${suffix}@example.com`,
  });
  return prisma.show.create({
    data: {
      name,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 1,
      entryFee: 10,
      prize: 100,
      runDate: new Date('2034-06-09T04:00:00.000Z'),
      createdByUserId: user.id,
      hostUserId: user.id,
    },
  });
}

/** A Dressage row the way a second server would write it, for a test to hold or to misfile. */
const dressageRow = (extra = {}) => ({
  name: `${fixturePrefix}-other-${tag}`,
  discipline: 'Dressage',
  levelMin: 1,
  levelMax: 999,
  entryFee: 100,
  prize: 0,
  runDate: nextMondayRun,
  openDate: mondayRun,
  closeDate: nextMondayRun,
  prestigeEventClass: 'qualifier',
  prestigeOccurrenceKey: dressageKey,
  ...extra,
});

/** Every show of a 2034 week, by what is never renamed, and players' shows that hold a name. */
const clearShows = () =>
  prisma.show.deleteMany({
    where: {
      OR: [
        { prestigeOccurrenceKey: { contains: '/2034-' } },
        { weeklyConformationSlot: { startsWith: '2034-' } },
        { name: { startsWith: 'Dressage Qualifier, week of June 5, 2034' } },
        { name: { startsWith: fixturePrefix } },
      ],
    },
  });

beforeEach(clearShows);
afterAll(async () => {
  cleanup.add(clearShows, 'shows of 2034');
  cleanup.add(() => cleanupTestData(), 'cleanupTestData');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 60000);

describe("a week's line-up", () => {
  it('is 25 Qualifiers at 100 EQ and 25 Championships at 250 EQ, each stored with its class and its own key', async () => {
    const { weekStart, opened } = await run();

    const stored = await storedEvents();
    expect(stored).toHaveLength(50);
    const classAndFee = stored.map(show => `${show.prestigeEventClass} ${show.entryFee}`);
    expect(classAndFee.filter(text => text === 'qualifier 100')).toHaveLength(25);
    expect(classAndFee.filter(text => text === 'championship 250')).toHaveLength(25);
    for (const show of stored) {
      expect(show.prestigeOccurrenceKey).toBe(
        `${show.prestigeEventClass}/2034-06-05/${show.showType}/${show.discipline}`,
      );
    }
    expect(withoutIds(stored)).toEqual(
      expectedWeek({
        monday: '2034-06-05',
        weekOf: 'June 5, 2034',
        openDate: mondayRun,
        closeDate: nextMondayRun,
      }).sort(byKey),
    );
    expect(weekStart).toEqual(firstMonday);
    expect(idsOf(opened)).toEqual(idsOf(stored));
  });

  it('opened on Tuesday closes the next Tuesday, and the next Monday still opens its own', async () => {
    const tuesday = new Date('2034-06-06T18:20:00.000Z');
    await run(tuesday);

    expect(withoutIds(await storedEvents())).toEqual(
      expectedWeek({
        monday: '2034-06-05',
        weekOf: 'June 5, 2034',
        openDate: tuesday,
        closeDate: new Date('2034-06-13T18:20:00.000Z'),
      }).sort(byKey),
    );
    expect((await run(nextMondayRun)).opened).toHaveLength(50);
    expect(await eventsOfMonday('2034-06-12')).toHaveLength(50);
  });

  it.each([
    // March 12, 2034 is a 23-hour day: 00:45 Eastern is 05:45Z before it and 04:45Z after it.
    ['forward', '2034-03-06', 'March 6, 2034', '2034-03-06T05:45:00.000Z', '2034-03-13T04:45:00.000Z'],
    // November 5, 2034 is a 25-hour day.
    ['back', '2034-10-30', 'October 30, 2034', '2034-10-30T04:45:00.000Z', '2034-11-06T05:45:00.000Z'],
  ])('closes at the same Eastern time when the clocks go %s', async (_, monday, weekOf, opens, closes) => {
    await run(new Date(opens), { weekly: new Date('2034-01-02T05:00:00.000Z'), invitational: null });

    expect(withoutIds(await eventsOfMonday(monday))).toEqual(
      expectedWeek({ monday, weekOf, openDate: new Date(opens), closeDate: new Date(closes) }).sort(byKey),
    );
  });
});

describe('before there is anything to open', () => {
  const eventsOf2034 = () => prisma.show.count({ where: { prestigeOccurrenceKey: { contains: '/2034-' } } });

  it('nothing opens in the last second before the first Monday, and the week opens in the next', async () => {
    expect((await run(new Date('2034-06-05T03:59:59.000Z'))).opened).toEqual([]);
    expect(await eventsOf2034()).toBe(0);

    expect((await run(firstMonday)).opened).toHaveLength(50);
  });

  it('nothing opens while no first Monday is set', async () => {
    expect((await run(mondayRun, { weekly: null, invitational: null })).opened).toEqual([]);
    expect(await eventsOf2034()).toBe(0);
  });

  it.each([
    ['no dates', undefined],
    ['a date left out', { weekly: firstMonday }],
    ['a first day that is a Tuesday', { weekly: new Date('2034-06-06T04:00:00.000Z'), invitational: null }],
  ])('%s is refused, with nothing opened', async (_, firstMondays) => {
    await expect(openMajorEvents({ now: mondayRun, firstMondays })).rejects.toThrow();
    expect(await eventsOf2034()).toBe(0);
  });
});

describe('an event opens once', () => {
  it('a second run, also in the last second of the week, opens none and changes none', async () => {
    await run();
    const first = await storedEvents();

    expect((await run(laterRun)).opened).toEqual([]);
    expect((await run(new Date('2034-06-12T03:59:59.000Z'))).opened).toEqual([]);
    expect(await storedEvents()).toEqual(first);
  });

  it('runs at the same moment open one set between them', async () => {
    const results = await Promise.all([run(), run(), run(), run()]);

    expect(results.flatMap(({ opened }) => opened)).toHaveLength(50);
    expect(new Set((await storedEvents()).map(show => show.name)).size).toBe(50);
    expect(await storedEvents()).toHaveLength(50);
  });

  it('an event another run commits between the look and the write is left to that run', async () => {
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: dressageRow() }));
    const running = run();
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }

    expect((await running).opened).toHaveLength(49);
    expect(await storedEvents()).toHaveLength(50);
    expect((await eventOf(dressageKey)).name).toBe(`${fixturePrefix}-other-${tag}`);
  });

  it('a half-opened week is finished, and what was open stays as it was', async () => {
    await run();
    const lost = (await storedEvents()).filter((_, index) => index % 2 === 0);
    await prisma.show.deleteMany({ where: { id: { in: idsOf(lost) } } });
    const kept = await storedEvents();

    const { opened } = await run(laterRun);

    expect(opened.map(show => show.name).sort()).toEqual(lost.map(show => show.name).sort());
    const now = await storedEvents();
    expect(now).toHaveLength(50);
    expect(now.filter(show => kept.some(({ id }) => id === show.id))).toEqual(kept);
  });

  it('a renamed event and a cancelled one are not opened again', async () => {
    await run();
    const [renamed, cancelled] = await storedEvents();
    await prisma.show.update({ where: { id: renamed.id }, data: { name: `${fixturePrefix}-Classic-${tag}` } });
    await prisma.show.update({ where: { id: cancelled.id }, data: { status: 'cancelled' } });

    expect((await run(laterRun)).opened).toEqual([]);
    expect(await storedEvents()).toHaveLength(50);
  });
});

describe("a player's show that holds the name", () => {
  it('stays as it is, and the event opens as "(2)", once', async () => {
    const theirs = await playerShow(dressageName);

    expect((await run()).opened).toHaveLength(50);
    expect((await eventOf(dressageKey)).name).toBe(`${dressageName} (2)`);
    expect(await prisma.show.findUnique({ where: { id: theirs.id } })).toEqual(theirs);
    expect((await run(laterRun)).opened).toEqual([]);
  });

  it('leaves the event the first number that is free', async () => {
    await playerShow(dressageName);
    await playerShow(`${dressageName} (2)`);

    await run();
    expect((await eventOf(dressageKey)).name).toBe(`${dressageName} (3)`);
  });

  it('that a player takes between the look and the write makes the event "(2)"', async () => {
    const { prestigeEventClass: _class, prestigeOccurrenceKey: _key, ...ordinary } = dressageRow();
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: { ...ordinary, name: dressageName } }));
    const running = run();
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }

    expect((await running).opened).toHaveLength(50);
    expect((await eventOf(dressageKey)).name).toBe(`${dressageName} (2)`);
  });
});

describe('one event that cannot open', () => {
  it('does not stop the other 49, is named in the error, and opens with the next run', async () => {
    // Hold the event's key, then cancel the write that waits for it: a real database failure.
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: dressageRow() }));
    const outcome = run().then(
      () => null,
      error => error,
    );
    let undo;
    try {
      await barrier.waitForQueued(1);
      const [writer] = await blockedSessionPids(prisma, barrier.pid);
      await prisma.$queryRaw`SELECT pg_cancel_backend(${writer}::int)`;
      const error = await outcome;
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toContain(dressageName);
      expect(error.message).not.toContain('Championship');
      expect(error.errors).toHaveLength(1);
      const others = await storedEvents();
      expect(others).toHaveLength(49);
      expect(others.map(show => show.prestigeOccurrenceKey)).not.toContain(dressageKey);
    } finally {
      await barrier.release();
      undo = await prisma.show.deleteMany({ where: { name: `${fixturePrefix}-other-${tag}` } });
    }
    expect(undo.count).toBe(1);

    expect((await run(laterRun)).opened.map(show => show.name)).toEqual([dressageName]);
    expect(await storedEvents()).toHaveLength(50);
  });

  it('ends with an error, not in a loop, when a show of another class holds its key', async () => {
    await prisma.show.create({ data: dressageRow({ prestigeEventClass: 'championship' }) });

    await expect(run()).rejects.toThrow(dressageName);
    expect(await storedEvents()).toHaveLength(50); // 49 opened, and the misfiled one.
  });
});

describe('the shows the game already holds', () => {
  it('the weekly Conformation pair still opens beside the two Conformation events, in either order', async () => {
    await run();
    expect((await openWeeklyConformationShows({ now: mondayRun })).opened).toHaveLength(2);

    expect((await openWeeklyConformationShows({ now: nextMondayRun })).opened).toHaveLength(2);
    expect((await run(nextMondayRun)).opened).toHaveLength(50);
  });
});
// title probe
