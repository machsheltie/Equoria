/**
 * Drawn walks through the weeks of an unpaid groom or rider (helpers/dayToPayWalks.mjs), in May and June.
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { evenMix, describeDayToPayWalks, seedsFrom } from '../helpers/dayToPayWalks.mjs';
import { createUnpaidStaffLives } from '../helpers/unpaidStaffLives.mjs';

const lives = createUnpaidStaffLives('TestFixture-dayWalks', 'sttbwalk');

// 268: a groom's day fell under the rule before this one, which followed the mark's moves from the
// oldest owed week, when a week older than where the mark began had been written down since. Of 300
// walks of each kind it was the only one that failed there.
describeDayToPayWalks(lives, {
  seeds: [...seedsFrom(1, 15), 268],
  mix: evenMix,
  settleWeeks: userId => settleStaffPayWeeks(new Date(), { userId }),
});
