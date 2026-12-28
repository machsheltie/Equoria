/**
 * The port through which a steward's old blocks end friendships when they become a player again
 * (Equoria-korit.3, Equoria-x2tx5).
 *
 * What a block does to a friendship belongs to the community module, which imports the staff
 * barrel, so staff cannot import community without a module cycle. The app layer hands the function
 * over once at start-up: backend/app/routers.mjs calls registerBlockedFriendshipEnding (as it does
 * for clubCreationPort.mjs).
 */

let endInTx = null;

/** @param {(tx: object, userId: string) => Promise<void>} endBlockedTx */
export function registerBlockedFriendshipEnding(endBlockedTx) {
  endInTx = endBlockedTx;
}

/**
 * End what this steward's blocks now forbid, inside `tx` and before their role is written; throws
 * when not registered.
 * @returns {Promise<void>}
 */
export async function endBlockedFriendships(tx, userId) {
  if (!endInTx) {
    throw new Error('Ending blocked friendships was not registered at start-up');
  }
  await endInTx(tx, userId);
}
