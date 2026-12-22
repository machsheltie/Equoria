/**
 * Who owned a horse when its show ran (Equoria-vc855).
 *
 * The Prestige validity rule counts the OWNERS at the run (bible vol 13 [LOCKED],
 * Q-DESK-767), and a horse can be sold while it is entered, so the entrant is not always
 * the owner. Every record a show is settled from (the staged ordering of a ridden show or
 * a Parade, the frozen entries of a Conformation class) keeps the owner beside the entrant
 * as `runOwnerUserId`, read once at the run. A payout never reads the owner again: a sale
 * after the run changes nothing.
 *
 * - a user id: the owner at the run;
 * - null: nobody owned the horse at the run, so it is not an owner of the field;
 * - no such key: staged before Equoria-vc855. The owner at that run was never saved and is
 *   not guessed. The class counts the entrant, as every ledger row the same show may
 *   already have written did, so all its rows agree.
 *
 * Prestige evidence only: prizes, results, XP, weekly tasks and the Monthly boards stay
 * with the entrant (ruling q256, Q-DESK-950).
 *
 * @param {{ runOwnerUserId?: string|null }} record - one staged or frozen horse
 * @param {string|null|undefined} entrantUserId - the player who entered it
 * @returns {string|null} the owner to count, or null for none
 */
export function runOwnerOrEntrant(record, entrantUserId) {
  return (record.runOwnerUserId === undefined ? entrantUserId : record.runOwnerUserId) ?? null;
}
