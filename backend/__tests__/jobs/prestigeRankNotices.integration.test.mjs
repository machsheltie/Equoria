/**
 * Equoria-bh5ex: one bell notice per horse per morning when it has reached a new Prestige rank,
 * naming the highest (Q-DESK-1158 A). The nightly job sends it from the permanent rank rows, each
 * of which remembers that its owner was told.
 *
 * Real database, real job, no mocks. The notices are always handed their horses: without them they
 * tell every player in the game.
 *
 * Game-wide suite lock exclusive: some tests lock the whole table of ranks or of notices.
 *
 * @gameWideLock exclusive
 */

import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { subscribeUserEvents } from '../../services/eventBus.mjs';
import { checkMemory, createPrestigeStable, rankNamesOf, ranksOf } from '../helpers/prestigeRankStore.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../helpers/rowLockBarrier.mjs';
import { catchUpHorsePrestigeRanks, tellOwnersOfPrestigeRanks } from '../../modules/horses/index.mjs';
import {
  championship,
  inHand,
  jumping as showJumping,
  points,
  qualifier,
} from '../../modules/horses/__tests__/prestigeLedgerRows.mjs';

const fx = createPrestigeStable('TestFixture-bh5ex');
const barrierClient = createBarrierClient();

afterEach(checkMemory);

afterAll(async () => {
  try {
    await fx.cleanup(); // ranks go with their horse, notices with their player
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

const tell = (...horses) => tellOwnersOfPrestigeRanks({ horseIds: horses.map(({ id }) => id) });
const nightly = (...horses) => cronJobService.runPrestigeRankCatchUp({ horseIds: horses.map(({ id }) => id) });
const told = (ownersTold, failed = []) => ({ ownersTold, failed });

/** What the player's bell holds, in the order it was written. */
const noticesOf = async player =>
  (
    await prisma.notification.findMany({ where: { userId: player.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  ).map(({ type, payload, isRead }) => ({ type, payload, isRead }));
const notice = (horse, rank, kind = {}) => ({
  type: 'prestigeRankReached',
  payload: { horseId: horse.id, horseName: horse.name, showType: null, discipline: null, rank, ...kind },
  isRead: false,
});
const untoldOf = async horse => (await ranksOf(horse.id)).filter(rank => rank.ownerToldAt === null);

/** Results the horse has, and the ranks they complete, as a show leaves them in the night. */
async function reach(horse, ...results) {
  await fx.seed(horse, ...results);
  await catchUpHorsePrestigeRanks({ horseIds: [horse.id] });
}

/** A player with a horse that has these results and their ranks, and no word of them yet. */
async function stable(...results) {
  const owner = await fx.makePlayer();
  const horse = await fx.makeHorse(owner);
  await reach(horse, ...results);
  return { owner, horse };
}
const sellTo = (horse, buyer) => prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer?.id ?? null } });

describe('the notice of a new Prestige rank', () => {
  it('is one for the whole night, names the highest rank, and marks every rank as told', async () => {
    // Dressage and Show Jumping stay lower than the whole career does.
    const { owner, horse } = await stable(
      points(1500),
      qualifier(1),
      points(1500, showJumping),
      championship(1, showJumping),
    );
    const names = await rankNamesOf(horse.id);
    expect(names).toContain('overall distinguished');
    expect(names).toContain('ridden/Dressage accomplished');
    expect(names).not.toContain('overall elite');
    expect(names).not.toContain('ridden/Dressage distinguished');

    expect(await tell(horse)).toEqual(told(1));
    expect(await noticesOf(owner)).toEqual([notice(horse, 'distinguished')]);
    expect(await untoldOf(horse)).toEqual([]);
  }, 60000);

  it('names the kind of competition when the highest rank is there', async () => {
    // Fifteen points are a rank in hand, and none over the whole career.
    const { owner, horse } = await stable(points(15, inHand));
    expect(await rankNamesOf(horse.id)).toEqual(['conformation/Conformation recognized']);
    await tell(horse);
    expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized', inHand)]);
  }, 60000);

  it('names the overall rank when a kind of competition reached the same one', async () => {
    const { owner, horse } = await stable(points(300));
    expect((await rankNamesOf(horse.id)).toSorted()).toEqual(['overall recognized', 'ridden/Dressage recognized']);
    await tell(horse);
    expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized')]);
  }, 60000);

  it('names only what is new, also when the overall rank was told before', async () => {
    const { owner, horse } = await stable(points(300));
    await tell(horse);
    await reach(horse, points(300, showJumping));
    expect(await tell(horse)).toEqual(told(1));
    expect(await noticesOf(owner)).toEqual([
      notice(horse, 'recognized'),
      notice(horse, 'recognized', { showType: 'ridden', ...showJumping }),
    ]);
  }, 60000);

  it('is one for each horse of a player', async () => {
    const { owner, horse } = await stable(points(300));
    const second = await fx.makeHorse(owner);
    await reach(second, points(300));
    expect(await tell(horse, second)).toEqual(told(2));
    expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized'), notice(second, 'recognized')]);
  }, 60000);

  it('reaches an open page at once', async () => {
    const { owner, horse } = await stable(points(300));
    const heard = [];
    const stop = subscribeUserEvents(owner.id, event => heard.push(event));
    try {
      await tell(horse);
    } finally {
      stop();
    }
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      type: 'prestigeRankReached',
      payload: notice(horse, 'recognized').payload,
    });
  }, 60000);
});

describe('once for each rank', () => {
  it('a second run sends nothing more', async () => {
    const { owner, horse } = await stable(points(300));
    expect(await tell(horse)).toEqual(told(1));
    const marked = await ranksOf(horse.id);
    expect(await tell(horse)).toEqual(told(0));
    expect(await noticesOf(owner)).toHaveLength(1);
    expect(await ranksOf(horse.id)).toEqual(marked);
  }, 60000);

  it('two runs at once send one', async () => {
    const { owner, horse } = await stable(points(300));
    const reports = await raceBehindLock(barrierClient, horseRowLock(horse.id), [() => tell(horse), () => tell(horse)]);
    expect(reports.map(({ ownersTold }) => ownersTold).toSorted()).toEqual([0, 1]);
    expect(reports.flatMap(({ failed }) => failed)).toEqual([]);
    expect(await noticesOf(owner)).toHaveLength(1);
  }, 60000);

  it('tells only the horses it is handed; an empty list is nobody', async () => {
    const [asked, other] = [await stable(points(300)), await stable(points(300))];
    expect(await tellOwnersOfPrestigeRanks({ horseIds: [] })).toEqual(told(0));
    expect(await tell(asked.horse)).toEqual(told(1));
    expect(await noticesOf(other.owner)).toEqual([]);
    expect(await untoldOf(other.horse)).toHaveLength(2);
    await expect(tellOwnersOfPrestigeRanks({ horseIds: undefined })).rejects.toThrow(TypeError);
  }, 60000);
});

describe('the mark and the notice', () => {
  /** Make Postgres refuse one write until the returned function is called. */
  async function refuse(table, { constraint = '', event, timing = '' }, condition) {
    const name = `bh5ex_refused_${randomBytes(4).toString('hex')}`;
    const drop = async () => {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON "${table}"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
    };
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION ${name}() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'injected test failure (bh5ex)'; END $$ LANGUAGE plpgsql`);
    try {
      await prisma.$executeRawUnsafe(`
        CREATE ${constraint} TRIGGER ${name} ${event} ON "${table}" ${timing}
        FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION ${name}()`);
    } catch (error) {
      await drop();
      throw error;
    }
    return drop;
  }

  it.each([
    [
      'the notice cannot be written',
      ({ owner }) => refuse('Notification', { event: 'BEFORE INSERT' }, `NEW."userId" = '${owner.id}'`),
    ],
    [
      // Refused at commit, so after the notice is written.
      'the mark cannot be stored',
      ({ horse }) =>
        refuse(
          'horse_prestige_ranks',
          { constraint: 'CONSTRAINT', event: 'AFTER UPDATE', timing: 'DEFERRABLE INITIALLY DEFERRED' },
          `NEW."horseId" = ${horse.id}`,
        ),
    ],
  ])(
    'are stored together or not at all: %s',
    async (_what, refusalOf) => {
      const made = await stable(points(300));
      const { owner, horse } = made;
      const allow = await refusalOf(made);
      try {
        const { ownersTold, failed } = await tell(horse);
        expect(ownersTold).toBe(0);
        expect(failed.map(({ horseId }) => horseId)).toEqual([horse.id]);
        expect(await noticesOf(owner)).toEqual([]);
        expect(await untoldOf(horse)).toHaveLength(2);
      } finally {
        await allow();
      }
      expect(await tell(horse)).toEqual(told(1));
      expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized')]);
    },
    60000,
  );
});

describe('ranks from before the notices', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const migration = readFileSync(
    path.resolve(
      here,
      '../../../packages/database/prisma/migrations/20270103170000_horse_prestige_rank_told/migration.sql',
    ),
    'utf8',
  );
  const statements = migration
    .replace(/^--.*$/gm, '')
    .split(';')
    .map(sql => sql.trim())
    .filter(Boolean);
  class RollBack extends Error {}

  it('the migration marks every rank already held, and leaves a later one without a mark', async () => {
    const { horse } = await stable(points(300));
    let held;
    let later;
    await expect(
      prisma.$transaction(
        async tx => {
          // The table as it was before the migration, which then runs as it stands in the file.
          await tx.$executeRawUnsafe('ALTER TABLE "horse_prestige_ranks" DROP COLUMN "ownerToldAt"');
          for (const sql of statements) {
            await tx.$executeRawUnsafe(sql);
          }
          held = await tx.$queryRaw`
            SELECT "ownerToldAt" FROM "horse_prestige_ranks" WHERE "horseId" = ${horse.id}`;
          // As the server still running during the update writes it: without the column.
          later = await tx.$queryRaw`
            INSERT INTO "horse_prestige_ranks" ("horseId", "scopeKey", "showType", "discipline",
              "rank", "prestigeTotal", "evidence", "rulesVersion", "reachedAt")
            VALUES (${horse.id}, 'ridden/Reining', 'ridden', 'Reining', 'recognized', 100, '{}',
              'seeded', CURRENT_TIMESTAMP)
            RETURNING "ownerToldAt"`;
          throw new RollBack();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(RollBack);
    expect(held.map(({ ownerToldAt }) => ownerToldAt !== null)).toEqual([true, true]);
    expect(later).toEqual([{ ownerToldAt: null }]);
  }, 60000);

  it('a rank marked so is never announced, and a rank reached after it is', async () => {
    const { owner, horse } = await stable(points(300));
    await prisma.horsePrestigeRank.updateMany({
      where: { horseId: horse.id },
      data: { ownerToldAt: new Date() },
    });
    await nightly(horse);
    expect(await noticesOf(owner)).toEqual([]);

    await reach(horse, qualifier(1, { points: 700 }));
    await nightly(horse);
    expect(await noticesOf(owner)).toEqual([notice(horse, 'accomplished')]);
  }, 60000);
});

describe('who is told', () => {
  it('the owner of the morning, when the horse was sold in the night', async () => {
    const { owner: seller, horse } = await stable(points(300));
    const buyer = await fx.makePlayer();
    await sellTo(horse, buyer);
    expect(await tell(horse)).toEqual(told(1));
    expect(await noticesOf(buyer)).toEqual([notice(horse, 'recognized')]);
    expect(await noticesOf(seller)).toEqual([]);
  }, 60000);

  it('nobody, when nobody owns the horse, and a later owner is not told of it either', async () => {
    const { owner, horse } = await stable(points(300));
    await sellTo(horse, null);
    expect(await tell(horse)).toEqual(told(0));
    expect(await untoldOf(horse)).toEqual([]);

    await sellTo(horse, owner);
    expect(await tell(horse)).toEqual(told(0));
    expect(await noticesOf(owner)).toEqual([]);
  }, 60000);

  it('a horse sold while its notice waits is left for the next run, which tells the buyer', async () => {
    const { owner: seller, horse } = await stable(points(300));
    const buyer = await fx.makePlayer();
    let holder;
    const barrier = await holdLock(barrierClient, tx => {
      holder = tx;
      return horseRowLock(horse.id)(tx);
    });
    const running = tell(horse);
    try {
      await barrier.waitForQueued(1);
      await holder.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    } finally {
      await barrier.release();
    }
    expect(await running).toEqual(told(0));
    expect(await noticesOf(seller)).toEqual([]);
    expect(await untoldOf(horse)).toHaveLength(2);

    expect(await tell(horse)).toEqual(told(1));
    expect(await noticesOf(buyer)).toEqual([notice(horse, 'recognized')]);
  }, 60000);

  it('waits for a player who is busy without holding the horse, as a trainer hire needs it', async () => {
    const { owner, horse } = await stable(points(300));
    let holder;
    const barrier = await holdLock(barrierClient, tx => {
      holder = tx;
      return tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`;
    });
    const running = tell(horse);
    try {
      await barrier.waitForQueued(1);
      // The hire's next step: player first, then the horse. NOWAIT fails if the notice has it.
      await holder.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horse.id} FOR UPDATE NOWAIT`;
    } finally {
      await barrier.release();
    }
    expect(await running).toEqual(told(1));
    expect(await noticesOf(owner)).toHaveLength(1);
  }, 60000);
});

describe('a player or horse that stays busy', () => {
  it.each([
    [
      'player',
      ({ owner }) =>
        tx =>
          tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`,
    ],
    ['horse', ({ horse }) => horseRowLock(horse.id)],
  ])(
    '%s: does not hold up the others, and is told by the next run',
    async (_what, lockOf) => {
      const [busy, next] = [await stable(points(300)), await stable(points(300))];
      const barrier = await holdLock(barrierClient, lockOf(busy));
      try {
        const { ownersTold, failed } = await tell(busy.horse, next.horse);
        expect(ownersTold).toBe(1);
        expect(failed.map(({ horseId }) => horseId)).toEqual([busy.horse.id]);
        expect(await noticesOf(next.owner)).toHaveLength(1);
      } finally {
        await barrier.release();
      }
      expect(await untoldOf(busy.horse)).toHaveLength(2);
      expect(await tell(busy.horse, next.horse)).toEqual(told(1));
      expect(await noticesOf(busy.owner)).toEqual([notice(busy.horse, 'recognized')]);
    },
    60000,
  );
});

describe('the nightly job', () => {
  /** Cancel the one session queued behind the barrier, as a dropped connection would end it. */
  async function cancelWaiting(barrier) {
    await barrier.waitForQueued(1);
    const [waiting] = await blockedSessionPids(barrierClient, barrier.pid);
    await barrierClient.$queryRaw`SELECT pg_cancel_backend(${waiting}::int)`;
  }
  const outcome = running =>
    running.then(
      () => 'success',
      error => error.message,
    );

  it('tells once of a rank it has only just given', async () => {
    const owner = await fx.makePlayer();
    const horse = await fx.makeHorse(owner);
    await fx.seed(horse, points(300));
    await nightly(horse);
    await nightly(horse);
    expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized')]);
  }, 60000);

  it('still tells the others when a horse cannot be judged, and reports that horse', async () => {
    const { owner, horse } = await stable(points(300));
    const broken = await fx.makeHorse(owner);
    await fx.seed(broken, points(300, { discipline: 'Dresage' }));
    await expect(nightly(broken, horse)).rejects.toThrow(new RegExp(`judged: 1\\. First, horse ${broken.id}: `));
    expect(await noticesOf(owner)).toEqual([notice(horse, 'recognized')]);
  }, 60000);

  it('one horse that fails stops no other, is named, and is told the next night', async () => {
    const [first, second] = [await stable(points(300)), await stable(points(300))];
    const barrier = await holdLock(barrierClient, horseRowLock(first.horse.id));
    const running = outcome(nightly(first.horse, second.horse));
    try {
      await cancelWaiting(barrier);
      expect(await running).toMatch(
        new RegExp(`owners could not be told of a Prestige rank: 1\\. First, horse ${first.horse.id}: `),
      );
    } finally {
      await barrier.release();
    }
    expect(await noticesOf(first.owner)).toEqual([]);
    expect(await untoldOf(first.horse)).toHaveLength(2);
    expect(await noticesOf(second.owner)).toHaveLength(1);

    await nightly(first.horse, second.horse);
    expect(await noticesOf(first.owner)).toHaveLength(1);
    expect(await noticesOf(second.owner)).toHaveLength(1);
  }, 60000);

  it('names a horse that cannot be judged beside one whose owner cannot be told', async () => {
    const { owner, horse } = await stable(points(300));
    const broken = await fx.makeHorse(owner);
    await fx.seed(broken, points(300, { discipline: 'Dresage' }));
    const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
    const running = outcome(nightly(broken, horse));
    try {
      await cancelWaiting(barrier);
      const message = await running;
      expect(message).toMatch(new RegExp(`judged: 1\\. First, horse ${broken.id}: `));
      expect(message).toMatch(new RegExp(`told of a Prestige rank: 1\\. First, horse ${horse.id}: `));
    } finally {
      await barrier.release();
    }
    expect(await noticesOf(owner)).toEqual([]);
  }, 60000);
});
