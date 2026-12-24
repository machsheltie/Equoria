/**
 * Club show kinds and their automatic prizes (Equoria-yu25a).
 *
 * Owner rulings 2026-12-15:
 *   - Q-DESK-800: a club show carries an automatic prize that the president
 *     neither sets nor pays: 1,000 coins for a regular club show.
 *   - Q-DESK-803 (A): two special club shows, a Club Showcase every second week
 *     (5,000 coins) and a Club Championship once a month (10,000 coins); at most
 *     one of each running at a time; both count within the club's 10 shows a
 *     week; no scoring or Prestige change. The names are placeholders Stacey may
 *     change: players see only these authored names, never the kind keys.
 *   - Q-DESK-802: the club's treasury pays each prize (modules/community
 *     clubTreasury).
 *
 * "Every second week" and "once a month" are the design's DERIVED reading
 * (Presentation_Scoring_Design_Draft_2026-12-07.md 3.5a): a new Showcase starts
 * no sooner than 14 Eastern days after the last one started, and a club holds
 * one Championship per Eastern calendar month.
 */

/** The automatic prize of each club show kind, in coins. */
export const clubShowPrizes = Object.freeze({
  regular: 1_000,
  showcase: 5_000,
  championship: 10_000,
});

/** The kinds a club may create. */
export const clubShowKinds = Object.freeze(Object.keys(clubShowPrizes));

/** The player-facing name of each kind (placeholders, Q-DESK-803). */
export const clubShowKindNames = Object.freeze({
  regular: 'Club show',
  showcase: 'Club Showcase',
  championship: 'Club Championship',
});

/** How many shows a club may create in one game week (P-25b, Q-DESK-528). */
export const clubWeeklyShowLimit = 10;

/** Eastern game days from one Club Showcase's start to the earliest next one. */
export const clubShowcaseIntervalDays = 14;

/**
 * @param {unknown} kind
 * @returns {kind is 'regular'|'showcase'|'championship'}
 */
export function isClubShowKind(kind) {
  return typeof kind === 'string' && Object.hasOwn(clubShowPrizes, kind);
}
