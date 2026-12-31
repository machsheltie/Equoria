/**
 * Pieces shared by the public-booking and private-request controllers
 * (Equoria-q4uem.9). No guarded pin, claim or money write lives here: each
 * stays inline in its controller's transaction, where the lock-order sentinel
 * can see it. `notify` only adds a notification row inside the caller's tx.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { RetryableTransactionError } from '../../../utils/retryableTransaction.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';

export const publicStud = studStatuses.public;
export const privateStud = studStatuses.private;
export const busyMessage = 'The stud barn is busy right now, please retry in a moment.';

/**
 * Same body for a stallion that does not exist and one that is not at stud in
 * the mode asked for, so the endpoints cannot be used to probe which horse ids
 * exist (design review M-1). Every 404 here carries the AppError body shape
 * ({ success, message, status: 'fail' }) that requireOwnership and the other
 * AppError 404s send, so the shape gives nothing away either.
 */
export const stallionUnavailable = Object.freeze({
  success: false,
  message: 'Stallion not available at stud',
  status: 'fail',
});
export const mareNotFound = Object.freeze({
  success: false,
  message: 'Mare not found',
  status: 'fail',
});

/** A refusal with its exact response body; thrown out of a transaction so it rolls back. */
export class BookingRefusal extends Error {
  /**
   * @param {number} status
   * @param {object} body - the exact response body
   */
  constructor(status, body) {
    super(body.message);
    this.status = status;
    this.body = body;
  }
}

/** A guarded pin or claim matched no row; resolved to a response after the rollback. */
export class ClaimLost extends Error {
  /** @param {'SIRE' | 'DAM'} which */
  constructor(which) {
    super(which);
    this.which = which;
  }
}

/** A null studFee is a legacy row meaning 0 (design R5). */
export function feeOf(horse) {
  return horse.studFee ?? 0;
}

/** The sire-pin predicate for a fee: a null studFee counts as 0. */
export function feePredicate(fee) {
  return fee === 0 ? { OR: [{ studFee: 0 }, { studFee: null }] } : { studFee: fee };
}

/** Owner ruling S1 (2026-10-15): a changed fee answers 409 with the new fee. */
export function feeChanged(studFee) {
  return new BookingRefusal(409, {
    success: false,
    code: 'studFeeChanged',
    message: `This stallion's stud fee is now ${studFee.toLocaleString('en-US')} EQ. Confirm the new fee to book.`,
    data: { studFee },
  });
}

/** The color he is shown in, as the visit and the Marketplace search send it; null: none. */
export function colorOf(horse) {
  return horse.phenotype?.colorName ?? null;
}

/** The sire-pin predicate for a color. A horse without one can be bought no shade. */
export function colorPredicate(color) {
  return color === null ? {} : { phenotype: { path: ['colorName'], equals: color } };
}

/**
 * True when the stallion looks as he did to the player (Equoria-wela9). No color at all is a page
 * opened before this change: it is refused once he has ever got another shade (his birth shade is
 * kept from the first time on); any other stallion looks as he always did.
 *
 * @param {string | null | undefined} shownColor - the request's `color`
 * @param {object} sire - read with his `birthShade`
 */
export function looksAsShown(shownColor, sire) {
  return shownColor === undefined ? !sire.birthShade : shownColor === colorOf(sire);
}

/** Owner ruling Q-DESK-1281 (2026-12-29): her sentence. The page reads the stallion again. */
export function colorChanged() {
  return new BookingRefusal(409, {
    success: false,
    code: 'colorChanged',
    message:
      'This stallion has changed color since you opened his page, so take another look before you book.',
  });
}

/**
 * For a request that sent no color, once both horses are pinned: he must still have no birth
 * shade. A statement of its own, because a pin that waited for him would have looked for the
 * birth shade as it was before the wait; now he is held, and no shade can be bought.
 */
export async function assertNeverRepaintedTx(tx, sireId) {
  const birthShade = await tx.horseBirthShade.findUnique({ where: { horseId: sireId } });
  if (birthShade) {
    throw colorChanged();
  }
}

/**
 * After a rolled-back booking or request whose guarded pin or claim matched no
 * row, read the committed state once and say why (design §3.1 step 7).
 *
 * @param {'SIRE' | 'DAM'} which
 * @param {{ sireId: number, damId: number, requesterId: string,
 *   stallionOwnerId: string | null, expectedStudFee: number, studStatus: string,
 *   color: string | null }} context - `color`: his color when the request first read him
 * @returns {Promise<[number, object]>} the status and the exact response body
 */
export async function resolveLostClaim(
  which,
  { sireId, damId, requesterId, stallionOwnerId, expectedStudFee, studStatus, color },
) {
  if (which === 'SIRE') {
    const sire = await prisma.horse.findUnique({
      where: { id: sireId },
      select: { userId: true, studStatus: true, studFee: true, phenotype: true },
    });
    if (sire && sire.userId === stallionOwnerId && sire.studStatus === studStatus) {
      if (feeOf(sire) !== expectedStudFee) {
        return [409, feeChanged(feeOf(sire)).body];
      }
      if (colorOf(sire) !== color) {
        return [409, colorChanged().body];
      }
    }
    return [404, stallionUnavailable];
  }
  const dam = await prisma.horse.findUnique({
    where: { id: damId },
    select: { userId: true, name: true },
  });
  if (!dam || dam.userId !== requesterId) {
    return [404, mareNotFound];
  }
  return [400, { success: false, message: `${dam.name} is already in foal.` }];
}

// ── Private-request helpers (shared by the request and queue controllers) ──

export const requestNotFound = Object.freeze({
  success: false,
  message: 'Request not found',
  status: 'fail',
});
export const requestNotPending = Object.freeze({
  success: false,
  code: 'requestNotPending',
  message: 'This request has already been answered or withdrawn.',
});

export function finalizeAll(notifications) {
  for (const note of notifications) {
    finalizeNotificationAfterCommit(note.userId, note.type, note.payload);
  }
}

export async function notify(tx, notifications, userId, type, payload) {
  if (!userId) {
    return;
  }
  await createNotificationTx(tx, userId, type, payload);
  notifications.push({ userId, type, payload });
}

export function requestPayload(record, extra = {}) {
  return {
    requestId: record.id,
    sireId: record.sireId,
    sireName: record.sireName,
    damId: record.damId,
    damName: record.damName,
    fee: record.fee,
    ...extra,
  };
}

export function sendUnexpected(res, label, error) {
  if (error instanceof RetryableTransactionError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  logger.error(`[studRequest] ${label} failed: ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}
