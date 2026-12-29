/**
 * POST /api/v1/marketplace/buy/:horseId — tack does not travel with a sold
 * horse; it goes back into the SELLER's inventory (owner ruling
 * Equoria-6p398.12, the Task-1 `unequipItem` residual).
 *
 * THE DEFECT THIS FILE REPRODUCES
 *   `Horse.tack` records what is ON a horse; it does not record who OWNS it.
 *   Ownership lives in exactly one place — a record in the owner's
 *   `User.settings.inventory` carrying `equippedToHorseId`. Before this fix a
 *   sale rewrote `Horse.userId` and nothing else, so:
 *
 *     - the BUYER received a horse still wearing the seller's saddle, bridle
 *       and decorations, and every scoring path that reads `Horse.tack`
 *       (competition/rules/tackScoring.mjs) handed the buyer bonuses paid for
 *       by the seller; and
 *     - the SELLER's inventory record still said `equippedToHorseId: <sold
 *       horse>`, so the item was unusable — `equipItem` moves it by writing the
 *       PREVIOUS horse's tack, which `applyTackChange` refuses for a horse the
 *       user no longer owns (409), and `unequipItem` clears the record but
 *       cannot touch the stranger's horse, leaving the item on it forever.
 *
 *   Shop-bought tack was worse: `tackShopController.purchaseTackItem` writes
 *   only `Horse.tack` and creates no inventory record at all, so a sale simply
 *   gave the item away with the horse.
 *
 * THE INVARIANT
 *   After the sale commits, the buyer's horse carries no equipment, and every
 *   item that came off it exists in the SELLER's inventory unequipped —
 *   whichever provenance it had. A rejected purchase changes neither.
 *
 * Owner ruling 2026-10-26 (q78, Equoria-dslww): the Tack Shop no longer writes
 * Horse.tack; buying goes to the inventory and equipping is a separate step. The
 * shop-origin state described above (item on a horse, NO inventory record) is
 * now only reachable for horses bought-for before that ruling, and a sale must
 * keep reconciling it, so these tests set it up with seedShopTack (the retired
 * purchase's exact write). The new flow (buy, equip, sell) has its own test at
 * the end of this file.
 *
 * Real DB, real HTTP, real CSRF, real tack-shop and inventory endpoints,
 * scoped fail-loud fixtures. No mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { buyAndEquip, seedLegacyShopTack } from '../../../__tests__/helpers/tackShopBuy.mjs';
import { craftedItemRecipes } from '../../crafting/index.mjs';
import { allTackItems } from '../../economy/index.mjs';
import { __TESTING_ONLY_setMarketplaceRaceBarrier } from '../services/marketplaceRaceBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-6p398-12-tack';
const listPrice = 400;

// Catalogue entries used below (backend/modules/economy/tackShop). Ids, costs,
// categories and bonus strings are read back from the live catalogue in the
// assertions rather than hard-coded twice.
const shopHalter = 'show-halter'; // category `halter`
const shopDecoration = 'show-ribbon'; // category `decorative`
const inventorySaddle = 'all-purpose-saddle'; // category `saddle`
const spareBridle = 'snaffle-bridle'; // 200, category `bridle`

function tag() {
  return randomBytes(6).toString('hex');
}

async function makeUser(role, money) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${role}-${suffix}`,
      email: `${fixturePrefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'TackTransfer',
      lastName: role,
      money,
    },
  });
  return {
    id: user.id,
    token: generateTestToken({ id: user.id, email: user.email, role: 'user' }),
  };
}

async function makeHorse(ownerId, { forSale = false, salePrice = 0 } = {}) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 6,
      userId: ownerId,
      healthStatus: 'Excellent',
      forSale,
      salePrice,
    }),
  });
}

/** Put a catalogue item on a horse the way the retired shop purchase did (no inventory record). */
async function seedShopTack(horseId, itemId) {
  const item = allTackItems().find(entry => entry.id === itemId);
  await seedLegacyShopTack(horseId, { id: itemId, category: item.category });
}

async function getInventoryRequest(token) {
  return request(app).get('/api/v1/inventory').set('Authorization', `Bearer ${token}`).set('Origin', ORIGIN);
}

async function equipRequest(token, inventoryItemId, horseId) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post('/api/v1/inventory/equip')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ inventoryItemId, horseId });
}

async function unequipRequest(token, inventoryItemId) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post('/api/v1/inventory/unequip')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ inventoryItemId });
}

async function post(endpoint, token, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(endpoint)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body ?? {});
}

async function buyRequest(token, horseId) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(`/api/v1/marketplace/buy/${horseId}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ price: listPrice });
}

/** Settled-safe: a rejected supertest promise must not surface as an unhandled rejection. */
function buySettled(token, horseId) {
  return buyRequest(token, horseId).then(
    res => ({ status: res.status, body: res.body }),
    err => ({ status: 0, body: { message: String(err?.message ?? err) } }),
  );
}

/** Arm the delay-only interleaving seam for exactly ONE buyer. */
function armBarrierFor(buyerId) {
  let markReached;
  let openGate;
  const reached = new Promise(resolve => {
    markReached = resolve;
  });
  const gate = new Promise(resolve => {
    openGate = resolve;
  });
  __TESTING_ONLY_setMarketplaceRaceBarrier(async (stage, context) => {
    if (stage !== 'buyHorse:afterListingRead' || context?.buyerId !== buyerId) {
      return;
    }
    markReached();
    await gate;
  });
  return {
    reached,
    release: () => openGate(),
    disarm: () => __TESTING_ONLY_setMarketplaceRaceBarrier(null),
  };
}

/**
 * Arm the seam to THROW after the reconciliation writes, for one horse. This is
 * the only way to prove the tack return rolls back: every ordinary rejection
 * (insufficient funds, stale listing) fails before the claim and before the
 * reconciliation ever runs.
 */
function armAbortAfterReconciliation(horseId, marker) {
  __TESTING_ONLY_setMarketplaceRaceBarrier(async (stage, context) => {
    if (stage !== 'horseTransfer:afterReconciliation' || context?.horseId !== horseId) {
      return;
    }
    throw new Error(marker);
  });
}

async function waitFor(promise, label) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 20000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function horseRow(horseId) {
  return prisma.horse.findUnique({
    where: { id: horseId },
    select: { id: true, userId: true, tack: true },
  });
}

async function userRow(userId) {
  return prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
}

/** The SELLER's persisted inventory array, read straight from the database. */
async function sellerInventory(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
  const inv = user?.settings?.inventory;
  return Array.isArray(inv) ? inv : [];
}

function recordsFor(inventory, itemId) {
  return inventory.filter(i => i.itemId === itemId);
}

describe('buyHorse — tack comes off the horse and goes back to the seller (Equoria-6p398.12)', () => {
  const cleanup = createCleanupTracker();
  let seller;
  let buyer;
  let listedHorse;
  let keptHorse;

  beforeEach(async () => {
    const userIds = () => [seller?.id, buyer?.id].filter(Boolean);
    const horseIds = () => [listedHorse?.id, keptHorse?.id].filter(Boolean);

    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds() } } }), 'notification');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds() } } }), 'userTransaction');
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds() } } }), 'horseSale');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds() } } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'user');

    // 5,000 covers the shop purchases below (500 each) with room to spare; the
    // sale credit is asserted separately.
    seller = await makeUser('seller', 5000);
    buyer = await makeUser('buyer', 10000);
    listedHorse = await makeHorse(seller.id, { forSale: true, salePrice: listPrice });
    keptHorse = await makeHorse(seller.id);
  }, 60000);

  afterEach(async () => {
    __TESTING_ONLY_setMarketplaceRaceBarrier(null);
    await cleanup.run();
  }, 30000);

  it('strips shop-bought tack off the sold horse and derives a seller inventory record', async () => {
    // Shop-origin: purchaseTackItem writes ONLY Horse.tack — there is no
    // inventory record anywhere, which is why the sale used to give the item
    // away outright.
    await seedShopTack(listedHorse.id, shopHalter);
    await seedShopTack(listedHorse.id, shopDecoration);
    expect(await sellerInventory(seller.id)).toEqual([]);

    const beforeSale = await horseRow(listedHorse.id);
    expect(beforeSale.tack.halter).toBe(shopHalter);
    expect(beforeSale.tack.decorations).toEqual([shopDecoration]);

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    // The buyer gets a bare horse — no halter, no decorations, no bonus mirror.
    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack.halter).toBeUndefined();
    expect(sold.tack.decorations ?? []).toEqual([]);

    // ... and the seller keeps both items, unequipped, in the same record shape
    // `deriveInventoryFromHorseTack` persists on the first GET /api/inventory.
    const inventory = await sellerInventory(seller.id);
    const halter = recordsFor(inventory, shopHalter);
    expect(halter).toHaveLength(1);
    expect(halter[0].category).toBe('halter');
    expect(halter[0].name).toBe('Show Halter');
    expect(halter[0].quantity).toBe(1);
    expect(halter[0].equippedToHorseId).toBeNull();

    const ribbon = recordsFor(inventory, shopDecoration);
    expect(ribbon).toHaveLength(1);
    expect(ribbon[0].category).toBe('decorative');
    expect(ribbon[0].equippedToHorseId).toBeNull();
  }, 90000);

  it('releases the seller’s equipped inventory record rather than stranding it on the buyer’s horse', async () => {
    // Inventory-origin: buy the saddle for a horse the seller KEEPS, surface it
    // as an inventory record (the GET seed), then equip it onto the listing
    // through the real endpoint. Now both representations exist.
    await seedShopTack(keptHorse.id, inventorySaddle);
    const seeded = await getInventoryRequest(seller.token);
    expect(seeded.status).toBe(200);
    const saddleRecord = seeded.body.data.items.find(i => i.itemId === inventorySaddle);
    expect(saddleRecord).toBeDefined();

    expect((await equipRequest(seller.token, saddleRecord.id, listedHorse.id)).status).toBe(200);
    expect((await horseRow(listedHorse.id)).tack.saddle).toBe(inventorySaddle);
    expect((await sellerInventory(seller.id)).find(i => i.id === saddleRecord.id).equippedToHorseId).toBe(
      listedHorse.id,
    );

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack.saddle).toBeUndefined();

    // The SAME record is released — not deleted, not duplicated.
    const inventory = await sellerInventory(seller.id);
    const saddles = recordsFor(inventory, inventorySaddle);
    expect(saddles).toHaveLength(1);
    expect(saddles[0].id).toBe(saddleRecord.id);
    expect(saddles[0].equippedToHorseId).toBeNull();

    // And it is usable again: the seller can put it on a horse they still own.
    expect((await equipRequest(seller.token, saddleRecord.id, keptHorse.id)).status).toBe(200);
    expect((await horseRow(keptHorse.id)).tack.saddle).toBe(inventorySaddle);
  }, 90000);

  it('returns both provenances at once and leaves the buyer’s horse bare', async () => {
    await seedShopTack(keptHorse.id, inventorySaddle);
    const seeded = await getInventoryRequest(seller.token);
    const saddleRecord = seeded.body.data.items.find(i => i.itemId === inventorySaddle);
    expect((await equipRequest(seller.token, saddleRecord.id, listedHorse.id)).status).toBe(200);
    await seedShopTack(listedHorse.id, shopHalter);
    await seedShopTack(listedHorse.id, shopDecoration);

    const loaded = await horseRow(listedHorse.id);
    expect(loaded.tack.saddle).toBe(inventorySaddle);
    expect(loaded.tack.halter).toBe(shopHalter);
    expect(loaded.tack.decorations).toEqual([shopDecoration]);

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    // Nothing that identifies an item survives on the buyer's horse.
    for (const key of ['saddle', 'bridle', 'halter', 'saddlePad', 'girth', 'reins']) {
      expect(sold.tack[key]).toBeUndefined();
    }
    expect(sold.tack.decorations ?? []).toEqual([]);
    // No numeric scoring mirror was ever written beside the items (Equoria-lsudd).
    expect(sold.tack.saddleBonus).toBeUndefined();
    expect(sold.tack.bridleBonus).toBeUndefined();

    const inventory = await sellerInventory(seller.id);
    for (const itemId of [inventorySaddle, shopHalter, shopDecoration]) {
      const records = recordsFor(inventory, itemId);
      expect(records).toHaveLength(1);
      expect(records[0].equippedToHorseId).toBeNull();
    }
    // Inventory record ids stay unique — a duplicate id is an unreachable item
    // (`equipItem` addresses records by `findIndex`).
    const ids = inventory.map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  }, 90000);

  it('leaves the horse’s tack and the seller’s inventory untouched when the purchase is rejected', async () => {
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: brokeBuyer.id } }), 'brokeNotification');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: brokeBuyer.id } }), 'brokeTransaction');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: brokeBuyer.id } }), 'brokeBuyer');
    await seedShopTack(keptHorse.id, inventorySaddle);
    const seeded = await getInventoryRequest(seller.token);
    const saddleRecord = seeded.body.data.items.find(i => i.itemId === inventorySaddle);
    expect((await equipRequest(seller.token, saddleRecord.id, listedHorse.id)).status).toBe(200);
    await seedShopTack(listedHorse.id, shopHalter);

    const tackBefore = (await horseRow(listedHorse.id)).tack;
    const inventoryBefore = await sellerInventory(seller.id);

    const brokeBuyer = await makeUser('broke', 1);

    expect((await buyRequest(brokeBuyer.token, listedHorse.id)).status).toBe(400);

    // Both representations roll back together with the money move.
    const after = await horseRow(listedHorse.id);
    expect(after.userId).toBe(seller.id);
    expect(after.tack).toEqual(tackBefore);
    expect(await sellerInventory(seller.id)).toEqual(inventoryBefore);
  }, 90000);

  it('does not erase an equip the seller committed while the purchase was in flight', async () => {
    // Both provenances present, plus a SPARE bridle the seller is free to move.
    await seedShopTack(listedHorse.id, inventorySaddle);
    await seedShopTack(keptHorse.id, spareBridle);
    const seeded = await getInventoryRequest(seller.token);
    expect(seeded.status).toBe(200);
    const saddleRecordId = seeded.body.data.items.find(i => i.itemId === inventorySaddle).id;
    const bridleRecordId = seeded.body.data.items.find(i => i.itemId === spareBridle).id;
    expect(
      (await unequipRequest(seller.token, bridleRecordId)).status,
      // Free the bridle so the racing action is an ordinary equip.
    ).toBe(200);

    const barrier = armBarrierFor(buyer.id);
    let purchase;
    let equipStatus;
    try {
      purchase = buySettled(buyer.token, listedHorse.id);
      await waitFor(barrier.reached, 'the buyer to read the listing');

      // The seller equips the spare bridle on a horse they still own, and it
      // COMMITS, in the window between the buyer's listing read and the buyer's
      // money move. The sale therefore must not compute the seller's new
      // inventory from anything it read before that window.
      equipStatus = (await equipRequest(seller.token, bridleRecordId, keptHorse.id)).status;
    } finally {
      barrier.release();
      barrier.disarm();
    }

    const bought = await purchase;
    expect(bought.status).toBe(200);
    expect(equipStatus).toBe(200);

    const inventory = await sellerInventory(seller.id);
    // The sale's own change: the sold horse's saddle is released ...
    expect(inventory.find(i => i.id === saddleRecordId).equippedToHorseId).toBeNull();
    // ... and the seller's committed equip survives it (the Finding 1 defect
    // would have rewritten the array from the pre-equip snapshot).
    expect(inventory.find(i => i.id === bridleRecordId).equippedToHorseId).toBe(keptHorse.id);
    expect((await horseRow(keptHorse.id)).tack.bridle).toBe(spareBridle);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack.saddle).toBeUndefined();
  }, 120000);

  it('leaves a retired bonus mirror alone: it is inert, so the sale neither strips it nor invents an item', async () => {
    // Equoria-lsudd retired the numeric saddleBonus / bridleBonus mirrors (owner
    // decision A, 2026-10-23: the item in the slot decides the tack points; old
    // contract: a sale stripped an orphaned mirror because the scoring read it).
    // Rows written before the retirement still carry one. Nothing reads it, so
    // the sale leaves the stored document exactly as it was.
    const legacyTack = { saddleBonus: 5, bridleBonus: 4 };
    await prisma.horse.update({
      where: { id: listedHorse.id },
      data: { tack: legacyTack },
    });
    const inventoryBefore = await sellerInventory(seller.id);

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack).toEqual(legacyTack);
    // A mirror is not an item: nothing is invented in the seller's inventory.
    expect(await sellerInventory(seller.id)).toEqual(inventoryBefore);
  }, 90000);

  it('rolls the tack return back when the purchase fails AFTER the reconciliation', async () => {
    await seedShopTack(keptHorse.id, inventorySaddle);
    const seeded = await getInventoryRequest(seller.token);
    const saddleRecordId = seeded.body.data.items.find(i => i.itemId === inventorySaddle).id;
    expect((await equipRequest(seller.token, saddleRecordId, listedHorse.id)).status).toBe(200);
    await seedShopTack(listedHorse.id, shopHalter);

    const tackBefore = (await horseRow(listedHorse.id)).tack;
    const inventoryBefore = await sellerInventory(seller.id);
    const sellerMoneyBefore = (await userRow(seller.id)).money;
    const buyerMoneyBefore = (await userRow(buyer.id)).money;

    const marker = `TestFixture-6p398-12-abort-${tag()}`;
    let bought;
    try {
      armAbortAfterReconciliation(listedHorse.id, marker);
      bought = await buyRequest(buyer.token, listedHorse.id);
    } finally {
      __TESTING_ONLY_setMarketplaceRaceBarrier(null);
    }

    // An injected fault carries no statusCode, so buyHorse's catch answers 500.
    // The status is not the point; the persisted state is.
    expect(bought.status).toBe(500);

    const after = await horseRow(listedHorse.id);
    expect(after.userId).toBe(seller.id);
    expect(after.tack).toEqual(tackBefore);
    expect(await sellerInventory(seller.id)).toEqual(inventoryBefore);
    expect((await userRow(seller.id)).money).toBe(sellerMoneyBefore);
    expect((await userRow(buyer.id)).money).toBe(buyerMoneyBefore);
    expect(await prisma.horseSale.count({ where: { horseId: listedHorse.id } })).toBe(0);
    expect(
      await prisma.userTransaction.count({
        where: {
          userId: { in: [seller.id, buyer.id] },
          category: { in: ['marketplaceSale', 'marketplacePurchase'] },
        },
      }),
    ).toBe(0);

    // The listing survives intact, so the sale can simply be retried.
    const relisted = await prisma.horse.findUnique({
      where: { id: listedHorse.id },
      select: { forSale: true, salePrice: true },
    });
    expect(relisted.forSale).toBe(true);
    expect(relisted.salePrice).toBe(listPrice);
  }, 90000);

  it('leaves the former owner with nothing to unequip once the sale returned the item', async () => {
    await seedShopTack(keptHorse.id, inventorySaddle);
    const seeded = await getInventoryRequest(seller.token);
    const saddleRecordId = seeded.body.data.items.find(i => i.itemId === inventorySaddle).id;
    expect((await equipRequest(seller.token, saddleRecordId, listedHorse.id)).status).toBe(200);

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const tackAfterSale = (await horseRow(listedHorse.id)).tack;
    const inventoryAfterSale = await sellerInventory(seller.id);

    // The Task-1 residual: unequip used to be the former owner's only handle on
    // a sold horse, and it cleared the record while leaving the item on the
    // stranger's horse. The sale has already returned it, so the two
    // representations agree and there is nothing left to unequip.
    const rejected = await unequipRequest(seller.token, saddleRecordId);
    expect(rejected.status).toBe(400);
    expect(rejected.body.message).toBe('Item is not currently equipped');

    const settled = await horseRow(listedHorse.id);
    expect(settled.tack).toEqual(tackAfterSale);
    expect(settled.userId).toBe(buyer.id);
    expect(await sellerInventory(seller.id)).toEqual(inventoryAfterSale);
  }, 90000);

  it('returns crafted tack too, not only what the shop catalogue sells', async () => {
    // Crafting produces equippable records in categories the tack shop does not
    // sell — `blanket` (cloth-blanket, overlay-saddle-pad) — and `equipItem`
    // applies no category whitelist, so `tack.blanket` is a real live key. A
    // known-key set built from the shop catalogue alone silently left it on the
    // buyer's horse while the seller's record said unequipped: exactly the
    // two-representations-disagree state this change exists to remove.
    await prisma.user.update({
      where: { id: seller.id },
      data: { settings: { craftingMaterials: { leather: 2, cloth: 4, dye: 3, metal: 1, thread: 3 } } },
    });

    const crafted = await post('/api/v1/crafting/craft', seller.token, { recipeId: 'cloth-blanket' });
    expect(crafted.status).toBe(200);
    const blanket = crafted.body.data.item;
    expect(blanket.category).toBe('blanket');
    expect(blanket.itemId).toBe('crafted-cloth-blanket');

    expect((await equipRequest(seller.token, blanket.id, listedHorse.id)).status).toBe(200);
    expect((await horseRow(listedHorse.id)).tack.blanket).toBe('crafted-cloth-blanket');

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack.blanket).toBeUndefined();
    expect(sold.tack).toEqual({});

    const record = (await sellerInventory(seller.id)).find(i => i.id === blanket.id);
    expect(record).toBeDefined();
    expect(record.equippedToHorseId).toBeNull();
    expect(record.itemId).toBe('crafted-cloth-blanket');

    // The settings write touched only `inventory`: the materials the craft left
    // behind are still there (Finding 1's path-write invariant).
    const settings = (await prisma.user.findUnique({ where: { id: seller.id }, select: { settings: true } })).settings;
    expect(settings.craftingMaterials).toEqual({ leather: 2, cloth: 2, dye: 2, metal: 1, thread: 2 });
  }, 90000);

  it('returns themed crafted tack under its own name, with or without a record of it (Equoria-hmm14.3)', async () => {
    await prisma.user.update({ where: { id: seller.id }, data: { settings: { inventory: [] } } });
    await prisma.craftingMaterialEntry.create({
      data: {
        userId: seller.id,
        material: 'snowflakeLace',
        quantity: 1,
        source: 'themeShow',
        sourceKey: `testFixture:${tag()}`,
      },
    });
    const crafted = await post('/api/v1/crafting/craft', seller.token, {
      recipeId: 'basic-halter-snowflakeLace',
      have: 1,
    });
    expect(crafted.status).toBe(200);
    const halter = crafted.body.data.item;
    expect((await equipRequest(seller.token, halter.id, listedHorse.id)).status).toBe(200);
    // A bridle on the horse that the seller's inventory has no record of.
    const { tack } = await horseRow(listedHorse.id);
    expect(tack).toEqual({ halter: 'crafted-basic-halter-snowflakeLace' });
    const bridle = 'crafted-precision-bridle-snowflakeLace';
    await prisma.horse.update({ where: { id: listedHorse.id }, data: { tack: { ...tack, bridle } } });

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    expect((await horseRow(listedHorse.id)).tack).toEqual({});
    const inventory = await sellerInventory(seller.id);
    expect(inventory).toHaveLength(2);
    expect(recordsFor(inventory, halter.itemId)).toEqual([
      expect.objectContaining({ id: halter.id, name: 'Snowflake Lace Halter', equippedToHorseId: null }),
    ]);
    const [returned] = recordsFor(inventory, bridle);
    const ordinary = craftedItemRecipes('bridle').find(recipe => recipe.result === 'crafted-precision-bridle');
    expect(ordinary.bonus).toBeTruthy();
    expect(returned).toMatchObject({
      category: 'bridle',
      name: 'Snowflake Lace Precision Bridle',
      bonus: ordinary.bonus,
      equippedToHorseId: null,
    });
  }, 90000);

  it('tack bought into the inventory and equipped returns to the seller on a sale, as one record', async () => {
    // The current flow (owner ruling 2026-10-26): buy into the inventory, then equip.
    const saddleId = 'all-purpose-saddle';
    const ribbonId = 'show-ribbon';
    expect((await buyAndEquip(post, seller.token, listedHorse.id, saddleId)).status).toBe(200);
    expect((await buyAndEquip(post, seller.token, listedHorse.id, ribbonId)).status).toBe(200);
    expect((await horseRow(listedHorse.id)).tack.saddle).toBe(saddleId);

    expect((await buyRequest(buyer.token, listedHorse.id)).status).toBe(200);

    const sold = await horseRow(listedHorse.id);
    expect(sold.userId).toBe(buyer.id);
    expect(sold.tack.saddle).toBeUndefined();
    expect(sold.tack.decorations ?? []).toEqual([]);

    const inventory = await sellerInventory(seller.id);
    expect(recordsFor(inventory, saddleId)).toEqual([
      expect.objectContaining({ equippedToHorseId: null, quantity: 1 }),
    ]);
    expect(recordsFor(inventory, ribbonId)).toEqual([
      expect.objectContaining({ equippedToHorseId: null, quantity: 1 }),
    ]);
  }, 90000);
});
