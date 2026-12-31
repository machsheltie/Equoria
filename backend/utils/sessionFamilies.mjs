/**
 * Player sessions (Equoria-wj4bc, owner ruling q180, 2026-10-28):
 * "Allow a few devices at once — up to about 5 logins stay signed in, each
 * safely renewed on its own; your oldest drops off after that."
 *
 * A session is one sign-in: one refresh-token family (`RefreshToken.familyId`).
 * Every login starts a NEW family (a login never reuses an earlier session id,
 * so the CWE-384 session-fixation protection holds). Refresh rotates the
 * token within its family only, and reuse detection revokes only that family
 * (utils/tokenRotationService.mjs). A player keeps at most
 * `maxSessionsPerPlayer` live families; the login that would make one more
 * ends the oldest. Logout ends only the session it is sent from.
 *
 * Access tokens carry their family (`familyId` claim), and authenticateToken
 * refuses one whose family has no live refresh token (Equoria-yrixa), so ending
 * a session ends its 15-minute access tokens too, not only its refresh token.
 * The answer is cached per family for 30 seconds, like passwordChangedAt;
 * every path that ends a family evicts it at once, in this module and in the
 * password, email-change and conduct code (forgetSessionsOfUser), and an answer
 * still being read at that moment is not kept (Equoria-4f8ul).
 * The same two calls close the live-updates connections of what they forget
 * (watchSession, Equoria-hbgar), so they are for sessions that really ended.
 * A server that is stopping closes them all, ending no session (endAllWatched).
 *
 * Lock order (Equoria-5mp0l): the player's User row first, then token rows.
 * A sign-in, a renewal and every change that ends sessions (password reset or
 * change, email change, ban, freeze) keep to it, so each waits for the other
 * and none can leave a session the other should have ended.
 *
 * A sign-in also ends the session its browser held, which may be another
 * player's (Equoria-n2z7d). After one plain read of whose it is, it locks both
 * User rows, in ascending id order as every path that locks two players does
 * (lockUserRowsTx), and only then a code or token row. Both locks are FOR NO KEY UPDATE, never FOR
 * UPDATE: a transaction that holds one player's row and inserts a row that
 * refers to the other (a message, a notice) must not wait for the sign-in.
 *
 * Log-out and the answer to a token used twice end their rows in two passes
 * (endNowAndUnderLock). The first is one plain statement that commits at once
 * and waits for no User row, so a busy account never keeps the session usable.
 * It cannot see the row a renewal in flight is about to commit; the second
 * pass, under the owner's lock, can.
 */

import prisma from '../../packages/database/prismaClient.mjs';
import logger from './logger.mjs';
import { msPerWeek } from '../constants/time.mjs';
import { withRetryableTxMapping } from './retryableTransaction.mjs';
import {
  hashRefreshToken,
  generateTokenFamily,
  buildSignedTokenPair,
  buildSignedAccessToken,
  persistRefreshTokenWithRetry,
} from './tokenCryptoHelpers.mjs';

/** Owner ruling q180: about five devices stay signed in. */
export const maxSessionsPerPlayer = 5;

/** A refresh token lives 7 days, as in tokenRotationService. */
const refreshLifetimeMs = msPerWeek;

const sessionOpenCacheTtlMs = 30_000;
/** familyId -> { userId, open, expiresAt } */
const sessionOpenCache = new Map();
/** Raised whenever sessions are forgotten; see isSessionOpen. */
let endings = 0;
/** One { userId, familyId, onEnd } per open live-updates connection. */
const watchedSessions = new Set();
/** Set for good once the server is stopping (endAllWatched). */
let isClosing = false;

/** A refresh-token row that can still be renewed. */
const liveTokenWhere = () => ({
  isActive: true,
  isInvalidated: false,
  expiresAt: { gt: new Date() },
});

/**
 * Is this sign-in still open? True while its family has a live refresh token.
 * Read through a 30s cache; a lookup error propagates (the caller fails closed).
 * `fresh` reads the database whatever is cached, and caches what it finds.
 */
export async function isSessionOpen(familyId, userId, { fresh = false } = {}) {
  const entry = sessionOpenCache.get(familyId);
  if (!fresh && entry && entry.expiresAt > Date.now() && entry.userId === userId) {
    return entry.open;
  }
  // Equoria-4f8ul: a session that ends while this read is under way may still
  // look open to it, so the answer is kept only when nothing ended meanwhile.
  const endingsBefore = endings;
  const live = await prisma.refreshToken.findFirst({
    where: { familyId, userId, ...liveTokenWhere() },
    select: { id: true },
  });
  const open = live !== null;
  if (endings === endingsBefore) {
    sessionOpenCache.set(familyId, { userId, open, expiresAt: Date.now() + sessionOpenCacheTtlMs });
  }
  return open;
}

/**
 * Be told once when a session ends (Equoria-hbgar). Held in memory only: no
 * database connection is kept for it.
 *
 * @param {{ userId: string, familyId?: string }} session without a family, only
 *   the end of all the player's sessions is told
 * @param {() => void} onEnd
 * @returns {() => void} stops watching
 */
export function watchSession({ userId, familyId }, onEnd) {
  const entry = { userId, familyId, onEnd };
  watchedSessions.add(entry);
  return () => {
    watchedSessions.delete(entry);
  };
}

/**
 * Tell the watched sessions that match. One end can be announced twice
 * (endNowAndUnderLock), so an entry goes before it is told; and one that fails
 * must not fail the change that ended the session.
 */
function endWatched(matches) {
  for (const entry of [...watchedSessions].filter(matches)) {
    watchedSessions.delete(entry);
    try {
      entry.onEnd();
    } catch (error) {
      logger.warn(`[sessions] A live connection did not close: ${error.message}`);
    }
  }
}

/**
 * Close every watched live connection, whoever's it is, because the server is
 * stopping (Equoria-71iqo). No session ends by this.
 */
export function endAllWatched() {
  isClosing = true;
  endWatched(() => true);
}

/** Is the server stopping? No live connection may open from then on. */
export const areConnectionsClosing = () => isClosing;

/**
 * Forget cached answers for families that were just ended, and close their live
 * connections, whoever's they are. Call it after the end has committed.
 */
export function forgetSessions(familyIds) {
  endings += 1;
  const ended = new Set(familyIds);
  for (const familyId of ended) {
    sessionOpenCache.delete(familyId);
  }
  endWatched(entry => ended.has(entry.familyId));
}

/**
 * Forget every cached answer about one player and close all their live
 * connections. For a change that ends all of the player's sessions; call it
 * after the change has committed.
 */
export function forgetSessionsOfUser(userId) {
  endings += 1;
  for (const [familyId, entry] of sessionOpenCache) {
    if (entry.userId === userId) {
      sessionOpenCache.delete(familyId);
    }
  }
  endWatched(entry => entry.userId === userId);
}

/**
 * Lock the player's User row before touching their tokens (Equoria-5mp0l).
 * FOR NO KEY UPDATE conflicts with every lock used on that row to start or end
 * sessions, yet lets an insert that only references the player through.
 */
export function lockSessionOwnerTx(tx, userId) {
  return tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

/**
 * End rows now; then again under the owner's lock, for a renewal in flight.
 *
 * @param {object} options
 * @param {(client: object) => Promise<{ count: number }>} options.end the one
 *   statement that ends the rows, run on `prisma` first and on `tx` second
 * @param {(tx: object) => Promise<unknown>} options.lockTx locks the owner's row
 * @param {() => void} options.forget drops the cached answers, after each pass
 * @param {string} options.message what a 503 says when the second pass cannot
 *   get the row in time; the first pass has already committed
 * @returns {Promise<{ first: number, second: number }>} rows matched per pass
 */
export async function endNowAndUnderLock({ end, lockTx, forget, message }) {
  const first = await end(prisma);
  forget();
  const second = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      await lockTx(tx);
      return end(tx);
    }),
    { message },
  );
  forget();
  return { first: first.count, second: second.count };
}

/**
 * The family a presented refresh token belongs to, by its stored hash. A match
 * proves possession of the token, so no signature check is needed to END it.
 * @returns {Promise<{ userId: string, familyId: string } | null>}
 */
async function familyOfRefreshToken(client, refreshToken) {
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    return null;
  }
  const row = await client.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { userId: true, familyId: true },
  });
  return row?.familyId ? { userId: row.userId, familyId: row.familyId } : null;
}

/**
 * The live families of a player beyond the newest `maxSessionsPerPlayer`,
 * oldest first. A family's age is its earliest surviving row (the login row,
 * until the token cleanup removes rows past their 7-day expiry).
 */
async function familiesOverTheLimit(tx, userId, keepFamilyId) {
  const liveRows = await tx.refreshToken.findMany({
    where: { userId, familyId: { not: null }, ...liveTokenWhere() },
    select: { familyId: true },
  });
  const live = [...new Set(liveRows.map(row => row.familyId))];
  if (live.length <= maxSessionsPerPlayer) {
    return [];
  }
  const started = await tx.refreshToken.groupBy({
    by: ['familyId'],
    where: { userId, familyId: { in: live } },
    _min: { createdAt: true },
  });
  return started
    .filter(family => family.familyId !== keepFamilyId)
    .sort((a, b) => a._min.createdAt - b._min.createdAt || a.familyId.localeCompare(b.familyId))
    .slice(0, live.length - maxSessionsPerPlayer)
    .map(family => family.familyId);
}

/**
 * Start a new session for a player who has just proved who they are.
 *
 * In one transaction, after locking the player's User row so two logins at
 * once cannot both keep a sixth session, and with it the row of the player
 * whose session this browser held, so a renewal of that session either commits
 * first and is ended here, or waits and is refused:
 *   1. `admitTx` decides whether this sign-in may still open a session;
 *   2. the session of the refresh token this browser presented, if any, ends —
 *      the new login replaces it in this cookie jar;
 *   3. a new family starts with a fresh token pair;
 *   4. families beyond the newest five end (the oldest drop off).
 *
 * `admitTx` is required (Equoria-7gsqq). Whatever the caller checked before
 * this lock may be out of date by now: a password reset, an email change or a
 * ban takes the same row lock and deletes the sessions it finds, so a session
 * opened on an earlier check would outlive it. `admitTx` re-reads what the
 * sign-in rests on through `tx` and throws to refuse, which rolls everything
 * back. It runs while the row is locked: no email, no password hashing, and no
 * query outside `tx`.
 *
 * Ended families are invalidated (kept for the cleanup job's audit window),
 * never deleted, so a later refresh with one of their tokens is a plain 401.
 *
 * @template {{ role?: string }} Account
 * @param {string} userId
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<Account>} admitTx
 *   returns the account as it stands under the lock; its role goes into the
 *   access token (Equoria-ovp9)
 * @param {{ presentedRefreshToken?: string }} [options]
 * @returns {Promise<{ accessToken: string, refreshToken: string, familyId: string, account: Account }>}
 */
export async function startSession(userId, admitTx, { presentedRefreshToken } = {}) {
  const { pair, ended, account } = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      // Read before any lock: the family and owner of a token never change.
      const replaced = await familyOfRefreshToken(tx, presentedRefreshToken);
      const owners = new Set([userId, replaced?.userId ?? userId]);
      for (const ownerId of [...owners].sort()) {
        await lockSessionOwnerTx(tx, ownerId);
      }
      const account = await admitTx(tx);
      const { role } = account;
      const ended = replaced ? [replaced.familyId] : [];

      const familyId = generateTokenFamily();
      const pair = await persistRefreshTokenWithRetry({
        prismaClient: tx,
        userId,
        familyId,
        expiresAt: new Date(Date.now() + refreshLifetimeMs),
        initialPair: buildSignedTokenPair(userId, familyId, role),
        role,
      });

      if (ended.length > 0) {
        await tx.refreshToken.updateMany({
          where: { familyId: { in: ended } },
          data: { isActive: false, isInvalidated: true },
        });
      }
      const overLimit = await familiesOverTheLimit(tx, userId, familyId);
      if (overLimit.length > 0) {
        await tx.refreshToken.updateMany({
          where: { userId, familyId: { in: overLimit } },
          data: { isActive: false, isInvalidated: true },
        });
        ended.push(...overLimit);
      }
      return { pair: { ...pair, familyId }, ended, account };
    }),
    { message: 'The server is busy signing you in, please retry in a moment.' },
  );

  forgetSessions(ended);
  if (ended.length > 0) {
    logger.info('[sessions] Login ended earlier sessions', { userId, endedCount: ended.length });
  }
  return { ...pair, account };
}

/**
 * End the session(s) a logout request came from: the family named by its
 * access token and the family of its refresh cookie, when that cookie is the
 * same player's. Other devices keep playing.
 *
 * A request that names no session (an access token from before families were
 * stamped into it, and no refresh cookie) ends all of the player's sessions,
 * as logout always did, rather than leaving the unnamed one open.
 *
 * The rows go at once and once more under the player's lock (Equoria-5mp0l).
 * A row that stays busy makes this a retryable 503, with the session it named
 * already ended.
 *
 * @returns {Promise<number>} refresh-token rows removed
 */
export async function endSession(userId, { accessFamilyId, presentedRefreshToken } = {}) {
  const families = new Set();
  if (typeof accessFamilyId === 'string' && accessFamilyId.length > 0) {
    families.add(accessFamilyId);
  }
  const cookieFamily = await familyOfRefreshToken(prisma, presentedRefreshToken);
  if (cookieFamily && cookieFamily.userId === userId) {
    families.add(cookieFamily.familyId);
  }

  if (families.size === 0) {
    return removeSessionRows(userId, { userId }, () => forgetSessionsOfUser(userId));
  }

  return removeSessionRows(userId, { userId, familyId: { in: [...families] } }, () =>
    forgetSessions(families),
  );
}

/** Delete the player's token rows matching `where`, in both passes. */
async function removeSessionRows(userId, where, forget) {
  const { first, second } = await endNowAndUnderLock({
    end: client => client.refreshToken.deleteMany({ where }),
    lockTx: tx => lockSessionOwnerTx(tx, userId),
    forget,
    message: 'The server is busy logging you out, please retry in a moment.',
  });
  return first + second;
}

/**
 * Two requests that presented the same refresh token while it was still live
 * (two tabs sharing one cookie jar refreshing at the same moment) both reach
 * the rotation; the database lets one rotate and the other finds the token
 * already rotated. That loser is not a thief — the token was live when it
 * arrived — so instead of a 401 that signs the tab out it gets a new access
 * token for the same session. It gets NO refresh token: the winner's response
 * carries the rotated one into the shared cookie jar.
 *
 * Only for that overlap. A token presented after its rotation committed is
 * reuse, and revokes its family as before; the browser keeps two tabs from
 * refreshing at once in the first place (frontend crossTabRefresh, Web Locks).
 *
 * @returns {Promise<{ accessToken: string, userId: string, familyId: string } | null>}
 */
export async function accessForConcurrentRotation(oldToken, decoded) {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(oldToken) },
    select: { userId: true, familyId: true, isActive: true, isInvalidated: true },
  });
  if (
    !row ||
    row.isActive ||
    row.isInvalidated ||
    !row.familyId ||
    row.familyId !== decoded?.familyId ||
    row.userId !== decoded?.userId
  ) {
    return null;
  }
  const successor = await prisma.refreshToken.findFirst({
    where: { familyId: row.familyId, userId: row.userId, ...liveTokenWhere() },
    select: { id: true },
  });
  const user = await prisma.user.findUnique({
    where: { id: row.userId },
    select: { role: true },
  });
  if (!successor || !user) {
    return null;
  }
  return {
    accessToken: buildSignedAccessToken(row.userId, row.familyId, user.role ?? undefined),
    userId: row.userId,
    familyId: row.familyId,
  };
}
