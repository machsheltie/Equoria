/**
 * The weekly task recorder takes its lock in the order the actions take theirs
 * (Equoria-m1wpx, slice 6 review B1).
 *
 * The recorder once took a per-player advisory lock before its progress insert. Hosting a show
 * held the host's User row FOR UPDATE and then recorded; a groom press by the same player took
 * the advisory lock first, then needed a key-share on that User row (every foreign-key insert
 * takes one): each waited on the other (40P01). The recorder now locks the player's User row
 * (FOR NO KEY UPDATE) and every caller that locks a horse before any User write locks the
 * player first. Two cases force the interleavings; both must commit with no deadlock.
 *
 * The interleaving is forced, not timed. Each case holds one real row lock on a second client,
 * starts the actions, observes them queued through pg_blocking_pids of the holder only, and
 * releases. Real createShow, real groomHorse, real settleDueConformationShows, real recorder,
 * real equoria_test, no mocks.
 *
 * A current-week set records progress for every player who acts while it exists, so this file
 * holds the game-wide suite lock exclusive, and it runs the nightly conformation pass over
 * every due show (the doctrine check wants a catalogued all-row job in an exclusive file).
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { makeWeeklySet, removeWeeklyFixtures, removeLeftoverWeeklyFixtures } from '../helpers/weeklyTaskFixtures.mjs';
import { createBarrierClient, holdLock, horseRowLock, waitForBlockedSessions } from '../helpers/rowLockBarrier.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { ensureGrowthProfileTx } from '../../services/staffGrowthService.mjs';
import { weeklyTaskWeekKey } from '../../modules/events/index.mjs';
import { groomHorse } from '../../modules/grooms/services/groomCareService.mjs';
import { createShow } from '../../modules/competition/shows/showController.mjs';
import { settleDueConformationShows } from '../../modules/competition/services/conformationShowService.mjs';
import { fakeRes } from '../../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { registerCleanup } from '../../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-m1wpx-lockorder';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-03';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const msPerWeek = 7 * 24 * 60 * 60 * 1000;
const rollbackSignal = new Error('theHolderRollsBack');

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
const groomIds = [];
const setIds = [];
let barrierClient;

afterEach(() => {
  // A leak should fail loudly near 1.5 GB, not take the laptop down (CLAUDE.md memory guard).
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

beforeAll(async () => {
  barrierClient = createBarrierClient();
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({ data: { monthKey: themeMonthKey, name: `${prefix}-theme` } });
  // The recorder reads the set only; the theme stays a draft, so no notice is sent.
  const week = weeklyTaskWeekKey(new Date());
  if (await prisma.weeklyTaskSet.findUnique({ where: { weekKey: week } })) {
    throw new Error(`The current week (${week}) already has a weekly task set in equoria_test`);
  }
  const set = await makeWeeklySet(prisma, {
    weekKey: week,
    themeId: theme.id,
    entries: [
      ['groomDays', 1],
      ['hostShow', 1],
      ['topThreeFinish', 1],
    ],
    unlockCount: 3,
  });
  setIds.push(set.id);

  // Registered in order: weekly rows go first, fixtures after.
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horseXpEvent.deleteMany({ where: { horseId: { in: horseIds } } }), 'horseXp');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'userXp');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: { in: groomIds } } }), 'interactions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'foalActivity');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'assignments');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: { in: groomIds } } }), 'synergies');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  registerCleanup(cleanup, { userIds, horseIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 120000);

// ---- Fixtures ---------------------------------------------------------------

async function makeUser(role) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `TestFixture-lo-${suffix}`,
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Weekly',
      lastName: role,
      money: 5000,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

/** A grown filly with her own groom (a grown horse needs no foal activity for the press). */
async function makeGroomedHorse(owner) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${tag()}`,
      sex: 'Filly',
      dateOfBirth: birthDateForAge(5),
      age: 5,
      userId: owner.id,
      healthStatus: 'Excellent',
      bondScore: 40,
    }),
  });
  horseIds.push(horse.id);
  const groom = await prisma.groom.create({
    data: {
      name: `${prefix}-groom-${tag()}`,
      personality: 'gentle',
      starLevel: 'rookie',
      sessionRate: 40,
      startAge: 20,
      userId: owner.id,
    },
  });
  groomIds.push(groom.id);
  await prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'groom', groom.id));
  await prisma.groomAssignment.create({
    data: { groomId: groom.id, foalId: horse.id, userId: owner.id, isActive: true },
  });
  return { horse, groom };
}

/** A conformation show whose close time has passed, with each player's horse and groom entered. */
async function makeDueConformationShow(entrants) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-cshow-${tag()}`,
      discipline: 'conformation',
      levelMin: 0,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: new Date(),
      closeDate: new Date(Date.now() - 60 * 60 * 1000),
      showType: 'conformation',
    },
  });
  showIds.push(show.id);
  for (const { owner, horse, groom } of entrants) {
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: owner.id, groomId: groom.id },
    });
  }
  return show;
}

/**
 * Hold an UNCOMMITTED show named `name` on the barrier client, then roll it back on release, so
 * a host creating the same name waits at its show insert (after its User row lock) and then
 * succeeds. The held show names no creator: it takes no key-share on the host's User row.
 */
async function holdShowName(name) {
  let release;
  let ready;
  const released = new Promise(resolve => {
    release = resolve;
  });
  const armed = new Promise(resolve => {
    ready = resolve;
  });
  let pid;
  let failure = null;
  const held = barrierClient
    .$transaction(
      async tx => {
        const [row] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
        pid = Number(row.pid);
        const openDate = new Date();
        await tx.show.create({
          data: {
            name,
            discipline: 'Dressage',
            entryFee: 0,
            levelMin: 1,
            levelMax: 1,
            prize: 0,
            runDate: new Date(openDate.getTime() + msPerWeek),
            status: 'open',
            openDate,
            closeDate: new Date(openDate.getTime() + msPerWeek),
            prizeEscrow: 0,
            feeEscrow: 0,
          },
        });
        ready();
        await released;
        throw rollbackSignal;
      },
      { maxWait: 20000, timeout: 120000 },
    )
    .catch(error => {
      if (error !== rollbackSignal) {
        failure = error;
      }
    });
  await Promise.race([
    armed,
    held.then(() => {
      throw failure ?? new Error('the holder ended before it was armed');
    }),
  ]);
  return {
    pid,
    async release() {
      release();
      await held;
      if (failure) {
        throw failure;
      }
    },
  };
}

const kindsFor = async userId =>
  (
    await prisma.weeklyTaskProgress.findMany({
      where: { userId },
      select: { task: { select: { kind: true } } },
    })
  )
    .map(row => row.task.kind)
    .sort();

// ---- The cases ----------------------------------------------------------------

describe('the recorder takes its lock in the order the actions take theirs (Equoria-m1wpx, review B1)', () => {
  it('a groom press queued behind a show being hosted by the same player does not deadlock with it', async () => {
    const player = await makeUser('hostAndGroom');
    const { horse } = await makeGroomedHorse(player);
    const name = `${prefix}-show-${tag()}`;
    const holder = await holdShowName(name);

    const hostRes = fakeRes();
    const hosting = createShow(
      { user: { id: player.id }, body: { name, discipline: 'Dressage', entryFee: 0, level: 1 } },
      hostRes,
    );
    // The host holds its User row and waits at its show insert, behind the holder.
    await waitForBlockedSessions(barrierClient, holder.pid, 1);

    const grooming = groomHorse({ horseId: horse.id, now: new Date() }).then(
      () => 'groomed',
      error => error,
    );
    // The press is queued behind the host as well (transitively behind the holder).
    await waitForBlockedSessions(barrierClient, holder.pid, 2);
    await holder.release();

    await hosting;
    expect(hostRes.statusCode).toBe(201);
    showIds.push(hostRes.body.data.show.id);
    expect(await grooming).toBe('groomed');
    expect(await kindsFor(player.id)).toEqual(['groomDays', 'hostShow']);
  }, 60000);

  it('a conformation settlement holding a player horse and a groom press by that player do not deadlock', async () => {
    // Two entrants; the first horse has the lower id, and a settlement locks its horses in id order.
    const player = await makeUser('settleAndGroom');
    const rival = await makeUser('settleRival');
    const first = await makeGroomedHorse(player);
    const second = await makeGroomedHorse(rival);
    expect(first.horse.id).toBeLessThan(second.horse.id);
    const show = await makeDueConformationShow([
      { owner: player, ...first },
      { owner: rival, ...second },
    ]);

    // Hold the rival's horse: the settlement locks the player's horse, then waits for this one,
    // before it records anything. Without the player's User row locked first, the groom press
    // would take that row and then wait for the horse the settlement holds, and the settlement
    // would wait for the row at its first record.
    const barrier = await holdLock(barrierClient, horseRowLock(second.horse.id));
    let settling;
    let grooming;
    try {
      settling = settleDueConformationShows().then(
        settled => ({ settled }),
        error => ({ error }),
      );
      await barrier.waitForQueued(1);
      grooming = groomHorse({ horseId: first.horse.id, now: new Date() }).then(
        () => 'groomed',
        error => error,
      );
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const settled = await settling;

    expect(settled.error).toBeUndefined();
    expect(settled.settled).toBeGreaterThanOrEqual(1);
    expect(await grooming).toBe('groomed');
    const done = await prisma.show.findUnique({ where: { id: show.id } });
    expect(done.status).toBe('completed');
    expect(await kindsFor(player.id)).toEqual(['groomDays', 'topThreeFinish']);
    expect(await kindsFor(rival.id)).toEqual(['topThreeFinish']);
  }, 90000);
});
