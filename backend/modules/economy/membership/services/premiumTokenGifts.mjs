/**
 * The Owner gives a player Premium Tokens and takes them back (Equoria-li9s4.2; owner rulings
 * Q-DESK-468, 618, 619, 622). Only the wallet writes the tokens; this adds the staff record and
 * the player's notice, saved together with them.
 *
 * Lock order: the player's User row (taken by the wallet), the token rows, the notice, the record.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import AppError from '../../../../errors/AppError.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { isStaffRole, recordStaffActionTx } from '../../../staff/index.mjs';
import {
  grantPremiumTokensTx,
  PremiumTokenRefusedError,
  takeBackPremiumTokensTx,
} from '../../services/premiumTokenLedgerService.mjs';

const giftSource = 'gift';
const busy = { message: 'Premium Tokens are busy right now.' };

/** Another gift was saved after the page that sent this one was read. */
export class GiftsChangedError extends AppError {
  constructor() {
    super('This changed a moment ago. Look again.', 409);
    this.name = 'GiftsChangedError';
    this.code = 'changedMeanwhile';
  }
}

async function recordTokensTx(tx, { actor, userId, after }) {
  const { username } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { username: true },
  });
  await recordStaffActionTx(tx, {
    actorId: actor.id,
    actorRole: actor.role,
    capability: 'premium.tokens',
    targetType: 'player',
    targetId: userId,
    after: { ...after, username },
  });
}

/**
 * Give tokens once for each request id. A second tab has an id of its own, so the page also names
 * the last gift it shows: a gift saved since then refuses this one.
 * @param {object} gift
 * @param {{ id: string, role: string }} gift.actor - the Owner
 * @param {string} gift.userId
 * @param {number} gift.tokens
 * @param {string} gift.requestId
 * @param {number|null} gift.lastGiftId - the newest gift the page shows
 * @returns {Promise<{ entryId: number, tokens: number }>}
 * @throws {PremiumTokenRefusedError|GiftsChangedError}
 */
export async function givePremiumTokens({ actor, userId, tokens, requestId, lastGiftId }) {
  const notice = { type: 'premiumTokens', payload: { tokens, from: giftSource } };
  const { entry, replayed } = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const given = await grantPremiumTokensTx(tx, {
        userId,
        amount: tokens,
        source: giftSource,
        operationKey: `gift:${requestId}`,
      });
      if (given.replayed) {
        return given;
      }
      const giftBefore = await tx.premiumTokenEntry.findFirst({
        where: {
          userId,
          type: 'grant',
          source: giftSource,
          entryNumber: { lt: given.entry.entryNumber },
        },
        orderBy: { entryNumber: 'desc' },
        select: { id: true },
      });
      if ((giftBefore?.id ?? null) !== lastGiftId) {
        throw new GiftsChangedError();
      }
      await createNotificationTx(tx, userId, notice.type, notice.payload);
      await recordTokensTx(tx, { actor, userId, after: { action: 'gave', tokens } });
      return given;
    }),
    busy,
  );
  if (!replayed) {
    finalizeNotificationAfterCommit(userId, notice.type, notice.payload);
  }
  return { entryId: entry.id, tokens: entry.change };
}

/**
 * Take one grant back, once: what the player still has of it, and the rest is written off. The
 * request id is made here from the grant, so a repeat answers with what the first one did. The
 * player gets no notice.
 * @param {{ actor: { id: string, role: string }, userId: string, entryId: number }} request
 * @returns {Promise<{ taken: number, writtenOff: number }>}
 * @throws {PremiumTokenRefusedError}
 */
export async function takeBackPremiumTokens({ actor, userId, entryId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const { entry, writtenOff, replayed } = await takeBackPremiumTokensTx(tx, {
        userId,
        grantEntryId: entryId,
        source: 'takeBack',
        operationKey: `takeBack:${entryId}`,
      });
      const taken = 0 - entry.change;
      if (!replayed) {
        const after = { action: 'tookBack', tokens: taken, writtenOff };
        await recordTokensTx(tx, { actor, userId, after });
      }
      return { taken, writtenOff };
    }),
    busy,
  );
}

/**
 * What the Owner sees of one player: the balance, and every grant with what became of it, newest
 * first. All of it comes from one read, so the balance always matches the list.
 * @param {string} userId
 * @returns {Promise<{ username: string, isPlayer: boolean, balance: number, gifts: object[] }>}
 * @throws {PremiumTokenRefusedError} playerNotFound
 */
export async function readPlayerTokens(userId) {
  const player = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      username: true,
      role: true,
      premiumTokenEntries: { orderBy: { entryNumber: 'desc' } },
    },
  });
  if (!player) {
    throw new PremiumTokenRefusedError('playerNotFound');
  }
  const { username, role, premiumTokenEntries: entries } = player;
  const takenBackBy = new Map(
    entries.filter(row => row.type === 'takeBack').map(row => [row.takesBackEntryId, row]),
  );
  const outcomeOf = ({ id, change }) => {
    const row = takenBackBy.get(id);
    return row ? { taken: 0 - row.change, writtenOff: change + row.change } : null;
  };
  return {
    username,
    isPlayer: !isStaffRole(role),
    balance: entries[0]?.balanceAfter ?? 0,
    gifts: entries
      .filter(row => row.type === 'grant')
      .map(row => ({
        id: row.id,
        tokens: row.change,
        from: row.source,
        givenAt: row.createdAt,
        takenBack: outcomeOf(row),
      })),
  };
}
