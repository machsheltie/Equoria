/**
 * Optional player sign-in code service (Equoria-7gsqq).
 *
 * Password authentication reaches this service only for ordinary players who
 * opted in. Codes and challenge tokens are stored only as hashes. Issuance and
 * both verification phases serialize on the User row so newest-only, rate,
 * guess, and single-use rules hold under concurrent requests.
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { AppError } from '../../../errors/index.mjs';
import { sendPlayerLoginCodeEmail } from './playerLoginCodeEmail.mjs';
import { isStaffRole } from '../../staff/index.mjs';

export const playerLoginCodeTtlMs = 10 * 60 * 1000;
export const playerLoginCodeMaxAttempts = 5;
export const playerLoginCodeRequestLimit = 3;
export const playerLoginCodeRequestWindowMs = 15 * 60 * 1000;

const codeHashRounds = 10;
const invalidCodeMessage = 'That code is not valid. Request a new one if it has expired.';

export class PlayerLoginCodeError extends AppError {
  constructor(reason, statusCode, message) {
    super(message, statusCode);
    this.name = 'PlayerLoginCodeError';
    this.reason = reason;
  }
}

export const invalidPlayerLoginCode = () =>
  new PlayerLoginCodeError('codeInvalid', 400, invalidCodeMessage);

export function hashPlayerLoginChallenge(rawToken) {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

async function lockPlayerAccountTx(tx, userId) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  return tx.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      email: true,
      money: true,
      level: true,
      xp: true,
      role: true,
      emailVerified: true,
      emailLoginCodeEnabled: true,
      settings: true,
    },
  });
}

function isEligiblePlayer(account) {
  return Boolean(account) && !isStaffRole(account.role);
}

function currentLiveCode(account, code, now, requireAttemptLeft) {
  if (!code || code.userId !== account.id) {
    return false;
  }
  if (code.usedAt !== null || code.retiredAt !== null || code.expiresAt <= now) {
    return false;
  }
  return !requireAttemptLeft || code.attempts < playerLoginCodeMaxAttempts;
}

/** Issue and email one fresh player challenge. */
export async function requestPlayerLoginCode(userId) {
  const rawCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const rawChallengeToken = crypto.randomBytes(32).toString('base64url');
  const codeHash = await bcrypt.hash(rawCode, codeHashRounds);
  const challengeHash = hashPlayerLoginChallenge(rawChallengeToken);

  const email = await prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, userId);
    if (!isEligiblePlayer(account) || account.emailLoginCodeEnabled !== true) {
      throw invalidPlayerLoginCode();
    }
    if (account.emailVerified !== true) {
      throw new PlayerLoginCodeError(
        'emailUnverified',
        409,
        'Verify your email address before using email sign-in codes.',
      );
    }

    const now = new Date();
    const recent = await tx.playerLoginCode.count({
      where: {
        userId: account.id,
        createdAt: { gt: new Date(now.getTime() - playerLoginCodeRequestWindowMs) },
      },
    });
    if (recent >= playerLoginCodeRequestLimit) {
      throw new PlayerLoginCodeError(
        'rateLimited',
        429,
        'Too many sign-in codes requested. Wait a few minutes and try again.',
      );
    }

    await tx.playerLoginCode.updateMany({
      where: { userId: account.id, usedAt: null, retiredAt: null },
      data: { retiredAt: now },
    });
    await tx.playerLoginCode.create({
      data: {
        userId: account.id,
        challengeHash,
        codeHash,
        createdAt: now,
        expiresAt: new Date(now.getTime() + playerLoginCodeTtlMs),
      },
    });
    return account.email;
  });

  await sendPlayerLoginCodeEmail(email, rawCode);
  return { challengeToken: rawChallengeToken };
}

/** Verify a public challenge and consume it exactly once. */
export async function verifyPlayerLoginCode(challengeToken, code) {
  if (typeof challengeToken !== 'string' || challengeToken.length === 0) {
    throw invalidPlayerLoginCode();
  }
  const normalizedCode = typeof code === 'string' ? code.trim() : '';
  const challengeHash = hashPlayerLoginChallenge(challengeToken);
  const pointer = await prisma.playerLoginCode.findUnique({
    where: { challengeHash },
    select: { userId: true },
  });
  if (!pointer) {
    throw invalidPlayerLoginCode();
  }

  const candidate = await prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, pointer.userId);
    if (
      !isEligiblePlayer(account) ||
      account.emailLoginCodeEnabled !== true ||
      account.emailVerified !== true
    ) {
      return null;
    }
    const newest = await tx.playerLoginCode.findFirst({
      where: { userId: account.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (
      !currentLiveCode(account, newest, new Date(), true) ||
      newest.challengeHash !== challengeHash
    ) {
      return null;
    }
    const reserved = await tx.playerLoginCode.updateMany({
      where: { id: newest.id, attempts: { lt: playerLoginCodeMaxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    return reserved.count === 1 ? { id: newest.id, codeHash: newest.codeHash } : null;
  });

  if (!candidate) {
    throw invalidPlayerLoginCode();
  }

  const matches =
    /^\d{6}$/.test(normalizedCode) && (await bcrypt.compare(normalizedCode, candidate.codeHash));
  if (!matches) {
    throw invalidPlayerLoginCode();
  }

  return prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, pointer.userId);
    if (
      !isEligiblePlayer(account) ||
      account.emailLoginCodeEnabled !== true ||
      account.emailVerified !== true
    ) {
      throw invalidPlayerLoginCode();
    }
    const newest = await tx.playerLoginCode.findFirst({
      where: { userId: account.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!currentLiveCode(account, newest, new Date(), false) || newest.id !== candidate.id) {
      throw invalidPlayerLoginCode();
    }
    const consumed = await tx.playerLoginCode.updateMany({
      where: { id: candidate.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw invalidPlayerLoginCode();
    }
    return account;
  });
}

/** Toggle the setting under the account lock; disabling retires pending codes. */
export async function setPlayerLoginCodeEnabled(userId, enabled) {
  return prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, userId);
    if (!account) {
      throw new AppError('User not found', 404);
    }
    if (!isEligiblePlayer(account)) {
      throw new AppError('This setting is only available to player accounts.', 403);
    }
    if (enabled && account.emailVerified !== true) {
      throw new PlayerLoginCodeError(
        'emailUnverified',
        409,
        'Verify your email address before enabling email sign-in codes.',
      );
    }
    const now = new Date();
    if (!enabled) {
      await tx.playerLoginCode.updateMany({
        where: { userId: account.id, usedAt: null, retiredAt: null },
        data: { retiredAt: now },
      });
    }
    const updated = await tx.user.update({
      where: { id: account.id },
      data: { emailLoginCodeEnabled: enabled },
      select: { emailLoginCodeEnabled: true },
    });
    return updated.emailLoginCodeEnabled;
  });
}

export { invalidCodeMessage };
