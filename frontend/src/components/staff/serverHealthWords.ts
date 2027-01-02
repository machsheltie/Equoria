/**
 * Words for the scheduled jobs and live connections in the Owner's Server
 * Health (Equoria-s6cd0, q158). The server names jobs and run outcomes by code;
 * the office shows these words instead, and a code only for a job it has no
 * name for yet.
 */

/** What each scheduled job is, by name. */
const jobNames: Record<string, string> = {
  dailyHorseAging: 'Horse birthdays',
  weeklyRiderTrainerCareerWeeks: 'Rider and trainer years',
  electionStatusTransition: 'Club elections opening and closing',
  nightlyShowExecution: 'Nightly shows',
  auditLogRetention: 'Clearing old audit records',
  docCoverageSnapshot: 'Documentation coverage snapshot',
  cronRunLogRetention: 'Clearing old job run records',
  showExecutionReaper: 'Finishing stuck shows',
  groomCareerProgression: 'Groom years',
  staffCheckinRetention: 'Clearing old staff check-in codes',
  emailOutboxDelivery: 'Sending staff ticket emails',
  dailyNewsPosting: 'Daily news',
  nightlyTraitReveal: 'Nightly trait reveals',
  hallOfFameRounds: 'Hall of Fame rounds',
  weeklySalaries: 'Weekly staff wages',
  tokenCleanup: 'Clearing expired sign-ins',
  foaling: 'Foals being born',
  riderTrainerRetirement: 'Rider and trainer retirements',
  dailyStaffFamiliarity: 'Riders and trainers getting to know their horses',
  owedWeeklyRewards: 'Granting weekly rewards owed after an outage',
  clubTreasuryWeeklyPay: 'Weekly club treasury pay',
  weeklyConformationShows: 'Opening the weekly Conformation Shows',
  seasonalThemeParades: 'Opening the monthly theme’s Parades',
  riderPoolFill: 'Keeping new riders waiting for hire',
  monthlyPresidentVotes: 'Opening the monthly club president votes',
  staffPayCatchUp: 'Settling staff pay weeks that were missed',
  prestigeRankCatchUp:
    'Giving horses Prestige ranks they had already earned, and Laurel Gold for new ranks',
  breederStandings: 'Giving breeders their standing in each breed',
  membershipTokens: 'Giving Premium members their monthly tokens',
  riderHallOfFame: 'Choosing the rider of the month for the rider Hall of Fame',
  majorEvents: 'Opening the week’s Qualifiers and Championships',
  careerTotalsFold: 'Adding new show results to the career totals',
};

/** The plain name of a known job, or null for an unknown or retired one. */
export function knownJobName(code: string): string | null {
  return Object.prototype.hasOwnProperty.call(jobNames, code) ? jobNames[code] : null;
}

export function jobName(code: string): string {
  return knownJobName(code) ?? `A job with no name yet (${code})`;
}

/** How a run ended, for "it <words>." and "<time>: <words>". */
const outcomeWords: Record<string, string> = {
  success: 'finished',
  error: 'failed',
  running: 'was still running',
  'skipped-held': 'skipped, because the nightly jobs were on hold',
  'skipped-late': 'skipped, because the server was too busy to start it on time',
  'skipped-locked': 'skipped, because another copy of the server was already running it',
};

export function runOutcome(status: string): string {
  return outcomeWords[status] ?? 'ended in a way the office cannot name';
}

/** Whether the scheduler has the job waiting, running, or not scheduled at all. */
export function jobState(state: { running: boolean; scheduled: boolean } | undefined): string {
  if (!state) return 'Its schedule is not known.';
  if (state.running) return 'Running now.';
  return state.scheduled ? 'Waiting for its next time.' : 'Not scheduled.';
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

export function schedulerWords(serviceRunning: boolean, totalJobs: number): string {
  return serviceRunning
    ? `The job scheduler is running, with ${plural(totalJobs, 'job', 'jobs')}.`
    : 'The job scheduler is not running.';
}

export function errorCountWords(errorsCount: number | null): string {
  return errorsCount ? `, with ${plural(errorsCount, 'error', 'errors')}` : '';
}

export function connectionWords(total: number, userCount: number, maxPerUser: number): string {
  if (total === 0) return 'No live update connections are open.';
  const open = total === 1 ? 'live update connection is open' : 'live update connections are open';
  return (
    `${total.toLocaleString()} ${open}, for ${plural(userCount, 'player', 'players')}. ` +
    `The most any one player has open is ${maxPerUser.toLocaleString()}.`
  );
}

export function serverCopiesWords(multiInstance: boolean): string {
  return multiInstance
    ? 'More than one copy of the server is running: live updates can reach some players late.'
    : 'One copy of the server is running, so live updates reach every player.';
}
