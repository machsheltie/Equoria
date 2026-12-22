/**
 * Optional player sign-in code service (Equoria-7gsqq).
 *
 * Password authentication reaches this service only for ordinary players who
 * opted in. Codes and challenge tokens are stored only as hashes. Issuance and
 * both verification phases serialize on the User row so newest-only, rate,
 * guess, and single-use rules hold under concurrent requests.
 *
 * The limits and the rule for when a code is dead are the staff check-in codes'
 * own (staff barrel): a password or verified-email change voids earlier codes.
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { AppError } from '../../../errors/index.mjs';
import { sendPlayerLoginCodeEmail } from './playerLoginCodeEmail.mjs';
import { retirePlayerLoginCodesTx } from './playerLoginCodeRetirement.mjs';
import {
  checkinCodeTtlMs,
  checkinMaxAttempts,
  checkinRequestLimit,
  checkinRequestWindowMs,
  isLiveCode,
  isStaffRole,
} from '../../staff/index.mjs';

const codeHashRounds = 10;
const invalidCodeMessage = 'That code is not valid. Request a new one if it has expired.';

export class PlayerLoginCodeError extends AppError {
  constructor(reason, statusCode, message) {
    super(message, statusCode);
    this.name = 'PlayerLoginCodeError';
    this.reason = reason;
  }
}

/** A wrong guess: the code still stands, so trying again can work. */
const invalidPlayerLoginCode = () =>
  new PlayerLoginCodeError('loginCodeInvalid', 400, invalidCodeMessage);

/**
 * No guess can succeed any more: the code is expired, used, retired or out of
 * guesses, or the challenge is unknown. One answer for all of them.
 */
const deadPlayerLoginCode = () =>
  new PlayerLoginCodeError('loginCodeExpired', 400, invalidCodeMessage);

function hashPlayerLoginChallenge(rawToken) {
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
      emailVerifiedAt: true,
      passwordChangedAt: true,
      emailLoginCodeEnabled: true,
      settings: true,
    },
  });
}

function isEligiblePlayer(account) {
  return Boolean(account) && !isStaffRole(account.role);
}

/** Whether the locked account may still finish a sign-in with an emailed code. */
const mayFinishSignIn = account =>
  isEligiblePlayer(account) &&
  account.emailLoginCodeEnabled === true &&
  account.emailVerified === true;

/** The account's newest code when it is live. Only the newest code ever counts. */
async function newestLiveCodeTx(tx, account, { requireAttemptLeft }) {
  const newest = await tx.playerLoginCode.findFirst({
    where: { userId: account.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return isLiveCode(account, newest, new Date(), { requireAttemptLeft }) ? newest : null;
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
      throw deadPlayerLoginCode();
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
        createdAt: { gt: new Date(now.getTime() - checkinRequestWindowMs) },
      },
    });
    if (recent >= checkinRequestLimit) {
      throw new PlayerLoginCodeError(
        'rateLimited',
        429,
        'Too many sign-in codes requested. Wait a few minutes and try again.',
      );
    }

    await retirePlayerLoginCodesTx(tx, account.id, now);
    await tx.playerLoginCode.create({
      data: {
        userId: account.id,
        challengeHash,
        codeHash,
        createdAt: now,
        expiresAt: new Date(now.getTime() + checkinCodeTtlMs),
      },
    });
    return account.email;
  });

  await sendPlayerLoginCodeEmail(email, rawCode);
  return { challengeToken: rawChallengeToken };
}

/**
 * The sign-in a challenge token belongs to. Proves nothing about the code; the
 * controller needs the account to repeat login's ban checks before any guess.
 * @returns {Promise<{ userId: string, challengeHash: string }>}
 */
export async function findPlayerLoginChallenge(challengeToken) {
  const challenge =
    typeof challengeToken === 'string' && challengeToken.length > 0
      ? await prisma.playerLoginCode.findUnique({
          where: { challengeHash: hashPlayerLoginChallenge(challengeToken) },
          select: { userId: true, challengeHash: true },
        })
      : null;
  if (!challenge) {
    throw deadPlayerLoginCode();
  }
  return challenge;
}

/** Verify a code against its challenge and consume it exactly once. */
export async function verifyPlayerLoginCode({ userId, challengeHash }, code) {
  const normalizedCode = typeof code === 'string' ? code.trim() : '';

  const candidate = await prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, userId);
    if (!mayFinishSignIn(account)) {
      return null;
    }
    const newest = await newestLiveCodeTx(tx, account, { requireAttemptLeft: true });
    if (newest?.challengeHash !== challengeHash) {
      return null;
    }
    // The account row lock makes this read-then-add exact under parallel guesses.
    return tx.playerLoginCode.update({
      where: { id: newest.id },
      data: { attempts: { increment: 1 } },
      select: { id: true, codeHash: true, attempts: true },
    });
  });

  if (!candidate) {
    throw deadPlayerLoginCode();
  }

  const matches =
    /^\d{6}$/.test(normalizedCode) && (await bcrypt.compare(normalizedCode, candidate.codeHash));
  if (!matches) {
    throw candidate.attempts >= checkinMaxAttempts
      ? deadPlayerLoginCode()
      : invalidPlayerLoginCode();
  }

  return prisma.$transaction(async tx => {
    const account = await lockPlayerAccountTx(tx, userId);
    if (!mayFinishSignIn(account)) {
      throw deadPlayerLoginCode();
    }
    // Guess cap not re-checked here: this guess already holds its reservation.
    const newest = await newestLiveCodeTx(tx, account, { requireAttemptLeft: false });
    if (newest?.id !== candidate.id) {
      throw deadPlayerLoginCode();
    }
    const consumed = await tx.playerLoginCode.updateMany({
      where: { id: candidate.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw deadPlayerLoginCode();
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
    if (!enabled) {
      await retirePlayerLoginCodesTx(tx, account.id);
    }
    const updated = await tx.user.update({
      where: { id: account.id },
      data: { emailLoginCodeEnabled: enabled },
      select: { emailLoginCodeEnabled: true },
    });
    return updated.emailLoginCodeEnabled;
  });
}
