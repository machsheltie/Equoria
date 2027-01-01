/**
 * Five actions that hold a horse and then need the account of its owner or breeder, each during
 * the undo of a time-back (Equoria-dtzxr).
 *
 * From the second time on that one transaction updates a horse, PostgreSQL checks all its foreign
 * keys again, changed or not, and so takes the accounts of its owner and its breeder. The undo
 * holds the Owner's account, then waits for the horse: a deadlock when the Owner bred the horse,
 * also where the Owner is no party to the action. A sale and a set-age now take those accounts
 * before the horse; the three breedings update the mare once, so they need none.
 *
 * The order is forced, not timed: another connection holds the horse. The action is sent and
 * waits for it, then the undo is sent. Once let go, the action gets the horse first.
 *
 * Three more needed an account they did not hold:
 * - A free booking of the Owner's stallion tells the Owner last (Equoria-f2kol).
 * - A training updated the horse two or three times, so it needed the breeder (Equoria-j480q).
 * - The undo itself updates a horse or show twice and so needs its owner or host, whom a staff
 *   rename held while it waited for that row (`undoFirst`: here the undo gets it first)
 *   (Equoria-nzdvz).
 *
 * Real HTTP, the Owner's real fresh codes, real DB. Apply moves every matching row in the
 * database, so each time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route, restoreHold,
 * the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { atInstant } from '../../../__tests__/helpers/atInstant.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getDisciplineStats } from '../../competition/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  preparePost,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  inGameBeforeTheOutage,
  restoreHold,
  snapshotHold,
  toMinute,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbtwice');
const day = 86_400_000;
const now = Date.now();
/**
 * A 28-day outage, from 29 days ago to yesterday. Each end says which one it is,
 * for the hour that comes twice when the clocks go back.
 */
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  startOccurrence: 'first',
  end: easternWall(toMinute(now - day)),
  endOccurrence: 'second',
};
const startingMoney = 5000;
const salePrice = 1200;
const studFee = 250;
const trainerFee = 200; // a 2-star trainer's price for one training
const horseIds = [];
const showIds = [];
const trainerIds = [];

let holdBefore;
let owner;
let device;
let barrierClient;
let breed;

/** An adult horse, 10 years old, that was in the game before the outage. */
async function adultHorse(player, sex, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-tbtwice-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex,
      age: 10,
      dateOfBirth: gameCalendarDate(new Date(now), -70),
      breedId: breed.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (
      await prisma.timeBack.findMany({
        where: { appliedById: scope(), reversedAt: { not: null } },
        select: { id: true },
      })
    ).map(row => row.id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(
    () => prisma.breedingRecord.deleteMany({ where: { OR: [{ mareOwnerId: scope() }, { stallionOwnerId: scope() }] } }),
    'stud requests',
  );
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: scope() } }), 'ledger rows');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'sales');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'training logs');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: scope() } }), 'audit log');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Shared test breed' },
  });
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

// A new Owner each time: one person may ask for only a few codes an hour.
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
});

// Never leave a time-back applied, also when the test failed before its own undo.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  try {
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

const readHorse = ({ id }) => prisma.horse.findUniqueOrThrow({ where: { id } });
const answerOf = ({ status, body }) => [status, body.message];

/**
 * Runs `work` while the barrier is held, then always opens it and waits for every request in
 * `sent`, also when the work or the opening fails: nothing may still run when the clean-up starts.
 * The first failure is the one thrown.
 */
async function whileHeld(barrier, sent, work) {
  const [worked] = await Promise.allSettled([work()]);
  const [opened] = await Promise.allSettled([barrier.release()]);
  await Promise.allSettled(sent);
  for (const step of [worked, opened]) {
    if (step.status === 'rejected') {
      throw step.reason;
    }
  }
  return worked.value;
}
const makePlayer = (extra = {}) => makeUser('user', { money: startingMoney, ...extra });

/** A player's mare that the Owner bred. */
const mareBredByTheOwner = (player, extra = {}) => adultHorse(player, 'Mare', { breederId: owner.id, ...extra });

/** Apply the outage over HTTP; gives the time-back's number. */
async function applyOutage() {
  const code = await freshCode(owner, device, 'timeBackApply');
  const applied = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
  expect([applied.status, applied.body.message]).toEqual([200, undefined]);
  return applied.body.data.id;
}

/** Her first feed of today, as feeding her records it. */
const feedToday = ({ id }) =>
  prisma.horse.update({ where: { id }, data: { lastFedDate: new Date(), lastFedTier: 'elite' } });

const prepareSetAge = horse => preparePost(`/api/v1/admin/horses/${horse.id}/set-age`, owner, { gameAge: 12 }, device);

/** What each breeding must leave: the mare in foal by him, today's feed counted once. */
const inFoalBy = sire => ({
  pregnancySireId: sire.id,
  inFoalSinceDate: expect.anything(), // not null
  pregnancyFeedingsByTier: { elite: 1 },
});

/** A player's open show, whose close and run dates a time-back both moves. */
async function openShow(host) {
  const made = await prisma.show.create({
    data: {
      name: `TestFixture-tbtwice-${uid()}${uid()}`,
      discipline: 'Dressage',
      closeDate: new Date(now + 5 * day),
      runDate: new Date(now + 7 * day),
      prize: 100,
      entryFee: 10,
      levelMin: 1,
      levelMax: 10,
      status: 'open',
      createdByUserId: host.id,
    },
  });
  showIds.push(made.id);
  return made;
}

/** Sends the rename of a horse or show by this member of staff. */
const prepareRename = (kind, { id }, name, staff) =>
  preparePost(
    `${staffApi}/content/${kind}/${id}/rename`,
    staff.user,
    { name, reason: 'The name breaks the rules' },
    staff.device,
  );

async function moderator() {
  const user = await makeUser('moderator');
  return { user, device: await checkIn(user) };
}

const moneyOf = async ({ id }) =>
  Number((await prisma.user.findUniqueOrThrow({ where: { id }, select: { money: true } })).money);

/** A training in Dressage of a player's horse that the Owner bred, with a 2-star trainer. */
async function dressageTraining(extra = {}) {
  const player = await makePlayer();
  const horse = await mareBredByTheOwner(player, extra);
  const trainer = await prisma.trainer.create({
    data: {
      userId: player.id,
      firstName: 'TestFixture',
      lastName: `tbtwice-${uid()}`,
      personality: 'focused',
      starLevel: 'novice',
      speciality: 'Dressage',
    },
  });
  trainerIds.push(trainer.id);
  await prisma.trainerAssignment.create({
    data: { trainerId: trainer.id, horseId: horse.id, userId: player.id },
  });
  const statSum = row => getDisciplineStats('Dressage').reduce((sum, stat) => sum + row[stat], 0);
  return {
    horse,
    prepare: () =>
      preparePost('/api/v1/training/train', player, {
        horseId: horse.id,
        discipline: 'Dressage',
        price: trainerFee,
      }),
    leaves: { disciplineScores: { Dressage: 5 } },
    /** One training, and one only: its fee, log row, star share, wait and raised stat points. */
    async alsoLeaves({ statPoints }) {
      const hidden = await prisma.horse.findUniqueOrThrow({
        where: { id: horse.id },
        select: { trainerStarCarry: true },
      });
      const after = await readHorse(horse);
      const logs = await prisma.trainingLog.findMany({
        where: { horseId: horse.id },
        select: { discipline: true, scoreBefore: true, scoreAfter: true },
      });
      const fees = await prisma.userTransaction.count({
        where: { userId: player.id, category: 'trainingFee', amount: trainerFee },
      });
      expect({
        ...hidden,
        logs,
        fees,
        money: await moneyOf(player),
        statPoints: statSum(after) - statSum(horse),
      }).toEqual({
        trainerStarCarry: 3,
        logs: [{ discipline: 'Dressage', scoreBefore: 0, scoreAfter: 5 }],
        fees: 1,
        money: startingMoney - trainerFee,
        statPoints,
      });
      // A week's wait, give or take the hour of a clock change; and the save time is really now.
      expect(Math.abs(after.trainingCooldown.getTime() - Date.now() - 7 * day)).toBeLessThan(day);
      expect(Math.abs(after.updatedAt.getTime() - Date.now())).toBeLessThan(day / 48);
    },
  };
}

/**
 * Each `setUp` makes the horses before the outage is applied. It gives the `horse` (or `show`)
 * the test holds, `prepare` (run after the apply; gives the sender), what the row must then be,
 * and `alsoLeaves` for anything else to check. `undoFirst` sends the undo before the action.
 */
const actions = [
  {
    action: "the sale of a player's horse that the Owner bred",
    says: 'You purchased',
    async setUp() {
      const seller = await makePlayer();
      const buyer = await makePlayer();
      const horse = await mareBredByTheOwner(seller, { forSale: true, salePrice });
      return {
        horse,
        prepare: () => preparePost(`/api/v1/marketplace/buy/${horse.id}`, buyer, { price: salePrice }),
        leaves: { userId: buyer.id, forSale: false },
      };
    },
  },
  {
    action: "the Owner setting the age of a player's horse that the Owner bred",
    says: 'set to game age 12',
    setsAge: true,
    async setUp() {
      const horse = await mareBredByTheOwner(await makePlayer());
      return { horse, prepare: () => prepareSetAge(horse), leaves: { age: 12 } };
    },
  },
  {
    action: "the Owner setting the age of the Owner's own horse",
    says: 'set to game age 12',
    setsAge: true,
    async setUp() {
      const horse = await adultHorse(owner, 'Mare');
      return { horse, prepare: () => prepareSetAge(horse), leaves: { age: 12 } };
    },
  },
  {
    action: 'the approval of a stud request for a mare that the Owner bred, fed today',
    says: 'Request approved',
    async setUp() {
      const asker = await makePlayer();
      const holder = await makePlayer();
      const horse = await mareBredByTheOwner(asker);
      const sire = await adultHorse(holder, 'Stallion', { studStatus: 'At Private Stud', studFee });
      return {
        horse,
        async prepare() {
          await feedToday(horse);
          const { id } = await prisma.breedingRecord.create({
            data: {
              kind: 'privateStud',
              status: 'PENDING',
              fee: studFee,
              sireId: sire.id,
              damId: horse.id,
              sireName: sire.name,
              damName: horse.name,
              mareOwnerId: asker.id,
              mareOwnerName: asker.username,
              stallionOwnerId: holder.id,
              stallionOwnerName: holder.username,
            },
          });
          return preparePost(`/api/v1/studs/requests/${id}/approve`, holder, {});
        },
        leaves: inFoalBy(sire),
      };
    },
  },
  {
    action: 'the booking of a public stallion for a mare that the Owner bred, fed today',
    says: 'is now in foal',
    async setUp() {
      const booker = await makePlayer();
      const horse = await mareBredByTheOwner(booker);
      const sire = await adultHorse(await makePlayer(), 'Stallion', {
        studStatus: 'At Public Stud',
        studFee,
      });
      return {
        horse,
        async prepare() {
          await feedToday(horse);
          return preparePost(`/api/v1/studs/${sire.id}/bookings`, booker, {
            damId: horse.id,
            expectedStudFee: studFee,
          });
        },
        leaves: inFoalBy(sire),
      };
    },
  },
  {
    action: "the breeding of a player's own pair, the mare bred by the Owner and fed today",
    says: 'is now in foal',
    async setUp() {
      const player = await makePlayer();
      const horse = await mareBredByTheOwner(player);
      const sire = await adultHorse(player, 'Stallion');
      return {
        horse,
        async prepare() {
          await feedToday(horse);
          return preparePost('/api/v1/horses/foals', player, { sireId: sire.id, damId: horse.id });
        },
        leaves: inFoalBy(sire),
      };
    },
  },
  {
    action: "the free booking of the Owner's public stallion (Equoria-f2kol)",
    says: 'is now in foal',
    async setUp() {
      const booker = await makePlayer();
      // The stallion first: a booking takes the lower id first, so that is the horse to hold.
      const horse = await adultHorse(owner, 'Stallion', { studStatus: 'At Public Stud', studFee: 0 });
      const mare = await adultHorse(booker, 'Mare');
      const moneyBefore = await moneyOf(owner);
      return {
        horse,
        prepare: () =>
          preparePost(`/api/v1/studs/${horse.id}/bookings`, booker, { damId: mare.id, expectedStudFee: 0 }),
        leaves: { studStatus: 'At Public Stud', studFee: 0 },
        async alsoLeaves() {
          expect(await readHorse(mare)).toMatchObject({
            pregnancySireId: horse.id,
            inFoalSinceDate: expect.anything(), // not null
          });
          expect([await moneyOf(booker), await moneyOf(owner)]).toEqual([startingMoney, moneyBefore]);
          expect(await prisma.notification.count({ where: { userId: owner.id, type: 'studBooked' } })).toBe(1);
        },
      };
    },
  },
  {
    action: "a moderator renaming a player's horse that the undo already holds (Equoria-nzdvz)",
    undoFirst: true,
    async setUp() {
      // Two dates a time-back moves, so the undo updates her twice.
      const horse = await adultHorse(await makePlayer(), 'Mare', {
        lastVettedDate: gameCalendarDate(new Date(now), -40),
      });
      const staff = await moderator();
      const name = `TestFixture-tbnew-${uid()}`;
      return {
        horse,
        prepare: () => prepareRename('horses', horse, name, staff),
        leaves: { name, lastVettedDate: horse.lastVettedDate },
      };
    },
  },
  {
    action: "a moderator renaming a player's show that the undo already holds (Equoria-nzdvz)",
    undoFirst: true,
    async setUp() {
      const show = await openShow(await makePlayer());
      const staff = await moderator();
      const name = `TestFixture-tbnew-${uid()}`;
      return {
        show,
        prepare: () => prepareRename('shows', show, name, staff),
        leaves: { name, runDate: show.runDate },
      };
    },
  },
  {
    action: "the training of a player's horse that the Owner bred (Equoria-j480q)",
    says: 'trained in Dressage. +5 added.',
    async setUp() {
      const training = await dressageTraining();
      return { ...training, alsoLeaves: () => training.alsoLeaves({ statPoints: 0 }) };
    },
  },
  {
    action: "the training of a player's Focused horse that the Owner bred (Equoria-j480q)",
    says: 'trained in Dressage. +5 added.',
    async setUp() {
      const training = await dressageTraining({
        epigeneticModifiers: { positive: ['focused'], negative: [], hidden: [] },
      });
      return { ...training, alsoLeaves: () => training.alsoLeaves({ statPoints: 2 }) };
    },
  },
];

/** The row the test holds: how to lock and read it, and a date of its own a time-back moves. */
const heldHorse = horse => ({
  before: horse,
  movedDate: 'dateOfBirth',
  read: () => readHorse(horse),
  lock: tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horse.id} FOR NO KEY UPDATE`,
});
const heldShow = show => ({
  before: show,
  movedDate: 'closeDate',
  read: () => prisma.show.findUniqueOrThrow({ where: { id: show.id } }),
  lock: tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR NO KEY UPDATE`,
});

describe('an action that needs an account late, during the undo of a time-back (Equoria-dtzxr)', () => {
  it.each(actions)(
    '$action: it and the undo both finish',
    async ({ says, setsAge = false, undoFirst = false, setUp }) => {
      const { horse, show, prepare, leaves, alsoLeaves } = await setUp();
      const { before, movedDate, read, lock } = show ? heldShow(show) : heldHorse(horse);
      const timeBackId = await applyOutage();
      expect((await read())[movedDate]).not.toEqual(before[movedDate]); // so the undo takes this row

      // The date is held from her feed until both answers: a midnight between them would make the
      // feed yesterday's, which a breeding rightly does not count.
      const [acted, undone] = await atInstant(new Date(), async () => {
        const sendAction = await prepare();
        const undoCode = await freshCode(owner, device, 'timeBackUndo');
        const sendUndo = await preparePost(
          `${staffApi}/time-back/${timeBackId}/undo`,
          owner,
          { code: undoCode },
          device,
        );

        const ownPids = await appPoolSessionPids(prisma);
        const barrier = await holdLock(barrierClient, lock);
        const sent = [];
        await whileHeld(barrier, sent, async () => {
          for (const send of undoFirst ? [sendUndo, sendAction] : [sendAction, sendUndo]) {
            sent.push(Promise.resolve(send()));
            await waitForBlockedSessions(barrierClient, barrier.pid, sent.length, 15_000, { among: ownPids });
          }
        });
        const answers = await Promise.all(sent);
        return undoFirst ? answers.reverse() : answers;
      });

      expect({ action: answerOf(acted), undo: answerOf(undone) }).toEqual({
        action: [200, says && expect.stringContaining(says)], // a rename says nothing
        undo: [200, undefined],
      });
      const after = await read();
      expect(after).toMatchObject(leaves);
      await alsoLeaves?.();
      // An age the Owner set stays; any other birth date goes back.
      if (setsAge) {
        expect(after[movedDate]).not.toEqual(before[movedDate]);
      } else {
        expect(after[movedDate]).toEqual(before[movedDate]);
      }
    },
    120_000,
  );
});

describe("the breeder's account in a sale (Equoria-dtzxr)", () => {
  /** Free to lock right now? NOWAIT is refused at once if the waiting sale holds the row. */
  async function isFree(query) {
    try {
      await query;
      return true;
    } catch (error) {
      expect(error.message).toContain('could not obtain lock');
      return false;
    }
  }
  const accountIsFree = ({ id }) =>
    isFree(barrierClient.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE NOWAIT`);
  const horseIsFree = ({ id }) =>
    isFree(barrierClient.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${id} FOR NO KEY UPDATE NOWAIT`);

  /** Three players whose ids are in byte order; a dictionary would put "a" before "Z". */
  async function threePlayers() {
    const suffix = `-tbtwice-${uid()}${uid()}`;
    return {
      lower: await makePlayer({ id: `Z${suffix}` }),
      breeder: await makePlayer({ id: `a${suffix}` }),
      upper: await makePlayer({ id: `z${suffix}` }),
    };
  }

  it.each([{ buys: 'lower' }, { buys: 'upper' }])(
    "is taken between the two traders' in one ascending order, before the horse (the $buys id buys)",
    async ({ buys }) => {
      const { lower, breeder, upper } = await threePlayers();
      const [buyer, seller] = buys === 'lower' ? [lower, upper] : [upper, lower];
      const horse = await adultHorse(seller, 'Mare', { breederId: breeder.id, forSale: true, salePrice });
      const sendSale = await preparePost(`/api/v1/marketplace/buy/${horse.id}`, buyer, { price: salePrice });

      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${breeder.id} FOR UPDATE`,
      );
      const sent = [];
      const free = await whileHeld(barrier, sent, async () => {
        sent.push(Promise.resolve(sendSale()));
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        return {
          lower: await accountIsFree(lower),
          upper: await accountIsFree(upper),
          horse: await horseIsFree(horse),
        };
      });
      const [sale] = await Promise.all(sent);

      expect(free).toEqual({ lower: false, upper: true, horse: true });
      expect(answerOf(sale)).toEqual([200, expect.stringContaining('You purchased')]);
      expect(await readHorse(horse)).toMatchObject({ userId: buyer.id });
    },
    120_000,
  );

  it('does not make the sale wait while the breeder is being paid', async () => {
    const { lower, breeder, upper } = await threePlayers();
    const horse = await adultHorse(upper, 'Mare', { breederId: breeder.id, forSale: true, salePrice });
    const sendSale = await preparePost(`/api/v1/marketplace/buy/${horse.id}`, lower, { price: salePrice });

    // The lock a payment holds on an account. A sale that waited for it would time out.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${breeder.id} FOR NO KEY UPDATE`,
    );
    const sale = await whileHeld(barrier, [], async () => sendSale());

    expect(answerOf(sale)).toEqual([200, expect.stringContaining('You purchased')]);
    expect(await readHorse(horse)).toMatchObject({ userId: lower.id });
  }, 120_000);
});
