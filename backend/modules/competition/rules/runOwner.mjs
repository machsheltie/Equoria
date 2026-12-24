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

/**
 * The run facts one saved horse gives its Prestige ledger row (Equoria-o9d15, Equoria-ay5wq):
 * its owner at the run, every club that player was in then, and when the show ran.
 *
 * A ledger row is never rewritten, so what the run did not save is null, "not known". It is
 * never filled from the entrant, from today or from the time of the payout. An empty club list
 * is known: the owner was in no club, or nobody owned the horse.
 *
 * @param {{ runOwnerUserId?: string|null, runOwnerClubIds?: number[] }} record - one staged or
 *   frozen horse
 * @param {Date|string|null|undefined} ranAt - when its show ran, as saved
 * @returns {{ runOwnerId: string|null, runOwnerClubIds: number[]|null, ranAt: Date|string|null }}
 */
export function runFactsOf(record, ranAt) {
  // Clubs say nothing without the player they belong to.
  const ownerSaved = record.runOwnerUserId !== undefined;
  return {
    runOwnerId: record.runOwnerUserId ?? null,
    runOwnerClubIds: (ownerSaved ? record.runOwnerClubIds : null) ?? null,
    ranAt: ranAt ?? null,
  };
}
