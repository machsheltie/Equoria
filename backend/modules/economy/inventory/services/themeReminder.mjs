/**
 * The Head Admin's reminder that next month has no published theme (Equoria-4m2ca.2; owner
 * ruling Q-DESK-588 A; Head Admin only, 2026-10-23).
 *
 * The hourly seasonal job calls this. It sends on the 20th, 21st or 22nd Eastern, so a
 * missed run is made up, and once for a month: it looks for the earlier notice first, and
 * the job's lock keeps two runs apart. It stops after the 22nd because old notices are
 * trimmed away, and a check that ran on could then send the same one again.
 */
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../../utils/notificationService.mjs';
import { gameDateParts } from '../../../../utils/gameTime.mjs';

const noticeType = 'themeReminder';
const firstDay = 20;
const lastDay = 22;

/** @returns {Promise<{sent: number}>} how many Head Admins were told by this call. */
export async function remindOfUnpublishedTheme({ now = new Date() } = {}) {
  const { year, month, day } = gameDateParts(now);
  if (day < firstDay || day > lastDay) {
    return { sent: 0 };
  }
  // `month` counts from 1 and Date.UTC from 0, so this is next month, January included.
  const monthKey = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
  const theme = await prisma.seasonalTheme.findUnique({
    where: { monthKey },
    select: { status: true },
  });
  if (theme?.status === 'published') {
    return { sent: 0 };
  }

  const headAdmins = await prisma.user.findMany({ where: { role: 'owner' }, select: { id: true } });
  let sent = 0;
  for (const { id } of headAdmins) {
    const created = await prisma.$transaction(async tx => {
      const earlier = await tx.notification.findFirst({
        where: { userId: id, type: noticeType, payload: { path: ['monthKey'], equals: monthKey } },
        select: { id: true },
      });
      if (earlier) {
        return false;
      }
      await createNotificationTx(tx, id, noticeType, { monthKey });
      return true;
    });
    if (created) {
      finalizeNotificationAfterCommit(id, noticeType, { monthKey });
      sent += 1;
    }
  }
  return { sent };
}
