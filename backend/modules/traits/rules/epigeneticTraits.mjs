/**
 * Epigenetic trait definitions and lookups. The live at-birth roll is
 * modules/traits/services/applyEpigeneticTraitsAtBirth.mjs; the orphaned calculateEpigeneticTraits
 * model that this file used to carry (it had no caller outside its tests) was
 * removed with the owner ruling of 2026-10-26, Equoria-b76x0.
 */

/**
 * THE trait roster (owner ruling 2026-10-27, q117; Equoria-2d55z). It replaces
 * the 2026-10-19 roster. Only these twenty traits exist: generation at birth
 * and inheritance use nothing else, and a stored name off this list has no
 * effect.
 *
 * Every trait has an authored description, which players read. Resilient,
 * eagerLearner, fragile and fearful keep the lines they had (owner ruling
 * 2026-10-27, q137), Confident's is Q-DESK-748, and the other fifteen are used
 * word for word from owner ruling Q-DESK-1116 A (2026-12-23, Equoria-tq3rd).
 * What each trait does is in traitEffectMatrix.mjs.
 *
 * No trait excludes another (owner ruling 2026-11-03, q334: "No restriction."):
 * a horse may carry two "opposite" traits, such as Confident and Fearful, at
 * once, so the roster declares no conflicts.
 *
 * `type` and `rarity` are the owner's rulings of 2026-10-27 (q134 rarity, q135
 * polarity: fearful, insecure, aloof, fragile, skittish and excitable act
 * negatively, every other trait positively). This table is their one source:
 * the reveal engine's settings (modules/traits/config/traitRevealSettings.mjs)
 * and the at-birth pipeline both read them from here.
 *
 * `label` is the authored name players see; the key is the stored id.
 * `rarity` is for the game and admin tooling only: players never see it
 * (owner ruling 2026-10-27, q112), so player routes use playerTraitDefinition.
 */
const rosterTrait = (label, type, rarity, known = {}) =>
  Object.freeze({
    label,
    type,
    rarity,
    description: known.description ?? null,
    category: 'epigenetic',
  });

const traitDefinitions = Object.freeze({
  brave: rosterTrait('Brave', 'positive', 'common', {
    description:
      'Goes forward where others hang back, with an edge in sports that ask for courage and a liking for lively grooms and daring riders.',
  }),
  // Player description updated per owner rulings Q-DESK-598 (2026-12-11) & Q-DESK-748 (2026-12-14).
  confident: rosterTrait('Confident', 'positive', 'common', {
    description:
      'This horse keeps its head in the show ring when nerves would hold it back, shrugs off a poor match with its handlers, and can help settle an insecure young horse.',
  }),
  outgoing: rosterTrait('Outgoing', 'positive', 'uncommon', {
    description:
      'Greets every new face like an old friend, so a new groom, rider or trainer gets a warm start.',
  }),
  affectionate: rosterTrait('Affectionate', 'positive', 'common', {
    description:
      'Loves its people, and grows close to its groom, rider and trainer sooner than most horses do.',
  }),
  resilient: rosterTrait('Resilient', 'positive', 'rare', {
    description: 'Takes challenges in stride.',
  }),
  fearful: rosterTrait('Fearful', 'negative', 'common', {
    description: 'Hesitation or spook-prone behavior under pressure.',
  }),
  insecure: rosterTrait('Insecure', 'negative', 'common', {
    description:
      'Slow to settle with anyone new, and easily unsettled by a daring or hard-driving rider, at home and in the show ring.',
  }),
  aloof: rosterTrait('Aloof', 'negative', 'uncommon', {
    description:
      "Keeps its own counsel: a handler's personality neither wins it over nor puts it off.",
  }),
  fragile: rosterTrait('Fragile', 'negative', 'uncommon', {
    description: 'A delicate horse that finds the most strenuous sports harder.',
  }),
  skittish: rosterTrait('Skittish', 'negative', 'common', {
    description:
      'Startles easily, and a sudden spook can spoil its turn in the show ring. A patient groom suits it better than a lively groom or a daring rider.',
  }),
  eagerLearner: rosterTrait('Eager Learner', 'positive', 'uncommon', {
    description: 'Shows enthusiasm for learning new skills and training.',
  }),
  peopleTrusting: rosterTrait('People Trusting', 'positive', 'uncommon', {
    description:
      'Gives a new groom, rider or trainer the benefit of the doubt from the very first day.',
  }),
  adaptable: rosterTrait('Adaptable', 'positive', 'uncommon', {
    description:
      'Makes the best of a handler who is a poor match, and after a close partnership with one rider, warms more easily to the next.',
  }),
  heart: rosterTrait('Heart', 'positive', 'legendary', {
    description:
      'Never gives up. Even when luck is against it, this horse finds something more to give in the show ring.',
  }),
  focused: rosterTrait('Focused', 'positive', 'rare', {
    description:
      'Keeps its mind on the work, and comes away from training stronger in one of the qualities the sport calls for.',
  }),
  excitable: rosterTrait('Excitable', 'negative', 'common', {
    description:
      'Bubbles over in sports that ask for quiet precision, and gets wound up by a lively groom.',
  }),
  curious: rosterTrait('Curious', 'positive', 'common', {
    description:
      'Wants a closer look at everything, and exploring new places as a youngster can help its other good qualities come to light.',
  }),
  playful: rosterTrait('Playful', 'positive', 'common', {
    description:
      "Turns a foal's daily lessons into a game, and grows closer to its groom all the while.",
  }),
  biddable: rosterTrait('Biddable', 'positive', 'uncommon', {
    description:
      'Listens for what its rider asks, and has an edge in sports where cooperation matters most.',
  }),
  competitive: rosterTrait('Competitive', 'positive', 'ultraRare', {
    description:
      'Loves to win, and finds something extra in the show ring with a rider who wants it just as badly.',
  }),
});

/** The twenty stored trait ids, in the owner's order. */
export const traitRosterIds = Object.freeze(Object.keys(traitDefinitions));

/**
 * True when `trait` is on the roster.
 * @param {unknown} trait
 * @returns {boolean}
 */
export function isRosterTrait(trait) {
  return typeof trait === 'string' && Object.prototype.hasOwnProperty.call(traitDefinitions, trait);
}

/**
 * A trait's authored name (Equoria-no441, owner rulings 2026-10-28 q164/q165:
 * players read names, not stored ids). A stored id off the roster has no
 * authored name and reads as "Unlisted Trait", never the id.
 * @param {unknown} trait
 * @returns {string}
 */
export function playerTraitLabel(trait) {
  return playerTraitDefinition(trait)?.label ?? 'Unlisted Trait';
}

/**
 * `{ storedId: authored name }` for every id in `traits` (non-strings skipped).
 * @param {unknown[]} traits
 * @returns {Record<string, string>}
 */
export function playerTraitLabels(traits) {
  const labels = {};
  for (const trait of Array.isArray(traits) ? traits : []) {
    if (typeof trait === 'string') {
      labels[trait] = playerTraitLabel(trait);
    }
  }
  return labels;
}

/**
 * A trait definition as a player may see it: the authored label, type,
 * description and category. Never the rarity (q112). Null off the roster.
 * @param {string} trait
 * @returns {{label:string, type:string|null, description:string|null, category:string}|null}
 */
export function playerTraitDefinition(trait) {
  if (!isRosterTrait(trait)) {
    return null;
  }
  const { label, type, description, category } = traitDefinitions[trait];
  return { label, type, description, category };
}

/**
 * Get trait definition for a specific trait
 * @param {string} trait - Trait name
 * @returns {Object|null} Trait definition or null if not found
 */
export function getTraitDefinition(trait) {
  return isRosterTrait(trait) ? traitDefinitions[trait] : null;
}

/**
 * Get all available traits by type
 * @param {string} type - 'positive', 'negative', or 'all'
 * @returns {string[]} Array of trait names
 */
export function getTraitsByType(type = 'all') {
  const traits = Object.keys(traitDefinitions);

  if (type === 'all') {
    return traits;
  }

  return traits.filter(trait => traitDefinitions[trait].type === type);
}

/** The owner's rarities (q98), commonest first. */
const rarityOrder = Object.freeze(['common', 'uncommon', 'rare', 'ultraRare', 'legendary']);

/**
 * Roster traits whose ruled rarity (q134) is `rarity` or a higher tier: 'rare' gives
 * the Rare, Ultra Rare and Legendary traits. Game and admin use only; players
 * never see rarity (q112).
 * @param {string} rarity - one of common, uncommon, rare, ultraRare, legendary
 * @returns {string[]} Array of trait names, in roster order
 */
export function getTraitsAtOrAboveRarity(rarity) {
  const floor = rarityOrder.indexOf(rarity);
  if (floor < 0) {
    throw new Error(`Unknown trait rarity: ${rarity}`);
  }
  return traitRosterIds.filter(
    trait => rarityOrder.indexOf(getTraitDefinition(trait).rarity) >= floor,
  );
}

/**
 * Get all available traits by category
 * @param {string} category - 'epigenetic', 'bond', 'situational', or 'all'
 * @returns {string[]} Array of trait names
 */
export function getTraitsByCategory(category = 'all') {
  const traits = Object.keys(traitDefinitions);

  if (category === 'all') {
    return traits;
  }

  return traits.filter(trait => traitDefinitions[trait].category === category);
}

/**
 * Get trait metadata including description and category
 * @param {string} trait - Trait name
 * @returns {Object|null} Trait metadata or null if not found
 */
export function getTraitMetadata(trait) {
  const definition = getTraitDefinition(trait);
  if (!definition) {
    return null;
  }

  return {
    name: trait,
    label: definition.label,
    type: definition.type,
    category: definition.category,
    description: definition.description,
    rarity: definition.rarity,
  };
}
