/**
 * Inventory Controller
 * Manages the player's owned items and equipped tack on horses.
 *
 * Data model (no schema migration required):
 *   - User.settings.inventory  → Array of owned inventory items
 *   - Horse.tack               → { saddle?: string, bridle?: string } — equipped items
 *
 * Routes:
 *   GET  /api/inventory         → list all owned items with equipped state
 *   POST /api/inventory/equip   → equip item to a horse
 *   POST /api/inventory/unequip → remove item from a horse
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { updateUserSettingsPaths } from '../../../../utils/userSettingsPaths.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { liveHorseAgeYears } from '../../../../utils/horseAge.mjs';
import { tackInventory } from '../../tackShop/controllers/tackShopController.mjs';
import { tackEffectFields } from '../../tackShop/services/tackInventory.mjs';
import { tackCategoryLabel, withCategoryLabel } from '../../tackShop/services/tackBonusLabels.mjs';
import {
  authoredTackName,
  withCurrentTackEffect,
} from '../../tackShop/services/craftedTackPort.mjs';
import { tackAgeRefusal, tackEquipRefusal } from '../../tackShop/services/tackWearRules.mjs';
import { decorationPlaceRefusal } from '../../tackShop/services/paradeDecorationPlaces.mjs';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The shop catalogue entry for a tack item id, or undefined. */
const catalogEntry = itemId => tackInventory.find(entry => entry.id === itemId);

/**
 * Read inventory array from User.settings, defaulting to empty array.
 * @param {object|null} settings - User.settings JSON value
 * @returns {Array}
 */
function getInventoryFromSettings(settings) {
  if (!settings || typeof settings !== 'object') {
    return [];
  }
  const inv = settings.inventory;
  return Array.isArray(inv) ? inv : [];
}

/**
 * Derive inventory from horses' tack fields when no inventory is recorded.
 * Called on first-ever inventory GET so existing purchases are surfaced.
 * Returns an array of InventoryItem objects.
 *
 * This record shape and the `<horseId>-<itemId>` id scheme are also what
 * `marketplace/services/horseTransferReconciliation.returnTackToSeller` writes
 * when a sale hands shop-bought tack back to the seller (Equoria-6p398.12).
 * Keep the two in step: a divergence would give the same physical item two
 * different records depending on which path surfaced it first.
 *
 * @param {Array} horses - User's horses with tack field
 */
function deriveInventoryFromHorseTack(horses) {
  const items = [];
  for (const horse of horses) {
    const tack = typeof horse.tack === 'object' && horse.tack !== null ? horse.tack : {};
    for (const itemId of Object.values(tack)) {
      if (!itemId) {
        continue;
      }
      const def = catalogEntry(itemId);
      if (!def) {
        continue;
      }
      items.push({
        id: `${horse.id}-${itemId}`,
        itemId: def.id,
        category: def.category,
        name: def.name,
        ...tackEffectFields(def),
        quantity: 1,
        equippedToHorseId: horse.id,
        equippedToHorseName: horse.name,
      });
    }
  }
  return items;
}

/**
 * The record for a shop-bought item a replacement pushes off a horse (Equoria-063xk):
 * the shop purchase used to write only `Horse.tack` (until 2026-10-26; older horses still carry it), so overwriting the slot would destroy
 * a paid-for item. Same shape and `<horseId>-<itemId>` id scheme as the sale path
 * (marketplace `deriveReturnedItem`); ids stay unique because equip addresses by id.
 * Equoria-6b1gi: the record is named as the horse page Tack tab names the item
 * (authoredTackName: catalogue, legacy alias, monthly theme or crafting recipe),
 * and an id the game no longer knows reads "Unnamed <slot>", never the id
 * (owner ruling 2026-10-23: players never see code names).
 */
function recordForDisplacedTack(horseId, category, itemId, inventory) {
  const taken = new Set(inventory.map(record => record.id).filter(Boolean));
  let id = `${horseId}-${itemId}`;
  for (let suffix = 2; taken.has(id); suffix += 1) {
    id = `${horseId}-${itemId}-${suffix}`;
  }
  const definition = catalogEntry(itemId);
  return {
    id,
    itemId,
    category: definition?.category ?? category,
    name: authoredTackName(itemId) ?? `Unnamed ${tackCategoryLabel(category).toLowerCase()}`,
    bonus: definition?.bonus ?? null,
    quantity: 1,
    equippedToHorseId: null,
    equippedToHorseName: null,
  };
}

/**
 * Enrich inventory items with horse name for equippedToHorseId lookups.
 * @param {Array} inventory - raw inventory from User.settings
 * @param {Array} horses - User's horses array
 */
function enrichInventory(inventory, horses) {
  return inventory.map(rawItem => {
    // An item's effect text always comes from its definition, the catalogue or
    // (Equoria-szhht) its crafting recipe, so wording stored before the owner's
    // tack rulings never reaches the client (q32).
    // Equoria-no441: the category's word travels beside its code.
    const item = withCategoryLabel(withCurrentTackEffect(rawItem));
    if (item.equippedToHorseId) {
      const horse = horses.find(h => h.id === item.equippedToHorseId);
      return { ...item, equippedToHorseName: horse ? horse.name : null };
    }
    return { ...item, equippedToHorseName: null };
  });
}

/**
 * Read a Prisma Json value as a plain object (CONTRIBUTING.md JSONB guard).
 * @param {unknown} raw
 * @returns {object}
 */
function asObject(raw) {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/**
 * The `Horse.tack` key a category writes to.
 *
 * Decorative items are ADDITIVE and live in the `decorations` array, not in a
 * `decorative` slot: `tackShopController.unequipDecoration` reads
 * `tack.decorations` and nothing else. Writing a decoration to
 * `tack.decorative` — which this file did before Equoria-6p398.12 — produced an
 * item that was equipped, invisible to the shop's remove endpoint.
 */
const decorativeCategory = 'decorative';
const decorationsKey = 'decorations';

/** Read `tack.decorations` as an array of item ids. */
function readDecorations(tack) {
  return Array.isArray(tack[decorationsKey]) ? tack[decorationsKey] : [];
}

/**
 * Put an item on a horse's tack document.
 *
 * @param {object} tack - the horse's current tack (already object-guarded)
 * @param {{category: string, itemId: string}} item
 */
function withTackItem(tack, item) {
  if (item.category === decorativeCategory) {
    const decorations = readDecorations(tack);
    return decorations.includes(item.itemId)
      ? { ...tack }
      : { ...tack, [decorationsKey]: [...decorations, item.itemId] };
  }
  // The show-score bonus is read from the item in the slot
  // (competition/rules/tackScoring.mjs), so nothing numeric is stored beside it
  // (Equoria-lsudd).
  return { ...tack, [item.category]: item.itemId };
}

/**
 * Take an item off a horse's tack document.
 *
 * @param {object} tack - the horse's current tack (already object-guarded)
 * @param {{category: string, itemId: string}} item
 */
function withoutTackItem(tack, item) {
  const next = { ...tack };
  if (item.category === decorativeCategory) {
    next[decorationsKey] = readDecorations(tack).filter(id => id !== item.itemId);
    if (next[decorationsKey].length === 0) {
      delete next[decorationsKey];
    }
    return next;
  }
  delete next[item.category];
  return next;
}

/** Build an error the catch blocks below turn into a specific HTTP status. */
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Message used when a concurrent writer changed `settings.inventory` between
 * this request's read and its write. Rejecting is the only honest outcome:
 * continuing would silently discard the other writer's change (the Finding 1
 * defect) — the player simply retries against fresh state.
 */
const inventoryConflict = 'Your inventory changed while this request was in flight. Please retry.';

/**
 * Compare-and-swap `settings.inventory` from `current` to `next`, `inventory` path
 * only. A concurrent writer changed the array when no row is affected, and the
 * request is rejected rather than the other writer's change discarded.
 */
async function swapInventory(tx, userId, current, next) {
  const affected = await updateUserSettingsPaths(tx, userId, {
    set: { inventory: next },
    expect: { inventory: { equals: current, whenMissing: [] } },
  });
  if (affected !== 1) {
    throw httpError(409, inventoryConflict);
  }
}

/**
 * Apply a horse tack change, guarded on CURRENT ownership.
 *
 * `req.horse`/an earlier read proves ownership at READ time only. A horse sold
 * or transferred between the read and this write must not be re-tacked by its
 * former owner, so ownership is re-asserted in the WHERE clause and an
 * affected-row count other than 1 aborts the whole transaction.
 *
 * @param {object} tx - the surrounding interactive transaction client
 * @param {string} userId
 * @param {{id: number, tack: object}} change
 */
async function applyTackChange(tx, userId, change) {
  const { count } = await tx.horse.updateMany({
    where: { id: change.id, userId },
    data: { tack: change.tack },
  });
  if (count !== 1) {
    throw httpError(409, 'That horse is no longer yours. Please reload your stable.');
  }
}

/**
 * Read the current tack of the named horses that `userId` still owns.
 * @param {object} tx
 * @param {string} userId
 * @param {Array<number|null>} horseIds - nulls are ignored
 * @returns {Promise<Map<number, object>>} horse id -> object-guarded tack
 */
async function readOwnedTack(tx, userId, horseIds) {
  const ids = horseIds.filter(id => id !== null && id !== undefined);
  const rows = await tx.horse.findMany({
    where: { id: { in: ids }, userId },
    select: { id: true, tack: true },
  });
  return new Map(rows.map(row => [row.id, asObject(row.tack)]));
}

// ── Controllers ───────────────────────────────────────────────────────────────

/**
 * GET /api/inventory
 * Returns the authenticated user's inventory with equipped state.
 */
export async function getInventory(req, res) {
  try {
    const userId = req.user.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        settings: true,
        horses: { select: { id: true, name: true, tack: true } },
      },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found', data: null });
    }

    let inventory = getInventoryFromSettings(user.settings);

    // First-time seed: derive from existing horse tack purchases
    if (inventory.length === 0 && user.horses.some(h => h.tack && Object.keys(h.tack).length > 0)) {
      inventory = deriveInventoryFromHorseTack(user.horses);

      // Persist the derived inventory so equip/unequip work from now on. The
      // seed is KEPT (not removed): equip/unequip address items by their
      // inventory record id, so a legacy account whose only evidence of a tack
      // purchase is `horse.tack` would otherwise be unable to move that item
      // ever again. It is made SAFE instead — Finding 1's requirement that an
      // ordinary read can never undo a completed claim:
      //   * `jsonb_set` on the `inventory` path only, so `lastWeeklyClaimDate`
      //     and every other key keep their committed values;
      //   * a compare-and-swap on `inventory` so this write applies only while
      //     inventory is still absent/empty. If a concurrent purchase, craft or
      //     a parallel GET seeded it first, zero rows are affected and this
      //     request returns what it derived without overwriting anything.
      const seeded = await updateUserSettingsPaths(prisma, userId, {
        set: { inventory },
        expect: { inventory: { equals: [], whenMissing: [] } },
      });

      if (seeded === 1) {
        logger.info(
          `[inventoryController] Seeded inventory for user ${userId} from horse tack data`,
        );
      } else {
        logger.info(
          `[inventoryController] Skipped inventory tack-seed for user ${userId}; inventory changed concurrently`,
        );
      }
    }

    const enriched = enrichInventory(inventory, user.horses);

    res.status(200).json({
      success: true,
      message: 'Inventory retrieved successfully',
      data: { items: enriched, total: enriched.length },
    });
  } catch (error) {
    logger.error(`[inventoryController] getInventory error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve inventory', data: null });
  }
}

/**
 * POST /api/inventory/equip
 * Body: { inventoryItemId: string, horseId: number }
 * Equips the item to the specified horse.
 */
export async function equipItem(req, res) {
  try {
    const userId = req.user.id;
    const { inventoryItemId, horseId } = req.body;

    // Equoria-6p398.1 / Equoria-q9nqm: ownership checks, the inventory
    // decision, the previous-horse tack change, the target-horse tack change
    // and the persisted item placement all live in ONE transaction, and the
    // settings write touches only the `inventory` path.
    const outcome = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            settings: true,
            // age and dateOfBirth: the Foal Halter's age limit (Equoria-szhht).
            horses: {
              select: { id: true, name: true, tack: true, age: true, dateOfBirth: true },
            },
          },
        });

        if (!user) {
          throw httpError(404, 'User not found');
        }

        const inventory = getInventoryFromSettings(user.settings);
        const itemIndex = inventory.findIndex(i => i.id === inventoryItemId);

        if (itemIndex === -1) {
          throw httpError(404, 'Inventory item not found');
        }

        const horse = user.horses.find(h => h.id === horseId);
        if (!horse) {
          throw httpError(404, 'Horse not found or not owned');
        }

        const item = inventory[itemIndex];

        // Equoria-szhht: an age-limited item (the Foal Halter) is refused on an older horse,
        // and (Equoria-e31ko.1, X-02a) anything that is not tack is refused, before anything
        // is written.
        const refused =
          tackEquipRefusal(item.category) ??
          tackAgeRefusal(catalogEntry(item.itemId), liveHorseAgeYears(horse));
        if (refused) {
          throw httpError(400, refused);
        }

        // Update inventory record — set new item, clear any other same-category
        // item that was pointing at the same horse (stale after the swap).
        // Decorative items are exempt: they stack in `tack.decorations`, so a
        // second ribbon does not displace the first.
        const updatedInventory = inventory.map((i, idx) => {
          if (idx === itemIndex) {
            return { ...i, equippedToHorseId: horseId };
          }
          if (
            item.category !== decorativeCategory &&
            i.category === item.category &&
            i.equippedToHorseId === horseId
          ) {
            return { ...i, equippedToHorseId: null };
          }
          return i;
        });

        // USER row first (repository lock ordering: User -> Horse). The
        // compare-and-swap on `inventory` is the linearisation point: a
        // concurrent equip of the SAME item to another horse changed the array,
        // so exactly one of the two can affect a row. The loser rejects here,
        // BEFORE any horse tack is written — which is what stops one item from
        // conferring its bonus on two horses.
        await swapInventory(tx, userId, inventory, updatedInventory);

        // HORSE rows second, in ascending primary-key order. Equoria-5gjnz: the
        // tack is re-read NOW, under the User row lock the write above took.
        // Every User-first tack writer (shop purchase, sale, the other equip
        // paths) is serialised behind that lock, so this read cannot be the
        // stale pre-purchase document the top-of-tx read may be.
        const prevHorseId =
          item.equippedToHorseId && item.equippedToHorseId !== horseId
            ? item.equippedToHorseId
            : null;
        const freshTack = await readOwnedTack(tx, userId, [horseId, prevHorseId]);
        const tackChanges = [];
        if (prevHorseId && freshTack.has(prevHorseId)) {
          tackChanges.push({
            id: prevHorseId,
            tack: withoutTackItem(freshTack.get(prevHorseId), item),
          });
        }
        if (!freshTack.has(horseId)) {
          throw httpError(409, 'That horse is no longer yours. Please reload your stable.');
        }
        // Equoria-uhk47 (B-9): a horse wears at most four Parade items, Glitter Spray
        // counted while its week runs. Read on the fresh tack, so a refusal rolls back
        // the inventory write above.
        if (item.category === decorativeCategory) {
          const placeRefusal = decorationPlaceRefusal(
            freshTack.get(horseId),
            item.itemId,
            new Date(),
          );
          if (placeRefusal) {
            throw httpError(400, placeRefusal);
          }
        }
        const updatedTack = withTackItem(freshTack.get(horseId), item);
        tackChanges.push({ id: horseId, tack: updatedTack });
        tackChanges.sort((a, b) => a.id - b.id);

        // Equoria-063xk: a shop-bought item in the replaced slot has no record to
        // release and would vanish with the overwrite, so it gets one, as a sale gives
        // it. An item with a record on this horse was released by the clear above.
        // A decoration goes into `tack.decorations`, never into a slot.
        const displacedId = freshTack.get(horseId)[item.category];
        let finalInventory = updatedInventory;
        if (
          updatedTack[item.category] === item.itemId &&
          typeof displacedId === 'string' &&
          displacedId !== '' &&
          !inventory.some(
            i =>
              i.category === item.category &&
              i.itemId === displacedId &&
              i.equippedToHorseId === horseId,
          )
        ) {
          finalInventory = [
            ...updatedInventory,
            recordForDisplacedTack(horseId, item.category, displacedId, updatedInventory),
          ];
          // The User row is already locked; swap against the array the write above made.
          await swapInventory(tx, userId, updatedInventory, finalInventory);
        }

        for (const change of tackChanges) {
          await applyTackChange(tx, userId, change);
        }

        return { user, horse, item, itemIndex, updatedInventory: finalInventory, updatedTack };
      }),
      { message: 'Inventory is busy right now, please retry in a moment.' },
    );

    const { user, horse, item, itemIndex, updatedInventory, updatedTack } = outcome;

    logger.info(
      `[inventoryController] User ${userId} equipped "${item.name}" (${inventoryItemId}) to horse ${horseId}`,
    );

    const enriched = enrichInventory(updatedInventory, [
      ...user.horses.map(h => (h.id === horseId ? { ...h, tack: updatedTack } : h)),
    ]);

    res.status(200).json({
      success: true,
      message: `${item.name} equipped to ${horse.name}`,
      data: { items: enriched, equippedItem: enriched[itemIndex] },
    });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[inventoryController] equipItem error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to equip item', data: null });
  }
}

/**
 * POST /api/inventory/unequip
 * Body: { inventoryItemId: string }
 * Removes the item from whatever horse it is currently equipped to.
 */
export async function unequipItem(req, res) {
  try {
    const userId = req.user.id;
    const { inventoryItemId } = req.body;

    const outcome = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            settings: true,
            horses: { select: { id: true, name: true, tack: true } },
          },
        });

        if (!user) {
          throw httpError(404, 'User not found');
        }

        const inventory = getInventoryFromSettings(user.settings);
        const itemIndex = inventory.findIndex(i => i.id === inventoryItemId);

        if (itemIndex === -1) {
          throw httpError(404, 'Inventory item not found');
        }

        const item = inventory[itemIndex];

        if (!item.equippedToHorseId) {
          throw httpError(400, 'Item is not currently equipped');
        }

        const updatedInventory = inventory.map((i, idx) =>
          idx === itemIndex ? { ...i, equippedToHorseId: null } : i,
        );

        // USER row first, `inventory` path only, guarded on the array this
        // request read (same reasoning as equipItem).
        await swapInventory(tx, userId, inventory, updatedInventory);

        // HORSE row second. A horse the user no longer owns is not in
        // `user.horses`, so its tack is left alone — the inventory record is
        // still cleared, but a former owner never writes a stranger's horse.
        //
        // Equoria-6p398.12 closed the path that used to make this ordinary: a
        // SALE now strips the horse's tack and releases the seller's records
        // inside the buy transaction, so a record can no longer be left
        // pointing at a horse that changed hands. Reaching this branch means
        // some OTHER ownership-detaching path (GDPR anonymisation, an admin
        // move) left the two representations disagreeing. Clearing the record
        // is still right — it is the only way the player recovers the item —
        // but the disagreement is real state and is recorded rather than
        // passed over in silence.
        // The tack is read after the User-row write (Equoria-5gjnz, as equipItem).
        const freshTack = await readOwnedTack(tx, userId, [item.equippedToHorseId]);
        if (freshTack.has(item.equippedToHorseId)) {
          await applyTackChange(tx, userId, {
            id: item.equippedToHorseId,
            tack: withoutTackItem(freshTack.get(item.equippedToHorseId), item),
          });
        } else {
          logger.warn(
            `[inventoryController] User ${userId} unequipped "${inventoryItemId}" from horse ` +
              `${item.equippedToHorseId}, which they no longer own; the item stays on that ` +
              'horse’s tack. Expected only from a non-sale ownership change (Equoria-6p398.12).',
          );
        }

        return { user, item, itemIndex, updatedInventory };
      }),
      { message: 'Inventory is busy right now, please retry in a moment.' },
    );

    const { user, item, itemIndex, updatedInventory } = outcome;

    logger.info(
      `[inventoryController] User ${userId} unequipped "${item.name}" (${inventoryItemId})`,
    );

    const enriched = enrichInventory(updatedInventory, user.horses);

    res.status(200).json({
      success: true,
      message: `${item.name} unequipped`,
      data: { items: enriched, unequippedItem: enriched[itemIndex] },
    });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[inventoryController] unequipItem error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to unequip item', data: null });
  }
}
