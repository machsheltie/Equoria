/**
 * Locked-recipe wording (Equoria-wpz2z) — real DB, no mocks.
 *
 * The workshop grows by making pieces of tack (Equoria-gq7kj), not by an upgrade a
 * player buys, so a locked recipe must not name a tier. Only the lockReason text is
 * asserted here; workshopGrowth.integration.test.mjs covers what opens a recipe.
 *
 * @module __tests__/craftingLockWording
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { craftingRecipes } from '../data/craftingRecipes.mjs';
import { getRecipes, craftItem } from '../controllers/craftingController.mjs';

const suitePrefix = 'craftlock';

function makeRes() {
  return {
    _status: 200,
    _body: null,
    status(code) {
      this._status = code;
      return this;
    },
    json(body) {
      this._body = body;
      return this;
    },
  };
}

async function createUser() {
  const uid = randomBytes(8).toString('hex');
  return prisma.user.create({
    data: {
      id: `${suitePrefix}-${uid}`,
      username: `${suitePrefix}_${uid}`,
      email: `${suitePrefix}-${uid}@example.com`,
      firstName: 'Craft',
      lastName: 'Lock',
      password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyGJ4lxPcxqy',
      emailVerified: true,
      money: 500,
      settings: {
        craftingMaterials: { leather: 5, cloth: 5, dye: 5, metal: 5, thread: 5 },
        workshopTier: 0,
        inventory: [],
      },
    },
  });
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { startsWith: suitePrefix } } });
});

describe('locked recipe wording (Equoria-wpz2z)', () => {
  it('a recipe above the workshop tier says it is not yet available, with no tier number or upgrade hint', async () => {
    const lockedCatalogRecipe = craftingRecipes.find(r => r.tier > 0);
    expect(lockedCatalogRecipe).toBeDefined();
    const user = await createUser();

    const res = makeRes();
    await getRecipes({ user: { id: user.id }, body: {} }, res);

    expect(res._status).toBe(200);
    const locked = res._body.data.recipes.find(r => r.id === lockedCatalogRecipe.id);
    expect(locked.locked).toBe(true);
    expect(locked.lockReason).toBe('Not yet available at your workshop');
    expect(locked.lockReason).not.toMatch(/tier|requires|upgrade|leathersmith/i);
  });

  it('an unlocked recipe carries no lock reason', async () => {
    const openCatalogRecipe = craftingRecipes.find(r => r.tier === 0);
    expect(openCatalogRecipe).toBeDefined();
    const user = await createUser();

    const res = makeRes();
    await getRecipes({ user: { id: user.id }, body: {} }, res);

    const open = res._body.data.recipes.find(r => r.id === openCatalogRecipe.id);
    expect(open.locked).toBe(false);
    expect(open.lockReason).toBeUndefined();
  });
});

describe('craft-time refusal wording (Equoria-wpz2z, Q-DESK-937)', () => {
  it('crafting a locked recipe says it is not yet available, with no upgrade hint', async () => {
    const lockedCatalogRecipe = craftingRecipes.find(r => r.tier > 0);
    const user = await createUser();

    const res = makeRes();
    await craftItem({ user: { id: user.id }, body: { recipeId: lockedCatalogRecipe.id } }, res);

    expect(res._status).toBe(403);
    expect(res._body.message).toBe('Not yet available at your workshop');
  });
});
