/**
 * Starter avatar catalog, validator and public projection (Equoria-e31ko.1; design
 * draft D-04, D-04a, D-04b, D-05, D-06, D-09, D-10, D-13, R-07, R-12).
 *
 * Pure rules: no database. The save service and routes that use them need the
 * `User.avatar` column (B3), which is not built yet.
 */

import { describe, it, expect } from '@jest/globals';
import { avatarArtNeeded, avatarCatalog, avatarDrawOrder, avatarSlots } from '../rules/avatarCatalog.mjs';
import { toClientCatalog } from '../rules/avatarCatalogView.mjs';
import { avatarDocumentMaxBytes, avatarRefusals, validateAvatarDocument } from '../rules/avatarValidation.mjs';
import { toPublicAvatar } from '../rules/avatarPublicView.mjs';
import { avatarTestCatalog, testLook } from './fixtures/avatarTestCatalog.mjs';

const catalog = avatarTestCatalog;
const ownedJacket = { id: 'attire0a1b2c3d4e', itemId: 'tshow1', color: 'tcol02' };

function expectRefused(result, reason) {
  expect(result).toEqual({ ok: false, reason, message: avatarRefusals[reason] });
}

function releasedCopy(source) {
  const release = list => list.map(entry => ({ ...entry, released: true }));
  return {
    ...source,
    ready: true,
    bases: release(source.bases),
    skinTones: release(source.skinTones),
    eyeColors: release(source.eyeColors),
    hairStyles: release(source.hairStyles),
    hairLengths: release(source.hairLengths),
    hairColors: release(source.hairColors),
    garmentColors: release(source.garmentColors),
    items: release(source.items),
  };
}

describe('avatar catalog (D-06, D-13)', () => {
  const lists = [
    'bases',
    'skinTones',
    'eyeColors',
    'hairStyles',
    'hairLengths',
    'hairColors',
    'garmentColors',
    'items',
  ];
  const allOptions = lists.flatMap(name => avatarCatalog[name]);

  it('is not ready and offers nothing released before the art lands', () => {
    expect(avatarCatalog.ready).toBe(false);
    expect(allOptions.filter(entry => entry.released)).toEqual([]);
  });

  it('uses opaque six-character ids, unique across the whole catalog', () => {
    const ids = allOptions.map(entry => entry.id);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]{6}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every option an authored label and every swatch a hex color', () => {
    for (const entry of allOptions) {
      expect(typeof entry.label).toBe('string');
      expect(entry.label.length).toBeGreaterThan(0);
      if ('swatch' in entry) {
        expect(entry.swatch).toMatch(/^#[0-9A-F]{6}$/);
      }
    }
  });

  it('puts every piece in a known slot with palette colors, and carries no price, source, theme or number', () => {
    const slots = new Set(avatarSlots.map(s => s.slot));
    const palette = new Set(avatarCatalog.garmentColors.map(entry => entry.id));
    for (const piece of avatarCatalog.items) {
      expect(slots.has(piece.slot)).toBe(true);
      expect(piece.colors.length).toBeGreaterThan(0);
      expect(piece.colors.every(color => palette.has(color))).toBe(true);
      for (const key of ['price', 'source', 'theme', 'cost', 'bonus']) {
        expect(piece).not.toHaveProperty(key);
      }
      expect(Object.values(piece).some(value => typeof value === 'number')).toBe(false);
    }
  });

  it('offers a starter piece for every slot, and lists only catalog pieces as starter', () => {
    const itemIds = new Set(avatarCatalog.items.map(entry => entry.id));
    expect(avatarCatalog.starterItems.every(id => itemIds.has(id))).toBe(true);
    const starterSlots = new Set(
      avatarCatalog.items.filter(entry => avatarCatalog.starterItems.includes(entry.id)).map(entry => entry.slot),
    );
    expect([...starterSlots].sort()).toEqual(avatarSlots.map(s => s.slot).sort());
  });

  it('refuses every save while not ready, even its own default look', () => {
    expectRefused(validateAvatarDocument(avatarCatalog.defaultLook, { catalog: avatarCatalog }), 'notOpen');
  });

  it('opens on a default look that is valid once the starter set is released', () => {
    const result = validateAvatarDocument(avatarCatalog.defaultLook, { catalog: releasedCopy(avatarCatalog) });
    expect(result.ok).toBe(true);
  });

  it('lists the art needed: one body per skin tone per base, and no portrait tier below the waist', () => {
    const rows = avatarArtNeeded();
    const bodies = rows.filter(row => row.layer === 'body');
    expect(bodies).toHaveLength(avatarCatalog.bases.length * avatarCatalog.skinTones.length);
    for (const row of rows) {
      const lowerBody = /^(legwear|boots|gloves) /.test(row.layer);
      expect(row.tiers.includes('portrait')).toBe(!lowerBody);
    }
  });

  it('gives the browser the canonical draw order and the legwear boot rule', () => {
    const view = toClientCatalog(releasedCopy(avatarCatalog));
    expect(view.drawOrder).toEqual(avatarDrawOrder);
    expect(view.items.find(item => item.id === 'f6y6hj')).toMatchObject({ overBoots: true });
    expect(view.items.find(item => item.id === 'rsjh87')).toMatchObject({ overBoots: false });
  });
});

describe('validateAvatarDocument (R-12)', () => {
  it('accepts a starter look and returns a freshly built copy', () => {
    const look = testLook();
    const result = validateAvatarDocument(look, { catalog });
    expect(result).toEqual({ ok: true, document: look });
    expect(result.document).not.toBe(look);
    expect(result.document.outfit).not.toBe(look.outfit);
  });

  it('refuses a document that is not an object, or has a wrong version', () => {
    for (const input of [null, 'look', 7, [], undefined]) {
      expectRefused(validateAvatarDocument(input, { catalog }), 'unavailable');
    }
    expectRefused(validateAvatarDocument({ ...testLook(), version: 2 }, { catalog }), 'unavailable');
  });

  it('refuses extra or missing keys at every level', () => {
    expectRefused(
      validateAvatarDocument({ ...testLook(), avatarUrl: 'https://example.com/me.png' }, { catalog }),
      'unavailable',
    );
    const missing = testLook();
    delete missing.hairColor;
    expectRefused(validateAvatarDocument(missing, { catalog }), 'unavailable');
    const extraSlot = testLook();
    extraSlot.outfit.cape = null;
    expectRefused(validateAvatarDocument(extraSlot, { catalog }), 'unavailable');
    const extraPieceKey = testLook();
    extraPieceKey.outfit.shirt.tint = '#ff00ff';
    expectRefused(validateAvatarDocument(extraPieceKey, { catalog }), 'unavailable');
    const polluted = JSON.parse(
      JSON.stringify(testLook()).replace('"version"', '"__proto__":{"ready":true},"version"'),
    );
    expectRefused(validateAvatarDocument(polluted, { catalog }), 'unavailable');
  });

  it('refuses free text, unknown ids, unreleased ids and ids of the wrong kind', () => {
    expectRefused(validateAvatarDocument({ ...testLook(), hairColor: '#ff00ff' }, { catalog }), 'unavailable');
    expectRefused(validateAvatarDocument({ ...testLook(), hairStyle: 'thair2' }, { catalog }), 'unavailable');
    expectRefused(validateAvatarDocument({ ...testLook(), eyeColor: 'thcol1' }, { catalog }), 'unavailable');
    expectRefused(validateAvatarDocument({ ...testLook(), base: 5 }, { catalog }), 'unavailable');
  });

  it('requires shirt, legwear and boots; the other slots may be empty', () => {
    for (const slot of ['shirt', 'legwear', 'boots']) {
      const look = testLook();
      look.outfit[slot] = null;
      expectRefused(validateAvatarDocument(look, { catalog }), 'unavailable');
    }
    const bare = testLook();
    bare.outfit.headwear = null;
    expect(validateAvatarDocument(bare, { catalog }).ok).toBe(true);
  });

  it('refuses a piece in the wrong slot, an unreleased piece, or a color the piece does not come in', () => {
    const wrongSlot = testLook();
    wrongSlot.outfit.boots = { item: 'tshrt1', color: 'tcol01', entry: null };
    expectRefused(validateAvatarDocument(wrongSlot, { catalog }), 'unavailable');
    const unreleased = testLook();
    unreleased.outfit.shirt = { item: 'tunrl1', color: 'tcol01', entry: null };
    expectRefused(validateAvatarDocument(unreleased, { catalog }), 'unavailable');
    const offColor = testLook();
    offColor.outfit.boots = { item: 'tboot1', color: 'tcol01', entry: null };
    expectRefused(validateAvatarDocument(offColor, { catalog }), 'unavailable');
    const unreleasedColor = testLook();
    unreleasedColor.outfit.legwear = { item: 'tlegs1', color: 'tcol03', entry: null };
    expectRefused(validateAvatarDocument(unreleasedColor, { catalog }), 'unavailable');
  });

  it('keeps a retired option for a player already wearing it, and refuses it as a new choice (D-10)', () => {
    const look = { ...testLook(), skinTone: 'tskin2' };
    look.outfit.shirt = { item: 'tretd1', color: 'tcol01', entry: null };
    expectRefused(validateAvatarDocument(look, { catalog }), 'unavailable');
    expectRefused(validateAvatarDocument(look, { catalog, previousDocument: testLook() }), 'unavailable');
    const previousDocument = JSON.parse(JSON.stringify(look));
    expect(validateAvatarDocument(look, { catalog, previousDocument }).ok).toBe(true);
  });

  it('wears an owned piece only by its own attire entry, item and color (D-09)', () => {
    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry: null };
    expectRefused(validateAvatarDocument(look, { catalog, ownedEntries: [ownedJacket] }), 'unavailable');

    look.outfit.jacket.entry = ownedJacket.id;
    expect(validateAvatarDocument(look, { catalog, ownedEntries: [ownedJacket] })).toEqual({
      ok: true,
      document: look,
    });
    expectRefused(validateAvatarDocument(look, { catalog, ownedEntries: [] }), 'pieceGone');

    look.outfit.jacket.color = 'tcol01';
    expectRefused(validateAvatarDocument(look, { catalog, ownedEntries: [ownedJacket] }), 'colorNotOwned');

    look.outfit.jacket = { item: 'tshrt1', color: 'tcol02', entry: ownedJacket.id };
    expectRefused(validateAvatarDocument(look, { catalog, ownedEntries: [ownedJacket] }), 'unavailable');

    const badEntry = testLook();
    badEntry.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry: 'ATTIRE0A1B2C3D4E' };
    expectRefused(validateAvatarDocument(badEntry, { catalog, ownedEntries: [ownedJacket] }), 'unavailable');
  });

  it('refuses pieces that do not go together', () => {
    const look = testLook();
    look.outfit.eyewear = { item: 'tglas1', color: 'tcol02', entry: null };
    expectRefused(validateAvatarDocument(look, { catalog }), 'clash');
  });

  it('never echoes a rejected id or key in its message (R-07)', () => {
    const look = { ...testLook(), hairColor: 'zzzzzz' };
    const result = validateAvatarDocument(look, { catalog });
    expect(result.ok).toBe(false);
    expect(result.message).not.toMatch(/zzzzzz|hairColor/);
  });

  it('refuses a normalized document over 1 KB (D-05)', () => {
    const longId = `t${'x'.repeat(avatarDocumentMaxBytes)}`;
    const big = {
      ...catalog,
      bases: [...catalog.bases, { id: longId, label: 'Test', released: true, retired: false }],
    };
    expectRefused(validateAvatarDocument({ ...testLook(), base: longId }, { catalog: big }), 'unavailable');
  });
});

describe('toPublicAvatar (D-04b)', () => {
  it('shows the look and each worn piece, never an attire entry id or an unlisted key', () => {
    const stored = testLook();
    stored.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry: ownedJacket.id };
    stored.ownedAttire = [ownedJacket];
    const view = toPublicAvatar(stored);
    expect(Object.keys(view).sort()).toEqual(
      ['version', 'base', 'skinTone', 'eyeColor', 'hairStyle', 'hairLength', 'hairColor', 'outfit'].sort(),
    );
    expect(view.outfit.jacket).toEqual({ item: 'tshow1', color: 'tcol02' });
    expect(view.outfit.gloves).toBeNull();
    expect(JSON.stringify(view)).not.toMatch(/entry|attire/);
  });

  it('returns null for a player with no avatar', () => {
    expect(toPublicAvatar(null)).toBeNull();
    expect(toPublicAvatar(undefined)).toBeNull();
  });
});
