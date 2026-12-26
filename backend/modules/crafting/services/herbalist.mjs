/**
 * The Herbalist's work: gathering plants once a day and making herbs from them (Equoria-t4ekc.1;
 * owner rulings Q-DESK-956, 959 to 963, 978 and 1136, all A).
 *
 * Plants are counts in `User.settings.herbPlants`; `herbGatheredOn` is the Eastern day of the last
 * gather, as text. Losing the job or Premium keeps the plants and stops the work.
 *
 * Lock order: the User row, then (in the debit) the burn account, as a craft takes them. The clock,
 * the job and the plants are read once that row is held. Never lock a horse, the job or the
 * membership here: undoing an outage repair takes horses before jobs and memberships.
 */

import { randomUUID } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import {
  assertShownPrice,
  debitMoneyOrThrow,
  findEarlierPurchase,
  herbCategory,
  holdsJob,
  InsufficientFundsError,
  purchaseMarkOf,
  recordTransactionTx,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { herbPlants, herbRecipes, plantsPerGather } from '../data/herbRecipes.mjs';

/** The player's ledger category. Not `crafting`: those rows are pieces made at the workshop. */
const makingCategory = 'herbMaking';

const refusals = Object.freeze({
  notHerbalist: { status: 403, message: 'Only a Herbalist can do this.' },
  gatheredToday: { status: 409, message: 'You have gathered today. Come back tomorrow.' },
  unknownItem: { status: 404, message: "That isn't something a Herbalist makes." },
  stockChanged: { status: 409, message: 'Your plants just changed. Here is what you have now.' },
  notEnoughPlants: { status: 400, message: "You don't have enough plants for that." },
  insufficientFunds: { status: 400, message: 'Not enough EQ for that.' },
});

/** Work turned down; nothing changed. `message` is for the player. */
export class HerbalistRefusedError extends Error {
  /**
   * @param {keyof typeof refusals} code
   * @param {Record<string, number>} [held] the plants held, when the player should see them
   */
  constructor(code, held) {
    super(refusals[code].message);
    this.name = 'HerbalistRefusedError';
    this.code = code;
    this.status = refusals[code].status;
    if (held) {
      this.plants = namedPlants(held);
    }
  }
}

/** How many of each plant a player holds. Anything stored that is not a count is 0. */
function plantsHeld(settings) {
  const stored = settings?.herbPlants;
  return Object.fromEntries(
    herbPlants.map(({ key }) => {
      const count = stored?.[key];
      return [key, Number.isSafeInteger(count) && count > 0 ? count : 0];
    }),
  );
}

/** Plant counts as a page reads them, in the plants' own order. */
function namedPlants(counts) {
  return herbPlants
    .filter(({ key }) => Object.hasOwn(counts, key))
    .map(({ key, name }) => ({ key, name, quantity: counts[key] }));
}

const hasGathered = (settings, now) => settings?.herbGatheredOn === gameDateKey(now);

/** Lock the player's User row, then read the clock and what the work depends on. */
async function lockPlayerTx(tx, userId, now) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  const moment = now ?? new Date();
  const player = await tx.user.findUnique({
    where: { id: userId },
    select: { money: true, settings: true },
  });
  return {
    moment,
    money: player?.money,
    settings: player?.settings,
    held: plantsHeld(player?.settings),
    isHerbalist: await holdsJob(tx, userId, 'herbalist', moment),
  };
}

async function writeSettingsTx(tx, userId, set) {
  if ((await updateUserSettingsPaths(tx, userId, { set })) !== 1) {
    throw new Error("The Herbalist's work was not written");
  }
}

/**
 * What the Herbalist's page shows. A plain read; the plants are named also when the job has stopped.
 * @param {string} userId
 * @param {{ now?: Date }} [options] never from a request
 */
export async function readHerbalist(userId, { now = new Date() } = {}) {
  const player = await prisma.user.findUnique({
    where: { id: userId },
    select: { settings: true },
  });
  return {
    isHerbalist: await holdsJob(prisma, userId, 'herbalist', now),
    gatheredToday: hasGathered(player?.settings, now),
    plants: namedPlants(plantsHeld(player?.settings)),
    items: herbRecipes.map(({ itemId, name, fee, plants }) => ({
      itemId,
      name,
      fee,
      plants: namedPlants(plants),
    })),
  };
}

/**
 * Gather today's plants: free, once per Eastern day.
 * @param {string} userId
 * @param {{ now?: Date, rng?: () => number }} [options] never from a request. Without `now` the
 *   clock is read once the player is locked, so a gather that waits past midnight is the new day's.
 * @returns {Promise<{ found: object[], plants: object[], gatheredToday: true }>}
 * @throws {HerbalistRefusedError}
 */
export async function gatherPlants(userId, { now, rng = Math.random } = {}) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const { moment, settings, held, isHerbalist } = await lockPlayerTx(tx, userId, now);
      if (!isHerbalist) {
        throw new HerbalistRefusedError('notHerbalist');
      }
      if (hasGathered(settings, moment)) {
        throw new HerbalistRefusedError('gatheredToday', held);
      }

      const found = {};
      for (let drawn = 0; drawn < plantsPerGather; drawn += 1) {
        const { key } = herbPlants[Math.floor(rng() * herbPlants.length)];
        found[key] = (found[key] ?? 0) + 1;
        held[key] += 1;
      }
      await writeSettingsTx(tx, userId, {
        herbPlants: held,
        herbGatheredOn: gameDateKey(moment),
      });
      return { found: namedPlants(found), plants: namedPlants(held), gatheredToday: true };
    }),
  );
}

/**
 * Make one herb: its plants and its fee go, and one inventory record comes, all or nothing.
 *
 * `have` is the count of each of the herb's plants that the page was showing and `price` the fee on
 * its button; any other is refused before coins move. `requestKey` names one press: a repeat of a
 * press that made its herb is answered as made, without the item (economy's purchaseRepeat.mjs).
 * The counts alone miss a repeat sent after a gather has brought the same plants back.
 *
 * @param {{ userId: string, itemId: unknown, have: unknown, price: unknown, requestKey?: string }}
 *   making `itemId`, `have` and `price` come straight from the request and are checked here
 * @param {{ now?: Date }} [options] never from a request
 * @returns {Promise<{ name: string, item?: object, plants: object[], newBalance: number }>}
 * @throws {HerbalistRefusedError | import('../../economy/index.mjs').PriceChangedError}
 */
export async function makeHerb({ userId, itemId, have, price, requestKey }, { now } = {}) {
  const recipe = herbRecipes.find(herb => herb.itemId === itemId);
  if (!recipe) {
    throw new HerbalistRefusedError('unknownItem');
  }
  const { name, fee } = recipe;
  const needed = Object.entries(recipe.plants);
  const purchaseMark = requestKey ? purchaseMarkOf(requestKey, itemId) : null;

  try {
    return await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const player = await lockPlayerTx(tx, userId, now);
        const { moment, settings, held, isHerbalist } = player;
        // Before every check: whatever has changed since, this press is already paid.
        if (
          purchaseMark &&
          (await findEarlierPurchase(tx, { userId, category: makingCategory, purchaseMark }))
        ) {
          return { name, plants: namedPlants(held), newBalance: player.money };
        }
        if (!isHerbalist) {
          throw new HerbalistRefusedError('notHerbalist');
        }
        if (needed.some(([plant]) => have?.[plant] !== held[plant])) {
          throw new HerbalistRefusedError('stockChanged', held);
        }
        if (needed.some(([plant, count]) => held[plant] < count)) {
          throw new HerbalistRefusedError('notEnoughPlants', held);
        }
        assertShownPrice(price, fee);

        const newBalance = await debitMoneyOrThrow(tx, {
          userId,
          amount: fee,
          systemAccount: systemAccountBurn,
          category: 'herbMakingBurn',
          description: `Herbalist fee: ${name}`,
          metadata: { itemId },
        });
        await recordTransactionTx(tx, {
          userId,
          type: 'debit',
          amount: fee,
          category: makingCategory,
          description: `Made ${name}`,
          metadata: { itemId, ...(purchaseMark ? { purchaseMark } : {}) },
        });

        for (const [plant, count] of needed) {
          held[plant] -= count;
        }
        // One record per herb: a shelf takes a whole record.
        const item = {
          id: `herb-${randomUUID()}-${itemId}`,
          itemId,
          category: herbCategory,
          name,
          quantity: 1,
          origin: 'crafted',
          craftedAt: moment.toISOString(),
          equippedToHorseId: null,
          equippedToHorseName: null,
        };
        const inventory = Array.isArray(settings?.inventory) ? settings.inventory : [];
        await writeSettingsTx(tx, userId, { herbPlants: held, inventory: [...inventory, item] });
        return { name, item, plants: namedPlants(held), newBalance };
      }),
    );
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      throw new HerbalistRefusedError('insufficientFunds');
    }
    throw error;
  }
}
