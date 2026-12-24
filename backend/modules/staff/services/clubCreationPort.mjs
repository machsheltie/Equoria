/**
 * The port the Steward's Office creates a club through (Equoria-nsgsk).
 *
 * How a club is made belongs to the community module, which imports the staff barrel, so staff
 * cannot import community without a module cycle. The app layer hands the function over once at
 * start-up: backend/app/routers.mjs calls registerClubCreation (as it does for contentRulesPort.mjs).
 */

let createInTx = null;

/** @param {(tx: object, input: object) => Promise<object | null>} createClubTx */
export function registerClubCreation(createClubTx) {
  createInTx = createClubTx;
}

/**
 * Create a club inside `tx`; throws when not registered.
 * @returns {Promise<object | null>} the club, or null when its name is taken
 */
export async function createClub(tx, input) {
  if (!createInTx) {
    throw new Error('Creating a club was not registered at start-up');
  }
  return createInTx(tx, input);
}
