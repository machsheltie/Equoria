/**
 * Trait reveal news (owner ruling Q-DESK-863 A, 2026-12-17; Equoria-m4rej).
 *
 * When the nightly reveal uncovers a foal's trait, the owner gets one game
 * notification (it shows in Messages and in "while you were gone"): "Misty's
 * Brave has come to light". When the 21 days end she gets one more line. Only a
 * trait that has just been revealed is ever named; a hidden trait never is, and
 * the window-end line names no trait at all.
 *
 * The rows are written inside the reveal's own transaction (createNotificationTx),
 * so the news and the reveal commit or roll back together. The caller sends the
 * real-time nudge and prunes after the commit (finalizeRevealNews).
 */

import { logTraitAssignment } from './traitHistoryService.mjs';
import { playerTraitLabel } from '../rules/epigeneticTraits.mjs';
import { traitRevealSettings } from '../config/traitRevealSettings.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';

export const traitRevealedType = 'traitRevealed';
export const traitWindowEndedType = 'traitWindowEnded';

/**
 * The one line a player reads for either notification type (the "while you were
 * gone" item and the messages row say the same words).
 * @param {string} type
 * @param {{horseName?: string, traitLabel?: string}} payload
 * @returns {string}
 */
export function revealNewsLine(type, payload) {
  const name =
    typeof payload?.horseName === 'string' && payload.horseName.trim() !== ''
      ? payload.horseName.trim()
      : 'Your foal';
  return type === traitWindowEndedType
    ? `${name}'s first ${traitRevealSettings.lastDayOfLife} days are over`
    : `${name}'s ${payload?.traitLabel ?? 'trait'} has come to light`;
}

/**
 * Log each change and write the news rows, in the caller's transaction.
 *
 * @param {object} tx - Prisma transaction client
 * @param {{id:number, name:string, userId:string|null}} horse
 * @param {Array<{trait:string, change:string, groomed:boolean}>} changes
 * @param {boolean} windowEnded - this pass completed the horse's window
 * @returns {Promise<Array<{userId:string, type:string, payload:object}>>} rows to finalize after commit
 */
export async function recordRevealResultsTx(tx, horse, changes, windowEnded) {
  for (const change of changes) {
    await logTraitAssignment(
      {
        horseId: horse.id,
        traitName: change.trait,
        sourceType: change.groomed ? 'grooming' : 'neglect',
        isEpigenetic: true,
      },
      tx,
    );
  }
  if (!horse.userId) {
    return [];
  }
  const base = { horseId: horse.id, horseName: horse.name };
  const news = changes
    .filter(change => change.change === 'revealed')
    .map(change => ({
      userId: horse.userId,
      type: traitRevealedType,
      payload: { ...base, traitLabel: playerTraitLabel(change.trait) },
    }));
  if (windowEnded) {
    news.push({ userId: horse.userId, type: traitWindowEndedType, payload: base });
  }
  for (const row of news) {
    await createNotificationTx(tx, row.userId, row.type, row.payload);
  }
  return news;
}

/** After the commit: real-time nudge and retention prune for each news row. */
export function finalizeRevealNews(news) {
  for (const row of news) {
    finalizeNotificationAfterCommit(row.userId, row.type, row.payload);
  }
}
