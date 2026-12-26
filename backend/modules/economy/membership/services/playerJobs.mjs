/**
 * A Premium player's one job (Equoria-1q1bz.1; owner rulings Q-DESK-978 A, Q-DESK-1046 A): who
 * holds which, and choosing it. The job stays saved when Premium ends, but counts as held only
 * while Premium is active; every feature asks `holdsJob` or `jobHoldersWhere`.
 *
 * Lock order: the User row, then the job row. Never lock a horse in the same transaction: undoing
 * an outage repair takes horses before job rows, so holding both can deadlock.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { gameDayIndex, gameTimeZone, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { playerJobList } from '../playerJobList.mjs';
import { activeMembershipWhere, readPremiumStatus } from './premiumStatus.mjs';

/** A job may be changed once every 4 weeks (Q-DESK-978 A), counted in Eastern days. */
const daysBetweenChoices = 28;

const dayWords = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  timeZone: gameTimeZone,
});

const refusals = Object.freeze({
  unknownJob: { status: 400, message: () => 'There is no such trade.' },
  premiumNeeded: { status: 403, message: () => 'The trades are for Premium players.' },
  notOpenYet: { status: 409, message: () => 'This trade is not open yet.' },
  tooSoon: { status: 409, message: from => `You can choose again on ${dayWords.format(from)}.` },
});

/** A choice turned down; nothing changed. `message` is for the player. */
export class PlayerJobRefusedError extends Error {
  /**
   * @param {keyof typeof refusals} code
   * @param {Date} [canChooseFrom] only for `tooSoon`: when a choice is possible again
   */
  constructor(code, canChooseFrom) {
    super(refusals[code].message(canChooseFrom));
    this.name = 'PlayerJobRefusedError';
    this.code = code;
    this.status = refusals[code].status;
    if (canChooseFrom) {
      this.canChooseFrom = canChooseFrom;
    }
  }
}

/** The page and the refusal both take their date from here. Null: a choice is possible now. */
function nextChoiceAt(pickedAt, now) {
  const opensAt = startOfGameDayIndex(gameDayIndex(pickedAt) + daysBetweenChoices);
  return now < opensAt ? opensAt : null;
}

/** A name misspelled in code must not read as "nobody holds it". */
function requireKnownJob(job) {
  if (!playerJobList.some(entry => entry.key === job)) {
    throw new RangeError(`There is no player job "${job}".`);
  }
}

/**
 * Does this player hold `job` now? A plain read with no lock, so a feature that locks a horse may
 * call it.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {string} userId
 * @param {string} job - a key of playerJobList; any other throws
 * @param {Date} now
 * @returns {Promise<boolean>}
 */
export async function holdsJob(client, userId, job, now) {
  requireKnownJob(job);
  const { active } = await readPremiumStatus(client, userId, now);
  if (!active) {
    return false;
  }
  const row = await client.playerJob.findUnique({ where: { userId }, select: { job: true } });
  return row?.job === job;
}

/**
 * The same rule as a Prisma filter on `User`, for lists of the players who hold `job`.
 * @param {string} job - a key of playerJobList; any other throws
 * @param {Date} now
 */
export function jobHoldersWhere(job, now) {
  requireKnownJob(job);
  return { playerJob: { is: { job } }, premiumMembership: { is: activeMembershipWhere(now) } };
}

/**
 * What the job board shows this player. A plain read with no lock. `job` is named also while
 * Premium is off, so it is not proof that the player holds it: ask `holdsJob`.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {string} userId
 * @param {Date} now
 * @returns {Promise<{premium: boolean, job: string|null, canChooseFrom: Date|null}>}
 *   `canChooseFrom` is null when the 4 weeks are over or no job was ever chosen
 */
export async function readPlayerJob(client, userId, now) {
  const { active } = await readPremiumStatus(client, userId, now);
  const row = await client.playerJob.findUnique({
    where: { userId },
    select: { job: true, pickedAt: true },
  });
  return {
    premium: active,
    job: row?.job ?? null,
    canChooseFrom: row ? nextChoiceAt(row.pickedAt, now) : null,
  };
}

/**
 * Take a job, or change to another one. Choosing the job already held changes nothing.
 * @param {string} userId
 * @param {unknown} job - straight from the request; checked here
 * @param {object} [options] - never from a request
 * @param {readonly {key: string, open: boolean}[]} [options.jobs]
 * @param {Date} [options.now] - the moment to judge by; without it, the clock is read once the
 *   rows are locked, so Premium that ends while the choice waits is seen as ended
 * @returns {ReturnType<typeof readPlayerJob>} as `readPlayerJob` answers after the choice
 * @throws {PlayerJobRefusedError}
 */
export async function choosePlayerJob(userId, job, { jobs = playerJobList, now } = {}) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
      // An outage repair moves `pickedAt` without locking the player, so the date must come from
      // the locked row. A first choice has no row; the player's lock covers it.
      const [held] = await tx.$queryRaw`
        SELECT "job", "pickedAt" FROM "player_jobs" WHERE "userId" = ${userId} FOR NO KEY UPDATE`;
      const moment = now ?? new Date();
      const { active } = await readPremiumStatus(tx, userId, moment);

      const wanted = jobs.find(entry => entry.key === job);
      if (!wanted) {
        throw new PlayerJobRefusedError('unknownJob');
      }
      if (!active) {
        throw new PlayerJobRefusedError('premiumNeeded');
      }
      if (held?.job !== wanted.key) {
        if (!wanted.open) {
          throw new PlayerJobRefusedError('notOpenYet');
        }
        const canChooseFrom = held ? nextChoiceAt(held.pickedAt, moment) : null;
        if (canChooseFrom) {
          throw new PlayerJobRefusedError('tooSoon', canChooseFrom);
        }
        const choice = { job: wanted.key, pickedAt: moment };
        await tx.playerJob.upsert({
          where: { userId },
          create: { userId, ...choice },
          update: choice,
        });
      }
      return readPlayerJob(tx, userId, moment);
    }),
  );
}
