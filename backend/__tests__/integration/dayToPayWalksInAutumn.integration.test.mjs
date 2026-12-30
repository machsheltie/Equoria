/**
 * The walks of dayToPayWalksOfCorrections in October and November, over the Sunday the clocks go back.
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { correctionsMix, describeDayToPayWalks, seedsFrom } from '../helpers/dayToPayWalks.mjs';
import { createUnpaidStaffLives, weeksFrom } from '../helpers/unpaidStaffLives.mjs';

const lives = createUnpaidStaffLives('TestFixture-dayOctober', 'sttbwaut', weeksFrom('2026-10-11'));

describeDayToPayWalks(lives, {
  seeds: seedsFrom(8001, 8),
  mix: correctionsMix,
  settleWeeks: userId => settleStaffPayWeeks(new Date(), { userId }),
});
