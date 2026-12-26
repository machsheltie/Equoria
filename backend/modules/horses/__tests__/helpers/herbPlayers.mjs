/**
 * Players and horses for the tests of giving an herb (Equoria-t4ekc.3, .4): real rows, real
 * sign-in and CSRF.
 */

import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import {
  gameCalendarDate,
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
} from '../../../../utils/gameTime.mjs';

const origin = 'http://localhost:3000';
const halfDayMs = 12 * 60 * 60 * 1000;

/** Noon-ish Eastern, `days` game days ago. */
export const daysAgo = days =>
  new Date(startOfGameDayIndex(gameDayIndex(new Date()) - days).getTime() + halfDayMs);
/** The day's mark as it is stored, `days` game days ago. */
export const markOf = (days = 0) => ({ givenOn: gameDateKey(daysAgo(days)) });

/** Days since the last feeding that give each hunger word. */
export const hungryDays = { Excellent: 1, 'Very Good': 3, Good: 5, Fair: 7, Bad: 9 };
export const hungry = word => ({ lastFedDate: daysAgo(hungryDays[word]), hungerSince: null });

const herbNames = {
  sweetCloverBundle: 'Sweet Clover Bundle',
  rosehipTreat: 'Rosehip Treat',
  raspberryLeafBlend: 'Raspberry Leaf Blend',
  goldenOatTonic: 'Golden Oat Tonic',
  maresGoldMash: "Mare's Gold Mash",
};
/** One herb as `POST /herbalist/make` writes it. */
export const herbRecord = (itemId, id = `crafted-${itemId}`) => ({
  id,
  itemId,
  category: 'herb',
  name: herbNames[itemId],
  quantity: 1,
  origin: 'crafted',
  craftedAt: '2026-12-20T12:00:00.000Z',
  equippedToHorseId: null,
  equippedToHorseName: null,
});
export const feedRecord = (tier = 'basic', quantity = 10) => ({
  id: `feed-${tier}`,
  itemId: tier,
  category: 'feed',
  name: tier,
  quantity,
});

/** The refusal's status and code together, so a failure shows both. */
export const answer = res => ({ status: res.status, code: res.body.data?.code });

export function herbPlayers(prefix) {
  const rows = schemaRows(prefix);

  const horseNow = id => prisma.horse.findUnique({ where: { id } });

  return {
    horseNow,

    /** Removes the players and horses with everything of theirs. */
    async cleanUp() {
      const cleanup = createCleanupTracker();
      const userId = { in: rows.ids.users };
      const horseId = { in: rows.ids.horses };
      cleanup.add(() => prisma.notification.deleteMany({ where: { userId } }), 'notices');
      cleanup.add(() => prisma.horseSale.deleteMany({ where: { sellerId: userId } }), 'sales');
      cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId } }), 'ledger');
      cleanup.add(() => prisma.horse.deleteMany({ where: { damId: horseId } }), 'foals');
      cleanup.add(() => rows.cleanUp(), 'rows');
      await cleanup.run();
    },

    /** A grown mare on Basic Feed, last fed yesterday (hunger Excellent), unless `extra` says so. */
    horse: (owner, extra = {}) =>
      rows.horse({
        userId: owner.id,
        dateOfBirth: gameCalendarDate(new Date(), -6 * 7),
        age: 6,
        healthStatus: 'Excellent',
        lastVettedDate: gameCalendarDate(new Date(), -1),
        equippedFeedType: 'basic',
        ...hungry('Excellent'),
        ...extra,
      }),

    /** A signed-in player who owns `inventory`. */
    async player(inventory = [], { money = 1000 } = {}) {
      const { id, email } = await rows.player();
      const setInventory = next =>
        prisma.user.update({
          where: { id },
          data: { settings: { tour: 'done', inventory: next } },
        });
      await prisma.user.update({ where: { id }, data: { money } });
      await setInventory(inventory);
      const token = generateTestToken({ id, email, role: 'user' });
      const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
      const post = (path, body, { withCsrf = true } = {}) => {
        const sent = request(app)
          .post(`/api/v1${path}`)
          .set('Authorization', `Bearer ${token}`)
          .set('Origin', origin)
          .set('Cookie', csrf.cookieHeader);
        return (withCsrf ? sent.set('X-CSRF-Token', csrf.csrfToken) : sent).send(body);
      };
      const inventoryNow = async () =>
        (await prisma.user.findUnique({ where: { id }, select: { settings: true } })).settings
          .inventory;
      return {
        id,
        post,
        get: path =>
          request(app)
            .get(`/api/v1${path}`)
            .set('Origin', origin)
            .set('Authorization', `Bearer ${token}`),
        feed: (horse, herbItemId) =>
          post(`/horses/${horse.id}/feed`, herbItemId === undefined ? {} : { herbItemId }),
        treat: horse => post(`/horses/${horse.id}/give-treat`),
        setInventory,
        inventoryNow,
        /** Units of one good across every record. */
        unitsOf: async itemId =>
          (await inventoryNow())
            .filter(record => record.itemId === itemId)
            .reduce((sum, { quantity }) => sum + quantity, 0),
      };
    },
  };
}
