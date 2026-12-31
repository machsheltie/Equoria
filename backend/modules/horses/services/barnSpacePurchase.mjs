/**
 * The Premium Shop's barn space (Equoria-li9s4.8): one more barn space, kept forever, for 3
 * Premium Tokens every time (Q-DESK-616, Q-DESK-1055).
 *
 * A purchase is one transaction: the tokens and the space. The wallet takes the player's User row
 * lock first, the same one a staff grant and every barn change take, so all of them take turns. A
 * refusal throws, so the tokens go back. Two presses with two keys are two spaces.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import AppError from '../../../errors/AppError.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import {
  assertShownPrice,
  PremiumTokenRefusedError,
  spendPremiumTokensTx,
} from '../../economy/index.mjs';

/** What one more barn space costs in Premium Tokens (Q-DESK-1055 A). */
export const barnSpacePriceInTokens = 3;

/** A refused purchase: nothing was charged or changed. The message is for the player. */
export class BarnSpaceRefusedError extends AppError {
  constructor() {
    super('You cannot have any more barn spaces.', 400);
    this.name = 'BarnSpaceRefusedError';
    this.code = 'barnSpaceLimit';
  }
}

/**
 * What the shop shows: the price, the spaces the player has, and how many of them have a barn.
 *
 * @param {string} userId
 * @returns {Promise<{ price: number, spaces: number, used: number }>}
 * @throws {PremiumTokenRefusedError} playerNotFound, as a purchase answers
 */
export async function getBarnSpaceOffer(userId) {
  const player = await prisma.user.findUnique({
    where: { id: userId },
    select: { customBarnSlots: true, _count: { select: { customBarns: true } } },
  });
  if (!player) {
    throw new PremiumTokenRefusedError('playerNotFound');
  }
  const { customBarnSlots, _count } = player;
  return { price: barnSpacePriceInTokens, spaces: customBarnSlots, used: _count.customBarns };
}

/**
 * Buy one barn space. The same `requestKey` again is the same press: it is charged once, and
 * answered with the spaces and tokens the player has now.
 *
 * @param {{ userId: string, price: number, requestKey: string }} purchase
 *   `price` is what the button showed; it is compared, never charged
 * @returns {Promise<{ spaces: number, balance: number }>}
 * @throws {BarnSpaceRefusedError}
 * @throws the wallet's PremiumTokenRefusedError and the shown price's PriceChangedError
 */
export async function buyBarnSpace({ userId, price, requestKey }) {
  return runRetryableTransaction(prisma, async tx => {
    const { balance, replayed } = await spendPremiumTokensTx(tx, {
      userId,
      price: barnSpacePriceInTokens,
      source: 'barnSpace',
      // The prefix keeps a key sent by a player away from the keys other features make.
      operationKey: `barnSpace:${requestKey}`,
    });
    // Read after the wallet's lock: a grant or purchase this one waited for is counted.
    const player = { where: { id: userId }, select: { customBarnSlots: true } };
    const { customBarnSlots: spaces } = await tx.user.findUniqueOrThrow(player);
    if (replayed) {
      return { spaces, balance };
    }
    assertShownPrice(price, barnSpacePriceInTokens);
    if (spaces >= maxPostgresInt) {
      throw new BarnSpaceRefusedError();
    }
    const updated = await tx.user.update({
      ...player,
      data: { customBarnSlots: { increment: 1 } },
    });
    return { spaces: updated.customBarnSlots, balance };
  });
}
