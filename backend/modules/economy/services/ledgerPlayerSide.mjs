/**
 * The player's side of the coin ledger (Equoria-qyhir).
 *
 * A money move can leave two kinds of row for one player: the player's own row,
 * and the game's side of the move, written by creditSystemAccount /
 * debitSystemAccountOrThrow and marked `metadata.systemAccountSide` (the escrow
 * or burn account the coins went to or came from, attributed to the player).
 * The game's side runs the other way round: coins that went INTO the game
 * (a credit to the account) left the player, and coins taken OUT of it (a debit)
 * reached the player.
 *
 * The Bank history shows the player's side once:
 *   - a game-side row is hidden only when it is the mirror of a specific player
 *     row of the same move: a category the write sites pair (mirroredCategories),
 *     the same amount, the opposite direction, the same show, within the same
 *     moment, and each player row mirrors at most one game row. Equal amounts
 *     alone never hide anything;
 *   - every other game-side row (funding a show prize, a prize payout, a club
 *     show's fees) is the only record of the move, so it is shown with its
 *     direction reversed.
 * Nothing is written or changed; this only decides what the history read returns.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/** Rows of one transaction are written milliseconds apart; this is generous. */
const sameMoveMs = 2000;

/**
 * Game-side category -> the player-row category written beside it in the same
 * transaction. Derived from the write sites (debitMoneyOrThrow callers, which
 * pair `<x>Burn` with the shop's own row; the show escrow code in
 * showEscrowTx.mjs and showCancelService.mjs). A game-side category not listed
 * here has no player row of its own and is never hidden.
 */
export const mirroredCategories = Object.freeze({
  storeHorsePurchaseBurn: 'horseTraderPurchase',
  clothiersPurchaseBurn: 'clothiersPurchase',
  farrierServiceBurn: 'farrierService',
  feedPurchaseBurn: 'feedPurchase',
  tackPurchaseBurn: 'tackPurchase',
  vetServiceBurn: 'vetService',
  craftingFeeBurn: 'crafting',
  craftingMaterialsBurn: 'craftingMaterials',
  herbMakingBurn: 'herbMaking',
  trainingFeeBurn: 'trainingFee',
  groomHireBurn: 'groomHire',
  groomMarketplaceRefreshBurn: 'groomMarketplaceRefresh',
  riderHireBurn: 'riderHire',
  showEntryFeeEscrow: 'competitionEntry',
  showRefundUnpaidPrize: 'showUnpaidPrizeRefund',
  showSettleFeesToCreator: 'showEntryFeesReceived',
  showWithdrawnEntryRefund: 'showWithdrawnEntryFeeRefund',
  showCancelledEntryRefund: 'showCancelledEntryFeeRefund',
});

/** The first index in a time-sorted list whose time is at least `target`. */
function firstAtOrAfter(list, target) {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid].time < target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/**
 * Ids of the player's game-side rows that duplicate a player row of the same move.
 *
 * Equoria-fbb96: the rows come back as a lean SELECT (only the two metadata
 * fields the rules read), and each game-side row looks only at the player rows
 * of its own category, amount and show that sit inside the same-move window (a
 * time-sorted bucket and a binary search), not at every player row. The pairing
 * rules are unchanged: oldest game row first (id breaks ties), the nearest
 * untaken player row of the opposite direction wins, an equal gap goes to the
 * earlier row, and each player row is used once.
 */
export async function pairedGameSideRowIds(userId, client = prisma) {
  const categories = [...Object.keys(mirroredCategories), ...Object.values(mirroredCategories)];
  const rows = await client.$queryRaw`
    SELECT "id", "type", "amount", "category", "createdAt",
           "metadata" -> 'systemAccountSide' AS "side",
           "metadata" ->> 'showId' AS "showId"
    FROM "user_transactions"
    WHERE "userId" = ${userId} AND "category" = ANY(${categories}::text[])
    ORDER BY "createdAt" ASC, "id" ASC`;
  const games = [];
  const buckets = new Map();
  for (const r of rows) {
    const row = {
      id: r.id,
      type: r.type,
      category: r.category,
      amount: r.amount,
      show: r.showId ?? null,
      time: r.createdAt.getTime(),
    };
    if (r.side) {
      games.push(row);
    } else {
      const key = `${row.category}|${row.amount}|${row.show}`;
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.push(row);
      } else {
        buckets.set(key, [row]);
      }
    }
  }
  const taken = new Set();
  const hidden = [];
  for (const game of games) {
    const bucket = buckets.get(`${mirroredCategories[game.category]}|${game.amount}|${game.show}`);
    if (!bucket) {
      continue;
    }
    let best = null;
    let bestGap = Infinity;
    for (let i = firstAtOrAfter(bucket, game.time - sameMoveMs); i < bucket.length; i += 1) {
      const p = bucket[i];
      if (p.time > game.time + sameMoveMs) {
        break;
      }
      const gap = Math.abs(p.time - game.time);
      if (!taken.has(p.id) && p.type !== game.type && gap < bestGap) {
        best = p;
        bestGap = gap;
      }
    }
    if (best) {
      taken.add(best.id);
      hidden.push(game.id);
    }
  }
  return hidden;
}

/** True when the row is the game's side of a move rather than the player's own row. */
export function isGameSideRow(metadata) {
  return Boolean(metadata && typeof metadata === 'object' && metadata.systemAccountSide);
}

/**
 * A row's metadata as the player may read it. `counterpartyId` stays in the table: it would tell
 * whoever buys from a World shop's shelf which player sold the piece (Equoria-8o83w.2). The
 * marks that recognize a repeated purchase are the game's own bookkeeping (purchaseRepeat.mjs).
 */
export function playerMetadata(metadata) {
  const {
    counterpartyId: _otherPlayer,
    purchaseMark: _mark,
    purchaseAnswer: _answer,
    ...own
  } = metadata ?? {};
  return own;
}

/** The direction the player experienced: a game-side row runs the other way round. */
export function playerDirection(type, metadata) {
  if (!isGameSideRow(metadata)) {
    return type;
  }
  return type === 'credit' ? 'debit' : 'credit';
}
