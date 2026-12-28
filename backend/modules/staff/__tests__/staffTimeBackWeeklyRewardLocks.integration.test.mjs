/**
 * Outage time-back: the apply locks every account owed a weekly task reward before it writes
 * (Equoria-m1wpx slice 5, review note on slice 4). The owed rows are written for players the
 * apply has not otherwise locked, while a player's own claim holds that player's account
 * first; the apply now takes those accounts in its one ascending-id lock pass, so a claim
 * and the apply serialise on the same row.
 *
 * Real database, real transactions: a second connection holds the player's row, and the
 * apply's lock pass must wait for it (lock_timeout then ends the wait). The bank-only pass
 * (no weekly accounts) does not wait on that player, which is the case before this change.
 * Suite-owned far-past data: one player created in 2019, one set for the week of 2020-02-03
 * under theme month 2020-02.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { lockApplyAccountsTx } from '../services/timeBackBankClaims.mjs';
import { owedWeeklyRewardPlayers } from '../services/timeBackWeeklyRewards.mjs';

const themeMonthKey = '2020-02';
const window = {
  start: new Date('2020-02-02T17:00:00Z'),
  end: new Date('2020-02-12T17:00:00Z'),
  startDate: '2020-02-02',
  endDate: '2020-02-12',
};
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const setIds = [];
let player;
let owner;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

const makeUser = async (label, createdAt) => {
  const tag = randomBytes(5).toString('hex');
  return prisma.user.create({
    data: {
      email: `testfixture-w5lock-${label}-${tag}@example.com`,
      username: `TestFixture-w5l-${label}-${tag}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Lock',
      lastName: label,
      emailVerified: true,
      settings: {},
      createdAt,
    },
  });
};

/** Hold the player's account row until `release()` is called. */
function holdPlayer(userId) {
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  let locked;
  const ready = new Promise(resolve => {
    locked = resolve;
  });
  const done = prisma.$transaction(
    async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
      locked();
      await gate;
    },
    { timeout: 30000 },
  );
  return { ready, release, done };
}

/** Run one apply lock pass with a short wait; resolves 'locked' or 'waited'. */
async function lockPass(withWeekly) {
  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '800ms'");
      const weekly = withWeekly ? await owedWeeklyRewardPlayers(tx, window) : null;
      await lockApplyAccountsTx(tx, owner.id, window, weekly);
    });
    return 'locked';
  } catch (error) {
    if (/55P03|lock timeout|canceling statement due to lock/i.test(String(error?.message))) {
      return 'waited';
    }
    throw error;
  }
}

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  owner = await makeUser('owner', new Date('2019-01-05T12:00:00Z'));
  player = await makeUser('player', new Date('2019-01-05T12:00:00Z'));
  cleanup.add(async () => {
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey });
    await deleteUsersInLockOrder([owner.id, player.id]);
  }, 'weekly lock fixtures');
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'Latch Fair', status: 'published', publishedAt: new Date() },
  });
  const set = await makeWeeklySet(prisma, {
    weekKey: '2020-02-03',
    themeId: theme.id,
    unlockCount: 1,
    entries: [['trainHorse', 1]],
  });
  setIds.push(set.id);
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('time-back apply: the accounts owed a weekly reward are locked first', () => {
  it('names the player as owed the covered week, and nobody for a window with no week inside', async () => {
    expect(await owedWeeklyRewardPlayers(prisma, window)).not.toBeNull();
    expect(
      await owedWeeklyRewardPlayers(prisma, {
        start: new Date('2020-02-04T17:00:00Z'),
        end: new Date('2020-02-06T17:00:00Z'),
        startDate: '2020-02-04',
        endDate: '2020-02-06',
      }),
    ).toBeNull();
  });

  it('waits for a player whose account another transaction holds (a claim in flight)', async () => {
    const holder = holdPlayer(player.id);
    await holder.ready;
    try {
      expect(await lockPass(true)).toBe('waited');
    } finally {
      holder.release();
      await holder.done;
    }
  });

  it('takes the player once the account is free', async () => {
    expect(await lockPass(true)).toBe('locked');
  });

  it('a bank-only pass (the behaviour before this change) never waits on that player', async () => {
    const holder = holdPlayer(player.id);
    await holder.ready;
    try {
      expect(await lockPass(false)).toBe('locked');
    } finally {
      holder.release();
      await holder.done;
    }
  });
});
