/**
 * Starter avatar catalog (Equoria-e31ko.1, BF-01; design draft
 * Equoria-Vault/05_Rulings_and_Scratch/Avatar_Creator_Design_Draft_2026-12-07.md,
 * Codex APPROVED 2026-12-08).
 *
 * The one place every avatar choice lives (D-06). It holds item identity only:
 * bases, skin tones, eye colors, hair styles, lengths and colors, the outfit slots,
 * the starter wardrobe pieces with their allowed colors and layer lists, authored
 * labels and swatches. No price, no source, no theme and no numeric effect field:
 * attire is cosmetic only (X-01).
 *
 * Every id is opaque (D-04a): six random lowercase letters or digits, unique across
 * the catalog, never reused or renamed. The comment beside each id says what it is;
 * players only ever see the authored label. A retired option is never deleted: it
 * is marked `retired: true` (D-10).
 *
 * The option lists below are the recommended answers to Stacey's open questions,
 * shipped as data so her answer is an edit here and nothing else:
 *   - skin tones: Q-DESK-604 option A (six, very light to deep);
 *   - hair: Q-DESK-605 option A (four types x three lengths, ten natural colors,
 *     the same for both bases);
 *   - starter wardrobe: Q-DESK-606 option A (everyday barn clothes; shirt, legwear
 *     and boots always worn; show pieces are Bridleway Clothiers' only).
 *
 * No avatar art exists yet, so every option is `released: false` and `ready` is
 * false (D-13): nothing can be saved or offered until the full starter set is
 * painted and landed (B7). `avatarArtNeeded()` lists every layer file the art
 * pipeline must deliver.
 */

/** Runtime size tiers (A-05a). */
export const avatarTiers = Object.freeze(['full', 'mid', 'portrait']);

const headTiers = Object.freeze(['full', 'mid', 'portrait']);
const bodyOnlyTiers = Object.freeze(['full', 'mid']);

/** Outfit slots (F-03, F-04). Shirt, legwear and boots are always worn. */
export const avatarSlots = Object.freeze([
  Object.freeze({ slot: 'shirt', required: true, tiers: headTiers }),
  Object.freeze({ slot: 'legwear', required: true, tiers: bodyOnlyTiers }),
  Object.freeze({ slot: 'boots', required: true, tiers: bodyOnlyTiers }),
  Object.freeze({ slot: 'jacket', required: false, tiers: headTiers }),
  Object.freeze({ slot: 'gloves', required: false, tiers: bodyOnlyTiers }),
  Object.freeze({ slot: 'headwear', required: false, tiers: headTiers }),
  Object.freeze({ slot: 'eyewear', required: false, tiers: headTiers }),
]);

/** Draw order, back to front (A-12). Each piece's detail layer sits directly above it. */
export const avatarDrawOrder = Object.freeze([
  'hairBack',
  'body',
  'eyes',
  'brows',
  'legwearUpper',
  'legwearLowerTucked',
  'boots',
  'legwearLowerOver',
  'shirt',
  'hairShoulder',
  'jacket',
  'gloves',
  'shirtCuff',
  'jacketCuff',
  'eyewear',
  'hairFront',
  'hairCrown',
  'headwear',
]);

const option = (id, label, extra = {}) =>
  Object.freeze({ id, label, released: false, retired: false, ...extra });

const item = (id, slot, label, colors, parts, extra = {}) =>
  Object.freeze({
    id,
    slot,
    label,
    colors: Object.freeze(colors),
    parts: Object.freeze(parts),
    released: false,
    retired: false,
    ...extra,
  });

// Garment palette (one tint per color; A-06 paints garments in neutral grays).
const white = 'ovrz2v';
const black = 'appst2';
const navy = 'c1b7gv';
const heatherGray = 'y84gp6';
const tan = 'kes1pz';
const chocolateBrown = 'z1pcrr';
const forestGreen = 'y644yq';
const burgundy = 'qa4759';
const denimBlue = 'we4gro';
const paleBlue = 'plf2cg';
const palePink = '7favoy';

export const avatarCatalog = Object.freeze({
  documentVersion: 1,
  assetRevision: 1,
  // D-13: true only when the whole starter collection is painted and released (B7).
  ready: false,
  bases: Object.freeze([
    option('o1cnib', 'Female rider'), // female: white camisole + mid-thigh bicycle shorts
    option('vhfm94', 'Male rider'), // male: white tank top + fitted trunks
  ]),
  // Q-DESK-604 A. Each tone is its own painted body per base (A-07), not a tint.
  skinTones: Object.freeze([
    option('adldal', 'Very light', { swatch: '#F3DCCB' }),
    option('o2odak', 'Light', { swatch: '#E6BF9F' }),
    option('jypjh1', 'Light medium', { swatch: '#CF9F78' }),
    option('t39014', 'Medium', { swatch: '#AD7850' }),
    option('vhd628', 'Medium deep', { swatch: '#7D5134' }),
    option('ea5q50', 'Deep', { swatch: '#4A2E1F' }),
  ]),
  eyeColors: Object.freeze([
    option('y5g3nu', 'Brown', { swatch: '#5B3A1F' }),
    option('s7nk4v', 'Hazel', { swatch: '#8E6B33' }),
    option('c1s5yr', 'Amber', { swatch: '#B07A1E' }),
    option('ixhko7', 'Green', { swatch: '#4F7A45' }),
    option('bvetlv', 'Blue', { swatch: '#4A78A8' }),
    option('hli1fz', 'Gray', { swatch: '#7D8890' }),
  ]),
  // Q-DESK-605 A: four types in three lengths, the same for both bases.
  hairStyles: Object.freeze([
    option('eig01c', 'Straight'),
    option('u4q2l5', 'Wavy'),
    option('p13357', 'Curly'),
    option('kcko9i', 'Coily'),
  ]),
  // `parts` are the hair layers each length is painted in (A-08, A-12; B2 confirms).
  hairLengths: Object.freeze([
    option('vkthur', 'Short', { parts: Object.freeze(['hairBack', 'hairFront', 'hairCrown']) }),
    option('kehr72', 'Shoulder-length', {
      parts: Object.freeze(['hairBack', 'hairShoulder', 'hairFront', 'hairCrown']),
    }),
    option('yevv6i', 'Long', {
      parts: Object.freeze(['hairBack', 'hairShoulder', 'hairFront', 'hairCrown']),
    }),
  ]),
  hairColors: Object.freeze([
    option('o5hwrg', 'Black', { swatch: '#1C1A19' }),
    option('ux20c2', 'Dark brown', { swatch: '#3B2A20' }),
    option('kg00j1', 'Brown', { swatch: '#5E4330' }),
    option('g36h5g', 'Auburn', { swatch: '#7A3A22' }),
    option('qzuxm1', 'Chestnut', { swatch: '#8B4A2B' }),
    option('s69cbg', 'Red', { swatch: '#A4402A' }),
    option('zimnap', 'Strawberry blonde', { swatch: '#C98A5E' }),
    option('my8h03', 'Blonde', { swatch: '#D8B67A' }),
    option('faf9im', 'Platinum', { swatch: '#E8E1D2' }),
    option('a2x762', 'Gray', { swatch: '#9C9A96' }),
  ]),
  garmentColors: Object.freeze([
    option(white, 'White', { swatch: '#F4F1EA' }),
    option(black, 'Black', { swatch: '#1E1E22' }),
    option(navy, 'Navy', { swatch: '#22304F' }),
    option(heatherGray, 'Heather gray', { swatch: '#8E9096' }),
    option(tan, 'Tan', { swatch: '#B89468' }),
    option(chocolateBrown, 'Chocolate brown', { swatch: '#5A3B26' }),
    option(forestGreen, 'Forest green', { swatch: '#2F4A35' }),
    option(burgundy, 'Burgundy', { swatch: '#6B2232' }),
    option(denimBlue, 'Denim blue', { swatch: '#46607F' }),
    // Show-shirt shades (Equoria-e31ko.4).
    option(paleBlue, 'Pale blue', { swatch: '#C8D8EA' }),
    option(palePink, 'Pale pink', { swatch: '#EDCFD3' }),
  ]),
  // Q-DESK-606 A: everyday barn clothes. `parts` are the painted layers (A-08).
  items: Object.freeze([
    item(
      'w2uh8c',
      'shirt',
      'T-shirt',
      [white, black, navy, heatherGray, forestGreen, burgundy],
      ['main', 'detail'],
    ),
    item(
      'vjlmlk',
      'shirt',
      'Button-down shirt',
      [white, navy, denimBlue, tan],
      ['main', 'cuff', 'detail'],
    ),
    item(
      'cofkc7',
      'shirt',
      'Work shirt',
      [heatherGray, navy, forestGreen, burgundy, tan],
      ['main', 'cuff', 'detail'],
    ),
    // overBoots: legwear.lower drawn over the boots (jeans) or tucked in (tights) (A-12).
    item('f6y6hj', 'legwear', 'Jeans', [denimBlue, black], ['upper', 'lower', 'detail'], {
      overBoots: true,
    }),
    item(
      'rsjh87',
      'legwear',
      'Riding tights',
      [black, navy, heatherGray],
      ['upper', 'lower', 'detail'],
      {
        overBoots: false,
      },
    ),
    item('fjzc4s', 'boots', 'Paddock boots', [chocolateBrown, black], ['main', 'detail']),
    item('bxf2ee', 'boots', 'Western boots', [chocolateBrown, tan, black], ['main', 'detail']),
    item(
      'xzykwo',
      'jacket',
      'Barn jacket',
      [tan, chocolateBrown, forestGreen, navy],
      ['main', 'cuff', 'detail'],
    ),
    item(
      'w2s5tn',
      'jacket',
      'Quilted vest',
      [navy, forestGreen, black, burgundy],
      ['main', 'detail'],
    ),
    item('sa5iqf', 'gloves', 'Work gloves', [tan, chocolateBrown, black], ['main', 'detail']),
    item('twptmr', 'headwear', 'Schooling helmet', [black, navy, heatherGray], ['main', 'detail']),
    item('fr7k5r', 'headwear', 'Western hat', [tan, chocolateBrown, black], ['main', 'detail']),
    item('pgdv66', 'eyewear', 'Round glasses', [black, chocolateBrown], ['main', 'detail']),
    item('iycqvu', 'eyewear', 'Square glasses', [black, chocolateBrown], ['main', 'detail']),
    // Show pieces (Q-DESK-467): sold only at Bridleway Clothiers (Equoria-e31ko.4), never
    // starter pieces (F-03a). Where they are sold, in which colors and at what price is the
    // storefront's own catalog (D-06a); here is only what each piece is and how it draws.
    item(
      'esw4af',
      'jacket',
      'Show jacket',
      [navy, black, forestGreen, heatherGray],
      ['main', 'cuff', 'detail'],
    ),
    item('orw30n', 'shirt', 'Show shirt', [white, paleBlue, palePink], ['main', 'cuff', 'detail']),
    // Breeches tuck into tall boots (A-12).
    item(
      'w1eopf',
      'legwear',
      'Breeches',
      [white, tan, heatherGray, navy],
      ['upper', 'lower', 'detail'],
      {
        overBoots: false,
      },
    ),
    item('lnv66i', 'boots', 'Tall boots', [black, chocolateBrown], ['main', 'detail']),
    item('mgs5ct', 'headwear', 'Show helmet', [black, navy, chocolateBrown], ['main', 'detail']),
    item('z8692f', 'gloves', 'Show gloves', [black, white, chocolateBrown], ['main', 'detail']),
  ]),
  // Starter collection (D-07): free to everyone, no attire entries. Every color of every piece.
  starterItems: Object.freeze([
    'w2uh8c',
    'vjlmlk',
    'cofkc7',
    'f6y6hj',
    'rsjh87',
    'fjzc4s',
    'bxf2ee',
    'xzykwo',
    'w2s5tn',
    'sa5iqf',
    'twptmr',
    'fr7k5r',
    'pgdv66',
    'iycqvu',
  ]),
  // Pairs of item ids that may not be worn together ("Those two don't go together").
  incompatiblePairs: Object.freeze([]),
  // The look the creator opens with, so one click continues (Q-DESK-607 A).
  defaultLook: Object.freeze({
    version: 1,
    base: 'o1cnib',
    skinTone: 'jypjh1',
    eyeColor: 'y5g3nu',
    hairStyle: 'u4q2l5',
    hairLength: 'kehr72',
    hairColor: 'kg00j1',
    outfit: Object.freeze({
      shirt: Object.freeze({ item: 'cofkc7', color: navy, entry: null }),
      legwear: Object.freeze({ item: 'f6y6hj', color: denimBlue, entry: null }),
      boots: Object.freeze({ item: 'fjzc4s', color: chocolateBrown, entry: null }),
      jacket: null,
      gloves: null,
      headwear: null,
      eyewear: null,
    }),
  }),
});

const slotTiers = new Map(avatarSlots.map(s => [s.slot, s.tiers]));

/**
 * Every layer file the art pipeline must deliver for the catalog (A-05b, A-08), one
 * row per base and painted layer, with the tiers it is exported in. Hair, brows,
 * irises and garments are painted once in neutral grays and tinted (A-06), so colors
 * add no files; each skin tone is its own body painting (A-07).
 */
export function avatarArtNeeded(catalog = avatarCatalog) {
  const rows = [];
  for (const base of catalog.bases) {
    for (const tone of catalog.skinTones) {
      rows.push({ base: base.label, layer: 'body', option: tone.label, tiers: headTiers });
    }
    rows.push({ base: base.label, layer: 'eyes', option: 'Iris', tiers: headTiers });
    rows.push({ base: base.label, layer: 'brows', option: 'Brows', tiers: headTiers });
    for (const style of catalog.hairStyles) {
      for (const length of catalog.hairLengths) {
        for (const part of length.parts) {
          rows.push({
            base: base.label,
            layer: part,
            option: `${style.label} ${length.label.toLowerCase()} hair`,
            tiers: headTiers,
          });
        }
      }
    }
    for (const piece of catalog.items) {
      for (const part of piece.parts) {
        rows.push({
          base: base.label,
          layer: `${piece.slot} ${part}`,
          option: piece.label,
          tiers: slotTiers.get(piece.slot),
        });
      }
    }
  }
  return rows;
}
