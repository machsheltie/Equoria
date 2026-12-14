/**
 * Shows count toward weekly tasks only with another player's horse in them
 * (Equoria-m1wpx, owner rulings Q-DESK-656 and Q-DESK-658, 2026-12-14).
 *
 * Real DB (equoria_test), real recorder, real Show/ShowEntry/Horse rows, no mocks. The week is
 * far in the future (Monday 2099-02-02, Eastern). Rulings under test:
 *  - a show a player hosts, enters or places in counts toward the entering, hosting and
 *    top-three tasks only when at least one OTHER player's horse is entered in it;
 *  - a top-three finish counts once per show, however many of the player's horses placed.
 * Fixtures are suite-owned and removed by id (fail loud).
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { recordWeeklyTaskProgressTx, readWeeklyTaskProgress } from '../index.mjs';

const prefix = 'TFm1wpxShows';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-02';
const weekKey = '2099-02-02';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const at = (day, hour = 12) => new Date(`2099-02-${String(day).padStart(2, '0')}T${hour}:00:00-05:00`);

const cleanup = createCleanupTracker();
const userIds = [];
const setIds = [];
const showIds = [];
const horseIds = [];
let themeId;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeUser(role) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${suffix}`.slice(0, 30),
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Weekly',
      lastName: role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeHorse(userId) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      userId,
      healthStatus: 'Excellent',
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

async function makeShow(hostId) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${tag()}`,
      discipline: 'Dressage',
      levelMin: 0,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: at(4),
      createdByUserId: hostId,
    },
  });
  showIds.push(show.id);
  return show;
}

const enter = async (show, user) => {
  const horse = await makeHorse(user.id);
  await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: user.id } });
};

const record = (userId, event) => prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, { userId, ...event }));

const counts = async userId => {
  const view = await readWeeklyTaskProgress(prisma, { userId, weekKey });
  return Object.fromEntries(view.progress.tasks.map(task => [task.kind, task.count]));
};

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: `${prefix}-theme` },
  });
  themeId = theme.id;
  const set = await makeWeeklySet(prisma, {
    themeId,
    weekKey,
    unlockCount: 1,
    entries: [
      ['enterShows', 5],
      ['hostShow', 5],
      ['topThreeFinish', 5],
    ],
  });
  setIds.push(set.id);
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(async () => {
    await prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } });
    await prisma.horse.deleteMany({ where: { id: { in: horseIds } } });
    await prisma.show.deleteMany({ where: { id: { in: showIds } } });
  }, 'shows');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('a show counts only with another player’s horse in it (Q-DESK-656)', () => {
  it('a show the host enters alone, or with only their own horses, counts for nothing', async () => {
    const host = await makeUser('soloHost');
    const show = await makeShow(host.id);
    await enter(show, host);
    await enter(show, host);
    await record(host.id, { kind: 'hostShow', showId: show.id, at: at(3) });
    await record(host.id, { kind: 'enterShows', showId: show.id, at: at(3) });
    await record(host.id, { kind: 'topThreeFinish', showId: show.id, placing: 1, resultsAt: at(4) });
    expect(await counts(host.id)).toEqual({ enterShows: 0, hostShow: 0, topThreeFinish: 0 });
  });

  it('once another player’s horse enters, the show counts for the host and for both entrants', async () => {
    const host = await makeUser('host');
    const guest = await makeUser('guest');
    const show = await makeShow(host.id);
    await enter(show, host);
    await record(host.id, { kind: 'hostShow', showId: show.id, at: at(3) });
    await record(host.id, { kind: 'enterShows', showId: show.id, at: at(3) });
    expect(await counts(host.id)).toMatchObject({ enterShows: 0, hostShow: 0 });

    await enter(show, guest);
    await record(guest.id, { kind: 'enterShows', showId: show.id, at: at(3) });
    expect(await counts(host.id)).toMatchObject({ enterShows: 1, hostShow: 1 });
    expect(await counts(guest.id)).toMatchObject({ enterShows: 1, hostShow: 0 });
  });

  it('a host who did not enter counts the show once another player’s horse is in it', async () => {
    const host = await makeUser('absentHost');
    const guest = await makeUser('absentGuest');
    const show = await makeShow(host.id);
    await record(host.id, { kind: 'hostShow', showId: show.id, at: at(3) });
    expect((await counts(host.id)).hostShow).toBe(0);
    await enter(show, guest);
    expect((await counts(host.id)).hostShow).toBe(1);
  });
});

describe('the top-three task counts different shows (Q-DESK-658)', () => {
  it('two of a player’s horses placing in one show count once; a second show counts again', async () => {
    const player = await makeUser('placer');
    const rival = await makeUser('rival');
    const first = await makeShow(rival.id);
    const second = await makeShow(rival.id);
    for (const show of [first, second]) {
      await enter(show, player);
      await enter(show, player);
      await enter(show, rival);
    }
    await record(player.id, { kind: 'topThreeFinish', showId: first.id, placing: 1, resultsAt: at(4) });
    await record(player.id, { kind: 'topThreeFinish', showId: first.id, placing: 2, resultsAt: at(4) });
    expect((await counts(player.id)).topThreeFinish).toBe(1);
    await record(player.id, { kind: 'topThreeFinish', showId: second.id, placing: 3, resultsAt: at(5) });
    expect((await counts(player.id)).topThreeFinish).toBe(2);
  });

  it('a placing in a show with only the player’s own horses does not count', async () => {
    const player = await makeUser('ownOnly');
    const show = await makeShow(player.id);
    await enter(show, player);
    await record(player.id, { kind: 'topThreeFinish', showId: show.id, placing: 1, resultsAt: at(4) });
    expect((await counts(player.id)).topThreeFinish).toBe(0);
  });
});

describe('a top-three row written before the per-show key is re-keyed to its show (Q-DESK-658)', () => {
  async function legacyRow(userId, horseId, show) {
    const result = await prisma.competitionResult.create({
      data: {
        score: 80,
        placement: 1,
        discipline: 'Dressage',
        runDate: at(4),
        showName: show.name,
        horseId,
        showId: show.id,
        entrantUserId: userId,
      },
    });
    const task = await prisma.weeklyTask.findFirst({ where: { setId: setIds[0], kind: 'topThreeFinish' } });
    await prisma.weeklyTaskProgress.create({
      data: { taskId: task.id, userId, subjectKey: `result:${result.id}`, occurredAt: at(4) },
    });
    return result;
  }

  it('two legacy rows from one shared show count once, and a new-key row for it merges with them', async () => {
    const player = await makeUser('legacyPlacer');
    const rival = await makeUser('legacyRival');
    const show = await makeShow(rival.id);
    const horseA = await makeHorse(player.id);
    const horseB = await makeHorse(player.id);
    for (const horse of [horseA, horseB]) {
      await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: player.id } });
    }
    await enter(show, rival);
    await legacyRow(player.id, horseA.id, show);
    await legacyRow(player.id, horseB.id, show);
    expect((await counts(player.id)).topThreeFinish).toBe(1);
    await record(player.id, { kind: 'topThreeFinish', showId: show.id, placing: 2, resultsAt: at(4) });
    expect((await counts(player.id)).topThreeFinish).toBe(1);
  });

  it('a legacy row for a show with only the player’s own horses does not count', async () => {
    const player = await makeUser('legacyOwnOnly');
    const show = await makeShow(player.id);
    const horse = await makeHorse(player.id);
    await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: player.id } });
    await legacyRow(player.id, horse.id, show);
    expect((await counts(player.id)).topThreeFinish).toBe(0);
  });
});
