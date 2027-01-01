/**
 * Resolving pending private-stud requests when the horses they name change
 * (Equoria-q4uem.9).
 *
 * Owner rulings (Stacey, 2026-10-16):
 *   S-Q2  Unlisting a stallion, selling it, or switching it from Private to
 *         Public auto-declines its pending requests and notifies each mare
 *         owner. A fee change leaves them (S6 pins the requested fee).
 *   S-Q4  A sale of the mare cancels her pending request; S-Q5 the stallion
 *         owner is told when a request is cancelled.
 *
 * Both helpers run INSIDE the caller's transaction (`tx`) and return the
 * notifications they wrote, which the caller must finalize after its commit
 * (notificationService createNotificationTx contract). Each request is claimed
 * with its own guarded `updateMany` (status still PENDING), so a request an
 * approval completed concurrently is never declined and never notified.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import AppError from '../../../errors/AppError.mjs';
import { createNotificationTx } from '../../../utils/notificationService.mjs';
import {
  RetryableTransactionError,
  runRetryableTransaction,
} from '../../../utils/retryableTransaction.mjs';

/**
 * A pending request names a player to tell whose account the caller had not locked before the
 * horse (Equoria-wa1ze). Thrown before the helper writes anything; the caller rolls back. The
 * Owner's set-age throws it too, for a horse sold while it waited (Equoria-uk236).
 */
export class StudRequestOwnersChangedError extends AppError {
  constructor() {
    super('Someone just asked for this stallion. Try again.', 409);
    this.code = 'studRequestOwnersChanged';
  }
}

/** Starts a transaction may make when stud requests keep arriving for the horse (Equoria-t0962). */
const maxStarts = 5;

/**
 * Run a transaction that takes its accounts with one of the two helpers below. One that met a player
 * it had not locked (StudRequestOwnersChangedError) rolled back whole; it starts over and now sees
 * that player. No request can arrive once the horse is claimed.
 *
 * @template T
 * @param {(tx: object) => Promise<T>} work
 * @param {{ message: string, txOptions?: object }} options - `message`: the 503's, when the
 *   database is too busy or every start met another new player
 * @returns {Promise<T>}
 */
export async function runWithAccountsFirst(work, { message, txOptions }) {
  for (let start = 1; ; start += 1) {
    try {
      return await runRetryableTransaction(prisma, work, { message, txOptions });
    } catch (error) {
      if (!(error instanceof StudRequestOwnersChangedError)) {
        throw error;
      }
      if (start >= maxStarts) {
        throw new RetryableTransactionError(message);
      }
    }
  }
}

/** The players who are told when this horse's pending requests end: the other party of each. */
async function playersToTellTx(tx, horseId) {
  const pending = await tx.breedingRecord.findMany({
    where: { status: 'PENDING', OR: [{ sireId: horseId }, { damId: horseId }] },
    select: { sireId: true, mareOwnerId: true, stallionOwnerId: true },
  });
  return pending
    .map(request => (request.sireId === horseId ? request.mareOwnerId : request.stallionOwnerId))
    .filter(Boolean);
}

/**
 * Lock, in one ascending-id pass, the accounts of `userIds` and of every player who is told when
 * this horse's pending requests end: the mare's owner where it is the stallion, the stallion's
 * owner where it is the mare. Call it before any other account, and before the horse, is locked:
 * a second pass could take a lower id while holding a higher one (Equoria-t0962).
 *
 * The horse's breeder is taken in the same pass (Equoria-dtzxr): a sale updates the horse more
 * than once, and from the second time on PostgreSQL checks all its foreign keys again. Nothing is
 * written to that account, so unless it is one of the others it gets only FOR KEY SHARE, the lock
 * that check takes. One statement takes one kind of lock, so the breeder's place in the order
 * splits the others in two.
 *
 * @param {object} tx - the caller's interactive transaction client
 * @param {{ horseId: number, userIds: string[] }} params
 * @returns {Promise<Set<string>>} the accounts held, for `lockedOwnerIds` below
 */
export async function lockAccountsForHorseSaleTx(tx, { horseId, userIds }) {
  const written = [...userIds, ...(await playersToTellTx(tx, horseId))];
  // Set when the horse is made and never changed, so this unlocked read cannot be out of date.
  const horse = await tx.horse.findUnique({ where: { id: horseId }, select: { breederId: true } });
  const breederId = horse?.breederId;
  if (!breederId || written.includes(breederId)) {
    const held = await tx.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ANY(${written}::text[])
      ORDER BY "id" COLLATE "C" FOR NO KEY UPDATE`;
    return new Set(held.map(({ id }) => id));
  }
  const before = await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ANY(${written}::text[]) AND "id" COLLATE "C" < ${breederId}
    ORDER BY "id" COLLATE "C" FOR NO KEY UPDATE`;
  const breeder = await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ${breederId} FOR KEY SHARE`;
  const after = await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ANY(${written}::text[]) AND "id" COLLATE "C" > ${breederId}
    ORDER BY "id" COLLATE "C" FOR NO KEY UPDATE`;
  return new Set([...before, ...breeder, ...after].map(({ id }) => id));
}

/**
 * The same pass for a change that writes no account: listing, unlisting, the Owner's set-age
 * (Equoria-uk236). FOR KEY SHARE is the lock the notice's own foreign key takes, only earlier. So
 * the change never waits for a payment of a player it tells, only for a time-back, which holds
 * the Owner's account FOR UPDATE while it waits for the horse.
 *
 * @param {object} tx - the caller's interactive transaction client
 * @param {{ horseId: number, userIds?: string[] }} params
 * @returns {Promise<Set<string>>} the accounts held, for `lockedOwnerIds` below
 */
export async function lockAccountsForStudEndTx(tx, { horseId, userIds = [] }) {
  const told = await playersToTellTx(tx, horseId);
  const held = await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ANY(${[...userIds, ...told]}::text[])
    ORDER BY "id" COLLATE "C" FOR KEY SHARE`;
  return new Set(held.map(({ id }) => id));
}

/**
 * Decline every PENDING request on a stallion.
 *
 * Telling a mare's owner needs that player's account row, and accounts are locked before
 * horses. A caller that locks the owners first passes their ids as `lockedOwnerIds`: a
 * request from anyone else throws StudRequestOwnersChangedError. No request can be added
 * once the caller holds the stallion, because sending one updates his row.
 *
 * @param {object} tx - the caller's interactive transaction client
 * @param {{ sireId: number, reason: string, lockedOwnerIds?: Set<string>|null }} params
 * @returns {Promise<Array<{ userId: string, type: string, payload: object }>>}
 */
export async function declinePendingRequestsForSire(tx, { sireId, reason, lockedOwnerIds = null }) {
  const pending = await tx.breedingRecord.findMany({
    where: { sireId, status: 'PENDING' },
    select: { id: true, mareOwnerId: true, sireName: true, damName: true, fee: true },
  });
  if (
    lockedOwnerIds &&
    pending.some(({ mareOwnerId }) => mareOwnerId && !lockedOwnerIds.has(mareOwnerId))
  ) {
    throw new StudRequestOwnersChangedError();
  }
  const notifications = [];
  const now = new Date();
  for (const request of pending) {
    const claimed = await tx.breedingRecord.updateMany({
      where: { id: request.id, status: 'PENDING' },
      data: { status: 'DECLINED', declineReason: reason, resolvedAt: now },
    });
    if (claimed.count === 1 && request.mareOwnerId) {
      const note = {
        userId: request.mareOwnerId,
        type: 'studRequestDeclined',
        payload: {
          requestId: request.id,
          sireName: request.sireName,
          damName: request.damName,
          fee: request.fee,
          declineReason: reason,
        },
      };
      await createNotificationTx(tx, note.userId, note.type, note.payload);
      notifications.push(note);
    }
  }
  return notifications;
}

/**
 * Cancel the PENDING request on a mare (there is at most one: S7).
 *
 * `lockedOwnerIds` as above, here for the stallion's owner.
 *
 * @param {object} tx - the caller's interactive transaction client
 * @param {{ damId: number, reason: string, lockedOwnerIds?: Set<string>|null }} params
 * @returns {Promise<Array<{ userId: string, type: string, payload: object }>>}
 */
export async function cancelPendingRequestForMare(tx, { damId, reason, lockedOwnerIds = null }) {
  const pending = await tx.breedingRecord.findMany({
    where: { damId, status: 'PENDING' },
    select: { id: true, stallionOwnerId: true, sireName: true, damName: true, fee: true },
  });
  if (
    lockedOwnerIds &&
    pending.some(({ stallionOwnerId }) => stallionOwnerId && !lockedOwnerIds.has(stallionOwnerId))
  ) {
    throw new StudRequestOwnersChangedError();
  }
  const notifications = [];
  const now = new Date();
  for (const request of pending) {
    const claimed = await tx.breedingRecord.updateMany({
      where: { id: request.id, status: 'PENDING' },
      data: { status: 'CANCELLED', declineReason: reason, resolvedAt: now },
    });
    if (claimed.count === 1 && request.stallionOwnerId) {
      const note = {
        userId: request.stallionOwnerId,
        type: 'studRequestCancelled',
        payload: {
          requestId: request.id,
          sireName: request.sireName,
          damName: request.damName,
          fee: request.fee,
          reason,
        },
      };
      await createNotificationTx(tx, note.userId, note.type, note.payload);
      notifications.push(note);
    }
  }
  return notifications;
}
