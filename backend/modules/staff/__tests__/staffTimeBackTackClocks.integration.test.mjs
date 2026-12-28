/**
 * Time-back and the two clocks kept on a horse's tack (Equoria-4d2a9,
 * docs/features/admin-time-back.md): when Glitter Spray was used and when each
 * grooming product was. Both are past events, so they move with the show's
 * closing date and a horse keeps the days it had left.
 *
 * Real HTTP, real DB, the Owner's real fresh codes, the real equip and
 * marketplace purchase. Nothing is mocked. The two races are forced with row
 * locks, never timed. Apply changes every matching row in the shared database,
 * so every time-back is undone.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply
 * route, restoreHold, the jobs hold route, undoTimeBack, the time-back undo
 * route over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { groomingProductByItemId, withGlitterSpray, withGroomingProduct } from '../../economy/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  restoreHold,
  snapshotHold,
  toMinute,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbtack');
const APPLY = `${staffApi}/time-back/apply`;
const day = 86_400_000;
const hour = 3_600_000;
const price = 500;

const now = Date.now();
const S = toMinute(now - 3 * day);
const E = toMinute(now - day);
const pauseMs = E.getTime() - S.getTime();
const windowBody = { start: easternWall(S), end: easternWall(E) };

const before = new Date(S.getTime() - day);
const longPast = new Date(S.getTime() - 40 * day);
const during = new Date(S.getTime() + hour);
const after = new Date(E.getTime() + hour);
const plusPause = date => new Date(date.getTime() + pauseMs).toISOString();

const sprayKey = 'Horse.tack.glitterSpray';
const productKey = 'Horse.tack.groomingProducts';
const coatOil = groomingProductByItemId('coat-oil');
const conditioner = groomingProductByItemId('mane-tail-conditioner');

const madeHorseIds = [];
const madeShowIds = [];
let holdBefore;
let barrierClient;

/** An Owner of her own for each case: the server sends each only 3 codes per purpose. */
const staffMembers = [];
async function newOwner() {
  // Sorts after every fixture player, so the account pass reaches the players first.
  const user = await makeUser('owner', { id: `f${randomUUID().slice(1)}` });
  const staff = { user, device: await checkIn(user) };
  staffMembers.push(staff);
  return staff;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  // Only undone time-backs: one still applied keeps its record (and fails the
  // owner's deletion loudly) so its changes can still be reversed.
  cleanup.add(async () => {
    const ids = (
      await prisma.timeBack.findMany({
        where: { appliedById: scope(), reversedAt: { not: null } },
        select: { id: true },
      })
    ).map(r => r.id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: madeHorseIds } } }), 'horse sales');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: madeHorseIds } } }), 'horses');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: madeShowIds } } }), 'shows');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: scope() } }), 'ledger');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  const holder = await newOwner();
  // Apply needs the nightly jobs held.
  expect((await post(`${staffApi}/jobs/hold`, holder.user, {}, holder.device)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

beforeEach(() => startEmailCapture());

// Safety net after every case: never leave a time-back applied, so the next can apply.
afterEach(async () => {
  try {
    const open = await prisma.timeBack.findMany({
      where: { appliedById: { in: createdUserIds }, reversedAt: null },
      orderBy: { id: 'desc' },
      select: { id: true, appliedById: true },
    });
    for (const { id, appliedById } of open) {
      const owner = staffMembers.find(s => s.user.id === appliedById).user;
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

/** A player with the given id prefix, so the order accounts are locked in is known. */
const player = (firstChar, extra = {}) => makeUser('user', { id: `${firstChar}${randomUUID().slice(1)}`, ...extra });

async function horseWith(owner, tack, extra = {}) {
  const row = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbtack-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2020-01-01'),
      userId: owner.id,
      tack,
      ...extra,
    }),
  });
  madeHorseIds.push(row.id);
  return row;
}

async function openShow() {
  const row = await prisma.show.create({
    data: {
      name: `TestFixture-tbtack-${uid()}${uid()}`,
      discipline: 'Dressage',
      closeDate: new Date(now + 6 * day),
      runDate: new Date(now + 7 * day),
      prize: 100,
      entryFee: 10,
      levelMin: 1,
      levelMax: 10,
      status: 'open',
    },
  });
  madeShowIds.push(row.id);
  return row;
}

/** Tack as the real spray and product writers leave it. */
const sprayedAndGroomed = (sprayed, groomed, product = coatOil, tack = null) =>
  withGroomingProduct(withGlitterSpray(tack, sprayed), product, groomed);

const tackOf = async horse => (await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } })).tack;

const applyWith = (staff, code) => post(APPLY, staff.user, { ...windowBody, code }, staff.device);

describe('Time-back moves the spray and grooming product dates (Equoria-4d2a9)', () => {
  it('moves them with the show closing date by the past-event rule, and counts them', async () => {
    const staff = await newOwner();
    const owner = await player('2');
    const herb = { givenOn: '2026-01-05' };
    const used = await horseWith(owner, { ...sprayedAndGroomed(before, before), herb });
    const lapsed = await horseWith(owner, sprayedAndGroomed(longPast, longPast, conditioner));
    const inOutage = await horseWith(owner, sprayedAndGroomed(during, after));
    const unreadable = await horseWith(owner, {
      glitterSpray: { sprayedAt: 'soon' },
      groomingProducts: 'coatOil',
      saddle: 'kept',
    });
    const halfWritten = await horseWith(owner, {
      glitterSpray: null,
      groomingProducts: { coatOil: null, maneTailConditioner: { usedAt: 5 } },
    });
    const show = await openShow();

    const preview = await get(
      `${staffApi}/time-back/preview?start=${windowBody.start}&end=${windowBody.end}`,
      staff.user,
      staff.device,
    );
    expect(preview.status).toBe(200);
    expect(preview.body.data.fields[sprayKey]).toBeGreaterThanOrEqual(3);
    expect(preview.body.data.fields[productKey]).toBeGreaterThanOrEqual(2);
    expect((await tackOf(used)).glitterSpray).toEqual({ sprayedAt: before.toISOString() });

    const res = await applyWith(staff, await freshCode(staff.user, staff.device, 'timeBackApply'));
    expect(res.status).toBe(200);
    expect(res.body.data.summary.fields[sprayKey]).toBeGreaterThanOrEqual(3);
    expect(res.body.data.summary.fields[productKey]).toBeGreaterThanOrEqual(2);

    expect((await prisma.show.findUnique({ where: { id: show.id } })).closeDate).toEqual(
      new Date(plusPause(show.closeDate)),
    );
    expect(await tackOf(used)).toEqual({
      glitterSpray: { sprayedAt: plusPause(before) },
      groomingProducts: { coatOil: { usedAt: plusPause(before) } },
      // A herb's day is a day's name, not a clock: it never moves.
      herb,
    });
    // Run out long before the outage: still a past event, so it moves by the pause too.
    expect(await tackOf(lapsed)).toEqual({
      glitterSpray: { sprayedAt: plusPause(longPast) },
      groomingProducts: { maneTailConditioner: { usedAt: plusPause(longPast) } },
    });
    // Inside the outage lands on its end; after it stays.
    expect(await tackOf(inOutage)).toEqual({
      glitterSpray: { sprayedAt: E.toISOString() },
      groomingProducts: { coatOil: { usedAt: after.toISOString() } },
    });
    expect(await tackOf(unreadable)).toEqual(unreadable.tack);
    expect(await tackOf(halfWritten)).toEqual(halfWritten.tack);

    const changes = await prisma.timeBackChange.findMany({
      where: {
        timeBackId: res.body.data.id,
        tableName: 'horses',
        rowId: String(used.id),
        field: { startsWith: 'tack.' },
      },
      orderBy: { field: 'asc' },
      select: { field: true, oldValue: true, newValue: true },
    });
    const moved = { oldValue: before.toISOString(), newValue: plusPause(before) };
    expect(changes).toEqual([
      { field: 'tack.glitterSpray.sprayedAt', ...moved },
      { field: 'tack.groomingProducts.coatOil.usedAt', ...moved },
    ]);
  }, 120_000);

  it('a second time-back cannot move them twice, and undo leaves what was used since', async () => {
    const staff = await newOwner();
    const owner = await player('2');
    const untouched = await horseWith(owner, sprayedAndGroomed(before, before));
    const resprayed = await horseWith(owner, sprayedAndGroomed(longPast, before));

    const applied = await applyWith(staff, await freshCode(staff.user, staff.device, 'timeBackApply'));
    expect(applied.status).toBe(200);

    const secondCode = await freshCode(staff.user, staff.device, 'timeBackApply');
    const second = await applyWith(staff, secondCode);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('timeBackOverlaps');
    expect((await tackOf(untouched)).glitterSpray).toEqual({ sprayedAt: plusPause(before) });

    // Sprayed again since: the old spray ran out long ago.
    const sprayedNow = new Date();
    await prisma.horse.update({
      where: { id: resprayed.id },
      data: { tack: withGlitterSpray(await tackOf(resprayed), sprayedNow) },
    });

    const undoUrl = `${staffApi}/time-back/${applied.body.data.id}/undo`;
    const undone = await post(
      undoUrl,
      staff.user,
      { code: await freshCode(staff.user, staff.device, 'timeBackUndo') },
      staff.device,
    );
    expect(undone.status).toBe(200);
    expect(await tackOf(untouched)).toEqual(untouched.tack);
    expect(await tackOf(resprayed)).toEqual({
      glitterSpray: { sprayedAt: sprayedNow.toISOString() },
      groomingProducts: resprayed.tack.groomingProducts,
    });
    const summary = undone.body.data.reverseSummary;
    expect(summary.restored[sprayKey]).toBeGreaterThanOrEqual(1);
    expect(summary.restored[productKey]).toBeGreaterThanOrEqual(2);
    expect(summary.skippedRows[sprayKey]).toContain(String(resprayed.id));

    // The unused second code: the outage applied afresh moves from the original, once.
    const again = await applyWith(staff, secondCode);
    expect(again.status).toBe(200);
    expect((await tackOf(untouched)).glitterSpray).toEqual({ sprayedAt: plusPause(before) });
    expect((await tackOf(untouched)).groomingProducts.coatOil).toEqual({
      usedAt: plusPause(before),
    });
  }, 120_000);

  it('an equip held between its read and its write keeps its tack and the moved dates', async () => {
    const staff = await newOwner();
    const record = {
      id: `inv-ribbon-${uid()}`,
      itemId: 'show-ribbon',
      category: 'decorative',
      name: 'show-ribbon',
      bonus: null,
      quantity: 1,
      equippedToHorseId: null,
    };
    const owner = await player('2', { settings: { inventory: [record] } });
    const horse = await horseWith(owner, sprayedAndGroomed(before, before));
    const show = await openShow();
    const code = await freshCode(staff.user, staff.device, 'timeBackApply');

    // Apply moves show dates after it has taken the accounts and horses: holding the
    // show stops it there, before it commits.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR UPDATE`,
    );
    let applying;
    let equipping;
    try {
      applying = Promise.resolve(applyWith(staff, code));
      await barrier.waitForQueued(1);
      equipping = Promise.resolve(
        post('/api/v1/inventory/equip', owner, { inventoryItemId: record.id, horseId: horse.id }),
      );
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const [applied, equipped] = await Promise.all([applying, equipping]);

    expect(applied.status).toBe(200);
    expect(equipped.status).toBe(200);
    expect(await tackOf(horse)).toEqual({
      glitterSpray: { sprayedAt: plusPause(before) },
      groomingProducts: { coatOil: { usedAt: plusPause(before) } },
      decorations: ['show-ribbon'],
    });
  }, 120_000);

  it('leaves a horse sold to an account it had not locked while it waited', async () => {
    const staff = await newOwner();
    // Accounts are locked in id order: the first is held, so the seller's is not yet taken.
    const first = await player('1');
    const seller = await player('2');
    const buyer = await player('3', { money: price });
    const kept = await horseWith(first, sprayedAndGroomed(before, before));
    const sold = await horseWith(seller, sprayedAndGroomed(before, before), {
      forSale: true,
      salePrice: price,
    });
    const code = await freshCode(staff.user, staff.device, 'timeBackApply');

    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${first.id} FOR UPDATE`,
    );
    let applying;
    let bought;
    try {
      applying = Promise.resolve(applyWith(staff, code));
      await barrier.waitForQueued(1);
      bought = await post(`/api/v1/marketplace/buy/${sold.id}`, buyer, { price });
    } finally {
      await barrier.release();
    }
    const applied = await applying;

    expect(bought.status).toBe(200);
    expect(applied.status).toBe(200);
    expect((await tackOf(kept)).glitterSpray).toEqual({ sprayedAt: plusPause(before) });
    expect((await prisma.horse.findUnique({ where: { id: sold.id } })).userId).toBe(buyer.id);
    expect(await tackOf(sold)).toEqual(sold.tack);
  }, 120_000);
});
