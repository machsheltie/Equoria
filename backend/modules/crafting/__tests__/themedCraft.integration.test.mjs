/**
 * Making themed tack from themed materials (Equoria-hmm14.3; Q-DESK-981 A, 955 A, 937, 1074 A).
 * Real routes, sign-in, CSRF and database.
 */

import { describe, it, expect, afterEach } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { ordinaryMaterials, themedPlayer } from './helpers/themedPlayers.mjs';

const halter = 'basic-halter-snowflakeLace';
const blanket = 'cloth-blanket-snowflakeLace';
const pad = 'overlay-saddle-pad-snowflakeLace';
const bridle = 'precision-bridle-snowflakeLace';
const recipesPath = '/api/v1/crafting/recipes';

const cleanup = createCleanupTracker();
const player = start => themedPlayer(cleanup, start);
afterEach(() => cleanup.run(), 60000);

const answer = res => ({
  status: res.status,
  message: res.body.message,
  code: res.body.data?.code,
});

describe('crafting a themed item', () => {
  it('makes a Snowflake Lace Halter from one Snowflake Lace and 75 EQ, and takes nothing else', async () => {
    const maker = await player({ money: 75, pieces: { snowflakeLace: 1, roseRibbon: 2 } });

    const res = await maker.craft(halter, 1);

    expect({ status: res.status, body: res.body }).toMatchObject({
      status: 200,
      body: {
        success: true,
        message: 'You crafted Snowflake Lace Halter!',
        data: {
          item: {
            itemId: 'crafted-basic-halter-snowflakeLace',
            category: 'halter',
            name: 'Snowflake Lace Halter',
            bonus: '+2 presentation in Conformation Shows',
            isCosmetic: true,
            quantity: 1,
            origin: 'crafted',
            equippedToHorseId: null,
          },
          remainingMaterials: ordinaryMaterials,
          remainingPieces: { material: 'snowflakeLace', name: 'Snowflake Lace', quantity: 0 },
          coinsSpent: 75,
          newBalance: 0,
        },
      },
    });
    expect(await maker.now()).toEqual({
      money: 0,
      materials: ordinaryMaterials,
      items: ['crafted-basic-halter-snowflakeLace'],
      pieces: { snowflakeLace: 0, roseRibbon: 2 },
      // The category the workshop's growth counts (Q-DESK-1074 A).
      crafted: [75],
      burned: [75],
    });
    const { settings } = await prisma.user.findUnique({
      where: { id: maker.id },
      select: { settings: true },
    });
    expect(settings.inventory).toEqual([res.body.data.item]);
    expect(
      await prisma.craftingMaterialEntry.findMany({
        where: { userId: maker.id, source: 'craft' },
        select: { material: true, quantity: true, sourceKey: true, showId: true, horseId: true },
      }),
    ).toEqual([
      {
        material: 'snowflakeLace',
        quantity: -1,
        sourceKey: `craft:${res.body.data.item.id}`,
        showId: null,
        horseId: null,
      },
    ]);
  }, 60000);

  it.each([
    [blanket, 4, 120, 'Snowflake Lace Blanket'],
    [bridle, 5, 400, 'Snowflake Lace Precision Bridle'],
    [pad, 7, 280, 'Snowflake Lace Saddle Pad'],
  ])(
    '%s takes %i pieces and %i EQ',
    async (recipeId, pieces, cost, name) => {
      const maker = await player({ workshopTier: 2, pieces: { snowflakeLace: 9 } });
      const res = await maker.craft(recipeId, 9);
      expect(res.status).toBe(200);
      expect(res.body.data.item.name).toBe(name);
      expect(await maker.now()).toMatchObject({
        money: 1000 - cost,
        materials: ordinaryMaterials,
        pieces: { snowflakeLace: 9 - pieces },
        crafted: [cost],
        burned: [cost],
      });
    },
    60000,
  );

  it('an ordinary craft leaves the themed pieces untouched', async () => {
    const maker = await player({ pieces: { snowflakeLace: 3 } });
    const res = await maker.post('/api/v1/crafting/craft', { recipeId: 'basic-halter' });
    expect(res.status).toBe(200);
    expect(await maker.now()).toMatchObject({
      money: 925,
      materials: { ...ordinaryMaterials, leather: 1 },
      items: ['crafted-basic-halter'],
      pieces: { snowflakeLace: 3 },
    });
  }, 60000);
});

describe('a themed craft that is refused takes nothing', () => {
  async function expectRefused(maker, [recipeId, have], expected) {
    const before = await maker.now();
    expect(answer(await maker.craft(recipeId, have))).toEqual(expected);
    expect(await maker.now()).toEqual(before);
  }
  const stockChanged = {
    status: 409,
    message: 'Your Snowflake Lace just changed. Here is what you have now.',
    code: 'stockChanged',
  };

  it('with too few pieces, in the words a player reads', async () => {
    const maker = await player({ pieces: { snowflakeLace: 3 } });
    await expectRefused(maker, [blanket, 3], {
      status: 400,
      message: 'This takes 4 pieces of Snowflake Lace. You have 3.',
      code: 'notEnoughPieces',
    });
    await expectRefused(maker, ['basic-halter-roseRibbon', 0], {
      status: 400,
      message: 'This takes 1 piece of Rose Ribbon. You have none.',
      code: 'notEnoughPieces',
    });
  }, 60000);

  it("when the pieces are another player's", async () => {
    await player({ pieces: { snowflakeLace: 5 } });
    const maker = await player();
    await expectRefused(maker, [halter, 0], {
      status: 400,
      message: 'This takes 1 piece of Snowflake Lace. You have none.',
      code: 'notEnoughPieces',
    });
    await expectRefused(maker, [halter, 5], stockChanged);
  }, 60000);

  it('with too few EQ', async () => {
    const maker = await player({ money: 74, pieces: { snowflakeLace: 1 } });
    await expectRefused(maker, [halter, 1], {
      status: 400,
      message: 'Insufficient EQ (need 75 EQ)',
      code: undefined,
    });
  }, 60000);

  it('when the workshop cannot make it yet (Q-DESK-937)', async () => {
    const maker = await player({ pieces: { snowflakeLace: 9 } });
    await expectRefused(maker, [bridle, 9], {
      status: 403,
      message: 'Not yet available at your workshop',
      code: undefined,
    });
  }, 60000);

  it('when a lost answer makes the player press again with the old count', async () => {
    const maker = await player({ pieces: { snowflakeLace: 3 } });
    expect((await maker.craft(halter, 3)).status).toBe(200);
    await expectRefused(maker, [halter, 3], stockChanged);
  }, 60000);

  it('when the page sends no count, or one that is not a number', async () => {
    const maker = await player({ pieces: { snowflakeLace: 3 } });
    for (const have of [undefined, null, '3', [3]]) {
      await expectRefused(maker, [halter, have], stockChanged);
    }
  }, 60000);

  it('for a material that is not a themed one, or a recipe id that is not text', async () => {
    const maker = await player({ pieces: { snowflakeLace: 3 } });
    for (const recipeId of ['basic-halter-leather', 'basic-halter-snowflakelace', { id: halter }]) {
      await expectRefused(maker, [recipeId, 3], {
        status: 404,
        message: 'Recipe not found',
        code: undefined,
      });
    }
  }, 60000);
});

describe('what the workshop shows', () => {
  const ordinaryIds = ['basic-halter', 'cloth-blanket', 'overlay-saddle-pad', 'precision-bridle'];

  it('no themed recipe and no themed material for a player with no pieces', async () => {
    const visitor = await player();
    const recipes = (await visitor.get(recipesPath)).body.data;
    expect(recipes.recipes.map(recipe => recipe.id).sort()).toEqual(ordinaryIds);
    expect(recipes.themedRecipes).toEqual([]);
    expect((await visitor.get('/api/v1/crafting/materials')).body.data.themed).toEqual([]);
  }, 60000);

  it('the four items of each material held, in their own list', async () => {
    const maker = await player({ workshopTier: 1, pieces: { snowflakeLace: 6, copperStuds: 1 } });
    const { recipes, themedRecipes } = (await maker.get(recipesPath)).body.data;

    expect(recipes.map(recipe => recipe.id).sort()).toEqual(ordinaryIds);
    expect(themedRecipes).toHaveLength(8);
    expect(themedRecipes.find(recipe => recipe.id === halter)).toEqual({
      id: halter,
      name: 'Snowflake Lace Halter',
      description: expect.stringMatching(/^White lace, fine as frost, .+\.$/),
      material: 'snowflakeLace',
      materialName: 'Snowflake Lace',
      pieces: 1,
      have: 6,
      cost: 75,
      tier: 0,
      locked: false,
      affordable: true,
      bonus: '+2 presentation in Conformation Shows',
    });
    const offered = id => themedRecipes.find(recipe => recipe.id === id);
    // Old contract (q32): the themed blanket and pad were comingSoon. Owner ruling
    // Q-DESK-1290 A: looks only in every material, so neither says Coming soon.
    expect(offered(blanket)).toMatchObject({ locked: false, affordable: true });
    expect(offered(pad)).toMatchObject({ locked: false, affordable: false });
    expect(offered(blanket)).not.toHaveProperty('comingSoon');
    expect(offered(pad)).not.toHaveProperty('comingSoon');
    expect(offered(bridle)).toMatchObject({
      locked: true,
      lockReason: 'Not yet available at your workshop',
      affordable: false,
    });
    expect(offered('basic-halter-copperStuds')).toMatchObject({ affordable: true, have: 1 });
    expect(offered('cloth-blanket-copperStuds')).toMatchObject({ affordable: false, have: 1 });
  }, 60000);

  it('the pieces held, and no longer a material that is used up', async () => {
    const maker = await player({ pieces: { snowflakeLace: 1, copperStuds: 2 } });
    const stock = async () => (await maker.get('/api/v1/crafting/materials')).body.data;
    const studs = { material: 'copperStuds', name: 'Copper Studs', quantity: 2 };
    expect(await stock()).toMatchObject({
      materials: ordinaryMaterials,
      themed: [studs, { material: 'snowflakeLace', name: 'Snowflake Lace', quantity: 1 }],
    });
    expect((await maker.craft(halter, 1)).status).toBe(200);
    expect((await stock()).themed).toEqual([studs]);
    const { themedRecipes } = (await maker.get(recipesPath)).body.data;
    expect([...new Set(themedRecipes.map(recipe => recipe.material))]).toEqual(['copperStuds']);
  }, 60000);
});

it('the Tack Shop does not take a themed item (Q-DESK-955 A)', async () => {
  const maker = await player({ pieces: { snowflakeLace: 1 } });
  const { item } = (await maker.craft(halter, 1)).body.data;
  const res = await maker.post('/api/v1/shop-shelves/list', {
    inventoryItemId: item.id,
    price: 300,
  });
  expect(answer(res)).toMatchObject({ status: 400, code: 'notTakenHere' });
  expect((await maker.now()).items).toEqual([item.itemId]);
}, 60000);
