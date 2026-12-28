/**
 * The groom's "not paid" message (Equoria-ypb7d.3): its type and what it says. Written in the
 * caller's transaction, when a groom is first marked unpaid (enterFeeGraceTx) and when a player
 * hires back a groom they still owe (Equoria-w3w36).
 */

import { createNotificationTx } from '../../../utils/notificationService.mjs';

/** The player is told their groom cannot work until this week's fee is paid. */
export const groomFeeUnpaidNotificationType = 'groomFeeUnpaid';

/**
 * @param {Object} tx - Prisma transaction client
 * @param {{groomId: number, userId: string, payWeekStart: Date, fee: number}} params
 * @returns {Promise<{notificationId: number, notificationPayload: Object}>}
 */
export async function createGroomUnpaidNoticeTx(tx, { groomId, userId, payWeekStart, fee }) {
  const groom = await tx.groom.findUnique({
    where: { id: groomId },
    select: { name: true },
  });

  const notificationPayload = {
    groomId,
    groomName: groom?.name ?? null,
    weeklyFee: fee,
    payWeekStart: payWeekStart.toISOString(),
    // The consequence, stated in the payload rather than left to prose: the groom
    // is still on staff, cannot work, and leaves if the next pay week arrives
    // with this week still unpaid.
    canWork: false,
    graceWeeks: 1,
  };

  const notification = await createNotificationTx(
    tx,
    userId,
    groomFeeUnpaidNotificationType,
    notificationPayload,
  );

  return { notificationId: notification.id, notificationPayload };
}
