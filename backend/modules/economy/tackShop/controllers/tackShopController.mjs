/**
 * Tack Shop Controller
 * Handles tack shop: listing inventory and purchasing items.
 *
 * Uses existing Horse.tack (Json) field — no schema changes required.
 *
 * Routes:
 *   GET  /api/tack-shop/inventory          → list available tack items
 *   POST /api/tack-shop/purchase           → buy an item into the inventory
 *   POST /api/tack-shop/unequip-decoration → remove a decorative item
 *
 * Tack does NOT degrade with use. The previous condition / repair system
 * was removed 2026-05-05 (Equoria-045l). Any *_condition values left in
 * existing Horse.tack JSON rows are harmless dead data — the scoring path
 * no longer reads them.
 */

import { randomUUID } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../../utils/userSettingsPaths.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../services/financialLedgerService.mjs';
import {
  findRepeatUnderLock,
  optionalKeyRefusal,
  purchaseMarkOf,
  sentRequestKey,
} from '../../services/purchaseRepeat.mjs';
// Equoria-q4uem.4 (WS4 S4): the tack catalog and the tack-bonus policy live in
// ../services/tackInventory.mjs (data/policy, not HTTP). Re-exported here so
// same-module importers and tests keep their existing specifiers.
import { tackInventory, tackEffectFields } from '../services/tackInventory.mjs';
import { tackCategoryLabel, withCategoryLabel } from '../services/tackBonusLabels.mjs';
import { authoredTackName } from '../services/craftedTackPort.mjs';
import { tackCountsIn } from '../services/tackWearRules.mjs';
export { tackInventory } from '../services/tackInventory.mjs';

// ── Category display configuration ──────────────────────────────────────────

const categoryDisplay = {
  saddle: 'Saddles & Harnesses',
  bridle: 'Bridles',
  halter: 'Halters',
  leadRope: 'Lead Ropes',
  saddlePad: 'Saddle Pads',
  legWraps: 'Leg Wraps & Boots',
  reins: 'Reins',
  girth: 'Girths',
  breastplate: 'Breastplates',
  decorative: 'Decorative & Parade',
};

/** The catalogue entry for an item id, or undefined. */
function catalogItem(itemId) {
  return tackInventory.find(item => item.id === itemId);
}

function decorationError(status, message) {
  return Object.assign(new Error(message), { decorationStatus: status });
}

function asTackObject(raw) {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function decorationsOf(rawTack) {
  const decorations = asTackObject(rawTack).decorations;
  return Array.isArray(decorations) ? decorations : [];
}

function inventoryOf(settings) {
  const inventory = asTackObject(settings).inventory;
  return Array.isArray(inventory) ? inventory : [];
}

/**
 * The owner's inventory after a decoration comes off `horseId`: every record of
 * it pointing at the horse is released; with none, one is derived. Shape and id
 * scheme match marketplace `deriveReturnedItem` and inventoryController's
 * tack-seed; ids stay unique because equip/unequip address records by id.
 */
function returnDecorationToInventory(inventory, horseId, itemId) {
  let released = false;
  const next = inventory.map(record => {
    const r = asTackObject(record);
    if (r.category === 'decorative' && r.itemId === itemId && r.equippedToHorseId === horseId) {
      released = true;
      return { ...record, equippedToHorseId: null };
    }
    return record;
  });
  if (released) {
    return next;
  }
  const taken = new Set(next.map(record => asTackObject(record).id).filter(Boolean));
  let id = `${horseId}-${itemId}`;
  for (let suffix = 2; taken.has(id); suffix += 1) {
    id = `${horseId}-${itemId}-${suffix}`;
  }
  const definition = catalogItem(itemId);
  return [
    ...next,
    {
      id,
      itemId,
      category: 'decorative',
      name: authoredTackName(itemId) ?? `Unnamed ${tackCategoryLabel('decorative').toLowerCase()}`,
      ...tackEffectFields(definition),
      quantity: 1,
      equippedToHorseId: null,
      equippedToHorseName: null,
    },
  ];
}

// ── Route handlers ──────────────────────────────────────────────────────────

/**
 * GET /api/tack-shop/inventory
 * Returns full catalog grouped by category.
 */
export async function getTackInventory(_req, res) {
  // Equoria-no441: each item carries its category's word beside the code.
  // Equoria-szhht: and `countsIn`, the shows where it adds points, from the
  // show scorer's own rule; the shop's discipline filter lists it only there.
  const visibleItems = tackInventory
    .filter(item => !item.isLegacyAlias && !item.monthlyThemeItem)
    .map(item => ({ ...withCategoryLabel(item), countsIn: tackCountsIn(item) }));
  const categories = {};
  for (const item of visibleItems) {
    const key = item.category;
    if (!categories[key]) {
      categories[key] = [];
    }
    categories[key].push(item);
  }

  res.status(200).json({
    success: true,
    message: 'Tack inventory retrieved successfully',
    data: {
      items: visibleItems,
      categories,
      categoryDisplayNames: categoryDisplay,
    },
  });
}

/**
 * The one tack debit: the buyer pays the item's cost and the coins go to the
 * burn account (money conservation, Equoria-kl16c). Both purchase paths call it
 * as their FIRST write, so the User row lock is taken before any horse row.
 */
function debitTackPurchase(tx, { userId, item, description, metadata }) {
  return debitMoneyOrThrow(tx, {
    userId,
    amount: item.cost,
    systemAccount: systemAccountBurn,
    category: 'tackPurchaseBurn',
    description,
    metadata,
  });
}

/** The inventory record of one shop purchase, as it is when it arrives. */
function boughtRecord(id, item) {
  return {
    id,
    itemId: item.id,
    category: item.category,
    name: item.name,
    ...tackEffectFields(item),
    quantity: 1,
    origin: 'shop',
    equippedToHorseId: null,
    equippedToHorseName: null,
  };
}

/**
 * Buy an item into the owner's inventory (owner ruling 2026-10-26, q78,
 * Equoria-dslww): the Tack Shop is just a place to buy things, so no horse is
 * involved. The item lands unequipped; equipping is /inventory/equip.
 *
 * Same shape as the Feed Shop purchase: the debit comes FIRST (its conditional
 * updateMany takes the User row lock), the inventory is read AFTER that lock and
 * only the `inventory` settings path is written, so concurrent purchases
 * serialise and none is lost. Debit, inventory record and ledger row commit or
 * unwind together.
 *
 * `requestKey` names one press of Buy: a repeat of a paid press is answered as
 * bought and nothing is written (purchaseRepeat.mjs, Equoria-vnu9z).
 */
async function purchaseIntoInventory(req, res, item, requestKey) {
  const userId = req.user.id;
  const purchaseMark = requestKey ? purchaseMarkOf(requestKey, item.id) : null;
  let remainingMoney;
  let record;
  let cost;
  let repeated;
  try {
    ({ remainingMoney, record, cost, repeated } = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const earlier = await findRepeatUnderLock(tx, {
          userId,
          category: 'tackPurchase',
          purchaseMark,
        });
        if (earlier) {
          const { money } = await tx.user.findUnique({
            where: { id: userId },
            select: { money: true },
          });
          return {
            remainingMoney: money,
            record: boughtRecord(earlier.metadata.purchaseAnswer.recordId, item),
            cost: earlier.amount,
            repeated: true,
          };
        }
        const moneyAfter = await debitTackPurchase(tx, {
          userId,
          item,
          description: `Tack purchase — ${item.name}`,
          metadata: { itemId: item.id, itemCategory: item.category },
        });
        const locked = await tx.user.findUnique({
          where: { id: userId },
          select: { settings: true },
        });
        const inventory = inventoryOf(locked?.settings).map(entry => ({ ...entry }));
        // One record per bought item, id unique (equip addresses records by id).
        const bought = boughtRecord(`shop-${randomUUID()}-${item.id}`, item);
        inventory.push(bought);
        await updateUserSettingsPaths(tx, userId, { set: { inventory } });
        await recordTransactionTx(tx, {
          userId,
          type: 'debit',
          amount: item.cost,
          category: 'tackPurchase',
          description: item.name,
          metadata: {
            itemId: item.id,
            category: item.category,
            ...(purchaseMark && { purchaseMark, purchaseAnswer: { recordId: bought.id } }),
          },
        });
        return { remainingMoney: moneyAfter, record: bought, cost: item.cost };
      }),
      { message: 'The tack shop is busy right now, please retry in a moment.' },
    ));
  } catch (txErr) {
    if (txErr instanceof InsufficientFundsError) {
      return res.status(400).json({
        success: false,
        message: `Insufficient funds. ${item.name} costs ${item.cost.toLocaleString('en-US')} EQ`,
        data: { required: item.cost },
      });
    }
    throw txErr;
  }

  if (!repeated) {
    logger.info(
      `[tackShopController] User ${userId} bought "${item.name}" into the inventory — cost ${cost}`,
    );
  }
  return res.status(200).json({
    success: true,
    message: `${item.name} purchased successfully`,
    data: { item, inventoryItem: record, cost, remainingMoney, ...(repeated && { repeated }) },
  });
}

/**
 * POST /api/tack-shop/purchase
 * Body: { itemId } — buys the item into the inventory. No horse is involved.
 * Header: Idempotency-Key (optional) names one press of Buy, so a repeat is not charged.
 */
export async function purchaseTackItem(req, res) {
  try {
    const { itemId } = req.body;
    const requestKey = sentRequestKey(req);
    const refusal = optionalKeyRefusal(requestKey);
    if (refusal) {
      return res
        .status(refusal.status)
        .json({ success: false, message: refusal.message, data: null });
    }

    const item = catalogItem(itemId);
    if (!item) {
      return res
        .status(404)
        .json({ success: false, message: 'Item not found in inventory', data: null });
    }
    // Monthly-theme items (q359) are offered by their theme, never by the shop.
    if (item.monthlyThemeItem) {
      return res
        .status(404)
        .json({ success: false, message: 'That item is not sold in the shop', data: null });
    }

    return await purchaseIntoInventory(req, res, item, requestKey);
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[tackShopController] purchaseTackItem error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to purchase tack item', data: null });
  }
}

/**
 * POST /api/tack-shop/unequip-decoration
 * Body: { horseId, itemId }
 *
 * Takes a decoration off Horse.tack.decorations[] and puts it back in the
 * owner's inventory. No coins move.
 *
 * Equoria-6p398.19: this used to delete the decoration outright, while a sale
 * returns the very same decoration to the seller's inventory
 * (marketplace horseTransferReconciliation.returnTackToSeller). It now follows
 * the sale: an inventory record already pointing at this horse is RELEASED
 * (`equippedToHorseId` -> null); a shop-bought decoration, which has no record,
 * gets one DERIVED in the `<horseId>-<itemId>` shape the sale and the
 * inventory tack-seed write.
 *
 * Concurrency and lock order: the inventory write (a compare-and-swap on the
 * array this request read, `inventory` path only) takes the User row lock
 * first; the horse's tack is re-read under that lock and written second with
 * an ownership guard, so neither a concurrent purchase nor a sale is lost.
 */
export async function unequipDecoration(req, res) {
  try {
    const userId = req.user.id;
    const { horseId, itemId } = req.body;

    const outcome = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const where = { id: horseId, userId };
        const horse = await tx.horse.findFirst({
          where,
          select: { id: true, name: true, tack: true },
        });
        if (!horse) {
          throw decorationError(404, 'Horse not found');
        }
        if (!decorationsOf(horse.tack).includes(itemId)) {
          throw decorationError(400, `Decoration "${itemId}" is not equipped on this horse`);
        }

        // USER row first.
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { settings: true },
        });
        const inventory = inventoryOf(user?.settings);
        const nextInventory = returnDecorationToInventory(inventory, horseId, itemId);
        const affected = await updateUserSettingsPaths(tx, userId, {
          set: { inventory: nextInventory },
          expect: { inventory: { equals: inventory, whenMissing: [] } },
        });
        if (affected !== 1) {
          throw decorationError(
            409,
            'Your inventory changed while this request was in flight. Please retry.',
          );
        }

        // HORSE row second, re-read under the User row lock taken above.
        const fresh = await tx.horse.findFirst({ where, select: { tack: true } });
        if (!fresh) {
          throw decorationError(404, 'Horse not found');
        }
        const currentTack = asTackObject(fresh.tack);
        const existing = decorationsOf(currentTack);
        if (!existing.includes(itemId)) {
          throw decorationError(400, `Decoration "${itemId}" is not equipped on this horse`);
        }
        const tack = { ...currentTack, decorations: existing.filter(id => id !== itemId) };
        if ((await tx.horse.updateMany({ where, data: { tack } })).count !== 1) {
          throw decorationError(404, 'Horse not found');
        }
        return { horse: { id: horseId, name: horse.name, tack } };
      }),
      { message: 'The tack shop is busy right now, please retry in a moment.' },
    );

    logger.info(
      `[tackShopController] User ${userId} unequipped decoration "${itemId}" from horse ${horseId} (returned to inventory)`,
    );

    res.status(200).json({
      success: true,
      message: 'Decoration removed successfully',
      data: { horse: outcome.horse, removedItemId: itemId },
    });
  } catch (error) {
    if (typeof error?.decorationStatus === 'number') {
      return res
        .status(error.decorationStatus)
        .json({ success: false, message: error.message, data: null });
    }
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[tackShopController] unequipDecoration error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to unequip decoration', data: null });
  }
}
