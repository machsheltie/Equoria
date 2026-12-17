/**
 * markingBooleanModifiers.mjs
 *
 * Boolean coat modifiers (sooty, flaxen, pangare, rabicano) for a new horse's
 * markings. Split out of markingGenerationService.mjs for the file-size
 * doctrine (Equoria-41k97); behaviour unchanged, and the service re-exports it.
 */

/** Default boolean modifier probabilities when no breed profile is available. */
export const modifierDefaults = {
  sooty: 0.3,
  flaxen: 0.1,
  pangare: 0.1,
  rabicano: 0.05,
};

/**
 * Determine whether a color name represents a true chestnut (eligible for flaxen).
 * Gold/Amber/Classic Champagne variants, Palomino, and other diluted chestnuts
 * are excluded — flaxen only applies to base chestnut.
 * Equoria-7woyj: the owner's chestnut names (Red Chestnut, Liver Chestnut...) are
 * base chestnut; Chestnut Pearl (formerly Apricot) and the new snowdrop/sunshine
 * chestnuts stay excluded, so flaxen keeps its old reach (q314 defers modifiers).
 *
 * @param {string} colorName
 * @returns {boolean}
 */
export function isBaseChestnut(colorName) {
  if (!colorName || typeof colorName !== 'string') {
    return false;
  }
  const lower = colorName.toLowerCase();
  return (
    lower.includes('chestnut') &&
    !['champagne', 'pearl', 'snowdrop', 'sunshine'].some(word => lower.includes(word))
  );
}

/**
 * Generate boolean modifier flags: sooty, flaxen (chestnuts only), pangare, rabicano.
 *
 * @param {Object|null} modifierPrevalence - breedGeneticProfile.booleanModifiersPrevalence
 * @param {string|null} colorName - calculated phenotype color name
 * @param {Function} rng
 * @returns {{ isSooty: boolean, isFlaxen: boolean, hasPangare: boolean, isRabicano: boolean }}
 */
export function generateBooleanModifiers(modifierPrevalence, colorName, rng) {
  const sooty = modifierPrevalence?.sooty ?? modifierDefaults.sooty;
  const flaxen = modifierPrevalence?.flaxen ?? modifierDefaults.flaxen;
  const pangare = modifierPrevalence?.pangare ?? modifierDefaults.pangare;
  const rabicano = modifierPrevalence?.rabicano ?? modifierDefaults.rabicano;

  return {
    isSooty: rng() < sooty,
    isFlaxen: isBaseChestnut(colorName) && rng() < flaxen,
    hasPangare: rng() < pangare,
    isRabicano: rng() < rabicano,
  };
}
