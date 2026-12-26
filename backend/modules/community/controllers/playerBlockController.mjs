/**
 * A player blocks or mutes another player (Equoria-10fyr, owner ruling BF-09B-10).
 *
 *   GET    /api/v1/player-blocks          the players I blocked or muted
 *   PUT    /api/v1/player-blocks/:userId  { kind: 'block' | 'mute' } block or mute them
 *   DELETE /api/v1/player-blocks/:userId  unblock or unmute them
 *
 * What a block and a mute do is in services/playerBlocks.mjs. Only the blocker can
 * read their own list; nothing here or anywhere else tells a player who blocked or
 * muted them. A player can't block or mute themself or a steward, and a steward
 * doesn't block or mute (the Steward's Office and the forum stay whole for them).
 *
 * A block also ends a friendship or a friend request between the two (Equoria-korit.1).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import { isStaffRole } from '../../staff/index.mjs';
import { endFriendshipForBlockTx, lockFriendsOfTx } from '../services/friendships.mjs';
import { playerBlockKinds } from '../services/playerBlocks.mjs';

const refuse = (res, status, code, message) =>
  res.status(status).json({ success: false, code, message });

/** A user id from a path segment (ids are uuid-like text), or null. */
function userIdFrom(raw) {
  return typeof raw === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(raw) ? raw : null;
}

class BlockRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = () =>
  new BlockRefusal(404, 'playerBlockPlayer', 'That player could not be found.');

/** Refuse a steward up front: they see the forum and their messages as they are. */
function staffRefusal(req, res) {
  if (isStaffRole(req.user?.role)) {
    refuse(
      res,
      403,
      'playerBlockStaffActor',
      'Stewards see every player, so they do not block or mute anyone.',
    );
    return true;
  }
  return false;
}

/** GET /api/v1/player-blocks */
export async function listPlayerBlocks(req, res) {
  try {
    const rows = await prisma.playerBlock.findMany({
      where: { blockerId: req.user.id },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: {
        kind: true,
        updatedAt: true,
        blocked: { select: { id: true, username: true } },
      },
    });
    const players = rows.map(row => ({
      userId: row.blocked.id,
      username: row.blocked.username,
      kind: row.kind,
      since: row.updatedAt,
    }));
    return res.json({ success: true, data: { players } });
  } catch (error) {
    logger.error(`[playerBlocks.list] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to load blocked players' });
  }
}

/** PUT /api/v1/player-blocks/:userId { kind } */
export async function setPlayerBlock(req, res) {
  if (staffRefusal(req, res)) {
    return undefined;
  }
  const blockedId = userIdFrom(req.params.userId);
  if (blockedId === null) {
    return refuse(res, 404, 'playerBlockPlayer', 'That player could not be found.');
  }
  const kind = req.body?.kind;
  if (!playerBlockKinds.includes(kind)) {
    return refuse(res, 400, 'playerBlockKind', 'Choose block or mute.');
  }
  const blockerId = req.user.id;
  if (blockedId === blockerId) {
    return refuse(res, 400, 'playerBlockSelf', 'You cannot block or mute yourself.');
  }

  try {
    await runRetryableTransaction(prisma, async tx => {
      // First, so a friend action between the two is wholly before or wholly after this.
      await lockFriendsOfTx(tx, blockerId, blockedId);
      const target = await tx.user.findUnique({
        where: { id: blockedId },
        select: { id: true, role: true },
      });
      if (!target) {
        throw notFound();
      }
      if (isStaffRole(target.role)) {
        throw new BlockRefusal(
          400,
          'playerBlockStaff',
          'Stewards cannot be blocked or muted. If something is wrong, use Need Help.',
        );
      }
      await tx.playerBlock.upsert({
        where: { blockerBlocked: { blockerId, blockedId } },
        create: { blockerId, blockedId, kind },
        update: { kind },
      });
      if (kind === 'block') {
        await endFriendshipForBlockTx(tx, blockerId, blockedId);
      }
    });
    logger.info(`[playerBlocks] user ${blockerId} set ${kind} on ${blockedId}`);
    return res.json({ success: true, data: { userId: blockedId, kind } });
  } catch (error) {
    if (error instanceof BlockRefusal) {
      return refuse(res, error.status, error.code, error.message);
    }
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[playerBlocks.set] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to update that player' });
  }
}

/** DELETE /api/v1/player-blocks/:userId */
export async function removePlayerBlock(req, res) {
  const blockedId = userIdFrom(req.params.userId);
  if (blockedId === null) {
    return refuse(res, 404, 'playerBlockPlayer', 'That player could not be found.');
  }
  const blockerId = req.user.id;
  try {
    await prisma.$transaction(tx => tx.playerBlock.deleteMany({ where: { blockerId, blockedId } }));
    logger.info(`[playerBlocks] user ${blockerId} cleared ${blockedId}`);
    return res.json({ success: true, data: { userId: blockedId, kind: null } });
  } catch (error) {
    logger.error(`[playerBlocks.remove] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to update that player' });
  }
}
