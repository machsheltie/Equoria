/**
 * Who may change a club's crest, and the write (Equoria-0npnn.1; owner ruling Q-DESK-914).
 *
 * The crest document itself belongs to the users module, which imports this one, so the caller
 * brings the decision about the document and this service never looks inside it.
 *
 * Every change of president runs under the Club lock (clubLeadership.mjs), so the role read behind
 * it cannot change before the write: no lock on the membership row is needed. Club.leaderId is not
 * trusted, and an unknown club answers like one the player does not lead.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { lockClubRowTx } from './clubLock.mjs';

const notPresident = Object.freeze({
  ok: false,
  reason: 'notPresident',
  message: 'Only the club president can change the crest.',
});

/**
 * @template {{ok: true, document: object} | {ok: false, reason: string, message: string}} Decision
 * @param {object} change
 * @param {number} change.clubId
 * @param {string} change.userId the signed-in player
 * @param {(storedCrest: object|null) => Decision} change.decide called only for the president, with
 *   the club's crest as it is behind the lock; its document is stored when it answers `ok`
 * @returns {Promise<Decision | typeof notPresident>}
 */
export function changeClubCrestAsPresident({ clubId, userId, decide }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      if (!(await lockClubRowTx(tx, clubId))) {
        return notPresident;
      }
      const membership = await tx.clubMembership.findUnique({
        where: { clubIdUserId: { clubId, userId } },
        select: { role: true },
      });
      if (membership?.role !== 'president') {
        return notPresident;
      }
      const { crest } = await tx.club.findUnique({
        where: { id: clubId },
        select: { crest: true },
      });
      const decision = decide(crest);
      if (decision.ok) {
        await tx.club.update({
          where: { id: clubId },
          data: { crest: decision.document },
          select: { id: true },
        });
      }
      return decision;
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );
}
