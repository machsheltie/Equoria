/**
 * Which other shades the Premium Shop offers a horse (Equoria-li9s4.4). The only place that
 * decides; the purchase asks here again.
 *
 * Owner rulings: a horse may change to another shade of its own color, in six color families and
 * the greys, and only to a shade with a finished picture (Q-DESK-1206, Q-DESK-1210). Wild Bay is
 * never offered, and a Wild Bay horse is offered nothing (Q-DESK-1210, Q-DESK-1221).
 *
 * The offer leaves as color name and picture only: never a shade key, a weight or a gene.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { familyShadeNames } from './coatColorNaming.mjs';
import { coatImageUrl } from './coatImageService.mjs';
import { greyColorNames } from './phenotypeCalculationService.mjs';

const wildBay = familyShadeNames.Bay.wild;

/** True for the name of a shade in the name tables, whether or not a horse is offered it. */
export const isShadeName = name =>
  greyColorNames.includes(name) ||
  Object.values(familyShadeNames).some(names => Object.values(names).flat().includes(name));

/** The names of a horse's color that its breed has, in the fixed order of the name tables. */
function breedShadeNames(colorName, shadeBias) {
  if (greyColorNames.includes(colorName)) {
    return greyColorNames;
  }
  const family = Object.entries(familyShadeNames).find(([, names]) =>
    Object.values(names).flat().includes(colorName),
  );
  if (!family) {
    return [];
  }
  const [familyName, names] = family;
  const weights = shadeBias?.[familyName] ?? {};
  return Object.entries(names)
    .filter(([shade]) => weights[shade] > 0)
    .flatMap(([, named]) => named);
}

/**
 * @param {{
 *   phenotype: { colorName?: string }|null,
 *   breed: { name: string, breedGeneticProfile: { shadeBias?: object }|null }|null
 * }} horse
 * @returns {Array<{ colorName: string, imageUrl: string }>} empty when there is nothing to offer
 */
export function shadesOnOffer({ phenotype, breed }) {
  const current = phenotype?.colorName;
  if (typeof current !== 'string' || current === wildBay) {
    return [];
  }
  // Two shades can share one name, and the greys repeat theirs.
  const names = new Set(breedShadeNames(current, breed?.breedGeneticProfile?.shadeBias));
  names.delete(wildBay);
  names.delete(current);
  return [...names]
    .map(colorName => ({ colorName, imageUrl: coatImageUrl(breed?.name, { colorName }) }))
    .filter(({ imageUrl }) => imageUrl !== null);
}

/**
 * The offer for one of the player's own horses, or null when the horse is not theirs.
 *
 * @param {number} horseId
 * @param {string} userId - the signed-in player
 */
export async function getShadeOffer(horseId, userId) {
  const horse = await prisma.horse.findFirst({
    where: { id: horseId, userId },
    select: { phenotype: true, breed: { select: { name: true, breedGeneticProfile: true } } },
  });
  return horse && shadesOnOffer(horse);
}
