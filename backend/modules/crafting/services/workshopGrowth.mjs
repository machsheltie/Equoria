/**
 * The workshop grows by making (Equoria-gq7kj; owner rulings Q-DESK-1057 A and 1074 A).
 *
 * A piece made is one `crafting` row of the player's own ledger. A craft, ordinary or themed,
 * writes exactly one, in its own transaction, and nothing deletes it: a piece since sold still
 * counts, a refused craft or a repeat of one press never does. Nothing is stored beside it.
 */

/** Pieces of tack a player must have made before the workshop can make a recipe of each tier. */
export const piecesForTier = Object.freeze({ 1: 10, 2: 30 });

/**
 * The stored workshop tier (integer 0-3). Nothing in the game writes it; it is a floor under
 * the tier the pieces made have earned.
 * @param {object|null} settings
 * @returns {number}
 */
function getWorkshopTier(settings) {
  if (!settings || typeof settings !== 'object') {
    return 0;
  }
  const tier = settings.workshopTier;
  const parsed = parseInt(tier, 10);
  if (isNaN(parsed) || parsed < 0) {
    return 0;
  }
  if (parsed > 3) {
    return 3;
  }
  return parsed;
}

/**
 * How far a player's workshop has grown. A craft passes its own transaction and calls this
 * after it has locked the player's row, so a piece saved a moment before is counted.
 * @param {object} db - the transaction of a craft, or of the page's read
 * @param {string} userId
 * @param {object|null} settings - User.settings
 * @returns {Promise<{ tier: number, piecesMade: number }>}
 */
export async function workshopOf(db, userId, settings) {
  const piecesMade = await db.userTransaction.count({ where: { userId, category: 'crafting' } });
  const earned = Object.keys(piecesForTier)
    .map(Number)
    .filter(tier => piecesMade >= piecesForTier[tier]);
  return { tier: Math.max(getWorkshopTier(settings), ...earned), piecesMade };
}

/**
 * How many more pieces open a recipe; undefined when the workshop can make it now.
 * @param {{ tier: number }} recipe
 * @param {{ tier: number, piecesMade: number }} workshop
 * @returns {number|undefined}
 */
export function piecesToGo(recipe, { tier, piecesMade }) {
  return recipe.tier > tier ? piecesForTier[recipe.tier] - piecesMade : undefined;
}
