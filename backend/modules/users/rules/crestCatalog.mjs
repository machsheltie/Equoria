/**
 * Stable crest catalog (Equoria-e31ko.2, BF-01; design draft
 * Equoria-Vault/05_Rulings_and_Scratch/Stable_Crest_Banner_Design_Draft_2026-12-07.md,
 * Codex APPROVED round 10; owner rulings Q-DESK-562..569 on 2026-12-11).
 *
 * The one place every crest choice lives (CD-08). It holds item identity only: shapes,
 * split patterns, emblems, banner shapes and the palette, each with an opaque id, an
 * authored label and `released` / `retired` flags, plus the display hex of each palette
 * color (a rendering value, used for swatches and the contrast rule). No price, no
 * source, no theme and no numeric effect field: a crest is cosmetic only (CX-01).
 *
 * Owner rulings carried as data:
 *   - Q-DESK-562: a crest is a shape and three colors (crest, border, text), with an
 *     optional emblem, an optional split pattern and a choice of three banner shapes.
 *   - Q-DESK-563: five shapes and twelve emblems; "no emblem" is allowed.
 *   - Q-DESK-564: sixteen named colors.
 *   - Q-DESK-568: crest pieces are earned only, never sold, and kept for good. Launch
 *     ships starter options only; earned pieces arrive later as catalog entries
 *     (CX-03) with no price or source field here.
 *
 * Every id is opaque (CD-06a): six random lowercase letters or digits, unique across
 * the catalog, disjoint from every avatar catalog id, never reused or renamed. The
 * comment beside each id says what it is; players only ever see the authored label. A
 * retired option is never deleted: it is marked `retired: true` (CD-11).
 *
 * No crest art exists yet, so every option is `released: false` and `ready` is false
 * (CD-14): nothing can be saved or offered until the full starter set is painted and
 * landed. `crestArtNeeded()` lists every layer file the art pipeline must deliver.
 */

/** Runtime size tiers (CA-06a): the pixel size of each tier, per kind of layer. */
export const crestTierSizes = Object.freeze({
  crest: Object.freeze({
    full: Object.freeze({ width: 512, height: 512 }),
    mid: Object.freeze({ width: 192, height: 192 }),
    badge: Object.freeze({ width: 64, height: 64 }),
  }),
  banner: Object.freeze({
    full: Object.freeze({ width: 768, height: 1152 }),
    mid: Object.freeze({ width: 384, height: 576 }),
  }),
});

const crestTiers = Object.freeze(['full', 'mid', 'badge']);
const bannerTiers = Object.freeze(['full', 'mid']);
const detailTiers = Object.freeze(['full', 'mid']);

const option = (id, label, extra = {}) =>
  Object.freeze({ id, label, released: false, retired: false, ...extra });

export const crestCatalog = Object.freeze({
  documentVersion: 1,
  assetRevision: 1,
  // CD-14: true only when the whole starter collection is painted and released.
  ready: false,
  // Q-DESK-563 A: five shapes.
  shapes: Object.freeze([
    option('rt5cs3', 'Classic shield'),
    option('q4znnz', 'Square-based shield'),
    option('fno2vw', 'Round-based shield'),
    option('bvohzl', 'Oval'),
    option('xiwxqh', 'Diamond'),
  ]),
  // Q-DESK-562 A: an optional split pattern. `plain` is a pattern like the others (CD-06).
  fieldPatterns: Object.freeze([
    option('hp2q8n', 'Plain', { plain: true }),
    option('59aiyi', 'Split down the middle'),
    option('fc9uoz', 'Split across'),
    option('m9ca0g', 'Diagonal split'),
    option('yailmm', 'Quartered'),
  ]),
  // Q-DESK-563 A: twelve emblems; "no emblem" is a null in the document, not a catalog entry.
  emblems: Object.freeze([
    option('vqxi7a', 'Horse head'),
    option('dszd6a', 'Rearing horse'),
    option('ebp0xq', 'Galloping horse'),
    option('tkl78h', 'Mare and foal'),
    option('p7nksb', 'Horseshoe'),
    option('7at55d', 'Stirrup'),
    option('xjq9iz', 'Star'),
    option('esma5v', 'Crescent moon'),
    option('hkitw1', 'Horse constellation'),
    option('xgtki6', 'Lantern'),
    option('wx2gl5', 'Oak leaf'),
    option('qivkvu', 'Wheat sheaf'),
  ]),
  // Q-DESK-562 A: three banner shapes.
  bannerCuts: Object.freeze([
    option('ts8d7v', 'Swallowtail'),
    option('motzxl', 'Pointed'),
    option('ftg2bc', 'Square-cut'),
  ]),
  // Q-DESK-564 A: sixteen named colors. The same palette serves crest, border and text.
  colors: Object.freeze([
    option('coiata', 'Midnight Navy', { swatch: '#16213E' }),
    option('s5bytl', 'Royal Blue', { swatch: '#2F5DA8' }),
    option('huy5xw', 'Sky Blue', { swatch: '#87B8E0' }),
    option('4n8ye1', 'Teal', { swatch: '#1A7070' }),
    option('sf215y', 'Hunter Green', { swatch: '#2E5B3A' }),
    option('emd5yy', 'Sage', { swatch: '#A3B59A' }),
    option('ryahot', 'Claret', { swatch: '#7B1E3A' }),
    option('rjqyiy', 'Scarlet', { swatch: '#C0392B' }),
    option('1edbyh', 'Plum', { swatch: '#5E3A6E' }),
    option('10909r', 'Lavender', { swatch: '#C3B1E1' }),
    option('fnbb5z', 'Chestnut', { swatch: '#8A4B2A' }),
    option('uzz7ik', 'Fawn', { swatch: '#D2B48C' }),
    option('cecfzl', 'Ivory', { swatch: '#F5EFE0' }),
    option('6yzufw', 'Charcoal', { swatch: '#3A3D43' }),
    option('60lyt8', 'Gold', { swatch: '#D4A93C' }),
    option('bnyw05', 'Silver', { swatch: '#C0C4CC' }),
  ]),
  // Pairs [text color id, background color id] the art pilot proved unreadable even
  // though the computed ratio passes (CD-09). Empty until the pilot (CB2) runs.
  disprovedTextPairs: Object.freeze([]),
});

/**
 * Every layer file the art pipeline must deliver (CA-04 to CA-07; owner ruling
 * Q-DESK-567 for the workshop painting), one row per painted layer with the tiers it
 * is exported in and the pixel size of each tier. Fields, trim, patterns, emblems and
 * banner cloth are painted once in neutral grays and tinted by the browser, so colors
 * add no files. Dot paints; nothing here is invented art.
 */
export function crestArtNeeded(catalog = crestCatalog) {
  const rows = [];
  const crestRow = (layer, option, tiers, extra = {}) =>
    rows.push({
      kind: 'crest',
      layer,
      option,
      tiers,
      sizes: tiers.map(tier => ({ tier, ...crestTierSizes.crest[tier] })),
      ...extra,
    });
  const bannerRow = (layer, option) =>
    rows.push({
      kind: 'banner',
      layer,
      option,
      tiers: bannerTiers,
      sizes: bannerTiers.map(tier => ({ tier, ...crestTierSizes.banner[tier] })),
    });

  const splitPatterns = catalog.fieldPatterns.filter(pattern => pattern.plain !== true);
  for (const shape of catalog.shapes) {
    crestRow('field', shape.label, crestTiers); // tinted: crest color
    crestRow('border', shape.label, crestTiers); // tinted: border color
    crestRow('shade', shape.label, crestTiers); // untinted highlights and moonlit rim
    for (const pattern of splitPatterns) {
      // one pre-clipped mask per shape and split pattern, tinted: border color
      crestRow('patternMask', `${shape.label}, ${pattern.label.toLowerCase()}`, crestTiers);
    }
  }
  for (const emblem of catalog.emblems) {
    crestRow('emblem', emblem.label, crestTiers); // tinted: text color
    // optional untinted detail layer, not exported at the badge tier (CA-11)
    crestRow('emblemDetail', emblem.label, detailTiers, { optional: true });
  }
  for (const cut of catalog.bannerCuts) {
    bannerRow('cloth', cut.label); // tinted: crest color
    bannerRow('trim', cut.label); // tinted: border color
    bannerRow('shade', cut.label); // untinted
    bannerRow('hardware', cut.label); // untinted detail: rod, finials, cords
  }
  crestRow('placeholderShield', 'No crest yet', crestTiers);
  // Q-DESK-567 A: the workshop is a painting of a saddler's worktable in the tack room
  // at night (colors as bolts of cloth, emblems in embroidery hoops, shapes as wooden
  // shield blanks, the finished banner hanging above), plus a phone crop.
  rows.push({
    kind: 'scene',
    layer: 'workshopPainting',
    option: 'Saddler worktable, desktop',
    tiers: [],
  });
  rows.push({
    kind: 'scene',
    layer: 'workshopPaintingPhone',
    option: 'Saddler worktable, phone crop',
    tiers: [],
  });
  return rows;
}
