/**
 * Tack inventory catalog (economy / tackShop).
 *
 * Equoria-q4uem.4: moved out of controllers/tackShopController.mjs so the economy
 * barrel exports data and policy, not an HTTP controller. Consumers: horses (via
 * the barrel), competition scoring, marketplace reconciliation, inventory.
 *
 * News (Equoria-wbt8l): an item added after launch carries `addedOn: 'YYYY-MM-DD'`
 * (Eastern game date); the nightly News pass announces it that day. Launch items carry none.
 *
 * Owner rulings 2026-10-23 (Stacey, epic Equoria-k1p62, Equoria-cv3if):
 *   - Only saddles and bridles score. Each one is for ONE discipline and gives
 *     +5 there (0 elsewhere); the All Purpose saddle and bridle give +2 in every
 *     discipline. Every one of the 24 disciplines has one discipline saddle (a
 *     harness for the four driving disciplines, which take the saddle slot) and
 *     one discipline bridle. The discipline names come from DISCIPLINES in
 *     constants/schema.mjs, the one discipline list.
 *   - Tack that does not score is kept in the game marked `comingSoon`, with no
 *     effect text.
 *   - Decorations count only in Parades (q32/q23). They were sold marked
 *     `comingSoon` while Parades did not score (Equoria-dqnz1). Since the playable
 *     Parade flow (Equoria-6y89o, orchestrator 2026-12-21 under Q-DESK-486/519)
 *     the five store decorations are on sale and score 2.5 each in a Parade
 *     (competition/rules/paradeShowRules.mjs); they carry no `bonus` label and
 *     do nothing in any other show. The monthly-theme Snowflake Parade Tack
 *     stays `comingSoon`.
 *   - An item with no art yet carries no `image` (client fallback); no invented art.
 *
 * Owner rulings 2026-12-08 (Equoria-2ioxx):
 *   - Q-DESK-529 C: in the four driving disciplines a harness takes the saddle
 *     place, so the All Purpose Saddle adds nothing there; the All Purpose
 *     Bridle keeps its +2 everywhere; an All Purpose Harness (500 coins) adds
 *     +2 in all four driving disciplines.
 *   - Q-DESK-530: Basic Halters (the Leather Halter, the Foal Halter and the
 *     Leathersmith's Handcrafted Halter) give +2 in Conformation Shows.
 *   - Q-DESK-531 B: the Show Halter and the Show Lead Rope count in
 *     Conformation Shows as strong as regular tack, +5 each (the 5 from
 *     BF-04-FINAL, 2026-12-04), and the shop says "+5 presentation in
 *     Conformation Shows". A horse wears one halter and one lead rope.
 *   Conformation tack is marked by `conformationTackDiscipline` in its
 *   `disciplines` list (+5), or by an empty list (a Basic Halter, +2): the same
 *   rule as saddles and bridles, read by competition/rules/tackScoring.mjs.
 */

import {
  conformationTackBonusLabel,
  conformationTackDiscipline,
  drivingDisciplines,
  tackBonusLabel,
} from './tackBonusLabels.mjs';
import {
  disciplineBridles,
  disciplineSaddles,
  keptImage,
  retiredSharedAliases,
  tackPrice,
} from './tackDisciplineItems.mjs';

// ── Tack inventory catalog ──────────────────────────────────────────────────

export const tackInventory = [
  // ── All Purpose saddle, harness and bridle (+2 each where they count) ───
  {
    id: 'all-purpose-saddle',
    category: 'saddle',
    name: 'All Purpose Saddle',
    description:
      'Versatile saddle suitable for general riding across multiple disciplines. A great starter saddle.',
    cost: tackPrice,
    // A saddle adds nothing in the four driving disciplines (Q-DESK-529 C).
    bonus: `${tackBonusLabel([])} except driving`,
    tier: 'basic',
    allPurpose: true,
    // All Purpose; the shop filter lists it where it counts (tackCountsIn).
    disciplines: [],
    image: '/images/tack/allpurposesaddle.png',
  },
  {
    id: 'all-purpose-harness',
    category: 'saddle',
    name: 'All Purpose Harness',
    description:
      'A sturdy everyday harness for every driving class, worn where other disciplines use a saddle.',
    cost: tackPrice,
    bonus: tackBonusLabel(drivingDisciplines, { allPurpose: true }),
    tier: 'basic',
    allPurpose: true,
    harness: true,
    disciplines: [...drivingDisciplines],
    addedOn: '2026-12-08',
  },
  {
    id: 'all-purpose-bridle',
    category: 'bridle',
    name: 'All Purpose Bridle',
    description:
      'Versatile bridle suitable for general training and competition across disciplines.',
    cost: tackPrice,
    bonus: tackBonusLabel([]),
    tier: 'basic',
    allPurpose: true,
    disciplines: [],
    image: keptImage['all-purpose-bridle'],
  },

  // ── One +5 saddle or harness and one +5 bridle per discipline ───────────
  ...disciplineSaddles,
  ...disciplineBridles,
  ...retiredSharedAliases,

  // ── Halters and lead ropes (count in Conformation Shows) ─────────────────
  {
    id: 'leather-halter',
    category: 'halter',
    name: 'Leather Halter',
    description: 'Durable leather halter for daily handling and turnout. A stable essential.',
    cost: tackPrice,
    // A Basic Halter: +2 in Conformation Shows (Q-DESK-530).
    bonus: conformationTackBonusLabel([]),
    tier: 'basic',
    disciplines: [],
  },
  {
    id: 'show-halter',
    category: 'halter',
    name: 'Show Halter',
    description:
      'Polished halter with silver fittings for in-hand showing. Presents your horse at its best.',
    cost: tackPrice,
    bonus: conformationTackBonusLabel([conformationTackDiscipline]),
    tier: 'quality',
    disciplines: [conformationTackDiscipline],
    image: keptImage['show-halter'],
  },
  {
    id: 'show-lead-rope',
    category: 'leadRope',
    name: 'Show Lead Rope',
    description:
      'A polished lead rope with a brass snap, made for leading a horse in the conformation ring.',
    cost: tackPrice,
    bonus: conformationTackBonusLabel([conformationTackDiscipline]),
    tier: 'quality',
    disciplines: [conformationTackDiscipline],
    image: keptImage['show-lead-rope'],
    addedOn: '2026-12-08',
  },

  // ── Saddle Pads ──────────────────────────────────────────────────────────
  {
    id: 'basic-saddle-pad',
    category: 'saddlePad',
    comingSoon: true,
    name: 'Cotton Saddle Pad',
    description: 'Standard cotton pad providing cushioning and sweat absorption under the saddle.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: [],
  },
  {
    id: 'memory-foam-pad',
    category: 'saddlePad',
    comingSoon: true,
    name: 'Memory Foam Saddle Pad',
    description:
      "Contoured memory foam pad that molds to the horse's back. Reduces pressure points during long rides.",
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Endurance', 'Eventing', 'Cross Country'],
  },

  // ── Leg Wraps & Boots ────────────────────────────────────────────────────
  {
    id: 'polo-wraps',
    category: 'legWraps',
    comingSoon: true,
    name: 'Polo Wraps',
    description: 'Soft fleece wraps providing light support and protection during exercise.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: [],
  },
  {
    id: 'splint-boots',
    category: 'legWraps',
    comingSoon: true,
    name: 'Splint Boots',
    description:
      'Hard-shell boots protecting the cannon bone and splint area from strikes during jumping.',
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Show Jumping', 'Cross Country', 'Eventing'],
  },
  {
    id: 'sport-medicine-boots',
    category: 'legWraps',
    comingSoon: true,
    name: 'Sport Medicine Boots',
    description:
      'High-performance boots with fetlock support and shock absorption. Used by top competitors.',
    cost: tackPrice,
    tier: 'premium',
    disciplines: ['Show Jumping', 'Cross Country', 'Barrel Racing', 'Reining'],
  },

  // ── Girths ───────────────────────────────────────────────────────────────
  {
    id: 'leather-girth',
    category: 'girth',
    comingSoon: true,
    name: 'Leather Girth',
    description: 'Traditional leather girth. Durable and reliable for everyday riding.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: [],
  },
  {
    id: 'anatomic-girth',
    category: 'girth',
    comingSoon: true,
    name: 'Anatomic Girth',
    description:
      'Contoured girth with cutaway design for shoulder freedom. Improves comfort and movement.',
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Dressage', 'Show Jumping', 'Eventing'],
  },

  // ── Reins ────────────────────────────────────────────────────────────────
  {
    id: 'rubber-reins',
    category: 'reins',
    comingSoon: true,
    name: 'Rubber Grip Reins',
    description: 'Leather reins with rubber grip for secure hold in all conditions.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: [],
  },
  {
    id: 'laced-reins',
    category: 'reins',
    comingSoon: true,
    name: 'Laced Reins',
    description:
      'Hand-laced leather reins providing excellent grip without bulk. Preferred for jumping.',
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Show Jumping', 'Cross Country', 'Eventing', 'Hunter'],
  },

  // ── Breastplates ─────────────────────────────────────────────────────────
  {
    id: 'hunting-breastplate',
    category: 'breastplate',
    comingSoon: true,
    name: 'Hunting Breastplate',
    description: 'Three-point breastplate preventing saddle slip on galloping and jumping horses.',
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Cross Country', 'Eventing', 'Hunter', 'Steeplechase'],
  },
  {
    id: 'five-point-breastplate',
    category: 'breastplate',
    comingSoon: true,
    name: 'Five-Point Breastplate',
    description:
      'Full chest breastplate distributing pressure evenly. Maximum saddle stability for demanding courses.',
    cost: tackPrice,
    tier: 'premium',
    disciplines: ['Cross Country', 'Eventing', 'Steeplechase'],
  },

  // ── Young Horse Prep (age-gated) ─────────────────────────────────────────
  {
    id: 'foal-halter',
    category: 'halter',
    name: 'Foal Halter',
    description:
      'Adjustable halter sized for young horses. Used for early handling and desensitization.',
    cost: tackPrice,
    // A Basic Halter: +2 in Conformation Shows (Q-DESK-530).
    bonus: conformationTackBonusLabel([]),
    tier: 'basic',
    disciplines: [],
    // Oldest age (game years) that may wear it; equip enforces it (tackAgeRefusal).
    ageRestriction: 2,
  },
  {
    id: 'surcingle',
    category: 'saddlePad',
    comingSoon: true,
    name: 'Surcingle',
    description:
      'Training surcingle for backing and lunging young horses. Introduces the feel of girth pressure.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: [],
    ageRestriction: 2,
  },

  // ── Decorative & Parade Tack (on sale; 2.5 each in a Parade, Q-DESK-486/519)
  {
    id: 'show-ribbon',
    category: 'decorative',
    name: 'Show Ribbon',
    description: 'A silk ribbon braided into the mane. Adds elegance and charm to parade shows.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: ['Parade'],
    isCosmetic: true,
  },
  {
    id: 'braided-mane-wrap',
    category: 'decorative',
    name: 'Braided Mane Wrap',
    description: 'Intricate braided mane styling with gold thread accents.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: ['Parade'],
    isCosmetic: true,
  },
  {
    id: 'parade-blanket',
    category: 'decorative',
    name: 'Parade Blanket',
    description:
      'Embroidered ceremonial blanket draped over the hindquarters. Impressive at full presentation speed.',
    cost: tackPrice,
    tier: 'quality',
    disciplines: ['Parade'],
    isCosmetic: true,
  },
  {
    id: 'glitter-spray',
    category: 'decorative',
    name: 'Glitter Spray',
    description:
      'Shimmering coat spray for that extra sparkle. Use once on one horse; it lasts a week.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: ['Parade'],
    isCosmetic: true,
    limitedUse: 1,
  },
  {
    id: 'floral-browband',
    category: 'decorative',
    name: 'Floral Browband',
    description:
      'Fresh flowers woven into the browband. A classic touch of nature for summer parade classes.',
    cost: tackPrice,
    tier: 'basic',
    disciplines: ['Parade'],
    isCosmetic: true,
  },
  // Monthly-theme item (owner ruling q359, 2026-11-17): not sold in the regular
  // shop. It is kept here so the winter month's theme can offer it, and so
  // copies a player already owns still resolve to a name and description.
  {
    id: 'snowflake-parade-tack',
    category: 'decorative',
    comingSoon: true,
    name: 'Snowflake Parade Tack',
    description: 'A limited winter set with silver snowflake embroidery.',
    cost: tackPrice,
    tier: 'premium',
    disciplines: ['Parade'],
    isCosmetic: true,
    monthlyThemeItem: true,
  },
];

/**
 * The player-facing effect fields of a catalogue item or crafting recipe: its
 * `bonus` label when it scores, `comingSoon: true` when it does not yet (owner
 * ruling q32, 2026-10-23). Every inventory record is written from this, so no
 * stale or invented effect text is copied into a player's inventory.
 *
 * @param {{ bonus?: string, comingSoon?: boolean } | null | undefined} definition
 * @returns {{ bonus?: string, comingSoon?: true }}
 */
export function tackEffectFields(definition) {
  return {
    ...(definition?.bonus ? { bonus: definition.bonus } : {}),
    ...(definition?.comingSoon ? { comingSoon: true } : {}),
  };
}

/**
 * The catalogue items of one category, legacy aliases included. Show scoring
 * reads a saddle's, bridle's, halter's or lead rope's `disciplines` through this
 * (competition/rules/tackScoring.mjs, Equoria-k1p62.2, Equoria-2ioxx).
 *
 * @param {string} category - e.g. 'saddle', 'bridle', 'decorative'.
 * @returns {Array<object>}
 */
export function tackCatalogItems(category) {
  return allTackItems().filter(item => item.category === category);
}

/**
 * Every catalogue item, legacy aliases included (camelCase accessor; the
 * nightly News pass reads new items through it, Equoria-wbt8l).
 *
 * @returns {ReadonlyArray<object>}
 */
export function allTackItems() {
  return tackInventory;
}
