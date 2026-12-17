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

const showIdOf = metadata =>
  metadata && metadata.showId !== undefined && metadata.showId !== null
    ? String(metadata.showId)
    : null;

/** Ids of the player's game-side rows that duplicate a player row of the same move. */
export async function pairedGameSideRowIds(userId, client = prisma) {
  const playerCategories = Object.values(mirroredCategories);
  const rows = await client.userTransaction.findMany({
    where: { userId, category: { in: [...Object.keys(mirroredCategories), ...playerCategories] } },
    select: { id: true, type: true, amount: true, category: true, metadata: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const players = rows.filter(r => !isGameSideRow(r.metadata));
  const taken = new Set();
  const hidden = [];
  for (const game of rows.filter(r => isGameSideRow(r.metadata))) {
    const mirrorCategory = mirroredCategories[game.category];
    let best = null;
    let bestGap = Infinity;
    for (const p of players) {
      const gap = Math.abs(p.createdAt.getTime() - game.createdAt.getTime());
      if (
        !taken.has(p.id) &&
        p.category === mirrorCategory &&
        p.amount === game.amount &&
        p.type !== game.type &&
        showIdOf(p.metadata) === showIdOf(game.metadata) &&
        gap <= sameMoveMs &&
        gap < bestGap
      ) {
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

/** The direction the player experienced: a game-side row runs the other way round. */
export function playerDirection(type, metadata) {
  if (!isGameSideRow(metadata)) {
    return type;
  }
  return type === 'credit' ? 'debit' : 'credit';
}
