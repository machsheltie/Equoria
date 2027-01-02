/**
 * Structural sentinel for the cron job registry (Equoria-fx4e7 cronJobs split).
 *
 * The 1510-line cronJobs.mjs was split: each scheduled job's metadata + wiring
 * now lives in a per-job descriptor module under backend/services/jobs/, and
 * CronJobService.start() iterates the ordered cronJobRegistry instead of ten
 * inline cron.schedule(...) blocks.
 *
 * This test locks the structural contract the split depends on:
 *   1. Every descriptor exports a valid schedule string + a `run` thunk (the
 *      "schedule string + async impl" the AC requires) + jobName / applyLock /
 *      deadline.
 *   2. The registry order is byte-identical to the original this.jobs.set(...)
 *      sequence, so getStatus()/getHealth() iteration order is preserved.
 *   3. start() registers all 10 jobs and getHealth() reports them in that exact
 *      order with each deadline and byte-identical schedules — i.e. no
 *      behaviour change vs. the pre-split inline registration.
 *
 * Real-DB note: this suite touches no DB. It only inspects the registry shape
 * and the in-memory job map produced by start() (which schedules every job;
 * the test stops the service immediately).
 *
 * Game-wide suite lock exclusive (Equoria-umw66): start() starts every
 * registry job on its real-clock schedule, and a job whose minute passes
 * before the service is stopped runs over every player's rows (the email
 * outbox fires every five minutes).
 *
 * @gameWideLock exclusive
 */

import { readFileSync } from 'node:fs';
import { describe, it, expect, afterEach } from '@jest/globals';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import { jobAlertThresholdMs } from '../services/jobs/cronJobMonitor.mjs';
import { runSalaryProcessing } from '../services/jobs/weeklySalariesJob.mjs';
import { runStaffPayCatchUp } from '../services/jobs/staffPayCatchUpJob.mjs';
import { runPrestigeRankCatchUp } from '../services/jobs/prestigeRankCatchUpJob.mjs';
import { runBreederStandings } from '../services/jobs/breederStandingJob.mjs';
import { runTokenCleanup } from '../services/jobs/tokenCleanupJob.mjs';
import { runOwedWeeklyRewards } from '../services/jobs/owedWeeklyRewardsJob.mjs';
import { runClubTreasuryWeeklyPay } from '../services/jobs/clubTreasuryWeeklyPayJob.mjs';
import { runWeeklyConformationShows } from '../services/jobs/weeklyConformationShowsJob.mjs';
import { runSeasonalThemeParades } from '../services/jobs/seasonalThemeParadesJob.mjs';
import { runRiderPoolFill } from '../services/jobs/riderPoolFillJob.mjs';
import { runMonthlyPresidentVotes } from '../services/jobs/monthlyPresidentVotesJob.mjs';
import { runMembershipTokens } from '../services/jobs/membershipTokensJob.mjs';
import { runRiderHallOfFame } from '../services/jobs/riderHallOfFameJob.mjs';
import { runMajorEvents } from '../services/jobs/majorEventsJob.mjs';
import { runCareerTotalsFold } from '../services/jobs/careerTotalsFoldJob.mjs';
import { runFoalingJobScheduled } from '../services/jobs/foalingJob.mjs';
import { runRiderTrainerRetirement } from '../services/jobs/riderTrainerRetirementJob.mjs';
import cronJobService from '../services/cronJobs.mjs';

// The canonical job order + schedules that existed as inline
// literals before the split. Any drift here is a behaviour change, not a refactor.
// deadlineMs: how long a job may be silent before the alert and the job-health page call it
// late. Owner ruling Q-DESK-938 A (Equoria-kjzys): schedule interval plus grace for both.
const expectedJobs = [
  { jobName: 'dailyHorseAging', schedule: '5 0 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  { jobName: 'weeklyRiderTrainerCareerWeeks', schedule: '15 0 * * 1', deadlineMs: 169 * 60 * 60 * 1000 },
  // owner ruling 2026-09-30, Equoria-bvddn.15: old '*/15 * * * *', new '3,18,33,48 * * * *'
  // (same 15-minute cadence; minutes shifted off the :00/:15/:30/:45 minutes other locked jobs use).
  { jobName: 'electionStatusTransition', schedule: '3,18,33,48 * * * *', deadlineMs: 30 * 60 * 1000 },
  { jobName: 'nightlyShowExecution', schedule: '0 3 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  { jobName: 'auditLogRetention', schedule: '30 3 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // weeklyFlagEvaluation ('30 0 * * 1') removed: Equoria-koxep, owner rulings 2026-10-27
  // (q112-q118) -- traits change only through the nightly reveal ladder.
  // temporaryFlagExpiry ('20 0 * * *') removed: Equoria-kqdde, owner ruling 2026-10-22
  // (Equoria-q4uem.17) eliminated temporary flags.
  // Equoria-qr114: appended at the end (does not reorder the original ten).
  { jobName: 'docCoverageSnapshot', schedule: '0 4 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-2tx16: appended after docCoverageSnapshot (does not reorder prior jobs).
  { jobName: 'cronRunLogRetention', schedule: '15 4 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-c7mx0: show-execution reaper, appended last (does not reorder prior jobs).
  // owner ruling 2026-09-30, Equoria-bvddn.15: old '*/30 * * * *', new '8,38 * * * *'
  // (same 30-minute cadence; minutes shifted off :00/:30).
  { jobName: 'showExecutionReaper', schedule: '8,38 * * * *', deadlineMs: 60 * 60 * 1000 },
  // Equoria-m9lz1: the weekly groom career/auto-retirement pass, appended last
  // (reorders nothing). It is in THIS registry, not the function-based
  // cronJobService, because it is the one job whose silent failure has no external
  // symptom — grooms simply never age out and no player action fails — so it needs
  // the heartbeat, the CronRunLog row and cron-health visibility that only this
  // registry provides. Monday 09:45 UTC, after weeklySalaries (09:00): the weekly
  // fee bills every groom ON STAFF (Equoria-ypb7d.3 changed the basis from
  // per-ACTIVE-ASSIGNMENT to per-engagement), so retiring first would cost a
  // groom who worked that week their final wage. 169h deadline = 168h period + 1h grace,
  // matching the other weekly jobs.
  { jobName: 'groomCareerProgression', schedule: '45 9 * * 1', deadlineMs: 169 * 60 * 60 * 1000 },
  // STAFF-CR-18: nightly staff check-in code/device retention, appended last
  // (reorders nothing). 03:50 Eastern, a free minute.
  { jobName: 'staffCheckinRetention', schedule: '50 3 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // STAFF-CR-10: email-outbox delivery every 5 minutes on minutes no other job
  // uses, appended last (reorders nothing). Deadline is two periods (10 minutes).
  {
    jobName: 'emailOutboxDelivery',
    schedule: '1,6,11,16,21,26,31,36,41,46,51,56 * * * *',
    deadlineMs: 10 * 60 * 1000,
  },
  // Equoria-wbt8l: the game-written News entries at the start of the Eastern
  // game day (00:02, a free minute), appended last (reorders nothing).
  { jobName: 'dailyNewsPosting', schedule: '2 0 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-2d55z: the nightly trait reveal (00:40 Eastern, a free minute, after
  // the game day ends), appended last (reorders nothing).
  { jobName: 'nightlyTraitReveal', schedule: '40 0 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-vb1n0: Hall of Fame rounds, hourly at :13 (a free minute), so a
  // one-day run-off is decided within the hour after it ends; appended last.
  { jobName: 'hallOfFameRounds', schedule: '13 * * * *', deadlineMs: 2 * 60 * 60 * 1000 },
  {
    jobName: 'weeklySalaries',
    schedule: '7 0 * * 0',
    lockKey: 'cronJobService:weeklySalaries',
    deadlineMs: 169 * 60 * 60 * 1000,
  },
  {
    jobName: 'tokenCleanup',
    schedule: '15 3 * * *',
    lockKey: 'cronJobService:tokenCleanup',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  {
    jobName: 'foaling',
    schedule: '25 0 * * *',
    lockKey: 'cronJobService:foaling',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  {
    jobName: 'riderTrainerRetirement',
    schedule: '30 9 * * 1',
    lockKey: 'cronJobService:riderTrainerRetirement',
    deadlineMs: 169 * 60 * 60 * 1000,
  },
  // Equoria-40uae: the nightly rider/trainer familiarity accrual (00:20 Eastern, a
  // free minute, early in the new game day), appended last (reorders nothing).
  { jobName: 'dailyStaffFamiliarity', schedule: '20 0 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-m1wpx (Q-DESK-661): owed weekly rewards are granted automatically, 00:35 Eastern.
  {
    jobName: 'owedWeeklyRewards',
    schedule: '35 0 * * *',
    lockKey: 'cronJobService:owedWeeklyRewards',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-yu25a (Q-DESK-800): each club's weekly 10,000 coins, nightly 00:10 Eastern
  // (a missed night is made up the next; each week pays once), appended last.
  {
    jobName: 'clubTreasuryWeeklyPay',
    schedule: '10 0 * * *',
    lockKey: 'cronJobService:clubTreasuryWeeklyPay',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-f9wan (Q-DESK-976): the week's two Conformation Shows, hourly at :12 (a free
  // minute; only what the week is missing is opened), appended last.
  { jobName: 'weeklyConformationShows', schedule: '12 * * * *', deadlineMs: 2 * 60 * 60 * 1000 },
  // Equoria-ni6lx (Q-DESK-968): the month's event Parades, hourly at :04 (a free minute; a
  // theme's set opens once), appended last.
  { jobName: 'seasonalThemeParades', schedule: '4 * * * *', deadlineMs: 2 * 60 * 60 * 1000 },
  // Equoria-cs5sh.5 (Q-DESK-979): tops the shared pool up to 20 new riders, nightly 00:55
  // Eastern (a free minute), appended last.
  { jobName: 'riderPoolFill', schedule: '55 0 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-eg6wa.2 (Q-DESK-913, 1002): each club's monthly President vote, nightly 00:09
  // Eastern (a free minute; a missed 1st is made up through the 7th), appended last.
  {
    jobName: 'monthlyPresidentVotes',
    schedule: '9 0 * * *',
    lockKey: 'cronJobService:monthlyPresidentVotes',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-82zoc: staff pay weeks a missed or failed Sunday left behind, daily 00:17 Eastern (a
  // free minute), under the Sunday job's own lock, appended last.
  {
    jobName: 'staffPayCatchUp',
    schedule: '17 0 * * *',
    lockKey: 'cronJobService:weeklySalaries',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-jyf8c.5: gives horses the Prestige ranks they had already earned, nightly 05:25
  // Eastern (a free minute, after the shows have paid), appended last.
  { jobName: 'prestigeRankCatchUp', schedule: '25 5 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-2xni0.4: names breeders of standing in each breed, nightly 05:50 Eastern (a free
  // minute, after the shows have paid), appended last.
  { jobName: 'breederStandings', schedule: '50 5 * * *', deadlineMs: 25 * 60 * 60 * 1000 },
  // Equoria-hoawb.2 (Q-DESK-980 A): Premium members' monthly tokens, nightly 00:50 Eastern (a free
  // minute; a missed night is made up the next, and each token day pays once), appended last.
  {
    jobName: 'membershipTokens',
    schedule: '50 0 * * *',
    lockKey: 'cronJobService:membershipTokens',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-75ypl.1 (Q-DESK-1275 A): the rider Hall of Fame's rider of each ended month, nightly
  // 00:45 Eastern (a free minute; a missed night is made up the next), appended last.
  {
    jobName: 'riderHallOfFame',
    schedule: '45 0 * * *',
    lockKey: 'cronJobService:riderHallOfFame',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-3siaj.7 (Q-DESK-771 A, Q-DESK-1061 A): the week's Qualifiers and Championships, nightly
  // 00:47 Eastern (a free minute; a missed Monday is made up the next night), appended last.
  {
    jobName: 'majorEvents',
    schedule: '47 0 * * *',
    lockKey: 'cronJobService:majorEvents',
    deadlineMs: 25 * 60 * 60 * 1000,
  },
  // Equoria-yaagy.7: adds new show results to the career totals, 05:57 and 17:57 Eastern (minute 57
  // is free in every hour), appended last.
  { jobName: 'careerTotalsFold', schedule: '57 5,17 * * *', deadlineMs: 13 * 60 * 60 * 1000 },
];

afterEach(() => {
  if (cronJobService.isRunning) {
    cronJobService.stop();
  }
});

describe('cron job registry structure (Equoria-fx4e7)', () => {
  it('gives every registered job an authored Server Health label (Equoria-4egri)', () => {
    const words = readFileSync(
      new URL('../../frontend/src/components/staff/serverHealthWords.ts', import.meta.url),
      'utf8',
    );
    const jobNames = words.match(/^const jobNames:[^\n]*= \{\r?\n([\s\S]*?)^\};/m)?.[1] ?? '';
    const namedJobs = new Set(Array.from(jobNames.matchAll(/^\s*(\w+):\s*['"][^'"\s]/gm), ([, name]) => name));
    const missingLabels = cronJobRegistry.map(({ jobName }) => jobName).filter(name => !namedJobs.has(name));

    expect(missingLabels).toEqual([]);
  });

  it('exports every descriptor in the original registration order', () => {
    expect(cronJobRegistry).toHaveLength(expectedJobs.length);
    expect(cronJobRegistry.map(j => j.jobName)).toEqual(expectedJobs.map(j => j.jobName));
  });

  it('every descriptor exports a schedule string + applyLock + deadline + a run thunk', () => {
    for (const job of cronJobRegistry) {
      expect(typeof job.jobName).toBe('string');
      expect(job.jobName.length).toBeGreaterThan(0);
      // schedule must be a non-empty cron string
      expect(typeof job.schedule).toBe('string');
      expect(job.schedule.length).toBeGreaterThan(0);
      // every production schedule runs under the advisory lock
      expect(job.applyLock).toBe(true);
      // the deadline comes from the schedule; no job keeps a second number of its own
      expect(jobAlertThresholdMs[job.jobName]).toBeGreaterThan(0);
      expect(job).not.toHaveProperty('staleAfterMs');
      // the "async impl" the AC requires: a callable thunk
      expect(typeof job.run).toBe('function');
    }
  });

  it('each descriptor schedule is byte-identical to the pre-split literals, with its deadline', () => {
    for (const expected of expectedJobs) {
      const actual = cronJobRegistry.find(j => j.jobName === expected.jobName);
      expect(actual).toBeDefined();
      expect(actual.schedule).toBe(expected.schedule);
      expect(jobAlertThresholdMs[expected.jobName]).toBe(expected.deadlineMs);
      expect(actual.lockKey).toBe(expected.lockKey);
    }
  });

  it('each run handler calls the matching service method or owns the job directly', () => {
    // Map each jobName to the method name its run thunk must call. Proves the
    // wiring is correct without executing any DB work: we pass a stub whose
    // methods record their own invocation.
    const expectedMethod = {
      dailyHorseAging: 'processHorseAging',
      weeklyRiderTrainerCareerWeeks: 'tickRiderTrainerCareerWeeks',
      electionStatusTransition: 'transitionElectionStatuses',
      nightlyShowExecution: 'executeOvernightShows',
      auditLogRetention: 'purgeExpiredAuditLogs',
      docCoverageSnapshot: 'recordDocCoverageSnapshot',
      cronRunLogRetention: 'purgeExpiredCronRunLogs',
      showExecutionReaper: 'reapStaleExecutingShows',
      groomCareerProgression: 'runGroomCareerProgression',
      staffCheckinRetention: 'purgeStaleStaffCheckins',
      emailOutboxDelivery: 'deliverEmailOutbox',
      dailyNewsPosting: 'postDailyNews',
      nightlyTraitReveal: 'revealTraitsFromCare',
      hallOfFameRounds: 'runHallOfFameRounds',
      dailyStaffFamiliarity: 'accrueStaffFamiliarity',
    };

    const directHandlers = {
      weeklySalaries: runSalaryProcessing,
      tokenCleanup: runTokenCleanup,
      foaling: runFoalingJobScheduled,
      riderTrainerRetirement: runRiderTrainerRetirement,
      owedWeeklyRewards: runOwedWeeklyRewards,
      clubTreasuryWeeklyPay: runClubTreasuryWeeklyPay,
      weeklyConformationShows: runWeeklyConformationShows,
      seasonalThemeParades: runSeasonalThemeParades,
      riderPoolFill: runRiderPoolFill,
      monthlyPresidentVotes: runMonthlyPresidentVotes,
      staffPayCatchUp: runStaffPayCatchUp,
      prestigeRankCatchUp: runPrestigeRankCatchUp,
      breederStandings: runBreederStandings,
      membershipTokens: runMembershipTokens,
      riderHallOfFame: runRiderHallOfFame,
      majorEvents: runMajorEvents,
      careerTotalsFold: runCareerTotalsFold,
    };

    for (const job of cronJobRegistry) {
      if (Object.hasOwn(directHandlers, job.jobName)) {
        expect(job.run).toBe(directHandlers[job.jobName]);
        continue;
      }
      const called = [];
      const stub = {};
      // Build a stub that records which method the run thunk calls.
      for (const m of Object.values(expectedMethod)) {
        stub[m] = () => {
          called.push(m);
          return Promise.resolve();
        };
      }
      job.run(stub);
      expect(called).toEqual([expectedMethod[job.jobName]]);
    }
  });

  it('every job hands its work to the cron service it is given (Equoria-04u2j)', async () => {
    // A job that ignores its service does real work in every test that passes a stand-in.
    // Awaited, so a job that fails this never leaves work running after the test.
    for (const job of cronJobRegistry) {
      const called = [];
      const standIn = new Proxy(
        {},
        {
          get: (_target, name) => () => {
            called.push(name);
            return Promise.resolve();
          },
        },
      );
      await job.run(standIn);
      expect({ job: job.jobName, called }).toEqual({ job: job.jobName, called: [expect.any(String)] });
      expect(typeof cronJobService[called[0]]).toBe('function');
    }
  });
});

describe('CronJobService.start() registry wiring (Equoria-fx4e7)', () => {
  it('registers all jobs and getHealth reports them in registry order with the deadline of the alert', () => {
    cronJobService.start();

    const status = cronJobService.getStatus();
    expect(status.totalJobs).toBe(expectedJobs.length);
    expect(status.serviceRunning).toBe(true);

    const health = cronJobService.getHealth();
    const reportedOrder = Object.keys(health.jobs);
    expect(reportedOrder).toEqual(expectedJobs.map(j => j.jobName));

    for (const expected of expectedJobs) {
      expect(health.jobs[expected.jobName].stalenessMs).toBe(expected.deadlineMs);
    }
  });
});
