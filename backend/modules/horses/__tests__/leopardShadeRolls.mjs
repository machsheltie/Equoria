/**
 * Rolls for a check of one coat's shades (Equoria-2shnm). A new leopard horse draws its pattern
 * name first and its shade second (owner ruling Q-DESK-1252), so a check that spaces the shade
 * rolls evenly must hold the first roll on the one that gives the name it is about. Every other
 * coat takes the same roll throughout, as before.
 */
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';

const steps = 1000;

/**
 * @param {string} color - the coat the check is about
 * @param {Object} genotype - genes that can have it
 * @param {Object} profile
 * @returns {(roll: number) => () => number} the random source of one horse, by its shade roll
 */
export function shadeRollsFor(color, genotype, profile) {
  if (!calculateBreedPhenotype(genotype, profile, () => 0).isAppaloosa) {
    return roll => () => roll;
  }
  const nameRoll = Array.from({ length: steps }, (_, i) => (i + 0.5) / steps).find(
    roll => calculateBreedPhenotype(genotype, profile, () => roll).colorName === color,
  );
  if (nameRoll === undefined) {
    throw new Error(`no roll gives ${color}`);
  }
  return roll => {
    const rolls = [nameRoll];
    return () => rolls.pop() ?? roll;
  };
}
