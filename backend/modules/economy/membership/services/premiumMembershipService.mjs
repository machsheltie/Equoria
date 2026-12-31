/**
 * The Owner gives a player Premium, adds months, changes the level and ends it (Equoria-hoawb.3;
 * owner rulings Q-DESK-1044, 1045, 622, 980), and a player reads their own.
 *
 * Each change is one transaction: the player's User row, then the membership row (the order
 * payDueMembershipTokensTx takes), then the clock, the tokens already due, the change and the staff
 * record. The page sends `seen`, the level, both dates and `lastChangeId` exactly as it was given
 * them (null for a player with no membership), and all four must still be true once the rows are
 * locked. `lastChangeId` is the newest staff record of a change here: every change writes one, so
 * a level changed and changed back is still seen as changed. The dates also catch time given back
 * after an outage, which moves the end and writes no such record.
 *
 * When each change pays the tokens already due:
 *   give        before the new run replaces the old one (nothing for a run ended by hand), and after
 *   add months  after, so a token day the new months make past is paid
 *   level       before, at the old level
 *   end         before; a staff account is paid nothing (Q-DESK-622)
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { maxPostgresInt } from '../../../../constants/postgresInt.mjs';
import AppError from '../../../../errors/AppError.mjs';
import { gameDateParts, gameMonthsLater } from '../../../../utils/gameTime.mjs';
import { finalizeNotificationAfterCommit } from '../../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { isStaffRole, latestStaffActionId, recordStaffActionTx } from '../../../staff/index.mjs';
import { premiumLevels } from '../premiumLevels.mjs';
import { nextTokenDay, payDueMembershipTokensTx } from './membershipTokens.mjs';
import { activeMembershipWhere, premiumStatusOf } from './premiumStatus.mjs';

const lastYear = 9999;
const busy = { message: 'Premium is busy right now.' };

const refusals = Object.freeze({
  playerNotFound: [404, 'That player could not be found.'],
  recipientNotAPlayer: [403, 'Premium goes only to player accounts.'],
  changedMeanwhile: [409, 'This changed a moment ago. Look again.'],
  premiumEnded: [409, 'This Premium has ended. Give it again to start a new one.'],
  alreadyPremium: [409, 'This player already has Premium.'],
  tooManyMonths: [400, 'That is too many months.'],
});

/** A refused change. `code` is a key of `refusals`; the message is for a person. */
export class PremiumRefusedError extends AppError {
  constructor(code) {
    const [statusCode, message] = refusals[code];
    super(message, statusCode);
    this.name = 'PremiumRefusedError';
    this.code = code;
  }
}

/** Checked before gameMonthsLater, which has no date to give for a count far past the calendar. */
function requireMonthsInTheCalendar(startsAt, months) {
  const { year, month } = gameDateParts(startsAt);
  if (months > maxPostgresInt || year + Math.floor((month - 1 + months) / 12) > lastYear) {
    throw new PremiumRefusedError('tooManyMonths');
  }
}

const changeRecord = userId => ({
  capability: 'premium.membership',
  targetType: 'player',
  targetId: userId,
});

const isAsSeen = (row, lastChangeId, seen) =>
  row === null
    ? seen === null
    : seen !== null &&
      seen.level === row.level &&
      seen.startsAt === row.startsAt.toISOString() &&
      seen.endsAt === row.endsAt.toISOString() &&
      seen.lastChangeId === lastChangeId;

function requireActive(active) {
  if (!active) {
    throw new PremiumRefusedError('premiumEnded');
  }
}

/**
 * Run one change under both locks. `apply` makes it and answers what the staff record says of it.
 * @param {object} request
 * @param {{ id: string, role: string }} request.actor - the Owner
 * @param {string} request.userId
 * @param {{ level: number, startsAt: string, endsAt: string, lastChangeId: number|null }|null}
 *   request.seen - the run as the page was given it
 * @param {(change: object) => Promise<object>} apply
 * @param {{ staffToo?: boolean }} [options] `staffToo` lets the change reach a staff account
 * @returns {Promise<object>} the player as readPlayerPremium answers
 */
async function changeMembership({ actor, userId, seen }, apply, { staffToo = false } = {}) {
  const notices = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const [player] = await tx.$queryRaw`
        SELECT "username", "role" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
      if (!player) {
        throw new PremiumRefusedError('playerNotFound');
      }
      await tx.$queryRaw`
        SELECT "userId" FROM "premium_memberships" WHERE "userId" = ${userId} FOR NO KEY UPDATE`;
      const row = await tx.premiumMembership.findUnique({ where: { userId } });
      const now = new Date();
      if (!staffToo && isStaffRole(player.role)) {
        throw new PremiumRefusedError('recipientNotAPlayer');
      }
      if (!isAsSeen(row, await latestStaffActionId(tx, changeRecord(userId)), seen)) {
        throw new PremiumRefusedError('changedMeanwhile');
      }

      const paid = [];
      const payDue = async () => {
        const payment = await payDueMembershipTokensTx(tx, { userId, now });
        paid.push(...payment.notices);
      };
      const { active } = premiumStatusOf(row, now);
      const after = await apply({ tx, row, active, now, payDue });

      await recordStaffActionTx(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        ...changeRecord(userId),
        before: row && { level: row.level, endsAt: row.endsAt },
        after: { ...after, username: player.username },
      });
      return paid;
    }),
    busy,
  );
  for (const notice of notices) {
    finalizeNotificationAfterCommit(notice.userId, notice.type, notice.payload);
  }
  return readPlayerPremium(userId);
}

/**
 * Start a new run now, for `months` months, for a player who has no Premium.
 * @throws {PremiumRefusedError|PremiumTokenRefusedError}
 */
export function givePremium({ actor, userId, level, months, seen }) {
  return changeMembership({ actor, userId, seen }, async ({ tx, active, now, payDue }) => {
    if (active) {
      throw new PremiumRefusedError('alreadyPremium');
    }
    requireMonthsInTheCalendar(now, months);
    // The reset below would lose the days an old run still owes.
    await payDue();
    const run = {
      level,
      startsAt: now,
      endsAt: gameMonthsLater(now, months),
      endedAt: null,
      monthsGiven: months,
      tokenPaymentsMade: 0,
    };
    await tx.premiumMembership.upsert({
      where: { userId },
      create: { userId, ...run },
      update: run,
    });
    await payDue();
    return { action: 'gave', level, months, endsAt: run.endsAt };
  });
}

/**
 * Lengthen an active run. The end moves by the calendar difference, so outage time given back to
 * the run stays on it.
 * @throws {PremiumRefusedError|PremiumTokenRefusedError}
 */
export function addPremiumMonths({ actor, userId, months, seen }) {
  return changeMembership({ actor, userId, seen }, async ({ tx, row, active, payDue }) => {
    requireActive(active);
    const { startsAt, monthsGiven, level } = row;
    const total = monthsGiven + months;
    requireMonthsInTheCalendar(startsAt, total);
    const added = gameMonthsLater(startsAt, total) - gameMonthsLater(startsAt, monthsGiven);
    const endsAt = new Date(row.endsAt.getTime() + added);
    if (endsAt.getUTCFullYear() > lastYear) {
      throw new PremiumRefusedError('tooManyMonths');
    }
    await tx.premiumMembership.update({
      where: { userId },
      data: { endsAt, monthsGiven: total },
    });
    await payDue();
    return { action: 'added', level, months, endsAt };
  });
}

/**
 * Change the level of an active run. The end date stays.
 * @throws {PremiumRefusedError|PremiumTokenRefusedError}
 */
export function changePremiumLevel({ actor, userId, level, seen }) {
  return changeMembership({ actor, userId, seen }, async ({ tx, row, active, payDue }) => {
    requireActive(active);
    // The page does not offer the level the run has, so the run changed after the page was read.
    if (row.level === level) {
      throw new PremiumRefusedError('changedMeanwhile');
    }
    await payDue();
    await tx.premiumMembership.update({ where: { userId }, data: { level } });
    return { action: 'changedLevel', level, endsAt: row.endsAt };
  });
}

/**
 * End an active run now. It also reaches a member who has since been made staff, who would
 * otherwise keep Premium until the run ran out.
 * @throws {PremiumRefusedError|PremiumTokenRefusedError}
 */
export function endPremium({ actor, userId, seen }) {
  return changeMembership(
    { actor, userId, seen },
    async ({ tx, row, active, now, payDue }) => {
      requireActive(active);
      await payDue();
      await tx.premiumMembership.update({
        where: { userId },
        data: { endsAt: now, endedAt: now },
      });
      return { action: 'ended', level: row.level, endsAt: now };
    },
    { staffToo: true },
  );
}

/**
 * What the Owner sees of one player.
 * @param {string} userId
 * @returns {Promise<{ userId: string, username: string, isPlayer: boolean,
 *   membership: { level: number, startsAt: Date, endsAt: Date, active: boolean,
 *     lastChangeId: number|null }|null }>}
 * @throws {PremiumRefusedError} playerNotFound
 */
export async function readPlayerPremium(userId) {
  // Read first: a change that lands between the two reads leaves the page an old id, which is
  // refused, never a new id beside an old run.
  const lastChangeId = await latestStaffActionId(prisma, changeRecord(userId));
  const player = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, role: true, premiumMembership: true },
  });
  if (!player) {
    throw new PremiumRefusedError('playerNotFound');
  }
  const { username, role, premiumMembership: row } = player;
  return {
    userId,
    username,
    isPlayer: !isStaffRole(role),
    membership: row && {
      level: row.level,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      active: premiumStatusOf(row, new Date()).active,
      lastChangeId,
    },
  };
}

/** The levels, and everyone with Premium now, soonest end first. */
export async function listPremiumMembers() {
  const rows = await prisma.premiumMembership.findMany({
    where: activeMembershipWhere(new Date()),
    orderBy: [{ endsAt: 'asc' }, { userId: 'asc' }],
    select: {
      userId: true,
      level: true,
      startsAt: true,
      endsAt: true,
      user: { select: { username: true, role: true } },
    },
  });
  return {
    levels: Object.entries(premiumLevels).map(([level, what]) => ({
      level: Number(level),
      ...what,
    })),
    members: rows.map(({ userId, level, startsAt, endsAt, user }) => ({
      userId,
      username: user.username,
      isPlayer: !isStaffRole(user.role),
      level,
      startsAt,
      endsAt,
    })),
  };
}

/**
 * A player's own Premium, or null. No token day is named for a staff account, which cannot hold
 * tokens (Q-DESK-622).
 * @param {string} userId - the signed-in player
 * @returns {Promise<{ premium: null|{ levelName: string, endsAt: Date,
 *   nextTokens: { day: Date, tokens: number }|null } }>}
 */
export async function readOwnPremium(userId) {
  const player = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true, premiumMembership: true },
  });
  const row = player.premiumMembership;
  const now = new Date();
  const { active, level } = premiumStatusOf(row, now);
  if (!active) {
    return { premium: null };
  }
  const { name, monthlyTokens } = premiumLevels[level];
  const day = isStaffRole(player.role) ? null : nextTokenDay(row, now);
  return {
    premium: {
      levelName: name,
      endsAt: row.endsAt,
      nextTokens: day && { day, tokens: monthlyTokens },
    },
  };
}
