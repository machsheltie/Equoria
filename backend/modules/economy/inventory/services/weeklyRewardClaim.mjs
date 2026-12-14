/**
 * Weekly reward claim (Equoria-m1wpx, slice 3; owner rulings Q-DESK-573, 579, 580).
 *
 * A player claims one week's reward once, with one click: any four of the week's five
 * tasks done (the set's stored unlock count), claimed no later than the set's stored
 * `claimClosesAt` (the end of the following week). The reward is one piece of that
 * month's theme tack, fixed by the week's set and shown before the claim.
 *
 * One transaction, in this order:
 *  1. the player's User row lock (the same first lock the shop debit and the show actions
 *     take), so two claims, or a claim and a purchase, serialise;
 *  2. progress is read from committed rows after the lock (the recorder's rows are the
 *     truth; the completion row is only a cache and is written here when it is missing);
 *  3. a claim that already exists is returned as it was (a retry grants nothing twice);
 *  4. the unlock count and the deadline are checked, unless the week is owed to the player
 *     (Q-DESK-581: an outage covered the whole week; the time-back wrote a WeeklyRewardOwed
 *     row). An owed reward has no progress to show and no deadline; it is paid once, and the
 *     claim row names the owed row, so the owed row can no longer be deleted;
 *  5. the claim id is generated before the grant, the claim row (unique per player and
 *     week) is inserted, and the tack is granted with `originRef` = the claim id, so
 *     the granted record always names a row that exists (and the fixture-purge seam's
 *     assumption holds). A failed grant rolls the claim row back with it.
 *
 * Nothing here shows odds, genetics or a receipt: the answer names the piece and says
 * whether it was just granted or had been claimed before.
 */
import { randomUUID } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import {
  readWeeklyTaskProgress,
  isWeeklyTaskWeekKey,
  weeklyTaskLabel,
} from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import { isThemeItemReleasable } from '../../tackShop/services/themeItemReleaseGate.mjs';
import { grantInventoryItemTx } from './inventoryGrant.mjs';

export const weeklyRewardOrigin = 'weeklyReward';

const refusalMessages = Object.freeze({
  noWeek: 'There are no tasks for that week.',
  notUnlocked: 'Finish more of this week’s tasks to claim the reward.',
  closed: 'The time to claim this week’s reward has passed.',
  notPublished: 'This week’s reward is not available yet.',
});

/** A claim that cannot be made. `code` is one of noWeek, notUnlocked, closed. */
export class WeeklyRewardRefusedError extends Error {
  constructor(code) {
    super(refusalMessages[code] ?? 'The weekly reward could not be claimed.');
    this.name = 'WeeklyRewardRefusedError';
    this.code = code;
  }
}

const rewardPiece = itemId => {
  const item = allTackItems().find(candidate => candidate.id === itemId);
  return item ? { name: item.name, description: item.description ?? null } : null;
};

/**
 * The theme is published and the reward piece passes the shared theme-item release gate
 * (design R-05, T-12; Equoria-s6ctz): a piece whose scorer is not built is never granted,
 * even from a set written before the gate reached every writer.
 */
const isReleased = snapshot =>
  snapshot.themePublished && isThemeItemReleasable(snapshot.rewardItemId);

/** The player-facing view of one week: authored labels only, never kinds or ids. */
function describeWeek(snapshot, claim, now, owed = null) {
  const { progress } = snapshot;
  return {
    weekKey: snapshot.weekKey,
    themeName: snapshot.themeName,
    tasks: progress.tasks.map(task => ({
      position: task.position,
      label: weeklyTaskLabel(task.kind, task.target),
      count: task.count,
      target: task.target,
      done: task.done,
    })),
    doneCount: progress.doneCount,
    unlockCount: progress.unlockCount,
    unlocked: progress.unlocked,
    reward: rewardPiece(snapshot.rewardItemId),
    claimed: Boolean(claim),
    claimClosesAt: snapshot.claimClosesAt,
    // A week the outage took is owed once and stays open until it is claimed.
    owed: Boolean(owed) && !claim,
    claimOpen: (Boolean(owed) && !claim) || now.getTime() < snapshot.claimClosesAt.getTime(),
  };
}

/**
 * Read one player's week without changing anything.
 * @param {{ userId: string, weekKey: string, now?: Date }} input
 * @returns {Promise<null | object>} null when the week has no published tasks.
 */
export async function getWeeklyRewardView({ userId, weekKey, now = new Date() }) {
  if (!isWeeklyTaskWeekKey(weekKey)) {
    return null;
  }
  const snapshot = await readWeeklyTaskProgress(prisma, { userId, weekKey });
  if (!snapshot) {
    return null;
  }
  const claim = await prisma.weeklyRewardClaim.findFirst({
    where: { setId: snapshot.setId, userId },
    select: { id: true },
  });
  // A week whose theme is not published, or whose piece is not in the catalogue, is not
  // shown: the Head Admin has not released it (Equoria-m1wpx slice 5). A week the player
  // already claimed stays in their view whatever happened to the piece since.
  if (!claim && !isReleased(snapshot)) {
    return null;
  }
  const owed = await prisma.weeklyRewardOwed.findFirst({
    where: { setId: snapshot.setId, userId },
    select: { id: true },
  });
  return describeWeek(snapshot, claim, now, owed);
}

/**
 * The weeks an outage owes this player and they have not claimed, oldest first. Only a
 * released week is listed (its theme published, its piece through the release gate), the same
 * rule the claim applies. Authored words only; the week key is what the claim route needs.
 * @param {{ userId: string }} input
 * @returns {Promise<Array<{ weekKey: string, themeName: string,
 *   reward: { name: string, description: string|null }, claimable: boolean }>>}
 */
export async function listOwedWeeklyRewards({ userId }) {
  const rows = await prisma.weeklyRewardOwed.findMany({
    where: { userId, claim: null, set: { theme: { status: 'published' } } },
    select: {
      set: { select: { weekKey: true, rewardItemId: true, theme: { select: { name: true } } } },
    },
    orderBy: { set: { weekKey: 'asc' } },
  });
  return rows.flatMap(({ set }) => {
    // Listed only when the claim would grant it: the same gate the claim applies.
    const reward = isThemeItemReleasable(set.rewardItemId) ? rewardPiece(set.rewardItemId) : null;
    return reward
      ? [{ weekKey: set.weekKey, themeName: set.theme.name, reward, claimable: true }]
      : [];
  });
}

/**
 * Write the claim row and grant the piece, inside the caller's transaction; the caller holds
 * the player's User lock and has checked that no claim exists. The claim id is generated
 * first so the granted record's `originRef` always names a row that exists.
 * @returns {Promise<string>} the claim id
 */
async function writeWeeklyRewardClaimTx(tx, { userId, setId, rewardItemId, owedRewardId, now }) {
  const claimId = randomUUID();
  const inventoryRecordId = `weekly-${claimId}-${rewardItemId}`;
  await tx.weeklyRewardClaim.create({
    data: {
      id: claimId,
      setId,
      userId,
      rewardItemId,
      inventoryRecordId,
      claimedAt: now,
      owedRewardId,
    },
    select: { id: true },
  });
  await grantInventoryItemTx(tx, {
    userId,
    itemId: rewardItemId,
    origin: weeklyRewardOrigin,
    originRef: claimId,
    recordId: inventoryRecordId,
  });
  return claimId;
}

/**
 * Grant every owed weekly reward automatically (owner ruling Q-DESK-661, 2026-12-14): a
 * week an outage swallowed is owed once, the player never has to claim it and there is no
 * deadline. One transaction per owed row, under the player's User lock (the first lock a
 * claim takes), re-checking after the lock that no claim exists, so a re-run, or a player
 * who claimed by hand first, is never paid twice. A row whose theme is not published, or
 * whose piece is not releasable yet, waits and is granted by the first run after it is.
 * @param {{ now?: Date, userIds?: string[] }} [input] `userIds` limits the run to those players
 *   (a test owning its fixtures); the nightly job passes none.
 * @returns {Promise<{ granted: number, errors: number }>}
 */
export async function grantOwedWeeklyRewards({ now = new Date(), userIds = null } = {}) {
  const rows = await prisma.weeklyRewardOwed.findMany({
    where: {
      claim: null,
      set: { theme: { status: 'published' } },
      ...(userIds ? { userId: { in: userIds } } : {}),
    },
    select: { id: true, userId: true, set: { select: { weekKey: true, rewardItemId: true } } },
    orderBy: [{ userId: 'asc' }, { id: 'asc' }],
  });
  let granted = 0;
  let errors = 0;
  for (const row of rows) {
    if (!isThemeItemReleasable(row.set.rewardItemId)) {
      continue;
    }
    try {
      const paid = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${row.userId} FOR NO KEY UPDATE`;
          const owed = await tx.weeklyRewardOwed.findUnique({
            where: { id: row.id },
            select: {
              id: true,
              setId: true,
              claim: { select: { id: true } },
              set: { select: { rewardItemId: true, theme: { select: { status: true } } } },
            },
          });
          if (!owed || owed.claim || owed.set.theme.status !== 'published') {
            return false;
          }
          // A claim the player made by hand for this week (no owed link) also settles it.
          const existing = await tx.weeklyRewardClaim.findFirst({
            where: { setId: owed.setId, userId: row.userId },
            select: { id: true },
          });
          if (existing) {
            return false;
          }
          await writeWeeklyRewardClaimTx(tx, {
            userId: row.userId,
            setId: owed.setId,
            rewardItemId: owed.set.rewardItemId,
            owedRewardId: owed.id,
            now,
          });
          return true;
        }),
        { message: 'Granting owed rewards is busy right now.' },
      );
      if (paid) {
        granted += 1;
      }
    } catch (error) {
      errors += 1;
      logger.error(
        `[weeklyReward] owed week ${row.set.weekKey} for user ${row.userId} not granted: ${error.message}`,
      );
    }
  }
  return { granted, errors };
}

/**
 * Claim one week's reward.
 * @param {{ userId: string, weekKey: string, now?: Date }} input
 * @returns {Promise<{ alreadyClaimed: boolean, claimId: string, week: object }>}
 * @throws {WeeklyRewardRefusedError} noWeek, notPublished, notUnlocked or closed.
 */
export async function claimWeeklyReward({ userId, weekKey, now = new Date() }) {
  if (typeof userId !== 'string' || userId === '' || !isWeeklyTaskWeekKey(weekKey)) {
    throw new WeeklyRewardRefusedError('noWeek');
  }

  const result = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

      const snapshot = await readWeeklyTaskProgress(tx, { userId, weekKey });
      if (!snapshot) {
        throw new WeeklyRewardRefusedError('noWeek');
      }

      // A player who already claimed is told so, never that the reward is not published.
      const existing = await tx.weeklyRewardClaim.findFirst({
        where: { setId: snapshot.setId, userId },
        select: { id: true },
      });
      if (existing) {
        return { alreadyClaimed: true, claimId: existing.id, snapshot, claimed: existing };
      }
      if (!isReleased(snapshot)) {
        throw new WeeklyRewardRefusedError('notPublished');
      }

      // Read after the player's lock: an undo of the time-back that owes it takes the same
      // lock first, so the row is either linked below or already gone.
      const owed = await tx.weeklyRewardOwed.findFirst({
        where: { setId: snapshot.setId, userId },
        select: { id: true },
      });
      if (!owed) {
        if (!snapshot.progress.unlocked) {
          throw new WeeklyRewardRefusedError('notUnlocked');
        }
        if (now.getTime() >= snapshot.claimClosesAt.getTime()) {
          throw new WeeklyRewardRefusedError('closed');
        }

        // The recorder may have missed the moment of completion for two actions that
        // committed together; the rows say the week is done, so record it once.
        await tx.weeklyTaskCompletion.createMany({
          data: [{ setId: snapshot.setId, userId, completedAt: snapshot.progress.unlockedAt }],
          skipDuplicates: true,
        });
      }

      const claimId = await writeWeeklyRewardClaimTx(tx, {
        userId,
        setId: snapshot.setId,
        rewardItemId: snapshot.rewardItemId,
        owedRewardId: owed?.id ?? null,
        now,
      });
      const claim = { id: claimId };
      return { alreadyClaimed: false, claimId, snapshot, claimed: claim };
    }),
    { message: 'Claiming is busy right now, please retry in a moment.' },
  );

  logger.info(
    `[weeklyReward] user ${userId} ${result.alreadyClaimed ? 're-asked for' : 'claimed'} week ${weekKey}`,
  );
  return {
    alreadyClaimed: result.alreadyClaimed,
    claimId: result.claimId,
    week: describeWeek(result.snapshot, result.claimed, now),
  };
}
