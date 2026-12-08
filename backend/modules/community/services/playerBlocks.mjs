/**
 * Players' blocks and mutes (Equoria-10fyr, owner ruling BF-09B-10; Stacey's answers
 * of 2026-12-07, Q-DESK-488..495, applied in Equoria-sj8f3).
 *
 * One row per (blocker, blocked) pair, kind 'block' or 'mute':
 *  - mute (489 A): the muted player's forum threads and posts are hidden from the
 *    muter, and from nobody else; their messages still arrive. The muted player is
 *    never told.
 *  - block (490 B): works both ways. Neither player sees the other's forum threads
 *    and posts, and neither can reply in the other's threads. Neither can write to
 *    the other (491 A+): the blocked player is told "This player isn't taking your
 *    messages." (488 B). Messages already received stay on both sides, to read and
 *    report. A message an earlier build withheld during a block stays undelivered
 *    after an unblock (492 A).
 *
 * The blocker's list is their own: no read lists who blocked you. Staff stay
 * reachable and see the forum as it is (493 A): a staff account can't be blocked or
 * muted, doesn't block or mute, and a row made before someone became staff hides
 * nothing in either direction.
 */

import { isStaffRole } from '../../staff/index.mjs';

export const playerBlockKinds = Object.freeze(['block', 'mute']);

const isPlayerId = id => typeof id === 'string' && id !== '';

/**
 * Whose forum threads and posts this viewer does not see.
 *  - `hiddenIds`: everyone they blocked or muted, and everyone who blocked them;
 *  - `blockedByIds`: everyone who blocked them. The viewer is never told of these:
 *    their threads answer like missing ones (Q-DESK-533 A);
 *  - `chosenIds`: those they blocked or muted themself and who have not blocked them,
 *    so the page can say "because you muted or blocked" truthfully. The other
 *    player's block wins over the viewer's own choice (Codex REVISE on Equoria-sj8f3):
 *    the viewer's mute or block must not reveal that a blocker's thread exists.
 * All are empty for a signed-out viewer and for staff, and a player who has since
 * become staff is never hidden.
 * @param {object} client prisma or a transaction
 * @param {{ id?: string, role?: string } | undefined} viewer req.user
 * @returns {Promise<{ hiddenIds: string[], blockedByIds: string[], chosenIds: string[] }>}
 */
export async function forumHidingFor(client, viewer) {
  if (!isPlayerId(viewer?.id) || isStaffRole(viewer.role)) {
    return { hiddenIds: [], blockedByIds: [], chosenIds: [] };
  }
  const rows = await client.playerBlock.findMany({
    where: { OR: [{ blockerId: viewer.id }, { blockedId: viewer.id, kind: 'block' }] },
    select: {
      blockerId: true,
      blockedId: true,
      blocker: { select: { role: true } },
      blocked: { select: { role: true } },
    },
  });
  const hidden = new Set();
  const blockedBy = new Set();
  const chosen = new Set();
  for (const row of rows) {
    const mine = row.blockerId === viewer.id;
    const other = mine ? row.blocked : row.blocker;
    if (isStaffRole(other.role)) {
      continue;
    }
    const otherId = mine ? row.blockedId : row.blockerId;
    hidden.add(otherId);
    (mine ? chosen : blockedBy).add(otherId);
  }
  for (const id of blockedBy) {
    chosen.delete(id);
  }
  return { hiddenIds: [...hidden], blockedByIds: [...blockedBy], chosenIds: [...chosen] };
}

/**
 * The ids of the authors whose forum threads and posts this viewer does not see
 * (see forumHidingFor).
 * @param {object} client prisma or a transaction
 * @param {{ id?: string, role?: string } | undefined} viewer req.user
 * @returns {Promise<string[]>}
 */
export async function hiddenAuthorIdsFor(client, viewer) {
  return (await forumHidingFor(client, viewer)).hiddenIds;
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
