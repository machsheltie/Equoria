/**
 * Which competition results belong to a player (Equoria-jea5a): one rule for
 * every surface that lists, counts or marks "this player's results".
 *
 * A result is the player's who entered the show, whoever owns the horse now
 * (owner ruling q256, Equoria-r9q06). A row with no recorded entrant falls back
 * to the horse's owner: the r9q06 backfill took the horse's owner as the entrant
 * where no show entry survived, and the leaderboards read the same
 * COALESCE(entrantUserId, horse.userId). A row WITH an entrant never reaches
 * the horse's current owner.
 *
 * My Results, the hub's check-results nudge and the mark-viewed write all use
 * this filter, so the nudge only ever counts results My Results shows, and
 * opening My Results clears it.
 *
 * Fails closed: Prisma reads an `undefined` filter value as "no filter", so a
 * missing id would otherwise match every player's results.
 *
 * @param {string} userId - The player's id, always from req.user.id.
 * @returns {object} A Prisma `CompetitionResult` where-fragment.
 */
export function resultsOfPlayer(userId) {
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new Error('A player id is required to scope competition results');
  }
  return { OR: [{ entrantUserId: userId }, { entrantUserId: null, horse: { userId } }] };
}
