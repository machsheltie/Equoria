/**
 * The same walks with debts that overlap: the new week is owed before the old one is paid
 * (Equoria-ywieu.6).
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { latePressMix, describeDayToPayWalks, seedsFrom } from '../helpers/dayToPayWalks.mjs';
import { createUnpaidStaffLives } from '../helpers/unpaidStaffLives.mjs';

const lives = createUnpaidStaffLives('TestFixture-dayLate', 'sttbwlat');

describeDayToPayWalks(lives, {
  seeds: seedsFrom(7101, 12),
  mix: latePressMix,
  settleWeeks: userId => settleStaffPayWeeks(new Date(), { userId }),
});
