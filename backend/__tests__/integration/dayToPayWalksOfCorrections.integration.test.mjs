/**
 * The same walks with more second outages, undoing and hiring back (Equoria-ywieu.6).
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { correctionsMix, describeDayToPayWalks, seedsFrom } from '../helpers/dayToPayWalks.mjs';
import { createUnpaidStaffLives } from '../helpers/unpaidStaffLives.mjs';

const lives = createUnpaidStaffLives('TestFixture-dayFixes', 'sttbwfix');

// 7002: a payday had marked the running week, an older one was written down since, and hiring back put
// the mark there; time then given back moved the day on by a week too few.
describeDayToPayWalks(lives, {
  seeds: seedsFrom(7001, 8),
  mix: correctionsMix,
  settleWeeks: userId => settleStaffPayWeeks(new Date(), { userId }),
});
