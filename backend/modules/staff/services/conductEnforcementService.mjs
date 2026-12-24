/**
 * Conduct enforcement (Equoria-w47x7, owner ruling q77)
 *
 * What a steward's warning, freeze or ban means at the door: a frozen or banned
 * account cannot sign in or act, and a banned IP or device cannot sign in or
 * sign up. Every refusal is an authored message with a machine code; a freeze
 * names the day it ends.
 *
 * The device is a first-party cookie the game itself issues (equoriaDevice, a
 * random token); only its SHA-256 is stored. Nothing here talks to a third party.
 *
 * Account standing is read on every authenticated request, so it is cached per
 * account for a short time; every conduct action evicts the account's entry, so a
 * freeze or ban takes effect on the next request.
 */

import crypto from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import config from '../../../config/config.mjs';
import {
  resolveCookieSameSite,
  resolveCookieSecure,
} from '../../../utils/cookieSecurityPolicy.mjs';

export const deviceCookie = 'equoriaDevice';
const deviceCookieMaxAgeMs = 2 * 365 * 24 * 60 * 60 * 1000;
const standingCacheTtlMs = 30_000;
const standingCache = new Map();

const sha256 = value => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
const deviceTokenShape = /^[0-9a-f]{64}$/;

/** Drop an account's cached standing; every conduct action calls this. */
export function evictStandingCache(userId) {
  standingCache.delete(userId);
}

/**
 * The account's current standing: null when in good standing, otherwise
 * { state: 'banned' } or { state: 'frozen', endsAt }.
 * @param {object} client prisma or a transaction client
 * @param {string} userId
 * @param {Date} [now]
 */
export async function accountStanding(client, userId, now = new Date()) {
  // A lift record (q101) ends everything issued before it; only rows after the
  // latest lift count.
  const all = await client.conductRecord.findMany({
    where: {
      userId,
      OR: [{ kind: 'ban' }, { kind: 'lift' }, { kind: 'freeze', endsAt: { gt: now } }],
    },
    select: { id: true, kind: true, endsAt: true },
  });
  const lastLiftId = all.reduce(
    (latest, row) => (row.kind === 'lift' && row.id > latest ? row.id : latest),
    0,
  );
  const rows = all.filter(row => row.kind !== 'lift' && row.id > lastLiftId);
  if (rows.some(row => row.kind === 'ban')) {
    return { state: 'banned' };
  }
  const endsAt = rows.reduce(
    (latest, row) => (latest === null || row.endsAt > latest ? row.endsAt : latest),
    null,
  );
  return endsAt === null ? null : { state: 'frozen', endsAt };
}

/**
 * Which of these players are banned now, by accountStanding's rule: a lift ends every ban
 * issued before it. A freeze is not a ban. One read, for the count of a club vote.
 *
 * @param {object} client the caller's transaction, or prisma
 * @param {string[]} userIds
 * @returns {Promise<Set<string>>}
 */
export async function bannedUserIds(client, userIds) {
  const banned = new Set();
  const ids = [...new Set(userIds)];
  if (ids.length === 0) {
    return banned;
  }
  const records = await client.conductRecord.findMany({
    where: { userId: { in: ids }, kind: { in: ['ban', 'lift'] } },
    select: { userId: true, kind: true },
    orderBy: { id: 'asc' },
  });
  for (const { userId, kind } of records) {
    if (kind === 'ban') {
      banned.add(userId);
    } else {
      banned.delete(userId);
    }
  }
  return banned;
}

/** accountStanding through a short cache, for the per-request check. */
export async function cachedAccountStanding(userId) {
  const hit = standingCache.get(userId);
  const now = Date.now();
  if (hit && hit.expiresAt > now) {
    const stale = hit.standing?.state === 'frozen' && hit.standing.endsAt.getTime() <= now;
    if (!stale) {
      return hit.standing;
    }
  }
  const standing = await accountStanding(prisma, userId, new Date(now));
  standingCache.set(userId, { standing, expiresAt: now + standingCacheTtlMs });
  return standing;
}

function formatEnd(endsAt) {
  const text = endsAt.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    dateStyle: 'long',
    timeStyle: 'short',
  });
  return `${text} Eastern`;
}

/**
 * When a steward's posting cooldown on this account ends (Equoria-puj1e.3, owner
 * ruling q375), or null when the account may post on the forum. A cooldown is a
 * conduct record of kind postingCooldown; the latest active one wins. It stands
 * apart from the account's standing: a lift ends freezes and bans, not this.
 * @param {object} client prisma or a transaction client
 * @param {string} userId
 * @param {Date} [now]
 * @returns {Promise<Date | null>}
 */
export async function postingCooldownUntil(client, userId, now = new Date()) {
  const row = await client.conductRecord.findFirst({
    where: { userId, kind: 'postingCooldown', endsAt: { gt: now } },
    orderBy: { endsAt: 'desc' },
    select: { endsAt: true },
  });
  return row?.endsAt ?? null;
}

/**
 * The forum's refusal while a posting cooldown runs. Authored words, never the code.
 * @param {Date} endsAt
 */
export function postingCooldownRefusal(endsAt) {
  return {
    status: 403,
    body: {
      success: false,
      status: 'error',
      code: 'forumPostingCooldown',
      message: `A steward has paused your forum posting until ${formatEnd(endsAt)}.`,
      until: endsAt.toISOString(),
    },
  };
}

/**
 * The refusal for an account standing, or null. Authored words, never the code.
 * @returns {{ status: number, body: object } | null}
 */
export function standingRefusal(standing) {
  if (!standing) {
    return null;
  }
  if (standing.state === 'banned') {
    return {
      status: 403,
      body: {
        success: false,
        status: 'error',
        code: 'accountBanned',
        message: 'This account has been banned.',
      },
    };
  }
  return {
    status: 403,
    body: {
      success: false,
      status: 'error',
      code: 'accountFrozen',
      message: `Your account is frozen until ${formatEnd(standing.endsAt)}.`,
      until: standing.endsAt.toISOString(),
    },
  };
}

const blockedRefusal = {
  status: 403,
  body: {
    success: false,
    status: 'error',
    code: 'accessBlocked',
    message: 'This connection can no longer be used to sign in or create an account.',
  },
};

/** The request's address, as stored. */
export const requestIp = req => req.ip || req.connection?.remoteAddress || '';

/**
 * This browser's device hash, issuing the equoriaDevice cookie when it has none.
 * Resolved once per request.
 */
export function deviceHashFor(req, res) {
  if (req.conductDeviceHash) {
    return req.conductDeviceHash;
  }
  let token = req.cookies?.[deviceCookie];
  if (typeof token !== 'string' || !deviceTokenShape.test(token)) {
    token = crypto.randomBytes(32).toString('hex');
    res.cookie(deviceCookie, token, {
      httpOnly: true,
      secure: resolveCookieSecure({
        nodeEnv: config.env,
        cookieSecureEnv: process.env.COOKIE_SECURE,
      }),
      sameSite: resolveCookieSameSite({
        nodeEnv: config.env,
        cookieSamesiteEnv: process.env.COOKIE_SAMESITE,
      }),
      path: '/',
      maxAge: deviceCookieMaxAgeMs,
    });
  }
  req.conductDeviceHash = sha256(token);
  return req.conductDeviceHash;
}

/** Hash a raw device token the way deviceHashFor does (tests, tools). */
export const hashDeviceToken = sha256;

/**
 * Why this sign-in or sign-up is refused, or null: this IP or device is banned,
 * or, given a userId, the account is frozen or banned.
 */
async function signInRefusal(client, req, res, userId) {
  const ip = requestIp(req);
  const deviceHash = deviceHashFor(req, res);
  const blocked = await client.conductBlock.findFirst({
    where: {
      OR: [...(ip ? [{ kind: 'ip', value: ip }] : []), { kind: 'device', value: deviceHash }],
    },
    select: { id: true },
  });
  return blocked
    ? blockedRefusal
    : standingRefusal(userId ? await accountStanding(client, userId) : null);
}

/**
 * Refuse a sign-in or sign-up when this IP or device is banned, or, given a
 * userId, when the account is frozen or banned. Writes the 403 itself.
 * @returns {Promise<boolean>} true when a refusal was sent
 */
export async function refuseSignIn(req, res, { userId } = {}) {
  const refusal = await signInRefusal(prisma, req, res, userId);
  if (!refusal) {
    return false;
  }
  res.status(refusal.status).json(refusal.body);
  return true;
}

/** A sign-in refused inside its session transaction; `refusal` is what to answer. */
export class SignInRefusedError extends Error {
  /** @param {{ status: number, body: object }} refusal */
  constructor(refusal) {
    super('Sign-in refused');
    this.name = 'SignInRefusedError';
    this.refusal = refusal;
  }
}

/**
 * refuseSignIn's rule again, read under the account's row lock just before the
 * session is created (Equoria-7gsqq): a ban or freeze that landed after the
 * first check still refuses. Throws, so the caller's transaction rolls back.
 */
export async function assertMaySignInTx(tx, req, res, userId) {
  const refusal = await signInRefusal(tx, req, res, userId);
  if (refusal) {
    throw new SignInRefusedError(refusal);
  }
}

/**
 * Remember that this account signed in from this address and device. Best
 * effort: a failure only logs, so a sighting can never stop a sign-in.
 */
export async function recordLoginSighting(req, res, userId) {
  try {
    const ipAddress = requestIp(req);
    const deviceHash = deviceHashFor(req, res);
    // Touch the row when it exists; otherwise add it. Two sign-ins racing to add
    // the same row leave one: the unique key skips the duplicate.
    const touched = await prisma.loginSighting.updateMany({
      where: { userId, ipAddress, deviceHash },
      data: { lastSeenAt: new Date() },
    });
    if (touched.count === 0) {
      await prisma.loginSighting.createMany({
        data: [{ userId, ipAddress, deviceHash }],
        skipDuplicates: true,
      });
    }
  } catch (error) {
    logger.warn(`[conduct] login sighting not recorded: ${error.message}`);
  }
}
