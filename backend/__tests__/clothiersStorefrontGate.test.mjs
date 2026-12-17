/**
 * Bridleway Clothiers storefront gate (Equoria-e31ko.4; avatar design draft X-04, D-06a,
 * D-13, X-03). The storefront sells only what the avatar catalog can draw, and nothing
 * is on sale until its piece and colors are released in a ready catalog. The gate runs
 * in check-avatar-assets.mjs; this file proves it passes on the real catalogs and fires
 * on each planted violation. Pure: no database.
 */

import { describe, it, expect } from '@jest/globals';
import { avatarCatalog } from '../modules/users/rules/avatarCatalog.mjs';
import { clothiersStorefront, storefrontView } from '../modules/economy/clothiers/services/clothiersStorefront.mjs';
import { checkClothiersStorefront } from '../../scripts/lib/clothiersStorefrontGate.mjs';

const labelOf = id => avatarCatalog.items.find(entry => entry.id === id)?.label;

/** A copy of the avatar catalog with everything released and `ready`. */
const releasedCatalog = () => ({
  ...avatarCatalog,
  ready: true,
  items: avatarCatalog.items.map(entry => ({ ...entry, released: true })),
  garmentColors: avatarCatalog.garmentColors.map(entry => ({ ...entry, released: true })),
});

const withPieces = pieces => ({ ...clothiersStorefront, pieces });
const firstOnSale = () => [{ ...clothiersStorefront.pieces[0], onSale: true }];

describe('the real Bridleway Clothiers storefront (Q-DESK-467)', () => {
  it('sells the six ruled show pieces, in the ruled order, at 500 coins each', () => {
    expect(clothiersStorefront.price).toBe(500);
    expect(clothiersStorefront.pieces.map(piece => labelOf(piece.item))).toEqual([
      'Show jacket',
      'Show shirt',
      'Breeches',
      'Tall boots',
      'Show helmet',
      'Show gloves',
    ]);
  });

  it('passes the gate against the real avatar catalog', () => {
    expect(checkClothiersStorefront({ catalog: avatarCatalog, storefront: clothiersStorefront })).toEqual([]);
  });

  it('has nothing on sale while no show-piece art exists, so the shop shows nothing', () => {
    expect(clothiersStorefront.pieces.filter(piece => piece.onSale)).toEqual([]);
    expect(storefrontView()).toEqual({ price: 500, pieces: [] });
  });
});

describe('checkClothiersStorefront fires on each planted violation', () => {
  const run = (storefront, catalog = avatarCatalog) => checkClothiersStorefront({ catalog, storefront });

  it('refuses a piece on sale while the catalog is not ready or the piece is not released', () => {
    const found = run(withPieces(firstOnSale()));
    expect(found.some(line => /on sale while the avatar catalog is not ready/.test(line))).toBe(true);
    expect(found.some(line => /on sale but the item is not released/.test(line))).toBe(true);
    expect(found.some(line => /on sale but color \w+ is not released/.test(line))).toBe(true);
  });

  it('accepts the same piece on sale once the catalog is ready and the piece and colors are released', () => {
    expect(run(withPieces(firstOnSale()), releasedCatalog())).toEqual([]);
  });

  it('refuses a piece on sale whose color is still unreleased in a ready catalog', () => {
    const catalog = releasedCatalog();
    const [piece] = firstOnSale();
    catalog.garmentColors = catalog.garmentColors.map(entry =>
      entry.id === piece.colors[0] ? { ...entry, released: false } : entry,
    );
    expect(run(withPieces([piece]), catalog)).toEqual([
      `clothiers piece ${piece.item} is on sale but color ${piece.colors[0]} is not released`,
    ]);
  });

  it('refuses an unknown item, a starter piece, a duplicate and a color the item does not come in', () => {
    const [jacket] = clothiersStorefront.pieces;
    const found = run(
      withPieces([
        { item: 'zzzzz9', colors: ['appst2'], onSale: false },
        { item: avatarCatalog.starterItems[0], colors: [avatarCatalog.items[0].colors[0]], onSale: false },
        jacket,
        jacket,
        { item: jacket.item, colors: ['ovrz2v', 'ovrz2v'], onSale: false },
      ]),
    );
    expect(found).toContain('clothiers piece zzzzz9 is not an avatar catalog item');
    expect(found).toContain(
      `clothiers piece ${avatarCatalog.starterItems[0]} is a free starter piece and cannot be sold`,
    );
    expect(found).toContain(`clothiers piece ${jacket.item} is listed twice`);
    expect(found).toContain(`clothiers piece ${jacket.item} lists a color twice`);
    // White is not a show-jacket color.
    expect(found).toContain(`clothiers piece ${jacket.item} lists color ovrz2v, which the item does not come in`);
  });

  it('refuses a price that is not a positive whole number', () => {
    expect(run({ ...clothiersStorefront, price: 0 })).toEqual([
      'clothiers: price 0 is not a positive whole number of coins',
    ]);
  });
});
