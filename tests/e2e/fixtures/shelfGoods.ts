/**
 * E2E fixture: players' crafted tack on the Tack Shop's shelf (Equoria-gvxke).
 *
 * The pieces are crafted and listed over the real API, as a player does it. Only what takes
 * weeks of play (coins, materials, themed pieces, a grown workshop) is written straight into
 * the test database.
 */

import { randomUUID } from 'crypto';
import { expect } from '@playwright/test';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';
import { addEarlierCrafts } from './craftedPieces';
import type { SeededPlayerSession } from './seededPlayer';
import { giveThemedPieces } from './themedPieces';

type UserPrisma = {
  user: {
    findUniqueOrThrow: (_a: {
      where: { id: string };
    }) => Promise<{ settings: Record<string, unknown> | null }>;
    update: (_a: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
};

/** The longest price a seller can ask, so the Buy and Take back rows are at their widest. */
const price = 9_999_999;

async function post(player: SeededPlayerSession, url: string, data: object): Promise<void> {
  const response = await player.request.post(url, {
    data,
    headers: { 'X-CSRF-Token': player.csrfToken, 'Idempotency-Key': randomUUID() },
  });
  expect(response.ok(), `POST ${url} ${response.status()}: ${await response.text()}`).toBe(true);
}

/** Coins, a grown workshop and materials, then the named pieces crafted at it. */
async function craftPieces(player: SeededPlayerSession, recipes: string[]): Promise<void> {
  const prisma = (await loadE2ePrisma()) as UserPrisma;
  const where = { id: player.userId };
  const { settings } = await prisma.user.findUniqueOrThrow({ where });
  const craftingMaterials = { leather: 20, cloth: 20, dye: 20, metal: 20, thread: 20 };
  await prisma.user.update({
    where,
    data: { money: 100_000, settings: { ...settings, craftingMaterials } },
  });
  await addEarlierCrafts(player.userId, 30);
  await giveThemedPieces(player.userId, 'starlightSilver', 20);
  let have = 20;
  for (const recipeId of recipes) {
    const themed = recipeId.endsWith('-starlightSilver');
    await post(player, '/api/v1/crafting/craft', { recipeId, ...(themed ? { have } : {}) });
    // A Precision Bridle takes five pieces of its material.
    if (themed) have -= 5;
  }
}

/** Put one of the player's pieces of each named good on the shelf. */
async function listPieces(player: SeededPlayerSession, names: string[]): Promise<void> {
  const response = await player.request.get('/api/v1/shop-shelves/tack-shop');
  const { data } = (await response.json()) as {
    data: { sellable: { inventoryItemId: string; name: string }[] };
  };
  for (const name of names) {
    const piece = data.sellable.find((entry) => entry.name === name);
    expect(piece, `a ${name} to sell`).toBeTruthy();
    await post(player, '/api/v1/shop-shelves/list', {
      inventoryItemId: piece!.inventoryItemId,
      price,
    });
  }
}

/**
 * Another player's goods on the shelf; and for the viewer one piece of their own on it,
 * more left to sell, and feed in the barn.
 */
export async function stockPlayerShelf(
  viewer: SeededPlayerSession,
  seller: SeededPlayerSession
): Promise<void> {
  await craftPieces(seller, ['precision-bridle', 'overlay-saddle-pad', 'basic-halter']);
  await listPieces(seller, [
    'Artisan Precision Bridle',
    'Artisan Saddle Pad',
    'Handcrafted Halter',
  ]);
  // The themed bridle cannot be sold; it is the longest name in the Inventory and on Equip.
  await craftPieces(viewer, [
    'precision-bridle-starlightSilver',
    'precision-bridle',
    'precision-bridle',
    'basic-halter',
    'cloth-blanket',
  ]);
  await listPieces(viewer, ['Artisan Precision Bridle']);
  await post(viewer, '/api/v1/feed-shop/purchase', { feedTier: 'basic', packs: 1 });
}
