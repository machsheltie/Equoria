/**
 * The one backend reading of a horse's stored markings, and of the white pattern
 * that shows on its coat (visibleWhitePattern). They sit directly on
 * Horse.phenotype (foalingService and horseCreation write them there); there is
 * no phenotype.markings (Equoria-8om7v).
 */
import { readState } from './coatColorNaming.mjs';

const plainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;

/**
 * The stored marking fields, each null when not recorded. A caller names the
 * fields its own view shows.
 *
 * @param {object|null|undefined} phenotype - horses.phenotype
 * @returns {{ faceMarking: string|null, legMarkings: object|null,
 *   advancedMarkings: object|null, modifiers: object|null }}
 */
export function storedMarkingsOf(phenotype) {
  const face = phenotype?.faceMarking;
  return {
    faceMarking: typeof face === 'string' && face.length > 0 ? face : null,
    legMarkings: plainObject(phenotype?.legMarkings),
    advancedMarkings: plainObject(phenotype?.advancedMarkings),
    modifiers: plainObject(phenotype?.modifiers),
  };
}

const isWhiteMarking = marking =>
  typeof marking === 'string' && marking.length > 0 && marking !== 'none';

/**
 * Whether the horse page's Markings row shows white: a face marking, a leg marking or Body
 * White (Whitener, Equoria-ool9i). The stored pattern flags (hasTobiano and the like) are never
 * read: they say what the horse carries, not what shows.
 *
 * @param {object|null|undefined} phenotype - horses.phenotype
 * @returns {boolean}
 */
export function hasWhiteMarkings(phenotype) {
  const { faceMarking, legMarkings, advancedMarkings } = storedMarkingsOf(phenotype);
  return (
    isWhiteMarking(faceMarking) ||
    Object.values(legMarkings ?? {}).some(isWhiteMarking) ||
    advancedMarkings?.bodyWhitePresent === true
  );
}

/** Greys that are nearly white: a white pattern cannot be told from the coat. */
const nearlyWhiteGreys = new Set(['White Grey', 'Fleabitten Grey']);

/** A coat too pale, or too white already, for a white pattern to show on it. */
function hidesWhitePatterns(phenotype, colorGenotype) {
  const { colorName, isWhite } = phenotype;
  if (isWhite === true || nearlyWhiteGreys.has(colorName) || colorName.endsWith('Leopard')) {
    return true;
  }
  const { cream, pearl } = readState(colorGenotype, false);
  return cream === 2 || (cream >= 1 && pearl >= 1);
}

const hasTwoSplashGenes = pair =>
  typeof pair === 'string' && pair.split('/').filter(allele => allele !== 'n').length === 2;

/**
 * The words for the white pattern that can be SEEN on a horse ("Sabino"), or null
 * (owner ruling Q-DESK-1088 A, Equoria-mxjkz). The stored flags say only that the horse
 * has the gene. Tobiano and sabino show with one gene, splash with two. Frame, and a
 * single splash gene, can leave a horse looking plain, and the record does not say whether
 * they show: they are never named. Face markings are rolled apart from these genes, so no
 * marking may decide it. A mild white gene (W34, W35) reads as sabino when the horse was saved
 * at birth as showing it (Q-DESK-1231 A, mildWhite.mjs). A carried pattern that does not show is a secret for the vet's
 * test, so null never says which kind of silence it is.
 *
 * @param {{ phenotype?: object|null, colorGenotype?: object|null }|null|undefined} horse
 * @returns {string|null}
 */
export function visibleWhitePattern(horse) {
  const phenotype = plainObject(horse?.phenotype);
  const colorGenotype = plainObject(horse?.colorGenotype);
  if (
    typeof phenotype?.colorName !== 'string' ||
    !colorGenotype ||
    Object.keys(colorGenotype).length === 0 ||
    hidesWhitePatterns(phenotype, colorGenotype)
  ) {
    return null;
  }
  const sabino = phenotype.hasSabino === true || phenotype.mildWhiteShows === true;
  const splash = phenotype.hasSplash === true && hasTwoSplashGenes(colorGenotype.SW_SplashWhite);
  if (phenotype.hasTobiano === true) {
    return sabino || splash ? 'Tovero' : 'Tobiano';
  }
  if (sabino) {
    return splash ? 'Sabino Splash' : 'Sabino';
  }
  return splash ? 'Splash White' : null;
}

/**
 * The color names that are themselves a white pattern, so the horse page already says it. The
 * varnish and frost roans, the wholly white horses and White Grey are not here.
 */
const whitePatternColorNames = new Set([
  'Blanket',
  'Snowcap',
  'Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Fewspot Leopard',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Dominant White Sabino',
]);

/**
 * Whether there is white to SEE on the horse, which is what Whitener brightens (owner ruling
 * Q-DESK-1135 A): a face or leg marking, Body White, a color that is itself a white pattern, or
 * a white pattern that shows on the coat. The color is read by its name, never by its genes: a
 * grey can hide a leopard. A pattern the horse only carries does not count, so a refusal never
 * hints at it.
 *
 * @param {{ phenotype?: object|null, colorGenotype?: object|null }|null|undefined} horse
 * @returns {boolean}
 */
export function showsWhite(horse) {
  return (
    hasWhiteMarkings(horse?.phenotype) ||
    whitePatternColorNames.has(horse?.phenotype?.colorName) ||
    visibleWhitePattern(horse) !== null
  );
}
