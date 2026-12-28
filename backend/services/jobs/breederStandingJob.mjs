/**
 * Breeder standing job descriptor (Equoria-2xni0.4).
 *
 * Names the players who have reached a standing as breeders of one breed. It looks at every breeder
 * every night, so a missed night is made up by the next, and a standing is written once.
 *
 * Schedule: 05:50 Eastern, a minute no other job starts on, well after the nightly shows (03:00).
 * 30h staleness, like the other daily jobs.
 */
import { nameBreederStandings } from '../../modules/horses/index.mjs';

export async function runBreederStandings(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runBreederStandings) {
    return input.runBreederStandings();
  }
  return nameBreederStandings(input);
}

export default Object.freeze({
  jobName: 'breederStandings',
  schedule: '50 5 * * *',
  applyLock: true,
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runBreederStandings,
});
