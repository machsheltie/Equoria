/**
 * Whether a saved show ranking (Show.stagedOrdering) is one the scorer could
 * have written (Equoria-wsopa).
 *
 * scoreOrdering ranks every entry once, best first, and numbers the ranking
 * 1..n with no shared placings (ties are split by a luck re-roll, owner ruling
 * 2026-10-22, Equoria-bvddn.22); each score is applyPercentTerms' result, a
 * whole number of 0 or more (owner ruling C2). Crash recovery replays a saved
 * ranking verbatim, so one that breaks that contract (a horse twice, a placing
 * twice or missing, a score the scorer cannot produce) is refused before it is
 * paid. Both readers apply this rule: readStagedOrdering (a show nobody has
 * been paid for yet, whose roster must also still match) and
 * readRecoverableOrdering (a partly paid show, never re-scored, whose roster
 * may have shrunk since).
 *
 * The rule reads the ranking as saved; it does not check that a better score
 * places higher, or anything about the roster.
 *
 * @param {unknown[]} ranking - The saved ranking, already known to be an array.
 * @returns {string|null} Why the ranking cannot be trusted, or null when it is whole.
 */
export function stagedRankingProblem(ranking) {
  const horseIds = new Set();
  const placements = new Set();
  for (const member of ranking) {
    if (member === null || typeof member !== 'object' || Array.isArray(member)) {
      return 'a member is not an object';
    }
    const { horseId, userId, score, placement } = member;
    if (!Number.isInteger(horseId) || typeof userId !== 'string') {
      return 'a member is missing horseId/userId';
    }
    if (!Number.isInteger(score) || score < 0) {
      return `horse ${horseId} has score ${JSON.stringify(score)}, not a whole number of 0 or more`;
    }
    if (!Number.isInteger(placement) || placement < 1 || placement > ranking.length) {
      return `horse ${horseId} has placement ${JSON.stringify(placement)}, outside 1..${ranking.length}`;
    }
    if (horseIds.has(horseId)) {
      return `horse ${horseId} is ranked twice`;
    }
    if (placements.has(placement)) {
      return `placement ${placement} is given twice`;
    }
    horseIds.add(horseId);
    placements.add(placement);
  }
  // n distinct placements, each within 1..n, are exactly 1..n.
  return null;
}

/**
 * The saved ranking of a held Parade whose places are final (owner ruling Q-DESK-482;
 * Equoria-p23de), or null. runHeldParade marks every row `recorded` as it saves them. When the
 * server stops before the payout, the next run pays these places as they stand: a horse deleted
 * since does not make it score the field again, as it does for a ranking that is not recorded.
 *
 * @param {unknown} ranking - Show.stagedOrdering as read.
 * @param {Array<{ horseId: number }>} entries - the show's entries now; each must be ranked.
 * @returns {Array<object>|null}
 */
export function recordedRanking(ranking, entries) {
  if (
    !Array.isArray(ranking) ||
    ranking.length === 0 ||
    !ranking.every(member => member?.recorded === true) ||
    stagedRankingProblem(ranking)
  ) {
    return null;
  }
  const rankedHorseIds = new Set(ranking.map(member => member.horseId));
  return entries.every(entry => rankedHorseIds.has(entry.horseId)) ? ranking : null;
}
