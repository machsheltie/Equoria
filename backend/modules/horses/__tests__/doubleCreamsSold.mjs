/**
 * What the breed tests share about new horses with two Creams (Equoria-dklvd; owner ruling 2026-12-30,
 * chat-1230-no-foal-only-colors: no color comes only in foals).
 *
 * Many of these colors are too rare to be met in a test's stream of new horses. A test lets them appear there without
 * asking for them, and proves here, from the genes themselves, that the breed sells exactly the ones it types.
 */
import { dilutedColorName } from '../services/coatColorNaming.mjs';
import { coreLoci } from '../services/genotypeGenerationService.mjs';
import {
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../services/phenotypeCalculationService.mjs';

const plainPairs = {
  G_Gray: 'g/g',
  LP_LeopardComplex: 'lp/lp',
  W_DominantWhite: 'w/w',
  BR1_Brindle1: 'n/n',
};

/**
 * Every color name, sorted, of a new horse with two Creams that no gray or pattern covers; none when no weight allows two.
 * Refused when any of these horses has the name of another one: the list alone would stay the same.
 */
export function namesWithTwoCreams(profile) {
  const pairsAt = locus => {
    const sold = Object.entries(profile.alleleWeights[locus])
      .filter(([, weight]) => weight > 0)
      .map(([pair]) => pair);
    const only = locus === 'Cr_Cream' ? 'Cr/Cr' : plainPairs[locus];
    return only ? sold.filter(pair => pair === only) : sold;
  };
  const genotypes = coreLoci.reduce(
    (list, locus) =>
      list.flatMap(genotype => pairsAt(locus).map(pair => ({ ...genotype, [locus]: pair }))),
    [{}],
  );
  const names = new Set();
  const wrong = new Set();
  for (const genotype of genotypes) {
    const { colorName } = calculatePhenotype(genotype);
    noteWrongCreamName(wrong, genotype, colorName);
    names.add(colorName);
  }
  refuseWrongCreamNames(wrong);
  return [...names].sort();
}

/** True for a name of two Creams on any base: the five plain ones, the same with Dun, Roan or Silver, and Ivory on Champagne. */
export const isDoubleCreamName = name => /Cremello|Perlino|Smoky Cream|Ivory/.test(name);

const has = (pair, allele) => (pair ?? '').split('/').includes(allele);

/** Gray, leopard, brindle and every dominant white but W20 name the horse themselves. */
const isNamedByAnotherGene = genotype =>
  has(genotype.G_Gray, 'G') ||
  has(genotype.LP_LeopardComplex, 'LP') ||
  (genotype.BR1_Brindle1 ?? 'n/n') !== 'n/n' ||
  (genotype.W_DominantWhite ?? 'w/w')
    .split('/')
    .some(allele => !['w', 'n', 'W20'].includes(allele));

/**
 * The Ivory name of a Champagne horse with two Creams, or null. By the owner's rulings (q309, q312) one Cream and one Pearl
 * together count as two Creams once Dun or Silver shows too; without those the horse is a Cream Pearl Champagne.
 */
function ivoryNameFor(genotype) {
  const dun = has(genotype.D_Dun, 'D');
  const silver = has(genotype.Z_Silver, 'Z') && genotype.E_Extension !== 'e/e';
  const isOneCreamOnePearl = has(genotype.Cr_Cream, 'Cr') && has(genotype.Prl_Pearl, 'prl');
  if (genotype.Cr_Cream !== 'Cr/Cr' && !(isOneCreamOnePearl && (dun || silver))) {
    return null;
  }
  return `${silver ? 'Silver ' : ''}Ivory${dun ? ' Dun' : ''} Champagne`;
}

/** The one double cream name these genes may have, typed here and not taken from the namer; null when they may have none. */
export function doubleCreamNameFor(genotype) {
  if (has(genotype.Ch_Champagne, 'Ch')) {
    return isNamedByAnotherGene(genotype) ? null : ivoryNameFor(genotype);
  }
  if (genotype.Cr_Cream !== 'Cr/Cr' || isNamedByAnotherGene(genotype)) {
    return null;
  }
  const dun = has(genotype.D_Dun, 'D');
  const roan = has(genotype.Rn_Roan, 'Rn');
  const silver = has(genotype.Z_Silver, 'Z');
  const pearl = has(genotype.Prl_Pearl, 'prl');
  const wild = has(genotype.A_Agouti, 'A+');
  if (genotype.E_Extension === 'e/e') {
    return pearl ? 'Cremello Pearl' : dun ? 'Cremello Dun' : 'Cremello';
  }
  if (!wild && !has(genotype.A_Agouti, 'A') && has(genotype.A_Agouti, 'At')) {
    return pearl ? 'Seal Perlino Pearl' : 'Seal Perlino';
  }
  if (wild && !dun && !roan && !silver) {
    return pearl ? 'Wild Perlino Pearl' : 'Wild Perlino';
  }
  const noun = genotype.A_Agouti === 'a/a' ? 'Smoky Cream' : 'Perlino';
  if (pearl) {
    return `${noun} Pearl`;
  }
  if (silver) {
    return `Silver ${noun}`;
  }
  if (dun) {
    return `${noun} Dun`;
  }
  return roan && noun === 'Perlino' ? 'Perlino Roan' : noun;
}

/**
 * Adds the horse to `wrong` (a Set) when its name and its Creams disagree: a name of two Creams without two Creams, two
 * Creams without one, or the name of another base. The rare names have no share check, so each horse is checked.
 */
export function noteWrongCreamName(wrong, genotype, name) {
  if ((isDoubleCreamName(name) ? name : null) !== doubleCreamNameFor(genotype)) {
    const { E_Extension, A_Agouti, Cr_Cream, D_Dun, G_Gray } = genotype;
    wrong.add(`${[E_Extension, A_Agouti, Cr_Cream, D_Dun, G_Gray].join(' ')}: ${name}`);
  }
}

/** Fails, with every horse in it, when noteWrongCreamName recorded one. */
function refuseWrongCreamNames(wrong) {
  if (wrong.size > 0) {
    throw new Error(`wrong name for its Creams: ${[...wrong].join('; ')}`);
  }
}

/**
 * The breed's phenotype for this genotype, refused when its name and its Creams disagree. For loops that only collect
 * names or count shares: there a wrong name that is right for another horse would pass unseen.
 */
export function namedBreedPhenotype(genotype, profile, rng) {
  const phenotype = calculateBreedPhenotype(genotype, profile, rng);
  const wrong = new Set();
  noteWrongCreamName(wrong, genotype, phenotype.colorName);
  refuseWrongCreamNames(wrong);
  return phenotype;
}

/** The real namer's name for this genotype with or without a roan that shows, refused when it does not fit its Creams. */
export function namedDilutedColor(genotype, roanShows) {
  const name = dilutedColorName(genotype, roanShows);
  const wrong = new Set();
  noteWrongCreamName(wrong, { ...genotype, Rn_Roan: roanShows ? 'Rn/rn' : 'rn/rn' }, name);
  refuseWrongCreamNames(wrong);
  return name;
}

/** How far a share in percent may be off in a stream of this many rolls: 4.2 sampling deviations. */
export const sampledWithin = (percent, rolls) =>
  4.2 * Math.sqrt((percent * (100 - percent)) / rolls);
