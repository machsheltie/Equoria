/**
 * foalMarkings.mjs (moved out of foalingService.mjs, Equoria-lvdh1)
 *
 * The markings a foal of the live game is born with, in the order the game draws them:
 *
 *   - a foal of two marked parents inherits its markings (40/40/20), then its sex is drawn;
 *   - a foal of parents without markings rolls them from its breed like a founder, under the
 *     breed's white-leg limit for its sex, so its sex is drawn first (Q-DESK-701 B, Equoria-9f1hr);
 *   - its face white is held to what its sex may have (Q-DESK-964 A); nothing is drawn;
 *   - the white of its own W34 or W35 is put on last (mildWhite.mjs). The rolls above are those
 *     of the same foal without these genes, so the genes only ever add white.
 */

import { generateMarkings, inheritMarkings, limitFaceToSex } from './markingGenerationService.mjs';
import { addMildWhite, withoutMildWhite } from './mildWhite.mjs';

/**
 * Markings made without the foal's W34 and W35, finished: the limit for its sex, then the white
 * of those genes.
 *
 * @param {object} markings - from inheritMarkings, which leaves those genes out, or from
 *   generateMarkings with withoutMildWhite genes
 * @param {{ breedGeneticProfile: object|null, colorGenotype: object|null, colorName: string|null,
 *   sex: string, legLimitSex?: string|null, rng: () => number }} foal - legLimitSex: only for a
 *   foal that rolled its markings under the leg limit for its sex
 * @returns {object}
 */
export function finishFoalMarkings(markings, foal) {
  return addMildWhite(limitFaceToSex(markings, foal.breedGeneticProfile, foal.sex), foal);
}

/**
 * A newborn foal's markings and its sex. A parent is `{ phenotype, colorGenotype }` (its W20
 * white is read from its genes, Equoria-a5x2w) or missing.
 *
 * @param {{ sire: object|null, dam: object|null, breedName: string, breedGeneticProfile: object|null,
 *   colorName: string|null, colorGenotype: object|null, drawSex: () => string,
 *   rng: () => number }} foal
 * @returns {{ markings: object, sex: string }}
 */
export function bornMarkings(foal) {
  const { sire, dam, breedName, breedGeneticProfile, colorName, colorGenotype, rng } = foal;
  const otherGenes = withoutMildWhite(colorGenotype);
  const markingArgs = [breedGeneticProfile, colorName, rng, otherGenes];
  const parentPhenotypes = [sire?.phenotype, dam?.phenotype];
  if (parentPhenotypes.every(Boolean)) {
    const genesOf = { sire: sire.colorGenotype ?? null, dam: dam.colorGenotype ?? null };
    const inherited = inheritMarkings(...parentPhenotypes, ...markingArgs, genesOf, breedName);
    const sex = foal.drawSex();
    return { markings: finishFoalMarkings(inherited, { ...foal, sex }), sex };
  }
  const sex = foal.drawSex();
  const rolled = generateMarkings(...markingArgs, sex, breedName, parentPhenotypes);
  return { markings: finishFoalMarkings(rolled, { ...foal, sex, legLimitSex: sex }), sex };
}
