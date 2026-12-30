/**
 * The walks of dayToPayWalksOfCorrections in March and April, over the Sunday the clocks go forward.
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { correctionsMix, describeDayToPayWalks, seedsFrom } from '../helpers/dayToPayWalks.mjs';
import { createUnpaidStaffLives, weeksFrom } from '../helpers/unpaidStaffLives.mjs';

const lives = createUnpaidStaffLives('TestFixture-dayMarch', 'sttbwspr', weeksFrom('2026-03-01'));

describeDayToPayWalks(lives, {
  seeds: seedsFrom(9001, 8),
  mix: correctionsMix,
  settleWeeks: userId => settleStaffPayWeeks(new Date(), { userId }),
});
