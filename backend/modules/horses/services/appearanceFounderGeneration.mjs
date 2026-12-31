/**
 * appearanceFounderGeneration.mjs
 *
 * Genome-native founders (Equoria-8xxnf.11). A new horse with no parents gets
 * a phased appearance genome as its own source of truth; its legacy
 * colorGenotype becomes a verified projection (appearanceGenomeRecord.mjs,
 * buildGenomeNativeRecord). Dark until the genetics cutover (Q-GEN-CUTOVER):
 * nothing in the game calls this yet.
 *
 * One founder, one attempt:
 *   1. Draw the breed's approved colour odds (breedGeneticProfile, the same
 *      secret odds and the same generateGenotype draw the live game uses, so
 *      the projection matches the live founder from the same random sequence).
 *      No breed has variant or phased-haplotype frequencies yet (spec §18.1);
 *      the approved per-locus genotype odds are the only sourced frequencies,
 *      and each legacy token names one registry variant or one cis haplotype.
 *   2. Breed provenance gates what may be seeded (q322-q327, q408): a variant
 *      outside its documented breeds is not generated. Provenance changes how
 *      often a variant is born, never how it is expressed (spec §18.1).
 *   3. Owner-approved founder carrier draws, through drawFounderVariantCopies
 *      for every foundation unit (8xxnf.21; today the q324 / Q-DESK-496
 *      Falabella Mushroom at 4%). A drawn copy keeps its label
 *      (provenanceLabel: xGameplayOnly / gameplayOnlyRareFounder / q324).
 *      The curl genes of the American Bashkir Curly (Q-DESK-1013) are not
 *      carrier draws: drawFounderCurls gives both copies of chromosome 11 at
 *      once, already phased, after step 4, so no colour draw moves. Tiger Eye
 *      of the Paso Fino (Q-DESK-969 A) is drawn the same way (addFounderTigerEye),
 *      and is added to chromosome 1 beside what is there.
 *   4. Phase is sampled once and persisted (appearancePhaseAssignment.mjs):
 *      genes at random, documented cis haplotypes kept together, other
 *      same-gene variants kept apart unless no accepted arrangement can
 *      (then the fewest undocumented same-gene cis pairs; Q-DESK-686 keeps
 *      viable same-chromosome KIT combinations with no blanket re-roll for an
 *      unreported combination), and only arrangements that pass specific
 *      viability safeguards (appearanceFoalViability.mjs).
 *   5. A founder with no viable arrangement is silently re-rolled from step 1
 *      (q394 / q430; Q-DESK-686 preserves these specific viability
 *      safeguards). After `maxAttempts` the result is a deterministic
 *      refusal: no horse, never a dead one.
 *
 * Pure functions, no Prisma. Never exposes odds or genotypes (q274).
 */

import { generateGenotype } from './genotypeGenerationService.mjs';
import { fromLegacyColorGenotype } from './legacyColorGenotypeConversion.mjs';
import { evaluateBreedProvenance } from './appearanceBreedProvenance.mjs';
import {
  drawFounderCurls,
  drawFounderTigerEye,
  drawFounderVariantCopies,
} from './appearanceFounderCarrierRates.mjs';
import { getVariant, listFoundationGenerationUnits } from './appearanceVariantRegistry.mjs';
import { registryCallRepresentation } from './appearanceCallRecord.mjs';
import { samplePhaseArrangement } from './appearancePhaseAssignment.mjs';
import { isViableChromosome } from './appearanceFoalViability.mjs';
import { validateAppearanceGenome } from './appearanceGenome.mjs';
import { sexChromosomesFor } from './appearanceGenomeRecord.mjs';

const defaultMaxAttempts = 100;

/** Founder phase is a sampled population draw, persisted once (spec §3). */
const founderPhaseQuality = 'STATISTICAL';

function emptyChromosome(chromosomeId, sexChromosomes) {
  const single = chromosomeId === 'ECAX' && sexChromosomes === 'XY';
  return {
    copies: single
      ? [{ copyId: 'X', phasedVariants: [] }]
      : [
          { copyId: 'A', phasedVariants: [] },
          { copyId: 'B', phasedVariants: [] },
        ],
    unphasedCalls: [],
    phaseResolution: 'UNRESOLVED',
    phaseConstraints: [],
  };
}

/** The unit provenance is judged on: a haplotype component's whole haplotype. */
function provenanceUnitOf(variantId) {
  return getVariant(variantId)?.generationHaplotypeId ?? variantId;
}

/** Remove every call the breed may not seed; returns what was removed and why. */
function applyBreedProvenance(genome, breedName) {
  const adjustments = [];
  const keep = call => {
    const unitId = provenanceUnitOf(call.variantId);
    const verdict = evaluateBreedProvenance(unitId, breedName);
    if (!verdict.eligible) {
      adjustments.push({
        variantId: call.variantId,
        unitId,
        reason: verdict.reason,
        rulingRef: verdict.rulingRef,
      });
    }
    return verdict.eligible;
  };
  for (const [chromosomeId, chromosome] of Object.entries(genome.chromosomes)) {
    chromosome.unphasedCalls = chromosome.unphasedCalls.filter(keep);
    const present = new Set(chromosome.unphasedCalls.map(c => c.variantId));
    chromosome.phaseConstraints = chromosome.phaseConstraints.filter(c =>
      c.variantIds.every(id => present.has(id)),
    );
    if (chromosome.unphasedCalls.length === 0) {
      delete genome.chromosomes[chromosomeId];
    }
  }
  genome.unplacedCalls = genome.unplacedCalls.filter(keep);
  return adjustments;
}

/** Owner-approved labeled carrier copies (drawFounderVariantCopies). */
function applyCarrierDraws(genome, breedName, rng) {
  const drawn = [];
  for (const unit of listFoundationGenerationUnits()) {
    const draw = drawFounderVariantCopies(unit.unitId, breedName, rng);
    if (draw.copies !== 1) {
      continue;
    }
    const present = unit.variantIds.some(id =>
      Object.values(genome.chromosomes).some(c => c.unphasedCalls.some(x => x.variantId === id)),
    );
    if (present) {
      continue;
    }
    const provenanceLabel = {
      unitId: draw.unitId,
      evidenceBasis: draw.evidenceBasis,
      reason: draw.reason,
      rulingRef: draw.rulingRef,
    };
    for (const variantId of unit.variantIds) {
      const chromosomeId = getVariant(variantId).chromosome;
      genome.chromosomes[chromosomeId] ??= emptyChromosome(chromosomeId, genome.sexChromosomes);
      genome.chromosomes[chromosomeId].unphasedCalls.push({
        variantId,
        dosage: 1,
        ...registryCallRepresentation(variantId),
        provenanceLabel,
      });
    }
    drawn.push(provenanceLabel);
  }
  return drawn;
}

/** A variant a founder is drawn with already phased, labelled with the ruling that draws it. */
const phasedFounderCall = (variantId, rulingRef) => ({
  variantId,
  ...registryCallRepresentation(variantId),
  phaseQuality: founderPhaseQuality,
  provenanceLabel: { unitId: variantId, evidenceBasis: 'documented', reason: null, rulingRef },
});

const phasedChromosome = (copyA, copyB) => ({
  copies: [
    { copyId: 'A', phasedVariants: copyA },
    { copyId: 'B', phasedVariants: copyB },
  ],
  unphasedCalls: [],
  phaseResolution: 'RESOLVED',
});

/**
 * A new founder's chromosome 11 with its curl genes (Q-DESK-1013), or null when
 * it has none. Chromosome 11 holds no other appearance gene.
 *
 * @param {string} breedName
 * @param {() => number} rng - returns [0, 1); read once, only for a curly breed
 * @returns {object|null}
 */
export function founderCurlChromosome(breedName, rng) {
  const curls = drawFounderCurls(breedName, rng);
  if (curls === null || (curls.copyA.length === 0 && curls.copyB.length === 0)) {
    return null;
  }
  const curlCall = variantId => phasedFounderCall(variantId, 'Q-DESK-1013');
  return phasedChromosome(curls.copyA.map(curlCall), curls.copyB.map(curlCall));
}

/**
 * Adds a new founder's Tiger Eye (Q-DESK-969 A) to a phased genome. Chromosome 1 also
 * holds Leopard, so what is there stays on its copy.
 *
 * @param {object} genome - a phased founder genome; changed in place
 * @param {string} breedName
 * @param {() => number} rng - returns [0, 1); read once, only for a breed with rows
 */
export function addFounderTigerEye(genome, breedName, rng) {
  const drawn = drawFounderTigerEye(breedName, rng);
  if (drawn === null) {
    return;
  }
  [drawn.copyA, drawn.copyB].forEach((variantIds, copy) => {
    for (const variantId of variantIds) {
      const { chromosome } = getVariant(variantId);
      genome.chromosomes[chromosome] ??= phasedChromosome([], []);
      genome.chromosomes[chromosome].copies[copy].phasedVariants.push(
        phasedFounderCall(variantId, 'Q-DESK-969'),
      );
    }
  });
}

/** Sample every chromosome's phase once; false when one has no viable arrangement. */
function phaseEveryChromosome(genome, rng) {
  for (const chromosome of Object.values(genome.chromosomes)) {
    const byId = new Map(chromosome.unphasedCalls.map(c => [c.variantId, c]));
    const arrangement = samplePhaseArrangement(
      chromosome.unphasedCalls.map(c => ({ variantId: c.variantId, dosage: c.dosage })),
      rng,
      {
        copyCount: chromosome.copies.length,
        transPairs: chromosome.phaseConstraints.map(c => c.variantIds),
        accept: isViableChromosome,
      },
    );
    if (arrangement === null) {
      return false;
    }
    chromosome.copies.forEach((copy, i) => {
      copy.phasedVariants = arrangement[i].map(id => {
        const { dosage: _dosage, ...call } = byId.get(id);
        return { ...call, phaseQuality: founderPhaseQuality };
      });
    });
    chromosome.unphasedCalls = [];
    chromosome.phaseResolution = 'RESOLVED';
    delete chromosome.phaseConstraints;
  }
  return true;
}

/**
 * Generate a new founder's phased appearance genome.
 *
 * @param {object} options
 * @param {string} options.breedName - Equoria breed name (provenance is by name)
 * @param {object|null} options.breedGeneticProfile - the breed's approved odds
 * @param {string} options.sex - Horse.sex
 * @param {() => number} [options.rng] - returns [0, 1)
 * @param {number} [options.maxAttempts]
 * @returns {{ status: 'generated', genome: object, provenanceAdjustments: object[],
 *             carrierDraws: object[], attempts: number }
 *   | { status: 'refused', reason: string, attempts: number }}
 */
export function generateFounderAppearanceGenome({
  breedName,
  breedGeneticProfile,
  sex,
  rng = Math.random,
  maxAttempts = defaultMaxAttempts,
}) {
  const sexChromosomes = sexChromosomesFor(sex);
  if (sexChromosomes === 'UNKNOWN') {
    return { status: 'refused', reason: 'founderSexUnknown', attempts: 0 };
  }
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const legacy = generateGenotype(breedGeneticProfile, rng);
    const { genome } = fromLegacyColorGenotype(legacy, { sexChromosomes });
    const provenanceAdjustments = applyBreedProvenance(genome, breedName);
    const carrierDraws = applyCarrierDraws(genome, breedName, rng);
    if (!phaseEveryChromosome(genome, rng)) {
      continue;
    }
    const curlChromosome = founderCurlChromosome(breedName, rng);
    if (curlChromosome !== null) {
      genome.chromosomes.ECA11 = curlChromosome;
    }
    addFounderTigerEye(genome, breedName, rng);
    genome.migrationProvenance = 'founderGenerated';
    const { valid, errors } = validateAppearanceGenome(genome);
    if (!valid) {
      throw new Error(`generateFounderAppearanceGenome: invalid genome ${JSON.stringify(errors)}`);
    }
    return { status: 'generated', genome, provenanceAdjustments, carrierDraws, attempts: attempt };
  }
  return { status: 'refused', reason: 'noViableFounder', attempts: maxAttempts };
}
