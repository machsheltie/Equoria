/**
 * Friends (Equoria-korit.1; Stacey's answers Q-DESK-1028 A and Q-DESK-1030 A).
 *
 * One row per pair of players. A row that is not a friendship is one request, by whoever asked
 * last (`requestedById`). It is live for 30 Eastern days from the ask, whatever became of it; after
 * that it counts for nothing, so nothing has to clear it away.
 *
 * The quiet no: the asker is never told of a no. To them a declined request must be the same as one
 * still waiting in every answer, date, count and notice, so everything here that answers the asker
 * treats `pending` and `declined` alike (`unanswered`), and nothing sends a status or a change date.
 *
 * Locks: every friend action, and a block or mute (playerBlockController.mjs), first takes a lock
 * for each of the two players, always in the same order, and reads only then. So an ask cannot
 * slip past a block, and the limits are exact.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { isSavableText } from '../../../constants/savableText.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import {
  runRetryableTransaction,
  withRetryableTxMapping,
} from '../../../utils/retryableTransaction.mjs';
import { isStaffRole } from '../../staff/index.mjs';
import { blockKindBetween } from './playerBlocks.mjs';

const friendLimit = 100;
const waitingAskLimit = 20;
const askWaitDays = 30;
const receivedShown = 50;
const usernameMaxLength = 100;

/** A request as its asker sees it: still unanswered, whether it waits or was declined. */
const unanswered = ['pending', 'declined'];

/** A refusal by its code; the controller holds the words. */
export class FriendRefusal extends Error {
  /** @param {string} code @param {Date} [canAskAt] when the player may ask again */
  constructor(code, canAskAt) {
    super(code);
    this.code = code;
    this.canAskAt = canAskAt;
  }
}

/** Midnight Eastern of the day on which the asker may ask this player again. */
const canAskAgainAt = requestedAt => startOfGameDayIndex(gameDayIndex(requestedAt) + askWaitDays);

const isLive = (row, now) => now < canAskAgainAt(row.requestedAt);

/** The same rule as `isLive`, for a query: asked at or after this moment. */
const liveSince = now => startOfGameDayIndex(gameDayIndex(now) - (askWaitDays - 1));

/** The pair as the table keeps it: the lower id first, compared as JavaScript does. */
const pairOf = (oneId, otherId) =>
  oneId < otherId
    ? { playerAId: oneId, playerBId: otherId }
    : { playerAId: otherId, playerBId: oneId };

/**
 * Take the friend locks of two players, held until the transaction ends. Call it before reading
 * anything the locks protect.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function lockFriendsOfTx(tx, oneId, otherId) {
  const { playerAId, playerBId } = pairOf(oneId, otherId);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`friendList:${playerAId}`}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`friendList:${playerBId}`}))`;
}

/**
 * What a block does between two players, in the block's own transaction and under both locks: a
 * friendship ends, and so does a request. The blocker's own request is withdrawn even when it was
 * declined: left on their list, it would show them that it was. The row stays, or a block and an
 * unblock would start its 30 days again.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function endFriendshipForBlockTx(tx, blockerId, blockedId) {
  const pair = pairOf(blockerId, blockedId);
  await tx.friendship.deleteMany({ where: { ...pair, status: 'friends' } });
  await tx.friendship.updateMany({
    where: { ...pair, requestedById: blockerId, status: { in: unanswered } },
    data: { status: 'withdrawn' },
  });
  await tx.friendship.updateMany({
    where: { ...pair, requestedById: blockedId, status: 'pending' },
    data: { status: 'declined' },
  });
}

/**
 * A steward's old blocks are ignored, so they can have a friend, or a request, that a block forbids.
 * They are about to become a player again and the blocks to count: end each of those as a new block
 * would. Call it in the role change's transaction, before the role is written.
 *
 * Every friend action takes this player's lock and reads the roles after it, so it falls wholly
 * before this or wholly after the role change. A block with someone still on the staff stays
 * ignored; the first lock lets one steward step down at a time, or two could each see the other as
 * staff.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function endBlockedFriendshipsTx(tx, userId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('stewardStepsDown'))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`friendList:${userId}`}))`;
  const rows = await tx.friendship.findMany({
    where: {
      status: { in: ['friends', ...unanswered] },
      OR: [{ playerAId: userId }, { playerBId: userId }],
    },
    select: { playerAId: true, playerBId: true },
  });
  const known = new Set(rows.flatMap(row => [row.playerAId, row.playerBId]));
  const blocks = await tx.playerBlock.findMany({
    where: { kind: 'block', OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: {
      blockerId: true,
      blockedId: true,
      blocker: { select: { role: true } },
      blocked: { select: { role: true } },
    },
  });
  for (const { blockerId, blockedId, blocker, blocked } of blocks) {
    const [otherId, other] = blockerId === userId ? [blockedId, blocked] : [blockerId, blocker];
    if (known.has(otherId) && !isStaffRole(other.role)) {
      await endFriendshipForBlockTx(tx, blockerId, blockedId);
    }
  }
}

/** The id of the player with exactly this name. */
async function playerIdNamed(tx, username) {
  const possible =
    isSavableText(username) && username !== '' && username.length <= usernameMaxLength;
  const player = possible
    ? await tx.user.findUnique({ where: { username }, select: { id: true } })
    : null;
  if (!player) {
    throw new FriendRefusal('friendPlayer');
  }
  return player.id;
}

/**
 * One friend action: finds the other player, takes both locks, reads the pair and runs `action` on
 * it, all in one transaction. Notices are written in it and announced once it is saved.
 */
async function withPair(userId, username, now, action) {
  const notices = [];
  const answer = await runRetryableTransaction(prisma, async tx => {
    const otherId = await playerIdNamed(tx, username);
    if (otherId === userId) {
      throw new FriendRefusal('friendSelf');
    }
    await lockFriendsOfTx(tx, userId, otherId);

    const players = await tx.user.findMany({
      where: { id: { in: [userId, otherId] } },
      select: { id: true, username: true, role: true },
    });
    const me = players.find(player => player.id === userId);
    const other = players.find(player => player.id === otherId);
    if (!me || !other) {
      throw new FriendRefusal('friendPlayer');
    }
    const row = await tx.friendship.findFirst({ where: pairOf(userId, otherId) });
    const tellOther = async type => {
      const notice = [otherId, type, { username: me.username }];
      await createNotificationTx(tx, ...notice);
      notices.push(notice);
    };
    return action({ tx, me, other, row, now, tellOther });
  });
  for (const notice of notices) {
    finalizeNotificationAfterCommit(...notice);
  }
  return answer;
}

/** The refusal a standing block gives an ask, or null. A steward's old block counts for nothing. */
async function blockRefusal({ tx, me, other }) {
  if (isStaffRole(me.role) || isStaffRole(other.role)) {
    return null;
  }
  // Theirs first: when both blocked, lifting your own would not let you ask (as in messages).
  if ((await blockKindBetween(tx, other.id, me.id)) === 'block') {
    return 'friendBlockedByOther';
  }
  return (await blockKindBetween(tx, me.id, other.id)) === 'block' ? 'friendYouBlocked' : null;
}

const friendCount = (tx, userId) =>
  tx.friendship.count({
    where: { status: 'friends', OR: [{ playerAId: userId }, { playerBId: userId }] },
  });

/**
 * The ids of a player's friends, sorted, so equal lists read the same. It reads the table every
 * time: a removal or a block, which delete the row, count on the next call.
 * @param {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} client
 * @returns {Promise<string[]>}
 */
export async function friendIdsOf(client, userId) {
  const rows = await client.friendship.findMany({
    where: { status: 'friends', OR: [{ playerAId: userId }, { playerBId: userId }] },
    select: { playerAId: true, playerBId: true },
  });
  return rows.map(row => (row.playerAId === userId ? row.playerBId : row.playerAId)).sort();
}

/** The other player asked and this one says yes, by accepting or by asking back. */
async function becomeFriends({ tx, me, other, row, now, tellOther }) {
  if ((await friendCount(tx, me.id)) >= friendLimit) {
    throw new FriendRefusal('friendListFull');
  }
  if ((await friendCount(tx, other.id)) >= friendLimit) {
    throw new FriendRefusal('friendOtherListFull');
  }
  await tx.friendship.update({
    where: { id: row.id },
    data: { status: 'friends', friendsSince: now },
  });
  await tellOther('friendAccepted');
  return { username: other.username, since: now };
}

/**
 * Ask a player to be friends. If they have asked already, you are friends at once, even when you
 * had turned them down: a new request from you would show them that you had.
 * @returns {Promise<{ username: string, askedAt: Date } | { username: string, since: Date }>}
 */
export function askToBeFriends(userId, username, now = new Date()) {
  return withPair(userId, username, now, async pair => {
    const { tx, me, other, row, tellOther } = pair;
    const blocked = await blockRefusal(pair);
    if (blocked) {
      throw new FriendRefusal(blocked);
    }
    if (row?.status === 'friends') {
      throw new FriendRefusal('friendAlready');
    }
    if (row && isLive(row, now)) {
      if (row.requestedById === me.id) {
        throw new FriendRefusal('friendAskWait', canAskAgainAt(row.requestedAt));
      }
      if (unanswered.includes(row.status)) {
        return becomeFriends(pair);
      }
    }
    const waiting = await tx.friendship.count({
      where: {
        requestedById: me.id,
        status: { in: unanswered },
        requestedAt: { gte: liveSince(now) },
      },
    });
    if (waiting >= waitingAskLimit) {
      throw new FriendRefusal('friendAsksFull');
    }
    const request = {
      requestedById: me.id,
      status: 'pending',
      requestedAt: now,
      friendsSince: null,
    };
    if (row) {
      await tx.friendship.update({ where: { id: row.id }, data: request });
    } else {
      await tx.friendship.create({ data: { ...pairOf(me.id, other.id), ...request } });
    }
    await tellOther('friendRequest');
    return { username: other.username, askedAt: now };
  });
}

/** Refuse unless `askerId` has a live request here in one of these states. */
function requireRequest({ row, now }, askerId, states) {
  if (row?.requestedById !== askerId || !states.includes(row.status) || !isLive(row, now)) {
    throw new FriendRefusal('friendRequestGone');
  }
}

/** Say yes to a waiting request. */
export function acceptFriendRequest(userId, username, now = new Date()) {
  return withPair(userId, username, now, async pair => {
    if (pair.row?.status === 'friends') {
      throw new FriendRefusal('friendAlready');
    }
    requireRequest(pair, pair.other.id, ['pending']);
    // A block ends a waiting request, but one made to a steward outlives an old block, which
    // counts again if they stop being one.
    if (await blockRefusal(pair)) {
      throw new FriendRefusal('friendRequestGone');
    }
    return becomeFriends(pair);
  });
}

async function setRequestStatus({ tx, other, row }, status) {
  await tx.friendship.update({ where: { id: row.id }, data: { status } });
  return { username: other.username };
}

/** Say no, quietly: the asker is not told, and nothing they can see changes. */
export function declineFriendRequest(userId, username, now = new Date()) {
  return withPair(userId, username, now, pair => {
    requireRequest(pair, pair.other.id, ['pending']);
    return setRequestStatus(pair, 'declined');
  });
}

/** Take back your own request; one that was declined goes like any other. */
export function withdrawFriendRequest(userId, username, now = new Date()) {
  return withPair(userId, username, now, pair => {
    requireRequest(pair, pair.me.id, unanswered);
    return setRequestStatus(pair, 'withdrawn');
  });
}

/** End a friendship. The other player is not told, and either may ask again. */
export function removeFriend(userId, username, now = new Date()) {
  return withPair(userId, username, now, async ({ tx, me, other }) => {
    await tx.friendship.deleteMany({
      where: { ...pairOf(me.id, other.id), status: 'friends' },
    });
    return { username: other.username };
  });
}

/**
 * A player's own lists: friends by name, the newest requests they received, and the ones they made
 * that are unanswered. Requests go by the moment of the ask, which a no does not change.
 * @returns {Promise<{ friends: { username: string, since: Date }[],
 *   received: { username: string, askedAt: Date }[], sent: { username: string, askedAt: Date }[] }>}
 */
export async function friendListsOf(userId, now = new Date()) {
  const mine = { OR: [{ playerAId: userId }, { playerBId: userId }] };
  const requestedAt = { gte: liveSince(now) };
  const select = {
    playerAId: true,
    requestedAt: true,
    friendsSince: true,
    playerA: { select: { username: true } },
    playerB: { select: { username: true } },
  };
  const orderBy = [{ requestedAt: 'desc' }, { id: 'desc' }];
  // One snapshot, so a request accepted between the reads is in one list and not in two or none.
  const [friends, received, sent] = await withRetryableTxMapping(
    prisma.$transaction(
      [
        prisma.friendship.findMany({ where: { ...mine, status: 'friends' }, select }),
        prisma.friendship.findMany({
          where: { ...mine, status: 'pending', requestedById: { not: userId }, requestedAt },
          select,
          orderBy,
          take: receivedShown,
        }),
        prisma.friendship.findMany({
          where: { requestedById: userId, status: { in: unanswered }, requestedAt },
          select,
          orderBy,
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    ),
  );
  const nameIn = row => (row.playerAId === userId ? row.playerB : row.playerA).username;
  const asRequest = row => ({ username: nameIn(row), askedAt: row.requestedAt });
  return {
    friends: friends
      .map(row => ({ username: nameIn(row), since: row.friendsSince }))
      .sort((one, other) => one.username.localeCompare(other.username, 'en')),
    received: received.map(asRequest),
    sent: sent.map(asRequest),
  };
}
