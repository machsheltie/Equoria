/**
 * A player's pieces of the themed materials (Equoria-hmm14.3, Q-DESK-981 A): the sum of their
 * CraftingMaterialEntry rows. Never kept in `settings.craftingMaterials`, which an ordinary
 * craft writes back with only the five ordinary materials.
 */

import { themedMaterials } from '../../../constants/themedMaterials.mjs';

const refusals = Object.freeze({
  stockChanged: { status: 409 },
  notEnoughPieces: { status: 400 },
});

/** A themed craft the workshop turns down; nothing was taken. `message` is for the player. */
export class ThemedCraftRefusedError extends Error {
  /** @param {keyof typeof refusals} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'ThemedCraftRefusedError';
    this.code = code;
    this.status = refusals[code].status;
  }
}

/**
 * The themed materials a player holds, in the order of the year; none that are used up.
 * @param {object} db - the Prisma client, or a transaction's
 * @param {string} userId
 * @returns {Promise<Array<{ material: string, name: string, quantity: number }>>}
 */
export async function themedPiecesHeld(db, userId) {
  const sums = await db.craftingMaterialEntry.groupBy({
    by: ['material'],
    where: { userId },
    _sum: { quantity: true },
  });
  const held = new Map(sums.map(({ material, _sum }) => [material, _sum.quantity]));
  return themedMaterials
    .map(({ code, name }) => ({ material: code, name, quantity: held.get(code) ?? 0 }))
    .filter(({ quantity }) => quantity > 0);
}

/**
 * Lock the player's User row, the lock every craft, purchase and show award takes, then check
 * the pieces. Call it before the coins, so a refusal takes none.
 *
 * `have` is the count the player was shown. Any other count is refused: a repeat of a craft
 * whose answer was lost must not make a second item from pieces that cannot be bought.
 *
 * @param {object} tx
 * @param {{ userId: string, recipe: object, have: unknown }} craft
 * @returns {Promise<number>} the pieces held
 * @throws {ThemedCraftRefusedError}
 */
export async function lockPiecesForCraftTx(tx, { userId, recipe, have }) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  const pieces = await themedPiecesHeld(tx, userId);
  const held = pieces.find(({ material }) => material === recipe.material)?.quantity ?? 0;
  if (have !== held) {
    throw new ThemedCraftRefusedError(
      'stockChanged',
      `Your ${recipe.materialName} just changed. Here is what you have now.`,
    );
  }
  if (held < recipe.pieces) {
    const takes = `${recipe.pieces} ${recipe.pieces === 1 ? 'piece' : 'pieces'}`;
    throw new ThemedCraftRefusedError(
      'notEnoughPieces',
      `This takes ${takes} of ${recipe.materialName}. You have ${held === 0 ? 'none' : held}.`,
    );
  }
  return held;
}

/**
 * Take a craft's pieces, on the transaction that locked and checked them.
 * @param {object} tx
 * @param {{ userId: string, recipe: object, itemId: string }} craft - `itemId`: the new inventory record's id
 */
export async function takePiecesForCraftTx(tx, { userId, recipe, itemId }) {
  await tx.craftingMaterialEntry.create({
    data: {
      userId,
      material: recipe.material,
      quantity: -recipe.pieces,
      source: 'craft',
      sourceKey: `craft:${itemId}`,
    },
  });
}
