/**
 * The Premium Token wallet (Equoria-li9s4.1), and the only writer of its ledger.
 *
 * A player's balance is `balanceAfter` of their newest ledger row; there is no second number, so
 * tokens cannot move without a row. Every writer runs in the caller's transaction and locks the
 * player's User row first, before any system account, horse, show or membership row. A caller that
 * needs one of those rows locks the player before it; for several players, in ascending id.
 *
 * When a writer answers `replayed: true` the action was already done: the caller must skip its own
 * effect (the item, the notice, the staff log).
 */

import { isDeepStrictEqual } from 'node:util';
import AppError from '../../../errors/AppError.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { isStaffRole } from '../../staff/index.mjs';

const longestOperationKey = 200;

const refusals = Object.freeze({
  notEnoughTokens: [400, 'There are not enough Premium Tokens for that.'],
  walletFull: [400, 'That is more Premium Tokens than one player can hold.'],
  recipientNotAPlayer: [403, 'Only ordinary player accounts can receive Premium Tokens.'],
  playerNotFound: [404, 'That player could not be found.'],
  grantNotFound: [404, 'That gift of Premium Tokens could not be found for this player.'],
  alreadyTakenBack: [409, 'Those Premium Tokens were already taken back.'],
  operationKeyReused: [409, 'That request was already used for something else.'],
});

/** A refused token change. `code` is a key of `refusals`; the message is for a person. */
export class PremiumTokenRefusedError extends AppError {
  constructor(code) {
    const [statusCode, message] = refusals[code];
    super(message, statusCode);
    this.name = 'PremiumTokenRefusedError';
    this.code = code;
  }
}

function requireThat(ok, problem) {
  if (!ok) {
    throw new Error(`Premium Tokens: ${problem}`);
  }
}

const isText = value => typeof value === 'string' && value.trim() !== '';
const isPositiveInt = value => Number.isInteger(value) && value >= 1 && value <= maxPostgresInt;
const asJson = value => JSON.parse(JSON.stringify(value));

// Prisma drops an undefined filter, so a missing id would read another player's row.
const requirePlayerId = userId => requireThat(isText(userId), 'userId is required');

function requireOperationKey(operationKey) {
  requireThat(
    isText(operationKey) && operationKey.length <= longestOperationKey,
    `operationKey must be 1 to ${longestOperationKey} characters`,
  );
}

function requireWriterCall(tx, { userId, source, operationKey, details }) {
  // Only the root client has `$transaction`; it would commit each statement by itself.
  requireThat(
    typeof tx?.premiumTokenEntry?.create === 'function' && tx.$transaction === undefined,
    'an interactive transaction client is required',
  );
  requirePlayerId(userId);
  requireThat(isText(source), 'source is required');
  requireOperationKey(operationKey);
  requireThat(
    details !== null && typeof details === 'object' && !Array.isArray(details),
    'details must be an object',
  );
}

const findNewestEntry = (client, userId) =>
  client.premiumTokenEntry.findFirst({ where: { userId }, orderBy: { entryNumber: 'desc' } });

/**
 * A plain read with no lock: 0 for a player with no rows.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {string} userId
 * @returns {Promise<number>}
 */
export async function readPremiumTokenBalance(client, userId) {
  requirePlayerId(userId);
  return (await findNewestEntry(client, userId))?.balanceAfter ?? 0;
}

/**
 * The wallet's lock: the player's User row, held to the end of the caller's transaction. A writer
 * takes it itself. A caller takes it first when it decides something from the ledger before it
 * writes: after the wait it sees what the one before it saved.
 * @param {object} tx - the caller's open transaction
 * @param {string} userId
 * @returns {Promise<{ id: string, role: string }|undefined>} undefined when there is no player
 */
export async function lockPremiumTokenWalletTx(tx, userId) {
  requirePlayerId(userId);
  const [player] = await tx.$queryRaw`
    SELECT "id", "role" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  return player;
}

/**
 * The player's row for one action, or null. A plain read with no lock: hold the wallet's lock
 * when the answer decides something.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {{ userId: string, operationKey: string }} action
 * @returns {Promise<object|null>}
 */
export async function findPremiumTokenEntry(client, { userId, operationKey }) {
  requirePlayerId(userId);
  requireOperationKey(operationKey);
  return client.premiumTokenEntry.findFirst({ where: { userId, operationKey } });
}

/**
 * The one path every change takes. The lock comes before the key lookup and the balance read, so
 * a request that waited sees what the one before it saved.
 * @param {object} tx
 * @param {{ type: string, userId: string, source: string, operationKey: string, details: object }} request
 * @param {(earlier: object) => boolean} isRepeatOf - whether a row with this key is this request
 * @param {(now: { role: string, balance: number }) => object|Promise<object>} decide - throws a
 *   refusal, or answers the row's `change` (and `takesBackEntryId`)
 */
async function writeEntryTx(tx, request, isRepeatOf, decide) {
  const { type, userId, source, operationKey } = request;
  const details = asJson(request.details);

  const player = await lockPremiumTokenWalletTx(tx, userId);
  if (!player) {
    throw new PremiumTokenRefusedError('playerNotFound');
  }

  const earlier = await findPremiumTokenEntry(tx, { userId, operationKey });
  const newest = await findNewestEntry(tx, userId);
  const balance = newest?.balanceAfter ?? 0;
  if (earlier) {
    const isRepeat =
      earlier.type === type &&
      earlier.source === source &&
      isDeepStrictEqual(asJson(earlier.details), details) &&
      isRepeatOf(earlier);
    if (!isRepeat) {
      throw new PremiumTokenRefusedError('operationKeyReused');
    }
    return { entry: earlier, balance, replayed: true };
  }

  const decided = await decide({ role: player.role, balance });
  const entry = await tx.premiumTokenEntry.create({
    data: {
      userId,
      entryNumber: (newest?.entryNumber ?? 0) + 1,
      type,
      source,
      balanceAfter: balance + decided.change,
      operationKey,
      details,
      ...decided,
    },
  });
  return { entry, balance: entry.balanceAfter, replayed: false };
}

/**
 * Give a player tokens. Staff accounts are refused (owner ruling Q-DESK-622).
 * @param {object} tx - REQUIRED interactive transaction client; the root client is refused
 * @param {object} grant
 * @param {string} grant.userId
 * @param {number} grant.amount - whole number from 1
 * @param {string} grant.source - the feature that gives, e.g. 'ownerGrant'
 * @param {string} grant.operationKey - names this one action for this player
 * @param {object} [grant.details]
 * @returns {Promise<{ entry: object, balance: number, replayed: boolean }>}
 * @throws {PremiumTokenRefusedError} playerNotFound, operationKeyReused, recipientNotAPlayer, walletFull
 */
export async function grantPremiumTokensTx(
  tx,
  { userId, amount, source, operationKey, details = {} } = {},
) {
  const request = { type: 'grant', userId, source, operationKey, details };
  requireWriterCall(tx, request);
  requireThat(isPositiveInt(amount), `amount must be a whole number from 1 to ${maxPostgresInt}`);

  return writeEntryTx(
    tx,
    request,
    earlier => earlier.change === amount,
    ({ role, balance }) => {
      if (isStaffRole(role)) {
        throw new PremiumTokenRefusedError('recipientNotAPlayer');
      }
      if (amount > maxPostgresInt - balance) {
        throw new PremiumTokenRefusedError('walletFull');
      }
      return { change: amount };
    },
  );
}

/**
 * Take the price of something from a player's tokens. A repeat with another price is still the
 * same purchase, so a retry after a price change answers with the first one.
 * @param {object} tx - REQUIRED interactive transaction client; the root client is refused
 * @param {object} spend
 * @param {string} spend.userId
 * @param {number} spend.price - whole number from 1
 * @param {string} spend.source
 * @param {string} spend.operationKey
 * @param {object} [spend.details] - what is bought, never its price
 * @returns {Promise<{ entry: object, balance: number, replayed: boolean }>}
 * @throws {PremiumTokenRefusedError} playerNotFound, operationKeyReused, notEnoughTokens
 */
export async function spendPremiumTokensTx(
  tx,
  { userId, price, source, operationKey, details = {} } = {},
) {
  const request = { type: 'spend', userId, source, operationKey, details };
  requireWriterCall(tx, request);
  requireThat(isPositiveInt(price), `price must be a whole number from 1 to ${maxPostgresInt}`);

  return writeEntryTx(
    tx,
    request,
    () => true,
    ({ balance }) => {
      if (balance < price) {
        throw new PremiumTokenRefusedError('notEnoughTokens');
      }
      return { change: -price };
    },
  );
}

/**
 * Take one grant back, once. It takes what the player has at that moment, up to the grant, and
 * writes the rest off for good (owner rulings Q-DESK-618 and 619), so it closes the grant even
 * when it takes 0.
 * @param {object} tx - REQUIRED interactive transaction client; the root client is refused
 * @param {object} takeBack
 * @param {string} takeBack.userId
 * @param {number} takeBack.grantEntryId - the grant's ledger row
 * @param {string} takeBack.source
 * @param {string} takeBack.operationKey
 * @param {object} [takeBack.details]
 * @returns {Promise<{ entry: object, balance: number, replayed: boolean, writtenOff: number }>}
 * @throws {PremiumTokenRefusedError} playerNotFound, operationKeyReused, grantNotFound, alreadyTakenBack
 */
export async function takeBackPremiumTokensTx(
  tx,
  { userId, grantEntryId, source, operationKey, details = {} } = {},
) {
  const request = { type: 'takeBack', userId, source, operationKey, details };
  requireWriterCall(tx, request);
  requireThat(isPositiveInt(grantEntryId), 'grantEntryId must be a ledger row id');

  const result = await writeEntryTx(
    tx,
    request,
    earlier => earlier.takesBackEntryId === grantEntryId,
    async ({ balance }) => {
      const grant = await tx.premiumTokenEntry.findFirst({
        where: { id: grantEntryId, userId, type: 'grant' },
        select: { change: true, takenBackBy: { select: { id: true } } },
      });
      if (!grant) {
        throw new PremiumTokenRefusedError('grantNotFound');
      }
      if (grant.takenBackBy) {
        throw new PremiumTokenRefusedError('alreadyTakenBack');
      }
      // Not -taken: that is -0 when there is nothing to take.
      return { change: 0 - Math.min(grant.change, balance), takesBackEntryId: grantEntryId };
    },
  );
  const { change: given } = await tx.premiumTokenEntry.findUniqueOrThrow({
    where: { id: grantEntryId },
    select: { change: true },
  });
  return { ...result, writtenOff: given + result.entry.change };
}
