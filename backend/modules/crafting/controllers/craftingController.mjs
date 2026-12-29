/**
 * Crafting Controller
 * Leathersmith Workshop crafting system — materials, recipes, and item crafting.
 *
 * Data model (no schema migration required):
 *   User.settings.craftingMaterials: { leather, cloth, dye, metal, thread }
 *   UserTransaction, category `crafting`: one row per piece made; the workshop grows by
 *     their count (services/workshopGrowth.mjs)
 *   User.settings.workshopTier: integer 0-3, a floor under the tier the pieces made have earned
 *   User.settings.inventory: Array of owned items (crafted items gain origin: 'crafted')
 *   CraftingMaterialEntry: pieces of the themed materials (services/themedPieces.mjs)
 *
 * Routes:
 *   GET  /api/v1/crafting/materials  → player's current material stockpile, and what is for sale
 *   GET  /api/v1/crafting/recipes    → all recipes with availability status
 *   POST /api/v1/crafting/craft      → craft an item from a recipe
 */

import { randomUUID } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { craftingRecipes, findRecipe, themedRecipes } from '../data/craftingRecipes.mjs';
import { materialsForSale } from '../services/materialPurchase.mjs';
import { getMaterials, materialNames } from '../services/materialStock.mjs';
import {
  checkPiecesForCraft,
  piecesHeldOf,
  takePiecesForCraftTx,
  themedPiecesHeld,
  ThemedCraftRefusedError,
} from '../services/themedPieces.mjs';
import { piecesToGo, workshopOf } from '../services/workshopGrowth.mjs';
import {
  findEarlierPurchase,
  purchaseMarkOf,
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../economy/index.mjs';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The ruled words for a recipe above the player's workshop (Q-DESK-937). */
const notYetAvailable = 'Not yet available at your workshop';

/**
 * Returns the inventory array from User.settings, defaulting to [].
 * @param {object|null} settings
 * @returns {Array}
 */
function getInventory(settings) {
  if (!settings || typeof settings !== 'object') {
    return [];
  }
  const inv = settings.inventory;
  return Array.isArray(inv) ? inv : [];
}

/**
 * Checks if the player has enough materials for a recipe.
 * Returns null if sufficient, or a human-readable deficit string if not.
 * @param {{ leather, cloth, dye, metal, thread }} have
 * @param {{ leather, cloth, dye, metal, thread }} need
 * @returns {string|null}
 */
function getMaterialDeficit(have, need) {
  const deficits = [];
  for (const mat of materialNames) {
    const gap = (need[mat] || 0) - (have[mat] || 0);
    if (gap > 0) {
      deficits.push(`${gap} ${mat}`);
    }
  }
  return deficits.length > 0 ? deficits.join(', ') : null;
}

/** The materials left after spending a recipe's cost. */
function deductMaterials(have, need) {
  const left = {};
  for (const mat of materialNames) {
    left[mat] = have[mat] - (need[mat] || 0);
  }
  return left;
}

/** The themed recipes of the materials a player holds, as the workshop page reads them. */
function themedRecipesFor(piecesHeld, workshop) {
  return piecesHeld.flatMap(({ material, quantity: have }) =>
    themedRecipes
      .filter(recipe => recipe.material === material)
      .map(recipe => {
        const locked = recipe.tier > workshop.tier;
        return {
          id: recipe.id,
          name: recipe.name,
          description: recipe.description,
          material,
          materialName: recipe.materialName,
          pieces: recipe.pieces,
          have,
          cost: recipe.cost,
          tier: recipe.tier,
          locked,
          lockReason: locked ? notYetAvailable : undefined,
          piecesToGo: piecesToGo(recipe, workshop),
          affordable: !locked && have >= recipe.pieces,
          comingSoon: recipe.comingSoon,
          bonus: recipe.bonus,
        };
      }),
  );
}

/**
 * What the workshop page is drawn from: the player's settings, how far the workshop has grown
 * and the themed pieces held, all as they stood at one moment. Read separately, a craft saved
 * in between showed a piece as open and paid for with materials that were already spent.
 * @param {string} userId
 * @returns {Promise<{ settings: object, workshop: object, themed: Array }|null>} null: no such user
 */
function readWorkshopPage(userId) {
  return prisma.$transaction(
    async tx => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { settings: true } });
      if (!user) {
        return null;
      }
      const workshop = await workshopOf(tx, userId, user.settings);
      const themed = await themedPiecesHeld(tx, userId);
      return { settings: user.settings, workshop, themed };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
}

/** Thrown inside the craft tx when the workshop turns the craft down; nothing is taken. */
class CraftRefusedError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ── Controllers ──────────────────────────────────────────────────────────────

/**
 * GET /crafting/materials
 * Returns the player's current material stockpile, workshop tier, what the shop sells, and
 * the pieces of themed materials held.
 */
export async function getMaterialsEndpoint(req, res) {
  try {
    const userId = req.user.id;
    const page = await readWorkshopPage(userId);
    if (!page) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const { themed } = page;
    const materials = getMaterials(page.settings);
    const { tier: workshopTier } = page.workshop;

    logger.info(`[craftingController] getMaterials for user ${userId}`);
    return res.json({
      success: true,
      data: { materials, workshopTier, forSale: materialsForSale(), themed },
    });
  } catch (err) {
    logger.error(`[craftingController] getMaterials error: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}

/**
 * GET /crafting/recipes
 * Returns all crafting recipes enriched with locked/unlocked status based on player's workshop tier.
 * A locked one says in `piecesToGo` how many more pieces the player must make to open it.
 * `themedRecipes` is a list of its own, for the themed materials the player holds: a page that
 * draws `recipes` reads each one's ordinary `materials`, which a themed recipe does not have.
 */
export async function getRecipes(req, res) {
  try {
    const userId = req.user.id;
    const page = await readWorkshopPage(userId);
    if (!page) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const { workshop } = page;
    const workshopTier = workshop.tier;
    const materials = getMaterials(page.settings);

    const recipes = craftingRecipes.map(recipe => {
      const locked = recipe.tier > workshopTier;
      const deficit = getMaterialDeficit(materials, recipe.materials);
      return {
        ...recipe,
        locked,
        affordable: !locked && deficit === null,
        deficit: deficit ?? undefined,
        lockReason: locked ? notYetAvailable : undefined,
        piecesToGo: piecesToGo(recipe, workshop),
      };
    });
    const themed = themedRecipesFor(page.themed, workshop);

    logger.info(
      `[craftingController] getRecipes for user ${userId} (workshopTier ${workshopTier})`,
    );
    return res.json({ success: true, data: { workshopTier, recipes, themedRecipes: themed } });
  } catch (err) {
    logger.error(`[craftingController] getRecipes error: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}

/**
 * POST /crafting/craft
 * Body: { recipeId: string, have?: number }
 * Validates materials + coins + workshop tier, deducts resources, adds crafted item to inventory.
 * A themed recipe takes pieces of its one material instead of the ordinary five, and needs
 * `have`, the pieces the page was showing.
 *
 * Header: Idempotency-Key names one press of Craft (the route checks it, `req.requestKey`).
 * A repeat of a press that made its item finds the mark on the player's ledger row and is
 * answered as made, with the counts of now and without the item, which may be on a horse or
 * gone since; nothing is written (economy's purchaseRepeat.mjs, Equoria-hmm14.4). The same key
 * for another recipe is another craft. A page from before the key sends none.
 */
export async function craftItem(req, res) {
  try {
    const userId = req.user.id;
    const { recipeId, have } = req.body;

    const recipe = findRecipe(recipeId);
    if (!recipe) {
      return res.status(404).json({ success: false, message: 'Recipe not found' });
    }
    const isThemed = Boolean(recipe.material);
    const purchaseMark = req.requestKey ? purchaseMarkOf(req.requestKey, recipe.id) : null;

    const newItem = {
      // A real unique id: a millisecond timestamp collides for two crafts in the same
      // millisecond, and equip/unequip address records by id (Equoria-d5ncx).
      id: `crafted-${randomUUID()}-${recipe.result}`,
      itemId: recipe.result,
      category: recipe.resultCategory,
      name: recipe.resultName,
      // Only scoring items (saddles, bridles, halters) have effect text; the rest is marked comingSoon (q32).
      ...(recipe.bonus ? { bonus: recipe.bonus } : {}),
      ...(recipe.comingSoon ? { comingSoon: true } : {}),
      isCosmetic: recipe.isCosmetic,
      quantity: 1,
      origin: 'crafted',
      craftedAt: new Date().toISOString(),
      equippedToHorseId: null,
      equippedToHorseName: null,
    };

    // Equoria-6g8wm: the money debit, the settings update and the ledger row commit in ONE
    // $transaction or not at all.
    let made;
    try {
      made = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          // The User row first, the lock every settings writer takes (Equoria-cmvmy): what is
          // read below stays true until this craft is saved, and a repeat of the same press
          // waits here until the first one is.
          await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
          const player = await tx.user.findUnique({
            where: { id: userId },
            select: { money: true, settings: true },
          });
          if (!player) {
            throw new CraftRefusedError(404, 'User not found');
          }
          const materials = getMaterials(player.settings);
          const piecesHeld = isThemed ? await piecesHeldOf(tx, userId, recipe.material) : 0;
          const piecesLeft = quantity =>
            isThemed
              ? {
                  remainingPieces: {
                    material: recipe.material,
                    name: recipe.materialName,
                    quantity,
                  },
                }
              : {};

          // Before every check: whatever has changed since, this press is already paid.
          const earlier =
            purchaseMark &&
            (await findEarlierPurchase(tx, { userId, category: 'crafting', purchaseMark }));
          if (earlier) {
            return {
              remainingMaterials: materials,
              ...piecesLeft(piecesHeld),
              coinsSpent: earlier.amount,
              newBalance: player.money,
            };
          }

          // Counted here, behind the row lock: a craft that was ahead of this one is saved.
          const workshop = await workshopOf(tx, userId, player.settings);
          if (recipe.tier > workshop.tier) {
            throw new CraftRefusedError(403, notYetAvailable);
          }
          if (isThemed) {
            checkPiecesForCraft({ recipe, held: piecesHeld, have });
          } else {
            const deficit = getMaterialDeficit(materials, recipe.materials);
            if (deficit) {
              throw new CraftRefusedError(400, `Insufficient materials: need ${deficit}`);
            }
          }

          // Equoria-kl16c: paired SystemAccount burn credit (money conservation).
          const newBalance = await debitMoneyOrThrow(tx, {
            userId,
            amount: recipe.cost,
            systemAccount: systemAccountBurn,
            category: 'craftingFeeBurn',
            description: `Crafting fee — ${recipe.resultName}`,
            metadata: { recipeId, result: recipe.result },
          });
          if (isThemed) {
            await takePiecesForCraftTx(tx, { userId, recipe, itemId: newItem.id });
          }
          const remainingMaterials = isThemed
            ? materials
            : deductMaterials(materials, recipe.materials);
          const inventory = getInventory(player.settings);
          // Finding 1 (Equoria-6p398.1): only the two keys this craft owns are
          // written, by path, so a concurrent bank claim's `lastWeeklyClaimDate`
          // survives. The inventory compare-and-swap stays as a second guard.
          // A themed craft owns only the inventory.
          const affectedSettings = await updateUserSettingsPaths(tx, userId, {
            set: {
              ...(isThemed ? {} : { craftingMaterials: remainingMaterials }),
              inventory: [...inventory, newItem],
            },
            expect: { inventory: { equals: inventory, whenMissing: [] } },
          });
          if (affectedSettings !== 1) {
            throw new CraftRefusedError(
              409,
              'Your inventory changed while this craft was in flight. Please retry.',
            );
          }
          // Equoria-4539b: tx-first ledger writer (Equoria-pqp69). Drops the
          // caller-supplied balanceAfter — recordTransactionTx reads the
          // authoritative balance from the same tx so the audit row cannot drift
          // from the actual post-debit value.
          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: recipe.cost,
            category: 'crafting',
            description: `Crafted ${recipe.resultName}`,
            metadata: {
              recipeId,
              result: recipe.result,
              ...(purchaseMark ? { purchaseMark } : {}),
            },
          });
          return {
            item: newItem,
            remainingMaterials,
            ...piecesLeft(piecesHeld - recipe.pieces),
            coinsSpent: recipe.cost,
            newBalance,
          };
        }),
        { message: 'The workshop is busy right now, please retry in a moment.' },
      );
    } catch (txErr) {
      if (txErr instanceof ThemedCraftRefusedError) {
        return res
          .status(txErr.status)
          .json({ success: false, message: txErr.message, data: { code: txErr.code } });
      }
      if (txErr instanceof CraftRefusedError) {
        return res.status(txErr.status).json({ success: false, message: txErr.message });
      }
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          message: `Insufficient EQ (need ${recipe.cost.toLocaleString('en-US')} EQ)`,
        });
      }
      throw txErr;
    }

    logger.info(
      `[craftingController] craftItem: user ${userId} ${
        made.item ? 'crafted' : 'was told again of'
      } ${recipe.resultName} (recipe: ${recipeId})`,
    );

    return res.json({ success: true, message: `You crafted ${recipe.resultName}!`, data: made });
  } catch (err) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (err?.status === 503) {
      return res.status(503).json({ success: false, message: err.message });
    }
    logger.error(`[craftingController] craftItem error: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}
