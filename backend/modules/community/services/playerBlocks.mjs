/**
 * Players' blocks and mutes (Equoria-10fyr, owner ruling BF-09B-10).
 *
 * One row per (blocker, blocked) pair, kind 'block' or 'mute':
 *  - mute: the blocked player's forum threads and posts are hidden from the
 *    blocker, and from nobody else;
 *  - block: the same, and the blocked player's NEW direct messages to the blocker
 *    are withheld (saved as sent for the sender, never received). Messages already
 *    received stay, so the blocker can still read and report them. The blocker
 *    cannot write to a player they blocked until they unblock them.
 *
 * Nobody is ever told that someone blocked or muted them: no read, count or
 * refusal changes for the blocked player. Staff stay reachable and see the forum
 * as it is: a staff account can't be blocked or muted, a staff account doesn't
 * block or mute, and a block never withholds a message to or from staff.
 */

import { isStaffRole } from '../../staff/index.mjs';

export const playerBlockKinds = Object.freeze(['block', 'mute']);

const isPlayerId = id => typeof id === 'string' && id !== '';

/**
 * The ids of the authors whose forum threads and posts this viewer does not see:
 * everyone they blocked or muted. Empty for a signed-out viewer and for staff, and
 * a player who has since become staff is never hidden.
 * @param {object} client prisma or a transaction
 * @param {{ id?: string, role?: string } | undefined} viewer req.user
 * @returns {Promise<string[]>}
 */
export async function hiddenAuthorIdsFor(client, viewer) {
  if (!isPlayerId(viewer?.id) || isStaffRole(viewer.role)) {
    return [];
  }
  const rows = await client.playerBlock.findMany({
    where: { blockerId: viewer.id },
    select: { blockedId: true, blocked: { select: { role: true } } },
  });
  return rows.filter(row => !isStaffRole(row.blocked.role)).map(row => row.blockedId);
}

/**
 * The kind of this player's block or mute of another, or null.
 * @param {object} client prisma or a transaction
 * @returns {Promise<'block' | 'mute' | null>}
 */
export async function blockKindBetween(client, blockerId, blockedId) {
  if (!isPlayerId(blockerId) || !isPlayerId(blockedId) || blockerId === blockedId) {
    return null;
  }
  const row = await client.playerBlock.findUnique({
    where: { blockerBlocked: { blockerId, blockedId } },
    select: { kind: true },
  });
  return row?.kind ?? null;
}
