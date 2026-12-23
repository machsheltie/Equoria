/**
 * The theme-item release gate (Equoria-s6ctz; Premium design T-13, Seasonal design T-12).
 *
 * No piece of theme tack reaches a player, or is published for that, before the scorer
 * that counts it exists. ONE function decides it for every writer that can put a piece in
 * a player's hands:
 *
 *   - theme publication (a theme item, a weekly reward, a show prize named in a theme);
 *   - the weekly reward writer (the piece a week's set stores);
 *   - the weekly reward claim writer (the grant);
 *   - the show-prize writer: NOT BUILT. No code today awards a theme piece as a show prize
 *     (design S-23, the whole-show finalizer, is not built). When it is built it must call
 *     `assertThemeItemReleasable(itemId)` before granting each piece; the economy barrel
 *     exports it for that purpose.
 *
 * A piece passes when it is in the tack catalogue, scores today (not `comingSoon`, not
 * cosmetic) and its category is on the list below. A piece scores exactly like its
 * ordinary twin (owner ruling Q-DESK-579), so only categories whose scorer is live may be
 * listed. Decorations count only in Parade presentation, which is not built, and attire is
 * not tack at all (design T-07), so both are refused.
 *
 * Extend `scorerBackedCategories` only in the commit that adds the scorer and its parity
 * test (design T-13). Saddles, harnesses and bridles are the ridden-tack scorer; harnesses
 * live in the saddle category.
 */
import { allTackItems } from './tackInventory.mjs';

/** Categories whose scorer and parity are settled: ridden saddles, harnesses and bridles. */
export const scorerBackedCategories = Object.freeze(['saddle', 'bridle']);

/**
 * Halters and lead ropes pass today because the conformation tack scorer is live, which is
 * how the weekly-task gate has always behaved. The design (T-13) says they wait for that
 * scorer's parity test, so whether they stay releasable is an owner question (Q-DESK-668, queued under
 * Equoria-s6ctz). Until she answers they keep passing; removing the two names here is the
 * whole change if she says they wait.
 */
export const pendingOwnerRulingCategories = Object.freeze(['halter', 'leadRope']);

/** Looks-only tack (Q-DESK-899 A): it never scores, so the refusal does not say "yet". */
const looksOnlyCategories = new Set(['legWraps', 'reins', 'breastplate']);

const releasableCategories = new Set([...scorerBackedCategories, ...pendingOwnerRulingCategories]);

/** Why a catalogue id may not be a theme piece, a weekly reward or a prize, or null when it may. */
export function themeItemReleaseProblem(itemId) {
  const item = allTackItems().find(candidate => candidate.id === itemId);
  if (!item) {
    return 'That piece is not in the tack catalogue.';
  }
  if (looksOnlyCategories.has(item.category)) {
    return `${item.name} is looks only and adds no points, so it cannot be a theme piece or a weekly reward.`;
  }
  if (item.comingSoon || item.isCosmetic) {
    return `${item.name} does not score yet, so it cannot be a theme piece or a weekly reward.`;
  }
  if (!releasableCategories.has(item.category)) {
    return `${item.name} cannot be a theme piece or a weekly reward until its scoring is built.`;
  }
  return null;
}

export const isThemeItemReleasable = itemId => themeItemReleaseProblem(itemId) === null;

export class ThemeItemNotReleasableError extends Error {
  constructor(itemId, message) {
    super(message);
    this.name = 'ThemeItemNotReleasableError';
    this.itemId = itemId;
  }
}

/**
 * Throw unless the piece may reach a player.
 * @param {string} itemId a tack catalogue id
 * @throws {ThemeItemNotReleasableError} with a message naming the piece
 */
export function assertThemeItemReleasable(itemId) {
  const problem = themeItemReleaseProblem(itemId);
  if (problem) {
    throw new ThemeItemNotReleasableError(itemId, problem);
  }
}
