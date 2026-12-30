/**
 * Makes a horse through a real path of the game and chooses its coat (Equoria-2kyao). The paths take their rolls from
 * Math.random, and one name in the leopard group is too rare to wait for. So a first horse is made on written-down rolls,
 * the place where its genes were rolled is found by rolling them again, and a second horse gets the same rolls up to
 * there, then genes that show a leopard pattern with one copy of LP, then the wanted name roll. Nothing of the game is
 * replaced: only the numbers its random source gives.
 */
import { isDeepStrictEqual } from 'node:util';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

/** Rolls, with PATN1 and a family that leans neither way, that name a new one-copy horse, written out by hand. */
export const nameRolls = { Leopard: 0.5, 'Near Leopard': 0.85, 'Peacock Leopard': 0.98 };

async function onRolls(random, make) {
  const usual = Math.random;
  Math.random = random;
  try {
    return await make();
  } finally {
    Math.random = usual;
  }
}

/** Rolls that give a horse of this profile one LP, PATN1 and nothing that hides the pattern. */
export function oneCopyRolls(profile) {
  for (let seed = 1; seed < 20000; seed++) {
    const rng = seededRng(seed);
    const rolls = [];
    const genes = generateGenotype(profile, () => {
      rolls.push(rng());
      return rolls.at(-1);
    });
    if (
      genes.G_Gray === 'g/g' &&
      genes.W_DominantWhite === 'w/w' &&
      genes.BR1_Brindle1 === 'n/n' &&
      genes.LP_LeopardComplex === 'LP/lp' &&
      genes.PATN1_Pattern1.split('/').includes('PATN1')
    ) {
      return { genes, rolls };
    }
  }
  throw new Error('No rolls give a one-copy leopard horse of this profile.');
}

/** Rolls given in order, then seeded ones. */
export function rollsThenSeeded(rolls, seed) {
  const rest = seededRng(seed);
  let taken = 0;
  return () => (taken < rolls.length ? rolls[taken++] : rest());
}

/**
 * The same loci with the same alleles. Both are copied first: under Jest a stored row's object is made in another realm
 * than genes rolled here, and isDeepStrictEqual tells the two apart by that alone. A genotype is one flat map of words.
 */
const sameGenes = (stored, rolled) => isDeepStrictEqual({ ...stored }, { ...rolled });

/** Where in `rolls` these genes were rolled, or -1. */
function placeOfGenes(profile, rolls, genes) {
  return rolls.findIndex((_, start) =>
    sameGenes(genes, generateGenotype(profile, rollsThenSeeded(rolls.slice(start), 1))),
  );
}

/**
 * @param {object|null} profile - the breedGeneticProfile the path rolls genes from
 * @param {number} nameRoll
 * @param {() => Promise<{ colorGenotype: object }>} make - makes one horse and gives back its stored row
 * @returns {Promise<{ colorGenotype: object }>} the horse with the chosen coat
 */
export async function madeWithNameRoll(profile, nameRoll, make) {
  const wanted = oneCopyRolls(profile);
  let failure;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const rng = seededRng(20281300 + attempt);
    const rolls = [];
    const first = await onRolls(() => {
      rolls.push(rng());
      return rolls.at(-1);
    }, make);
    const start = placeOfGenes(profile, rolls, first.colorGenotype);
    if (start < 0) {
      failure = 'the genes of a horse were not found among the rolls it took from Math.random';
      continue;
    }
    const chosen = [...rolls.slice(0, start), ...wanted.rolls, nameRoll];
    const horse = await onRolls(rollsThenSeeded(chosen, attempt), make);
    if (sameGenes(horse.colorGenotype, wanted.genes)) {
      return horse;
    }
    failure =
      'a second horse on the same rolls up to its genes, then on the wanted ones, got other genes';
  }
  throw new Error(`The path could not be given chosen genes: ${failure}.`);
}
