/**
 * Club shows and the club treasury (Equoria-yu25a).
 *
 * Owner rulings 2026-12-15 (design draft 3.5, P-25g..P-25q, and 3.5a):
 *   - Q-DESK-800: a club show carries an automatic prize, 1,000 coins for a
 *     regular club show; the officer neither sets nor pays it.
 *   - Q-DESK-802 / P-25o: the club's treasury pays the prize; a club that cannot
 *     cover it is refused at creation with a plain message, checked inside the
 *     same transaction that creates the show.
 *   - Q-DESK-803: Club Showcase (5,000, every second week) and Club
 *     Championship (10,000, once a month), at most one of each running, both
 *     inside the club's 10 shows a week (rules/clubShowRules.mjs).
 *   - Q-DESK-811 / P-25p: the prize leaves the treasury when the show is
 *     created and is held for it (Show.prizeEscrow, SystemAccount[showEscrow],
 *     as every show's prize is held); an owner cancel of a show that has not run
 *     returns it (returnClubShowPrizeInTx, for the owner-only cancel of
 *     Equoria-mm47a).
 *   - Q-DESK-812 / P-25q: a club show nobody entered returns its whole prize to
 *     the treasury (settleUnenteredShowPrizeInTx, called by the overnight run).
 *   - P-25 / P-25j: the club's president or an officer creates it and sets only
 *     the entry fee, 0 to 100,000.
 *
 * A club show records the club (createdByClubId), never the officer, as its
 * creator: the officer's own 10-a-week hosting count, coins and fees are not
 * touched by it.
 *
 * Lock order: the Club row first, then the showEscrow account, then the show
 * (creation); the Club row before the show row on every return, so a creation
 * and a return never take them crosswise.
 *
 * A club Parade (Equoria-3s28k, Q-DESK-487) is a club show with showType 'parade': the
 * same automatic prize from the treasury, the same entry fees into the treasury
 * (Q-DESK-820), and a short field shares the whole prize 50:30:20 with nothing returned
 * (Q-DESK-551, planPlacementPayouts).
 *
 * Not built here (owned elsewhere): the officer's create-show screen; the owner-only
 * cancel itself (Equoria-mm47a).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
import { gameDayIndex, startOfGameMonth } from '../../../utils/gameTime.mjs';
import {
  systemAccountShowEscrow,
  creditSystemAccount,
  debitSystemAccountOrThrow,
} from '../../economy/index.mjs';
import {
  ClubTreasuryShortError,
  returnToClubTreasuryTx,
  takeFromClubTreasuryTx,
} from '../../community/index.mjs';
import { isKnownDiscipline } from '../rules/disciplineRules.mjs';
import { maxHorseLevel } from '../rules/competitionLevels.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';
import {
  clubShowcaseIntervalDays,
  clubShowKindNames,
  clubShowPrizes,
  clubWeeklyShowLimit,
  isClubShowKind,
} from '../rules/clubShowRules.mjs';
import { lockUserRowsTx, refundUnpaidPrizeShareInTx } from './showEscrowTx.mjs';

/** A club show creation that was refused; nothing was changed. */
export class ClubShowRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ClubShowRefusal';
    this.code = code;
  }
}

/** Club roles that may create a club show (P-25). */
const creatorRoles = new Set(['president', 'officer']);

/** The show types a club may create: a ridden show or a Parade (Q-DESK-487). */
const clubShowTypes = new Set(['ridden', 'parade']);

/**
 * Lock a club's row (FOR NO KEY UPDATE, as the other money paths take theirs).
 * No-op for a null id. Returns false when the club no longer exists.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number|null|undefined} clubId
 * @returns {Promise<boolean>}
 */
export async function lockClubRowTx(tx, clubId) {
  if (!clubId) {
    return false;
  }
  const rows = await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${clubId} FOR NO KEY UPDATE`;
  return rows.length === 1;
}

/** The inputs createClubShow accepts, checked before any database work. */
function readCreateInput({
  name,
  discipline,
  level,
  entryFee = 0,
  kind = 'regular',
  showType = 'ridden',
}) {
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new ClubShowRefusal('invalidClubShow', 'Show name must be at least 2 characters');
  }
  if (!discipline || !isKnownDiscipline(discipline)) {
    throw new ClubShowRefusal('invalidClubShow', 'Invalid discipline');
  }
  if (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > 100_000) {
    throw new ClubShowRefusal('invalidClubShow', 'Entry fee must be 0–100,000 EQ');
  }
  if (!isClubShowKind(kind)) {
    throw new ClubShowRefusal('invalidClubShow', 'Unknown club show');
  }
  // A club hosts ridden shows and Parades (Q-DESK-487); every other type stays as it was.
  if (!clubShowTypes.has(showType)) {
    throw new ClubShowRefusal('invalidClubShow', 'A club can hold a show or a Parade');
  }
  let levelMin = 1;
  let levelMax = 999;
  if (level !== undefined && level !== null) {
    // Q-DESK-1065 (Equoria-eb13w): a Parade is open to every horse.
    if (showType === 'parade') {
      throw new ClubShowRefusal(
        'invalidClubShow',
        'A Parade is open to every horse; it has no level',
      );
    }
    if (!Number.isInteger(level) || level < 1 || level > maxHorseLevel) {
      throw new ClubShowRefusal(
        'invalidClubShow',
        `Level must be an integer between 1 and ${maxHorseLevel}`,
      );
    }
    levelMin = level;
    levelMax = level;
  }
  return { name: name.trim(), discipline, entryFee, kind, showType, levelMin, levelMax };
}

/** The club's shows that have not finished running (a cancelled show never runs, so is never running). */
function runningWhere(clubId, kind) {
  return {
    createdByClubId: clubId,
    clubShowKind: kind,
    status: { notIn: ['completed', 'cancelled'] },
  };
}

/**
 * Q-DESK-803: at most one Showcase and one Championship running; a Showcase no
 * sooner than 14 Eastern days after the last one started; one Championship per
 * Eastern calendar month.
 */
async function checkSpecialShowTx(tx, clubId, kind, now) {
  if (kind === 'showcase') {
    const running = await tx.show.count({ where: runningWhere(clubId, kind) });
    const last = await tx.show.findFirst({
      where: { createdByClubId: clubId, clubShowKind: kind, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const tooSoon =
      last && gameDayIndex(now) - gameDayIndex(last.createdAt) < clubShowcaseIntervalDays;
    if (running > 0 || tooSoon) {
      throw new ClubShowRefusal(
        'clubShowcaseNotYet',
        `Your club can start one ${clubShowKindNames.showcase} every second week.`,
      );
    }
  }
  if (kind === 'championship') {
    const running = await tx.show.count({ where: runningWhere(clubId, kind) });
    const thisMonth = await tx.show.count({
      where: {
        createdByClubId: clubId,
        clubShowKind: kind,
        status: { not: 'cancelled' },
        createdAt: { gte: startOfGameMonth(now) },
      },
    });
    if (running > 0 || thisMonth > 0) {
      throw new ClubShowRefusal(
        'clubChampionshipNotYet',
        `Your club can hold one ${clubShowKindNames.championship} a month.`,
      );
    }
  }
}

/**
 * Create a club show: the club's president or an officer chooses the name,
 * discipline, level and entry fee; the prize is the kind's automatic prize,
 * taken from the club's treasury and held for the show, all in one transaction.
 * The show runs exactly 7 days after creation, as every show does.
 *
 * Throws ClubShowRefusal (with a `code` and a plain `message`) and changes
 * nothing when the club is gone, the player is not its president or an
 * officer, the club has created 10 shows this game week, a special show's
 * timing rule refuses it, or the treasury cannot cover the prize.
 *
 * @param {{ clubId: number, userId: string, name: string, discipline: string,
 *   level?: number, entryFee?: number, kind?: string, showType?: 'ridden'|'parade',
 *   description?: string }} input
 * @param {{ now?: Date }} [options]
 * @returns {Promise<object>} the created show
 */
export async function createClubShow(input, { now = new Date() } = {}) {
  const { clubId, userId, description } = input;
  const show = readCreateInput(input);
  const prize = clubShowPrizes[show.kind];
  const closeDate = new Date(now.getTime() + msPerWeek);

  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      // The club row first: two officers creating at once queue here, so the
      // second one counts the first one's show and sees its prize gone.
      if (!(await lockClubRowTx(tx, clubId))) {
        throw new ClubShowRefusal('clubNotFound', 'That club no longer exists.');
      }
      const membership = await tx.clubMembership.findUnique({
        where: { clubIdUserId: { clubId, userId } },
        select: { role: true },
      });
      if (!membership || !creatorRoles.has(membership.role)) {
        throw new ClubShowRefusal(
          'notClubOfficer',
          "Only the club's president or an officer can create a club show.",
        );
      }
      const thisWeek = await tx.show.count({
        where: {
          createdByClubId: clubId,
          status: { not: 'cancelled' },
          createdAt: { gte: startOfShowWeek(now) },
        },
      });
      if (thisWeek >= clubWeeklyShowLimit) {
        throw new ClubShowRefusal(
          'clubWeeklyShowLimitReached',
          `Your club can hold up to ${clubWeeklyShowLimit} shows a week. Try again next week.`,
        );
      }
      await checkSpecialShowTx(tx, clubId, show.kind, now);

      try {
        await takeFromClubTreasuryTx(tx, clubId, prize);
      } catch (error) {
        if (error instanceof ClubTreasuryShortError) {
          throw new ClubShowRefusal(error.code, error.message);
        }
        throw error;
      }
      await creditSystemAccount(tx, systemAccountShowEscrow, prize, {
        category: 'clubShowPrizeEscrow',
        description: `Club prize held for show "${show.name}"`,
        metadata: { clubId },
      });
      return tx.show.create({
        data: {
          name: show.name,
          discipline: show.discipline,
          entryFee: show.entryFee,
          description: description ?? null,
          levelMin: show.levelMin,
          levelMax: show.levelMax,
          prize,
          runDate: closeDate,
          status: 'open',
          openDate: now,
          closeDate,
          createdAt: now,
          createdByClubId: clubId,
          clubShowKind: show.kind,
          showType: show.showType,
          prizeEscrow: prize,
          feeEscrow: 0,
        },
      });
    }),
    { message: 'Show service is busy right now, please retry in a moment.' },
  );
}

/**
 * Return a club show's whole held prize to its club's treasury, inside the
 * caller's transaction (Q-DESK-811: the owner cancels a show that has not run;
 * Q-DESK-812: nobody entered it). Locks the club row, then the show row, and
 * moves exactly what the show still holds, so a second call returns nothing.
 * A show that is not a club show, or whose club no longer exists, is left as
 * it is.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ showId: number }} target
 * @returns {Promise<number>} the coins returned
 */
export async function returnClubShowPrizeInTx(tx, { showId }) {
  const seen = await tx.show.findUnique({
    where: { id: showId },
    select: { createdByClubId: true },
  });
  const clubId = seen?.createdByClubId;
  if (!clubId || !(await lockClubRowTx(tx, clubId))) {
    return 0;
  }
  const rows = await tx.$queryRaw`
    SELECT "prizeEscrow" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  const amount = Number(rows[0]?.prizeEscrow ?? 0);
  if (amount <= 0) {
    return 0;
  }
  await tx.show.update({ where: { id: showId }, data: { prizeEscrow: 0 } });
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, amount, {
    category: 'clubShowPrizeReturn',
    description: `Club prize returned from show ${showId}`,
    metadata: { showId, clubId },
  });
  await returnToClubTreasuryTx(tx, clubId, amount);
  return amount;
}

/**
 * Return the unpaid part of a short field's prize (Equoria-w7fnz: fewer than 3
 * entrants) to whoever put it up, inside the winner's settlement transaction: a
 * club show's to its club's treasury (the treasury paid it, Q-DESK-802/811), any
 * other show's to its creator. The decrement is guarded as the creator's refund
 * is, so two settlements that both decide to return it move it once. The caller
 * has locked the club row (or the creator's User row) before the show row. A
 * club show whose club no longer exists is left as it is.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ id: number, createdByUserId: string|null, createdByClubId: number|null }} show
 * @param {number} amount
 */
export async function refundUnpaidPrizeShareToPayerInTx(tx, show, amount) {
  if (!show.createdByClubId) {
    await refundUnpaidPrizeShareInTx(tx, {
      showId: show.id,
      creatorId: show.createdByUserId,
      amount,
    });
    return;
  }
  if (!(amount > 0) || !(await lockClubRowTx(tx, show.createdByClubId))) {
    return;
  }
  const taken = await tx.show.updateMany({
    where: { id: show.id, prizeEscrow: { gte: amount } },
    data: { prizeEscrow: { decrement: amount } },
  });
  if (taken.count !== 1) {
    logger.warn(
      `[clubShowService] Show ${show.id}: escrow no longer holds the ${amount}-coin unpaid prize share; nothing returned to club ${show.createdByClubId}`,
    );
    return;
  }
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, amount, {
    category: 'clubShowPrizeReturn',
    description: `Club prize returned from show ${show.id}`,
    metadata: { showId: show.id, clubId: show.createdByClubId },
  });
  await returnToClubTreasuryTx(tx, show.createdByClubId, amount);
}

/**
 * Lock the rows a show's prize goes back to, before its show row: the
 * creator's User row, or a club show's Club row.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ createdByUserId: string|null, createdByClubId: number|null }} show
 */
export async function lockShowCreatorRowsTx(tx, show) {
  await lockUserRowsTx(tx, [show.createdByUserId]);
  await lockClubRowTx(tx, show.createdByClubId);
}

/**
 * The prize of a show nobody entered goes back where it came from, inside the
 * caller's transaction: a club show's to its club's treasury (Q-DESK-812), any
 * other show's to its creator (owner ruling 2026-10-19, Equoria-w7fnz).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} showId
 */
export async function settleUnenteredShowPrizeInTx(tx, showId) {
  const live = await tx.show.findUnique({
    where: { id: showId },
    select: { prizeEscrow: true, createdByUserId: true, createdByClubId: true },
  });
  if (live.createdByClubId) {
    await returnClubShowPrizeInTx(tx, { showId });
    return;
  }
  await refundUnpaidPrizeShareInTx(tx, {
    showId,
    creatorId: live.createdByUserId,
    amount: live.prizeEscrow,
  });
}
