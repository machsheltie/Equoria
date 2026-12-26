/**
 * appearanceParentGenome.mjs
 *
 * A parent's appearance genome, ready to breed from (Equoria-8xxnf.37). Most
 * living horses came from the old genotype, which never said which genes sit on
 * the same copy of a chromosome, and the breeding code refuses to guess
 * (appearanceMeiosis.mjs). So that such a horse can still have foals:
 *
 *   - the stored record is used when it is current, else it is rebuilt from the
 *     horse's genotype;
 *   - an arrangement the data leave open is chosen once per horse and chromosome,
 *     the way a founder's is (appearancePhaseAssignment.mjs), from a random source
 *     seeded by the horse id: every foal of that horse sees the same one, and
 *     nothing is written to the parent. An arrangement a living horse could have
 *     is preferred, and copies that are already known stay as they are. Two
 *     splashed whites of one gene, two W genes, and two Eden White genes are the
 *     exception: the old pair (`SW3/SW5`, `W10/W22`, `EDXW1/EDXW2`) says one came
 *     from each parent, so they stay on opposite copies even when a new foal could not
 *     have both (Q-DESK-1140 and Q-DESK-1161 leave living horses as they are). W
 *     genes that the registry knows on one copy stay together (W20 with W22,
 *     Q-GEN-LINKAGE);
 *   - an empty genotype says nothing about the horse, so it is refused, not read as
 *     a plain bay. The live game rolls such a parent's genes for the foal's breed;
 *   - genes with no known chromosome (an old splash with no exact type) are
 *     handed back apart, because no linkage or phase is known for them
 *     (appearanceFoalGenes.mjs passes them on).
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER). Pure: no database access.
 */

import { parentChromosomeCopies } from './appearanceMeiosis.mjs';
import { samplePhaseArrangement } from './appearancePhaseAssignment.mjs';
import { isViableChromosome } from './appearanceFoalViability.mjs';
import { getVariant } from './appearanceVariantRegistry.mjs';
import {
  buildAppearanceGenomeRecord,
  readAppearanceGenomeRecord,
} from './appearanceGenomeRecord.mjs';
import { seededTendencyRandom } from './appearanceTendencyModel.mjs';

/** Part of the seed: a new number would give every such horse a new arrangement. */
const arrangementSeedVersion = 1;

function refused(reason, details = {}) {
  return { status: 'refused', reason, ...details };
}

/** Whether the old genotype wrote this gene in its splashed white, W or Eden White pair. */
const isSplash = id => getVariant(id)?.phenotypeModelId === 'splashWhite';
const isDominantWhite = id => /^KIT_W\d/.test(id) || id === 'kitWhiteUnknownLegacy';
const isEdenWhite = id => getVariant(id)?.phenotypeModelId === 'hps5EdenWhite';

/**
 * Pairs of white genes that the old genotype wrote as one pair: one came from each
 * parent, so they are never on one copy, unless the registry knows them there. A pair
 * with both genes already on a copy is left as it is stored.
 */
function onePerParentPairs({ copies, unphasedCalls }) {
  const idsOf = calls => calls.map(call => call.variantId);
  const placed = new Set(copies.flatMap(copy => idsOf(copy.phasedVariants)));
  const called = [...new Set([...placed, ...idsOf(unphasedCalls)])];
  return [isSplash, isDominantWhite, isEdenWhite].flatMap(inStoredPair => {
    const ids = called.filter(inStoredPair);
    return ids.flatMap((a, i) =>
      ids
        .slice(i + 1)
        .filter(b => !(placed.has(a) && placed.has(b)))
        .filter(b => getVariant(a).gene === getVariant(b).gene)
        .filter(b => !getVariant(a).knownCisWith.includes(b))
        .map(b => [a, b]),
    );
  });
}

/** The chromosome with every call on a copy, or null when no arrangement is possible. */
function settledChromosome(chromosome, chromosomeId, horseId) {
  const byId = new Map();
  const dosage = new Map();
  const add = ({ dosage: copies = 1, ...call }) => {
    byId.set(call.variantId, byId.get(call.variantId) ?? call);
    dosage.set(call.variantId, (dosage.get(call.variantId) ?? 0) + copies);
  };
  chromosome.copies.forEach(copy => copy.phasedVariants.forEach(add));
  chromosome.unphasedCalls.forEach(add);
  // Sorted, so the choice does not depend on the order the genotype was stored in.
  const calls = [...dosage]
    .map(([variantId, copies]) => ({ variantId, dosage: copies }))
    .sort((a, b) => (a.variantId < b.variantId ? -1 : 1));
  const keepsKnownCopies = arrangement =>
    chromosome.copies.every((copy, i) =>
      copy.phasedVariants.every(call => arrangement[i].includes(call.variantId)),
    );
  const sample = accept =>
    samplePhaseArrangement(
      calls,
      seededTendencyRandom(horseId, `arrangement:${chromosomeId}`, arrangementSeedVersion),
      {
        copyCount: chromosome.copies.length,
        transPairs: [
          ...(chromosome.phaseConstraints ?? []).map(c => c.variantIds),
          ...onePerParentPairs(chromosome),
        ],
        accept,
      },
    );
  const arrangement =
    sample(copies => keepsKnownCopies(copies) && isViableChromosome(copies)) ??
    sample(keepsKnownCopies);
  if (arrangement === null) {
    return null;
  }
  const copies = chromosome.copies.map((copy, i) => {
    const known = new Map(copy.phasedVariants.map(call => [call.variantId, call]));
    return {
      ...copy,
      // A chosen arrangement was not observed, and says so.
      phasedVariants: arrangement[i].map(
        id => known.get(id) ?? { ...byId.get(id), phaseQuality: 'UNKNOWN' },
      ),
    };
  });
  return { copies, unphasedCalls: [], phaseResolution: 'RESOLVED' };
}

function isEmptyGenotype(colorGenotype) {
  return Boolean(colorGenotype) && Object.keys(colorGenotype).length === 0;
}

function currentGenome({ sex, colorGenotype, appearanceGenome }) {
  const stored = readAppearanceGenomeRecord(appearanceGenome, { colorGenotype, sex });
  if (stored.state === 'current') {
    return { source: 'stored', genome: stored.record.genome };
  }
  return {
    source: 'rebuilt',
    genome: buildAppearanceGenomeRecord(colorGenotype, sex)?.genome ?? null,
  };
}

/**
 * @param {{ id: number, sex: string, colorGenotype: unknown, appearanceGenome: unknown }} parent
 *   the parent's row; never changed
 * @returns {{ status: 'ready', genome: object, unplaced: object[], source: 'stored'|'rebuilt' }
 *   | { status: 'refused', reason: string }} never throws
 */
export function readyParentGenome(parent) {
  try {
    if (isEmptyGenotype(parent.colorGenotype)) {
      return refused('parentGenomeUnusable');
    }
    const { genome, source } = currentGenome(parent);
    if (genome === null) {
      return refused('parentGenomeUnusable');
    }
    if (genome.sexChromosomes === 'UNKNOWN') {
      return refused('parentSexChromosomesUnknown');
    }
    const chromosomes = {};
    for (const [chromosomeId, chromosome] of Object.entries(genome.chromosomes)) {
      const settled =
        parentChromosomeCopies(genome, chromosomeId).status === 'ready'
          ? chromosome
          : settledChromosome(chromosome, chromosomeId, parent.id);
      if (settled === null) {
        return refused('parentPhaseUnresolved');
      }
      chromosomes[chromosomeId] = settled;
    }
    return {
      status: 'ready',
      genome: { ...genome, chromosomes, unplacedCalls: [] },
      unplaced: genome.unplacedCalls,
      source,
    };
  } catch (error) {
    return refused('parentGenomeUnusable', { error });
  }
}
