/**
 * The hand-run purge of leaked test accounts beside the running game (Equoria-cv50k).
 *
 * It holds an account and then waits for that player's horses. A nightly job that already holds
 * one of those horses needs the same account for its next write, so the two used to deadlock:
 * a conformation settlement (it writes a placed horse more than once) and a birth (the foal names
 * the mare's owner). Now the purge takes the nightly-job barrier exclusively, or is refused.
 * It also collects its accounts and horses before its transaction, so it checks them again under
 * lock: a horse sold meanwhile belongs to somebody else, and an account whose e-mail or name was
 * changed meanwhile may be a real player's.
 *
 * Each order is forced, not timed: another connection holds a row both sides need, and the next
 * one starts once the one before it waits. Real HTTP purchase, real jobs under the real job
 * monitor, real DB. The purge is only ever given the case's own fixture ids.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the foaling job over every overdue mare,
 * and the purge is refused while any other file holds the nightly-job barrier.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { settleDueConformationShows } from '../modules/competition/services/conformationShowService.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  readShow,
} from '../modules/competition/__tests__/helpers/conformationPayoutFixtures.mjs';
import { preparePost } from '../modules/staff/__tests__/helpers/staffFixtures.mjs';
import { restoreHold, snapshotHold } from '../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { takeJobBarrierSharedTx } from '../modules/staff/index.mjs';
import { collectDryRunCounts, executeScopedPurge } from '../scripts/purge-leaked-test-fixtures.mjs';
import cronJobService from '../services/cronJobs.mjs';
import foalingJob from '../services/jobs/foalingJob.mjs';
import nightlyShowExecutionJob from '../services/jobs/nightlyShowExecutionJob.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createTestHorse } from '../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, horseRowLock } from './helpers/rowLockBarrier.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const price = 500;
const startedAt = new Date();
const fixtures = createConformationPayoutFixtures('TestFixture-cv50kpurge');
const cleanup = createCleanupTracker();
const soldHorseIds = [];
const mareIds = [];
const busyRefusal = /nightly job is running, or the game is giving back lost days.*nothing was deleted/is;

let barrierClient;
let holdBefore;

beforeAll(async () => {
  barrierClient = createBarrierClient();
  holdBefore = await snapshotHold();
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: {
          jobName: { in: [foalingJob.jobName, nightlyShowExecutionJob.jobName] },
          startedAt: { gte: startedAt },
        },
      }),
    'run logs',
  );
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: soldHorseIds } } }), 'sales');
  cleanup.add(() => prisma.horse.deleteMany({ where: { damId: { in: mareIds } } }), 'foals');
  cleanup.add(() => fixtures.cleanup(), 'players, horses and shows');
  // No row means the jobs run.
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
}, 60_000);

afterAll(() => cleanup.run(), 120_000);

/** What came of it, never a rejection: both sides of a race are always waited for. */
const outcomeOf = promise =>
  Promise.resolve(promise).then(
    value => ({ value }),
    error => ({ error: error.message }),
  );

/** Start `first`, then `second`, each waiting behind `lock`; open it and return both outcomes. */
async function raceInOrder(lock, first, second) {
  const barrier = await holdLock(barrierClient, lock);
  const sent = [];
  try {
    sent.push(outcomeOf(first()));
    await barrier.waitForQueued(1);
    sent.push(outcomeOf(second()));
    await barrier.waitForQueued(2);
  } finally {
    await barrier.release();
    await Promise.all(sent);
  }
  return Promise.all(sent);
}

const accountLock = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
const horseIdsOf = async userId =>
  (await prisma.horse.findMany({ where: { userId }, select: { id: true } })).map(({ id }) => id);
const countOf = async (player, horseIds) => ({
  players: await prisma.user.count({ where: { id: player.id } }),
  horses: await prisma.horse.count({ where: { id: { in: horseIds }, userId: player.id } }),
});

/** A due show whose winner was sold, after it was entered, to the player who is purged. */
async function arrangeSettlement() {
  const { show, entrants } = await fixtures.makeDueShow(3, 100);
  const player = await fixtures.makePlayer();
  const { horse } = entrants[0];
  await prisma.horse.update({ where: { id: horse.id }, data: { userId: player.id } });
  return {
    player,
    horse,
    runJob: () =>
      cronJobService.runWithHeartbeat(
        nightlyShowExecutionJob.jobName,
        () => settleDueConformationShows({ showIds: [show.id], rng: evenLuck }),
        { applyLock: nightlyShowExecutionJob.applyLock },
      ),
    jobResult: 1,
    expectJobDone: async () => expect(await readShow(show.id)).toMatchObject({ status: 'completed' }),
  };
}

/** An overdue mare of the player who is purged; her sire is somebody else's. */
async function arrangeFoaling() {
  const [player, sireOwner] = [await fixtures.makePlayer(), await fixtures.makePlayer()];
  const sire = await createTestHorse({ userId: sireOwner.id, sex: 'Stallion' });
  const horse = await createTestHorse({
    userId: player.id,
    sex: 'Mare',
    inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
    pregnancySireId: sire.id,
  });
  mareIds.push(horse.id);
  return {
    player,
    horse,
    runJob: () => cronJobService.runScheduled(foalingJob),
    jobResult: expect.objectContaining({ errors: [] }),
    expectJobDone: async ({ purgedFirst }) =>
      expect(await prisma.horse.count({ where: { damId: horse.id, userId: player.id } })).toBe(purgedFirst ? 0 : 1),
  };
}

const jobs = [
  ['a conformation settlement', arrangeSettlement],
  ['a birth', arrangeFoaling],
];

describe('the fixture purge and the nightly jobs', () => {
  it('is refused while a job or settlement holds the barrier, and deletes nothing', async () => {
    const player = await fixtures.makePlayer();
    const horse = await createTestHorse({ userId: player.id });
    const purge = () => outcomeOf(executeScopedPurge([player.id], [horse.id]));

    const barrier = await holdLock(barrierClient, tx => takeJobBarrierSharedTx(tx));
    let refused;
    try {
      refused = await purge();
    } finally {
      await barrier.release();
    }

    expect(refused).toEqual({ error: expect.stringMatching(busyRefusal) });
    expect(await countOf(player, [horse.id])).toEqual({ players: 1, horses: 1 });
    // Once it is over, the same purge runs.
    expect(await purge()).toEqual({ value: { deletedUsers: 1 } });
    expect(await countOf(player, [horse.id])).toEqual({ players: 0, horses: 0 });
  }, 120_000);

  it.each(jobs)(
    'is there first: %s waits for it, and both finish',
    async (_job, arrange) => {
      const { player, horse, runJob, jobResult, expectJobDone } = await arrange();

      const [purged, ran] = await raceInOrder(
        accountLock(player.id),
        () => executeScopedPurge([player.id], [horse.id]),
        runJob,
      );

      expect({ purged, ran }).toEqual({ purged: { value: { deletedUsers: 1 } }, ran: { value: jobResult } });
      expect(await countOf(player, [horse.id])).toEqual({ players: 0, horses: 0 });
      await expectJobDone({ purgedFirst: true });
    },
    120_000,
  );

  it.each(jobs)(
    'during %s: refused at once, and the job finishes',
    async (_job, arrange) => {
      const { player, horse, runJob, jobResult, expectJobDone } = await arrange();

      const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
      let running;
      let refused;
      try {
        running = outcomeOf(runJob());
        await barrier.waitForQueued(1);
        refused = await outcomeOf(executeScopedPurge([player.id], [horse.id]));
      } finally {
        await barrier.release();
        await running;
      }

      expect(refused).toEqual({ error: expect.stringMatching(busyRefusal) });
      expect(await running).toEqual({ value: jobResult });
      expect(await countOf(player, [horse.id])).toEqual({ players: 1, horses: 1 });
      await expectJobDone({ purgedFirst: false });
      // The next purge collects again, a new foal included.
      expect(await executeScopedPurge([player.id], await horseIdsOf(player.id))).toEqual({ deletedUsers: 1 });
    },
    120_000,
  );
});

describe('a horse sold after the purge collected it', () => {
  async function arrange() {
    const [seller, buyer] = [await fixtures.makePlayer(), await fixtures.makePlayer(1000)];
    const kept = await createTestHorse({ userId: seller.id });
    const sold = await createTestHorse({ userId: seller.id, forSale: true, salePrice: price });
    soldHorseIds.push(sold.id);
    const token = generateTestToken({ id: buyer.id, email: buyer.email, role: 'user' });
    return {
      seller,
      buyer,
      kept,
      sold,
      collected: await horseIdsOf(seller.id),
      sendPurchase: await preparePost(`/api/v1/marketplace/buy/${sold.id}`, { ...buyer, token }, { price }),
    };
  }

  /** Nothing is deleted: the buyer has the horse and its sale, the seller the other horse. */
  async function expectRefused(purged, { seller, buyer, kept, sold }) {
    expect(purged).toEqual({ error: expect.stringMatching(/nothing was deleted/i) });
    const named = purged.error.match(/\d+/g).map(Number);
    expect(named).toEqual([sold.id]);
    expect(await countOf(buyer, [sold.id])).toEqual({ players: 1, horses: 1 });
    expect(await countOf(seller, [kept.id])).toEqual({ players: 1, horses: 1 });
    expect(await prisma.horseSale.count({ where: { horseId: sold.id, buyerId: buyer.id } })).toBe(1);
  }

  it('before the purge starts: refused, and the buyer keeps the horse', async () => {
    const fixture = await arrange();
    const bought = await fixture.sendPurchase();
    expect([bought.status, bought.body.message]).toEqual([200, expect.any(String)]);

    const purged = await outcomeOf(executeScopedPurge([fixture.seller.id], fixture.collected));

    await expectRefused(purged, fixture);
  }, 120_000);

  it('while the purge waits for the account: refused, and the buyer keeps the horse', async () => {
    const fixture = await arrange();

    // The purchase holds both accounts and waits for the horse; the purge waits for the seller.
    const [bought, purged] = await raceInOrder(horseRowLock(fixture.sold.id), fixture.sendPurchase, () =>
      executeScopedPurge([fixture.seller.id], fixture.collected),
    );

    expect(bought.value?.status).toBe(200);
    await expectRefused(purged, fixture);
  }, 120_000);
});

describe('a horse that joined the account after the purge collected its horses', () => {
  /** Refused in plain words, naming the horse, with nothing deleted; collected afresh, it runs. */
  async function expectRefusedThenPurged(player, collected, joined) {
    const { error } = await outcomeOf(executeScopedPurge([player.id], collected));
    expect(error).toMatch(/nothing was deleted\. run the purge again/i);
    expect(error.match(/\d+/g).map(Number)).toEqual([joined]);
    const horseIds = [...collected, joined];
    expect(await countOf(player, horseIds)).toEqual({ players: 1, horses: horseIds.length });

    expect(await executeScopedPurge([player.id], await horseIdsOf(player.id))).toEqual({ deletedUsers: 1 });
  }

  it('bought: refused in plain words, and the next purge runs', async () => {
    const [seller, buyer] = [await fixtures.makePlayer(), await fixtures.makePlayer(1000)];
    const horse = await createTestHorse({ userId: seller.id, forSale: true, salePrice: price });
    soldHorseIds.push(horse.id);
    const token = generateTestToken({ id: buyer.id, email: buyer.email, role: 'user' });
    const sendPurchase = await preparePost(`/api/v1/marketplace/buy/${horse.id}`, { ...buyer, token }, { price });
    expect((await sendPurchase()).status).toBe(200);

    await expectRefusedThenPurged(buyer, [], horse.id);
  }, 120_000);

  it('born: refused in plain words, and the next purge runs', async () => {
    const { player, horse: mare, runJob, jobResult } = await arrangeFoaling();
    expect(await runJob()).toEqual(jobResult);
    const foal = await prisma.horse.findFirstOrThrow({ where: { damId: mare.id, userId: player.id } });

    await expectRefusedThenPurged(player, [mare.id], foal.id);
  }, 120_000);
});

describe('an account that stopped being a test account after the purge collected it', () => {
  // Each account matches by one thing only, and that is the thing that changes.
  const changes = [
    [
      'its e-mail',
      tag => ({ username: `cv50k-mail-${tag}`, email: `cv50k-mail-${tag}@example.com` }),
      tag => ({ email: `cv50k-mail-${tag}@playequoria.com` }),
    ],
    [
      'its name',
      tag => ({ username: `TestFixture-${tag}`, email: `cv50k-name-${tag}@playequoria.com` }),
      tag => ({ username: `cv50k-name-${tag}` }),
    ],
  ];

  /** The account that changes, and another, collected beside it, that does not. */
  async function arrange(before, after) {
    const tag = randomBytes(5).toString('hex');
    const [changed, other] = [await fixtures.makePlayer(1000, before(tag)), await fixtures.makePlayer()];
    const horses = [await createTestHorse({ userId: changed.id }), await createTestHorse({ userId: other.id })];
    const userIds = [changed.id, other.id];
    const horseIds = horses.map(({ id }) => id);
    const { userIds: matched } = await collectDryRunCounts();
    expect(matched).toEqual(expect.arrayContaining(userIds));
    return {
      changed,
      other,
      horseIds,
      change: client => client.user.update({ where: { id: changed.id }, data: after(tag) }),
      purge: () => outcomeOf(executeScopedPurge(userIds, horseIds)),
    };
  }

  /** Nothing is deleted, and the refusal names the changed account by its id alone. */
  async function expectRefused(purged, { changed, other, horseIds }) {
    expect(purged).toEqual({ error: expect.stringMatching(/nothing was deleted/i) });
    expect(purged.error).toContain(changed.id);
    expect(purged.error).not.toContain(other.id);
    expect(purged.error).not.toMatch(/@|cv50k|TestFixture/i);
    expect(await countOf(changed, horseIds)).toEqual({ players: 1, horses: 1 });
    expect(await countOf(other, horseIds)).toEqual({ players: 1, horses: 1 });
  }

  it.each(changes)(
    '%s changed before the purge starts: refused, and the account stays',
    async (_what, before, after) => {
      const fixture = await arrange(before, after);
      await fixture.change(prisma);

      await expectRefused(await fixture.purge(), fixture);
    },
    120_000,
  );

  it.each(changes)(
    '%s changed while the purge waits for the account: refused, and the account stays',
    async (_what, before, after) => {
      const fixture = await arrange(before, after);

      const barrier = await holdLock(barrierClient, fixture.change);
      let purging;
      try {
        purging = fixture.purge();
        await barrier.waitForQueued(1);
      } finally {
        await barrier.release();
        await purging;
      }

      await expectRefused(await purging, fixture);
    },
    120_000,
  );
});
