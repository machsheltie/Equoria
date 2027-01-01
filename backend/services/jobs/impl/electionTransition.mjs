/**
 * Election status-transition impl (Equoria-urqic.3 cronJobs split).
 *
 * Extracted out of the CronJobService class so the orchestrator stays a thin
 * scheduler + heartbeat + persistence + health surface. Unlike the foal-trait
 * cluster, this job is self-contained — it touches no other CronJobService
 * method — so it is a plain free function with no `service` handle.
 *
 * The class keeps a thin `transitionElectionStatuses()` delegator (the
 * cronJobs.test.mjs real-DB suite calls it directly on the singleton), which
 * forwards here.
 *
 * Deciding a vote that has ended belongs to the community module
 * (modules/community/services/clubElectionDecision.mjs); this job opens the votes that are due
 * to open and asks for each ended one to be decided.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { decideClubElection } from '../../../modules/community/index.mjs';
import logger from '../../../utils/logger.mjs';

/**
 * Transitions ClubElection status fields to match the current time:
 *   upcoming → open  when startsAt <= now
 *   open     → closed when endsAt  <= now, deciding the election (see above)
 * Returns counts of each transition type. Each vote is decided on its own: one that fails stays
 * open for the next run and does not hold up the others, and the run then fails with every error.
 *
 * @param {Date} [now=new Date()]
 * @param {{ decidedIds?: number[] }} [options] a list the run adds each vote it decides to, so the
 *   caller has them even when the run fails
 * @returns {Promise<{ opened: number, closed: number, runoffs: number }>}
 */
export async function transitionElectionStatuses(now = new Date(), { decidedIds = [] } = {}) {
  const startTime = Date.now();
  logger.info('[CronJobService.transitionElectionStatuses] Starting election status transition');

  // No log-and-rethrow wrapper: the cron orchestrator's runWithHeartbeat already
  // logs job failures with the job key + full context (Equoria-urqic.3 / the
  // rethrow-after-log doctrine, Equoria-ej9k1). A local catch that only logged
  // then `throw error`'d would double-log and add nothing.
  const openedResult = await prisma.clubElection.updateMany({
    where: { status: 'upcoming', startsAt: { lte: now } },
    data: { status: 'open' },
  });

  const due = await prisma.clubElection.findMany({
    where: { status: { not: 'closed' }, endsAt: { lte: now } },
    select: { id: true, club: { select: { name: true } } },
    orderBy: { id: 'asc' },
  });

  let closed = 0;
  let runoffs = 0;
  const failures = [];
  for (const { id, club } of due) {
    let outcome;
    try {
      outcome = await decideClubElection(id, now);
    } catch (error) {
      failures.push(new Error(`club vote ${id}: ${club.name}: ${error.message}`, { cause: error }));
      continue;
    }
    if (outcome === null) {
      continue;
    }
    closed += 1;
    decidedIds.push(id);
    if (outcome === 'runoff') {
      runoffs += 1;
    }
  }

  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} of ${due.length} ended club votes could not be decided: ${failures
        .map(failure => failure.message)
        .join('; ')}`,
    );
  }

  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.transitionElectionStatuses] Completed in ${duration}ms: opened=${openedResult.count}, closed=${closed}, runoffs=${runoffs}`,
  );

  return {
    opened: openedResult.count,
    closed,
    runoffs,
  };
}
