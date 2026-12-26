/**
 * vetAppearanceView.mjs
 *
 * What a paid Genetic Testing visit shows of a horse's color (Equoria-8xxnf.19;
 * owner rulings q72, q274, q419, Q-DESK-826). Dark until the cutover: no route
 * calls it (appearanceHairNotLive.test.mjs); Equoria-8xxnf.42 connects it.
 *
 * Three kinds of result stay apart:
 *   - `colorGenotype`: the gene table. Its Agouti pair holds only A and a: wild
 *     bay and seal brown are no genes, they read from the black spread estimate.
 *     Only a known gene with a known pair is in it, and never Brindle.
 *   - `estimates`: inherited tendencies as Low, Average or High with a
 *     confidence word. Never the stored value.
 *   - `dna`: the hair genes, Brindle among them, by authored name and copies found.
 * What the horse looks like is not here: it is visible without a test. Looks
 * only, no health (q410), and nothing about a future foal (q91).
 *
 * Pure: no database access.
 */

import { resolveAppearanceGenome } from './appearanceMolecularResolver.mjs';
import { readAppearanceTendencyRecord } from './appearanceTendencyRecord.mjs';
import { estimateWordOf, playerHairDisclosure } from './appearanceHairPhenotype.mjs';
import { dominantWhiteName } from './coatColorNaming.mjs';
import { isKnownLegacyPair } from './legacyColorGenotypeConversion.mjs';

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Whether a dilution shows, or may show when the phase of its pair is unknown. */
const showsDilution = ({ expression }) => ['expressed', 'phaseDependent'].includes(expression);

/** Base chestnut in the sense flaxen has everywhere: red, with no dilution showing. */
function isUndilutedChestnut({ basePigment, dilutions, limitedCalls }) {
  const { cream, pearl, champagne, trueDun } = dilutions;
  const { snowdrop, sunshine } = limitedCalls;
  return (
    basePigment.family === 'red' &&
    ![cream, pearl, champagne, trueDun, snowdrop, sunshine].some(showsDilution)
  );
}

/** The color estimates, in the order shown. A white horse has none. */
const colorEstimates = Object.freeze([
  {
    trait: 'bayBlackDistribution',
    label: 'Black spread',
    confidence: 'Moderate',
    // Black pigment and an A: the bay family.
    appliesTo: ({ basePigment }) => basePigment.family === 'bay',
  },
  { trait: 'sooty', label: 'Sooty', confidence: 'Low', appliesTo: () => true },
  { trait: 'pangare', label: 'Pangare', confidence: 'Low', appliesTo: () => true },
  { trait: 'flaxen', label: 'Flaxen', confidence: 'Low', appliesTo: isUndilutedChestnut },
]);

const isWhiteHorse = (phenotype, colorGenotype) =>
  phenotype?.isWhite === true || dominantWhiteName(colorGenotype.W_DominantWhite) !== null;

/** An Agouti pair with At and A+ read as A. */
const plainAgouti = pair =>
  pair
    .split('/')
    .map(allele => (allele === 'At' || allele === 'A+' ? 'A' : allele))
    .join('/');

/**
 * The pairs of the stored genotype a player may see. Anything that is not a
 * known gene with a known pair is left out, so a damaged record tells nothing.
 * Brindle is left out always: its DNA row says it, and counts a male's single
 * copy correctly.
 */
function geneTable(colorGenotype) {
  return Object.fromEntries(
    Object.entries(colorGenotype)
      .filter(([locus, pair]) => locus !== 'BR1_Brindle1' && isKnownLegacyPair(locus, pair))
      .map(([locus, pair]) => [locus, locus === 'A_Agouti' ? plainAgouti(pair) : pair]),
  );
}

/**
 * The result of a horse's color test, or null for an untested horse. The gene
 * table is always given. When the genes cannot be read as a whole, both lists are
 * empty; when only the hidden values cannot, the DNA rows stay and the estimates
 * that need them are missing (Equoria-8xxnf.49).
 *
 * @param {{ colorGenotype?: unknown, sex?: unknown, phenotype?: unknown,
 *   appearanceGenome?: unknown, appearanceTendencies?: unknown,
 *   colorGeneticsTested?: unknown, breedName?: string|null }} horse
 * @returns {{ colorGenotype: object|null,
 *   estimates: { label: string, value: 'Low'|'Average'|'High',
 *     confidence: 'Low'|'Moderate'|'High' }[],
 *   dna: { label: string, value: 'Not found'|'One copy'|'Two copies' }[] }|null}
 */
export function vetAppearanceView({
  colorGenotype,
  sex,
  phenotype,
  appearanceGenome,
  appearanceTendencies,
  colorGeneticsTested,
  breedName,
} = {}) {
  if (colorGeneticsTested !== true) {
    return null;
  }
  if (!isPlainObject(colorGenotype)) {
    return { colorGenotype: null, estimates: [], dna: [] };
  }
  const table = geneTable(colorGenotype);
  const genome = resolveAppearanceGenome(appearanceGenome, { colorGenotype, sex });
  if (genome.status !== 'resolved') {
    return { colorGenotype: table, estimates: [], dna: [] };
  }

  const { interpretation } = genome;
  const tendencies = readAppearanceTendencyRecord(appearanceTendencies);
  const hidden = tendencies.state === 'current' ? tendencies.record : null;
  const colors =
    hidden === null || isWhiteHorse(phenotype, colorGenotype)
      ? []
      : colorEstimates
          .filter(({ appliesTo }) => appliesTo(interpretation))
          .map(({ trait, label, confidence }) => ({
            label,
            value: estimateWordOf(hidden.values[trait]),
            confidence,
          }));
  const { estimates, dna } = playerHairDisclosure({
    hairBlock: hidden?.hair,
    interpretation,
    colorGeneticsTested,
    breedName,
  });
  return { colorGenotype: table, estimates: [...colors, ...estimates], dna };
}
