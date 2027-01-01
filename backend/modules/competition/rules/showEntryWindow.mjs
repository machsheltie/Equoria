/**
 * When a show takes entries: still `open`, past its openDate and before its closeDate. The one
 * window in its two forms, side by side: as a Show filter and as the answer for a show already read.
 *
 * The entry transaction enforces the filter (shows/showEntryTx.mjs openForEntriesWhere). A show
 * without a closing date passes the filter and is refused by the entry rules (showUndated), as it
 * never runs: whoever lists the shows to enter must ask for a closing date as well.
 *
 * A refused horse hears one reason, and everywhere the same one (Equoria-z3xhx): that it is already
 * entered; then why the show takes no entries (entryWindowRefusal); then the entry rules. Only the
 * Conformation entry checks the horse (the player's own, not in Bad health) and the groom (on the
 * player's staff) before it looks at the show.
 */

import { entryRefusals } from '../../../utils/competitionEntryRules.mjs';

/** The Show filter; a null date leaves that side unbounded. */
export function entryWindowWhere(now) {
  return {
    status: 'open',
    AND: [
      { OR: [{ openDate: null }, { openDate: { lte: now } }] },
      { OR: [{ closeDate: null }, { closeDate: { gt: now } }] },
    ],
  };
}

/**
 * Why a show takes no entries now, or null when it does.
 *
 * @param {{ status: string, openDate: Date|null, closeDate: Date|null }} show
 * @param {Date} [now]
 * @returns {{ code: string, message: string }|null}
 */
export function entryWindowRefusal({ status, openDate, closeDate }, now = new Date()) {
  if (status !== 'open') {
    return { code: 'showNotOpen', message: 'This show is no longer accepting entries' };
  }
  if (openDate && new Date(openDate) > now) {
    return { code: 'showNotOpenYet', message: 'This show is not open for entries yet' };
  }
  // Owner ruling 2026-10-12: settlement waits for closeDate, so a show without one could never
  // settle the fees it took.
  if (!closeDate) {
    return { code: 'showUndated', message: entryRefusals.showUndated.message };
  }
  if (new Date(closeDate) <= now) {
    return { code: 'entryPeriodClosed', message: 'Entry period has closed' };
  }
  return null;
}
