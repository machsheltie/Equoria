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
 * has the gene. Tobiano and sabino show with one gene. Frame, and a single splash gene,
 * can leave a horse looking plain: they are named only beside a blaze, the widest face
 * marking there is. A carried pattern that does not show is a secret for the vet's test,
 * so null never says which kind of silence it is.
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
  const hasBlaze = phenotype.faceMarking === 'blaze';
  const overo = [
    phenotype.hasFrameOvero === true && hasBlaze && 'Frame',
    phenotype.hasSabino === true && 'Sabino',
    phenotype.hasSplash === true &&
      (hasBlaze || hasTwoSplashGenes(colorGenotype.SW_SplashWhite)) &&
      'Splash',
  ].filter(Boolean);
  if (phenotype.hasTobiano === true) {
    return overo.length > 0 ? 'Tovero' : 'Tobiano';
  }
  if (overo.length !== 1) {
    return overo.join(' ') || null;
  }
  return { Frame: 'Frame Overo', Sabino: 'Sabino', Splash: 'Splash White' }[overo[0]];
}
