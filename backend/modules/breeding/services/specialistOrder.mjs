/**
 * Ordering a Breeding Specialist's report on a mare and a stallion (Equoria-omqzc.5; owner rulings
 * Q-DESK-631 to 637). The specialist does nothing: the report is made and saved at the click, and
 * they keep the whole price. It breeds nothing.
 *
 * One transaction. Lock order: both players' User rows in the transfer's own order, the
 * specialist's row, both horses with the lower id first, then the inserts. The specialist's job and
 * Premium are a plain read (`holdsJob`): undoing an outage repair takes horses before those rows,
 * so locking them here could deadlock. Every refusal throws, so nothing of a refused order stays.
 *
 * One press is one report and one charge. The client's own row is held before the press is looked
 * up, also when the report is free, so a second press waits and finds what the first one saved.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { listedStudStatuses } from '../../../constants/schema.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { blockKindBetween } from '../../community/index.mjs';
import {
  assertShownPrice,
  holdsJob,
  InsufficientFundsError,
  purchaseMarkOf,
  transferUserMoneyOrThrow,
} from '../../economy/index.mjs';
import { holdBreedingPairTx, pairingReportRefusal } from '../../horses/index.mjs';
import { isStaffRole } from '../../staff/index.mjs';
import { buildPairingReport } from './pairingReport.mjs';
import { reportColumns, shownReport } from './specialistReports.mjs';
import { BookingRefusal, mareNotFound, stallionUnavailable } from './studBookingShared.mjs';

/** On both players' coin rows. The specialist's row says nothing more (Q-DESK-633 B). */
const ledgerWords = 'Breeding Specialist report';

const refusal = (status, code, message) =>
  new BookingRefusal(status, { success: false, message, data: { code } });

/** Closed, no longer the specialist, or gone: one answer, so it says nothing about their Premium. */
const notTakingOrders = () =>
  refusal(409, 'notTakingOrders', "This Breeding Specialist isn't taking orders now.");

/**
 * The report this press has already brought, or null. The price is no part of the press: a repeat
 * after a price change still brings the report that was paid for.
 */
async function earlierReportTx(tx, { clientId, requestKey, requestFingerprint }) {
  const earlier = await tx.specialistReport.findFirst({
    where: { clientId, requestKey },
    select: { ...reportColumns, requestFingerprint: true, mare: { select: { userId: true } } },
  });
  if (!earlier) {
    return null;
  }
  if (earlier.requestFingerprint !== requestFingerprint) {
    throw refusal(409, 'requestKeyUsed', 'Reload the page and try again.');
  }
  if (earlier.mare.userId !== clientId) {
    throw new BookingRefusal(404, mareNotFound);
  }
  return earlier;
}

/** A block either way refuses, in words that do not say whose it is. Blocks do not touch staff. */
async function refuseBlockedTx(tx, client, breeder) {
  if (isStaffRole(client.role) || isStaffRole(breeder.role)) {
    return;
  }
  const kinds = [
    await blockKindBetween(tx, breeder.id, client.id),
    await blockKindBetween(tx, client.id, breeder.id),
  ];
  if (kinds.includes('block')) {
    throw refusal(403, 'notTakingYourRequests', "This player isn't taking your requests.");
  }
}

/** Hold both horses and check them as they are now. Answers the time the report is dated by. */
async function holdPairTx(tx, { clientId, mareId, stallionId }) {
  const now = await holdBreedingPairTx(tx, { sireId: stallionId, damId: mareId });
  const held = await tx.horse.findMany({
    where: { id: { in: [mareId, stallionId] } },
    select: {
      id: true,
      name: true,
      sex: true,
      age: true,
      dateOfBirth: true,
      breedId: true,
      userId: true,
      studStatus: true,
    },
  });
  const mare = held.find(({ id }) => id === mareId);
  if (mare?.userId !== clientId) {
    throw new BookingRefusal(404, mareNotFound);
  }
  const stallion = held.find(({ id }) => id === stallionId);
  const offered =
    stallion?.userId === clientId ||
    (Boolean(stallion?.userId) && listedStudStatuses.includes(stallion.studStatus));
  if (!offered) {
    throw new BookingRefusal(404, stallionUnavailable);
  }
  const refused = pairingReportRefusal(mare, stallion, now);
  if (refused) {
    throw new BookingRefusal(refused.status, { success: false, message: refused.message });
  }
  return now;
}

async function payTx(tx, { clientId, breederId, price, requestKey }) {
  try {
    await transferUserMoneyOrThrow(tx, {
      fromUserId: clientId,
      toUserId: breederId,
      amount: price,
      debitCategory: 'specialistReportPaid',
      creditCategory: 'specialistReportReceived',
      debitDescription: ledgerWords,
      creditDescription: ledgerWords,
      metadata: { requestKey },
      payeeMetadata: {},
    });
  } catch (error) {
    throw error instanceof InsufficientFundsError
      ? refusal(400, 'insufficientFunds', 'Not enough EQ for that.')
      : error;
  }
}

async function orderReportTx(
  tx,
  { clientId, specialistId, mareId, stallionId, price, requestKey },
) {
  // Whose row to lock. All else about the specialist is read again once it is held.
  const listed = await tx.breedingSpecialist.findUnique({
    where: { id: specialistId },
    select: { userId: true },
  });
  const breederId = listed?.userId ?? null;
  // "C" orders ids as transferUserMoneyOrThrow compares them.
  await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" IN (${clientId}, ${breederId})
    ORDER BY "id" COLLATE "C" FOR NO KEY UPDATE`;

  const requestFingerprint = purchaseMarkOf(
    requestKey,
    'specialistReport',
    specialistId,
    mareId,
    stallionId,
  );
  const earlier = await earlierReportTx(tx, { clientId, requestKey, requestFingerprint });
  if (earlier) {
    return shownReport(tx, earlier);
  }

  const ownOrder = breederId === clientId;
  const [desk] = await tx.$queryRaw`
    SELECT "price", "isOpen" FROM "breeding_specialists" WHERE "id" = ${specialistId} FOR SHARE`;
  if (
    !listed ||
    !desk ||
    !(desk.isOpen || ownOrder) ||
    !(await holdsJob(tx, breederId, 'breeder', new Date()))
  ) {
    throw notTakingOrders();
  }
  const players = await tx.user.findMany({
    where: { id: { in: [clientId, breederId] } },
    select: { id: true, username: true, role: true },
  });
  const breeder = players.find(({ id }) => id === breederId);
  if (!ownOrder) {
    await refuseBlockedTx(
      tx,
      players.find(({ id }) => id === clientId),
      breeder,
    );
    assertShownPrice(price, desk.price);
  }

  const now = await holdPairTx(tx, { clientId, mareId, stallionId });
  if (!ownOrder && desk.price > 0) {
    await payTx(tx, { clientId, breederId, price: desk.price, requestKey });
  }
  const snapshot = await buildPairingReport(tx, {
    mareId,
    stallionId,
    specialistName: breeder.username,
    now,
  });
  const saved = await tx.specialistReport.create({
    data: {
      specialistId,
      clientId,
      mareId,
      stallionId,
      snapshot,
      requestKey,
      requestFingerprint,
      createdAt: now,
    },
    select: reportColumns,
  });
  return shownReport(tx, saved);
}

/**
 * Order a report and pay for it, whole or not at all.
 *
 * @param {object} order
 * @param {string} order.clientId - the signed-in player
 * @param {number} order.specialistId
 * @param {number} order.mareId
 * @param {number} order.stallionId
 * @param {unknown} order.price - what the button showed, straight from the request
 * @param {string} order.requestKey - names this press; the caller has asked requestKeyRefusal
 * @returns {Promise<object>} the report, as the mare's owner reads it
 * @throws {BookingRefusal|import('../../economy/index.mjs').PriceChangedError} nothing has changed
 */
export async function orderReport(order) {
  return withRetryableTxMapping(
    prisma.$transaction(tx => orderReportTx(tx, order), { timeout: 30000 }),
  );
}
