/**
 * Players who hold themed materials (Equoria-hmm14.3): real rows, real sign-in and CSRF.
 */

import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';

const origin = 'http://localhost:3000';

export const ordinaryMaterials = Object.freeze({
  leather: 2,
  cloth: 4,
  dye: 3,
  metal: 1,
  thread: 3,
});

/** Pieces as a theme show gives them. */
export const givePieces = (userId, material, quantity, db = prisma) =>
  db.craftingMaterialEntry.create({
    data: {
      userId,
      material,
      quantity,
      source: 'themeShow',
      sourceKey: `testFixture:hmm143:${randomBytes(8).toString('hex')}`,
    },
  });

/**
 * @param {object} cleanup - the file's createCleanupTracker()
 * @param {{ money?: number, workshopTier?: number, pieces?: Record<string, number> }} [start]
 */
export async function themedPlayer(cleanup, { money = 1000, workshopTier = 0, pieces = {} } = {}) {
  const tag = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `TestFixture-hmm143-${tag}@example.com`,
      username: `TestFixture-hmm143-${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Themed',
      lastName: 'Crafter',
      money,
      settings: { craftingMaterials: ordinaryMaterials, workshopTier, inventory: [] },
    },
  });
  const { id } = user;
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: id } }), 'ledger');
  cleanup.add(() => prisma.user.deleteMany({ where: { id } }), 'user');
  for (const [material, quantity] of Object.entries(pieces)) {
    await givePieces(id, material, quantity);
  }
  const token = generateTestToken({ id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const signedIn = req => req.set('Authorization', `Bearer ${token}`).set('Origin', origin);
  const post = (path, body, headers = {}) =>
    signedIn(request(app).post(path))
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .set(headers)
      .send(body);

  return {
    id,
    get: path => signedIn(request(app).get(path)),
    post,
    craft: (recipeId, have) => post('/api/v1/crafting/craft', { recipeId, have }),

    /** Everything a craft may change, read from the database. */
    async now() {
      const { money: moneyNow, settings } = await prisma.user.findUnique({
        where: { id },
        select: { money: true, settings: true },
      });
      const ledger = await prisma.userTransaction.findMany({
        where: { userId: id },
        select: { category: true, amount: true },
      });
      const entries = await prisma.craftingMaterialEntry.findMany({ where: { userId: id } });
      const held = {};
      for (const { material, quantity } of entries) {
        held[material] = (held[material] ?? 0) + quantity;
      }
      const paid = category =>
        ledger.filter(row => row.category === category).map(row => row.amount);
      return {
        money: moneyNow,
        materials: settings.craftingMaterials,
        items: settings.inventory.map(item => item.itemId),
        pieces: held,
        crafted: paid('crafting'),
        burned: paid('craftingFeeBurn'),
      };
    },
  };
}
