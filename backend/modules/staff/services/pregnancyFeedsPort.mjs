/**
 * The port a time-back has the feeds of mares in foal counted again through (Equoria-n7kna).
 *
 * Which feeds count for a foal is the horses module's rule (pregnancyFeedDays.mjs). The horses
 * module imports the staff barrel, so staff cannot import horses without a module cycle. The app
 * layer hands the staff module the rule once at start-up: backend/app/routers.mjs calls
 * registerPregnancyFeedRecount (as it does for retiredStaffPort.mjs).
 */

let recountFeeds = null;

/**
 * @param {(tx: object, horseIds: number[]) => Promise<number>} recountPregnancyFeedsTx
 */
export function registerPregnancyFeedRecount(recountPregnancyFeedsTx) {
  recountFeeds = recountPregnancyFeedsTx;
}

/**
 * Count again the feeds of every mare whose pregnancy this time-back moved: in apply after the
 * move, in undo after it is put back. The caller's `tx` holds those horses.
 *
 * @returns {Promise<number>} how many mares' counts changed; throws when there are mares to count
 *   and the rule was not registered
 */
export async function recountMovedPregnanciesTx(tx, timeBackId) {
  const moved = await tx.timeBackChange.findMany({
    where: { timeBackId, tableName: 'horses', field: 'inFoalSinceDate' },
    select: { rowId: true },
  });
  if (moved.length === 0) {
    return 0;
  }
  if (!recountFeeds) {
    throw new Error('Counting the feeds of a mare in foal was not registered at start-up');
  }
  return recountFeeds(
    tx,
    moved.map(change => Number(change.rowId)),
  );
}
