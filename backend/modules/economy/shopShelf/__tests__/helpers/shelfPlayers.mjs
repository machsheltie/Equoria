/**
 * Players for the World shop shelf tests (Equoria-8o83w.1): real rows, real sign-in and CSRF.
 * A shelf is shared by the whole game and test files run side by side, so each test file has a
 * good of its own and clears that good's shelf here.
 */

import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../../../app.mjs';
import prisma from '../../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows } from '../../../../../__tests__/helpers/schemaRows.mjs';

const origin = 'http://localhost:3000';
export const shelvesPath = '/api/v1/shop-shelves';

/** An inventory record as `POST /crafting/craft` or `/herbalist/make` writes it, with a fresh id. */
export function craftedRecord(goodId, extra = {}) {
  return {
    id: `crafted-${randomUUID()}-${goodId}`,
    itemId: goodId,
    quantity: 1,
    origin: 'crafted',
    craftedAt: '2026-12-20T12:00:00.000Z',
    equippedToHorseId: null,
    equippedToHorseName: null,
    ...{
      // Old contract: a crafted blanket and saddle pad were written with
      // comingSoon true. Owner ruling Q-DESK-1290 A: looks only, no mark.
      'crafted-cloth-blanket': {
        category: 'blanket',
        name: 'Handwoven Blanket',
        isCosmetic: true,
      },
      'crafted-basic-halter': {
        category: 'halter',
        name: 'Handcrafted Halter',
        bonus: '+2 presentation in Conformation Shows',
        isCosmetic: true,
      },
      'crafted-precision-bridle': {
        category: 'bridle',
        name: 'Artisan Precision Bridle',
        isCosmetic: false,
      },
      'crafted-overlay-saddle-pad': {
        category: 'blanket',
        name: 'Artisan Saddle Pad',
        isCosmetic: true,
      },
      goldenOatTonic: { category: 'herb', name: 'Golden Oat Tonic' },
      sweetCloverBundle: { category: 'herb', name: 'Sweet Clover Bundle' },
    }[goodId],
    ...extra,
  };
}

/** Makes players for one test file, whose good is `goodId`. */
export function shelfPlayers(goodId) {
  const rows = schemaRows('TestFixture-8o83w1');

  const clearShelf = async () => {
    await prisma.shopShelfPiece.deleteMany({ where: { goodId } });
    await prisma.shopShelf.deleteMany({ where: { goodId } });
  };

  return {
    rows,
    clearShelf,

    /** Removes the players with everything of theirs, then the good's shelf. */
    async cleanUp() {
      const cleanup = createCleanupTracker();
      const userId = { in: [...rows.ids.users] };
      cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId } }), 'ledger');
      cleanup.add(() => rows.cleanUp(), 'rows');
      cleanup.add(clearShelf, 'shelf');
      await cleanup.run();
    },

    /** Pieces already on the shelf, as `seller` left them there. */
    async stock(seller, prices, extra = {}) {
      await prisma.shopShelf.createMany({ data: [{ goodId }], skipDuplicates: true });
      const data = prices.map(price => ({ goodId, sellerId: seller.id, price, ...extra }));
      return prisma.shopShelfPiece.createManyAndReturn({ data });
    },

    /** A signed-in player who owns `inventory`. */
    async player({ inventory = [], money = 1000, settings = {} } = {}) {
      const { id, email, username } = await rows.player();
      await prisma.user.update({
        where: { id },
        data: { money, settings: { ...settings, inventory } },
      });
      const token = generateTestToken({ id, email, role: 'user' });
      const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
      const post = (path, body) =>
        request(app)
          .post(path)
          .set('Authorization', `Bearer ${token}`)
          .set('Origin', origin)
          .set('Cookie', csrf.cookieHeader)
          .set('X-CSRF-Token', csrf.csrfToken)
          .send(body);
      const get = path =>
        request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token}`);
      /** One shop's shelves as this player sees them; `shelf` is this file's good. */
      const readShop = async shop => {
        const res = await get(`${shelvesPath}/${shop}`);
        if (res.status !== 200) {
          throw new Error(`GET ${shop} answered ${res.status}: ${JSON.stringify(res.body)}`);
        }
        const { shelves, sellable } = res.body.data;
        return { res, shelves, sellable, shelf: shelves.find(shelf => shelf.goodId === goodId) };
      };
      const settingsNow = async () =>
        (await prisma.user.findUnique({ where: { id }, select: { settings: true } })).settings;

      return {
        id,
        email,
        username,
        token,
        post,
        get,
        settingsNow,
        inventoryNow: async () => (await settingsNow()).inventory,
        list: (inventoryItemId, price) => post(`${shelvesPath}/list`, { inventoryItemId, price }),
        takeBack: pieceId => post(`${shelvesPath}/take-back`, { pieceId }),
        buy: (pieceId, extra = {}) => post(`${shelvesPath}/buy`, { pieceId, ...extra }),
        moneyNow: async () =>
          (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money,
        /** The stored coin rows, oldest first. */
        ledger: () =>
          prisma.userTransaction.findMany({ where: { userId: id }, orderBy: { id: 'asc' } }),
        notices: () =>
          prisma.notification.findMany({
            where: { userId: id },
            select: { type: true, payload: true },
          }),
        tackShop: () => readShop('tack-shop'),
        feedShop: () => readShop('feed-shop'),
        pieces: () =>
          prisma.shopShelfPiece.findMany({
            where: { goodId, sellerId: id },
            orderBy: { price: 'asc' },
          }),
      };
    },
  };
}

/** The refusal's status and code together, so a failure shows both. */
export const answer = res => ({ status: res.status, code: res.body.data?.code });
