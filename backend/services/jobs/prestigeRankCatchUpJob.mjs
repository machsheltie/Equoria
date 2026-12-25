/**
 * Prestige rank catch-up job descriptor (Equoria-jyf8c.5).
 *
 * A show gives its horses their Prestige ranks when it settles. This job gives a rank to any horse
 * that has earned one and was missed, such as when an older version of the server settled the show
 * during an update. It looks at every horse every night, so a missed night is made up by the next.
 *
 * Schedule: 05:25 Eastern, a minute no other job starts on, well after the nightly shows (03:00).
 * 30h staleness, like the other daily jobs.
 */
import { catchUpHorsePrestigeRanks } from '../../modules/horses/index.mjs';

export async function runPrestigeRankCatchUp(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runPrestigeRankCatchUp) {
    return input.runPrestigeRankCatchUp();
  }
  return catchUpHorsePrestigeRanks(input);
}

export default Object.freeze({
  jobName: 'prestigeRankCatchUp',
  schedule: '25 5 * * *',
  applyLock: true,
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runPrestigeRankCatchUp,
});
