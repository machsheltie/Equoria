/**
 * Which places of a leaderboard to show (Equoria-yaagy.4). The first three stand on the
 * winners' stand; the board below turns eleven places at a time, from place 4.
 */

export const placesPerTurn = 11;
export const firstTurnFrom = 4;

/** Where a place is to be seen: on the stand, or on the turn of the board that starts `from`. */
export type TurnTarget = { on: 'stand' } | { on: 'board'; from: number };

/**
 * The turn that has `place` in the middle, with rows on both sides. Near the top it starts
 * at place 4, and near the end it stops at the last place of the `total`.
 */
export function turnHolding(place: number, total: number): TurnTarget {
  if (place < firstTurnFrom) return { on: 'stand' };
  const inTheMiddle = place - Math.floor(placesPerTurn / 2);
  const lastFullTurn = total - placesPerTurn + 1;
  return { on: 'board', from: Math.max(firstTurnFrom, Math.min(inTheMiddle, lastFullTurn)) };
}

/** Where the turn further down starts, or null when this one reaches the end. */
export function nextTurnFrom(from: number, total: number): number | null {
  const next = from + placesPerTurn;
  return next <= total ? next : null;
}
