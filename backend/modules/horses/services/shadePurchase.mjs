/**
 * Buying a horse another shade of its own color (Equoria-li9s4.5), for 4 Premium Tokens every
 * time, also back to the shade it was born with (Q-DESK-1216). The picture comes with the shade
 * (Q-DESK-1212), and foals take after the bought shade (Q-DESK-1213).
 *
 * Everything is one transaction: the tokens, the name, the picture, the birth shade that is kept
 * the first time, the horse's hidden pigment part, and the end of the stud requests that wait on
 * him (Q-DESK-1282). Lock order: the accounts of the player and of everyone whose request waits,
 * in ascending id, then the horse, then the requests. A refusal throws, so the tokens go back.
 *
 * Foals inherit from the hidden record, not from the name a horse shows, so the pigment part is
 * drawn again when it does not fit the bought shade. Nothing else in the record, no gene and no
 * marking is written, and none of it is answered or logged.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import AppError from '../../../errors/AppError.mjs';
import logger from '../../../utils/logger.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import { assertShownPrice, spendPremiumTokensTx } from '../../economy/index.mjs';
import {
  buildNamedPigmentBlock,
  legacyPigmentEvidence,
  realizedPigmentScoresOf,
} from './appearancePigmentRecord.mjs';
import { cryptoRandom } from './appearanceTendencyModel.mjs';
import { readAppearanceTendencyRecord } from './appearanceTendencyRecord.mjs';
import { isShadeName, shadesOnOffer } from './shadeOffer.mjs';
import { declinePendingRequestsForSire } from './studRequestCleanup.mjs';

/** What a new shade costs in Premium Tokens (Q-DESK-1216 B). */
export const shadePriceInTokens = 4;

/** A refused purchase: nothing was charged or changed. The message is for the player. */
export class ShadePurchaseRefusedError extends AppError {
  constructor(code, statusCode, message) {
    super(message, statusCode);
    this.name = 'ShadePurchaseRefusedError';
    this.code = code;
  }
}

const notAvailable = () =>
  new ShadePurchaseRefusedError(
    'shadeNotAvailable',
    400,
    'That shade is not available for this horse.',
  );
const horseGone = () =>
  new ShadePurchaseRefusedError(
    'horseGone',
    409,
    'That horse is no longer yours. Please reload your stable.',
  );
const horseForSale = name =>
  new ShadePurchaseRefusedError('horseForSale', 409, `Take ${name} off the sale list first.`);

const shownHorse = ({ id, name, phenotype, imageUrl }) => ({
  id,
  name,
  colorName: phenotype?.colorName ?? null,
  imageUrl,
});

/** True when the hidden pigment part is one that a coat of this name can have. */
function pigmentFits(pigment, bounds) {
  const scores = realizedPigmentScoresOf(pigment);
  return (
    scores !== null &&
    Object.entries(bounds).every(
      ([axis, [low, high]]) => scores[axis] >= low && scores[axis] <= high,
    )
  );
}

/**
 * The hidden record with a pigment part that fits the bought coat, or null when there is nothing
 * to write: it fits already, the name states nothing about it (a grey), or this code cannot read
 * it. Such a record is left as stored. Until the genetics switch its scripts fill it from the
 * shade shown; after it no horse should have one, so the horse's number is logged.
 */
function correctedRecord({ id, appearanceTendencies: record, breed }, phenotype, rng) {
  const { bounds } = legacyPigmentEvidence({ phenotype });
  if (Object.keys(bounds).length === 0) {
    return null;
  }
  const { state } = readAppearanceTendencyRecord(record);
  if (state !== 'current' || realizedPigmentScoresOf(record.pigment) === null) {
    logger.warn(`[shadePurchase] No usable hidden pigment part to correct on horse ${id}`);
    return null;
  }
  if (pigmentFits(record.pigment, bounds)) {
    return null;
  }
  const profile = breed?.breedGeneticProfile;
  const pigment = buildNamedPigmentBlock({
    phenotype,
    rabicanoPrevalence: profile?.booleanModifiersPrevalence?.rabicano,
    pigmentPriorScores: profile?.pigmentPriorScores,
    rng,
  });
  // The builder answers with a free draw, or an empty part, when it cannot reach the bounds.
  if (!pigmentFits(pigment, bounds)) {
    logger.error(`[shadePurchase] No pigment part fits the bought shade of horse ${id}`);
    throw notAvailable();
  }
  return { ...record, pigment };
}

/**
 * Holds the accounts of the buyer and of the players whose stud requests wait on the horse, who
 * will be told, all in ascending id. Never the buyer first: two stallion owners with requests at
 * each other would each hold their own account and wait for the other's.
 * @returns {Promise<Set<string>>} the ids held
 */
async function lockAccountsTx(tx, { userId, horseId }) {
  const asking = await tx.breedingRecord.findMany({
    where: { sireId: horseId, status: 'PENDING', mareOwnerId: { not: null } },
    select: { mareOwnerId: true },
  });
  const accounts = new Set([userId, ...asking.map(({ mareOwnerId }) => mareOwnerId)].sort());
  for (const id of accounts) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE`;
  }
  return accounts;
}

/**
 * Buy `colorName` for the player's horse. The same `requestKey` again is the same press: it is
 * charged once, and answered with the horse as it is now.
 *
 * @param {{ userId: string, horseId: number, colorName: string, price: number,
 *   requestKey: string }} purchase `price` is what the button showed; it is compared, never charged
 * @param {{ rng?: () => number }} [options] tests pass a random source that fails
 * @returns {Promise<{ horse: { id: number, name: string, colorName: string, imageUrl: string },
 *   balance: number }>}
 * @throws {ShadePurchaseRefusedError} shadeNotAvailable, horseGone, horseForSale
 * @throws the wallet's PremiumTokenRefusedError and the shown price's PriceChangedError
 * @throws {StudRequestOwnersChangedError} a new player asked for him meanwhile; the same press works
 */
export async function buyShade(
  { userId, horseId, colorName, price, requestKey },
  { rng = cryptoRandom } = {},
) {
  // Before the wallet, which would try to store any text it is given.
  if (!isShadeName(colorName)) {
    throw notAvailable();
  }
  // Told once the purchase is committed; never part of the answer, as they name other players' mares.
  let notifications = [];
  const purchase = async tx => {
    const lockedOwnerIds = await lockAccountsTx(tx, { userId, horseId });
    // `details` is compared when the press is repeated: only what the request itself says.
    const { balance, replayed } = await spendPremiumTokensTx(tx, {
      userId,
      price: shadePriceInTokens,
      source: 'horseShade',
      // The prefix keeps a key sent by a player away from the keys other features make.
      operationKey: `horseShade:${requestKey}`,
      details: { horseId, colorName },
    });
    if (!replayed) {
      assertShownPrice(price, shadePriceInTokens);
    }

    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
    const horse = await tx.horse.findFirst({
      where: { id: horseId, userId },
      select: {
        id: true,
        name: true,
        forSale: true,
        imageUrl: true,
        phenotype: true,
        appearanceTendencies: true,
        breed: { select: { name: true, breedGeneticProfile: true } },
      },
    });
    if (!horse) {
      throw horseGone();
    }
    if (replayed) {
      return { horse: shownHorse(horse), balance };
    }
    if (horse.forSale) {
      throw horseForSale(horse.name);
    }
    const bought = shadesOnOffer(horse).find(shade => shade.colorName === colorName);
    if (!bought) {
      throw notAvailable();
    }

    const phenotype = { ...horse.phenotype, colorName: bought.colorName, shade: 'standard' };
    const corrected = correctedRecord(horse, phenotype, rng);
    // Only the first purchase keeps a birth shade; the row is never changed after that.
    await tx.horseBirthShade.createMany({
      data: {
        horseId,
        colorName: horse.phenotype.colorName,
        shade: horse.phenotype.shade ?? null,
      },
      skipDuplicates: true,
    });
    const updated = await tx.horse.update({
      where: { id: horseId },
      data: {
        phenotype,
        imageUrl: bought.imageUrl,
        // Undefined writes nothing.
        appearanceTendencies: corrected ?? undefined,
      },
      select: { id: true, name: true, phenotype: true, imageUrl: true },
    });
    notifications = await declinePendingRequestsForSire(tx, {
      sireId: horseId,
      reason: 'colorChanged',
      lockedOwnerIds,
    });
    return { horse: shownHorse(updated), balance };
  };
  // Longer than the usual 5 s: one account, request and notification for every waiting mare.
  const answer = await runRetryableTransaction(prisma, purchase, { txOptions: { timeout: 30000 } });
  for (const { userId: told, type, payload } of notifications) {
    finalizeNotificationAfterCommit(told, type, payload);
  }
  return answer;
}
