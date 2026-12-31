/**
 * Camarillo White Horse automatic breed registration eligibility
 * (Equoria-5n9gq, owner ruling Q-DESK-753).
 *
 * Non-white Camarillos (lacking the W4 Dominant White allele), whether bought
 * from the store or descended from Camarillos, keep their Camarillo White Horse
 * breed and true base coat, while being marked ineligible for automatic
 * Camarillo White registration.
 * Pure: no database access, and never exposes raw genotype alleles.
 */
import { dominantWhiteAlleles } from './coatColorNaming.mjs';

const camarilloBreedNames = new Set(['camarillo white horse', 'camarillo white']);

/**
 * Whether a breed name refers to the Camarillo White Horse breed.
 *
 * @param {string | null | undefined} breedName
 * @returns {boolean}
 */
export function isCamarilloBreedName(breedName) {
  if (typeof breedName !== 'string') {
    return false;
  }
  return camarilloBreedNames.has(breedName.trim().toLowerCase());
}

function resolveBreedName(horse) {
  if (!horse || typeof horse !== 'object') {
    return null;
  }
  if (typeof horse.breedName === 'string') {
    return horse.breedName;
  }
  if (typeof horse.breed === 'string') {
    return horse.breed;
  }
  if (horse.breed && typeof horse.breed === 'object' && typeof horse.breed.name === 'string') {
    return horse.breed.name;
  }
  return null;
}

/**
 * Automatic Camarillo White Horse registration status derived from breed
 * and the W_DominantWhite locus (`W4` allele).
 *
 * @param {object | null | undefined} horse
 * @returns {'eligible' | 'ineligible' | null}
 */
export function camarilloRegistrationStatus(horse) {
  if (!isCamarilloBreedName(resolveBreedName(horse))) {
    return null;
  }
  const genotype = horse?.colorGenotype;
  if (!genotype || typeof genotype !== 'object' || Array.isArray(genotype)) {
    return null;
  }
  return dominantWhiteAlleles(genotype.W_DominantWhite).includes('W4') ? 'eligible' : 'ineligible';
}
