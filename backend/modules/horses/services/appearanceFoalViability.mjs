/**
 * appearanceFoalViability.mjs
 *
 * Phase-aware viability of one chromosome's copies (Equoria-8xxnf.11). Owner
 * rulings q394 / q416 / q422 / q428 / q430: Equoria has no foal deaths and no
 * aborted foals. A combination that is fatal, or unproven and owner-designated
 * to re-roll, is silently re-rolled before the foal exists; confirmed viable
 * homozygotes and pairs are born (W15/W15, W19/W19, W20/W20, EDXW1/EDXW1,
 * EDXW3/EDXW3, SW1/SW1, SW2/SW2, SW1/SW2, SW1/SW3, W4/W20, TO/TO, SB1/SB1, ...).
 * q410: this is a modeling choice, never a health effect.
 *
 * The verdicts come from the dark policy in appearanceBreedProvenance.mjs
 * (evaluateHomozygousViability, evaluateWhitePatternPairViability), which reads
 * the registry's zygosity evidence. This file adds only phase: a variant on
 * every copy is a homozygote, and two different variants of one gene on
 * different copies are a compound. Two variants on the same copy leave the
 * other copy intact, so a cis haplotype is never a compound.
 *
 * Scope: the white-pattern genes those rulings cover (KIT, MITF, PAX3, HPS5,
 * EDNRB). Linked roan markers and the legacy roan route are not white-spotting
 * alleles and form no compound. Other genes are never re-rolled here (a
 * PATN1, BR1 or eA homozygote is born as today).
 *
 * Pure functions, no Prisma.
 */

import { getVariant } from './appearanceVariantRegistry.mjs';
import { evaluateWhitePatternPairViability } from './appearanceBreedProvenance.mjs';

const whitePatternGenes = new Set(['KIT', 'MITF', 'PAX3', 'HPS5', 'EDNRB']);

function viabilityRelevant(variantId) {
  const entry = getVariant(variantId);
  return (
    entry !== null &&
    whitePatternGenes.has(entry.gene) &&
    entry.associationKind !== 'linkedHaplotypeMarker' &&
    entry.phenotypeModelId !== 'kitClassicRoan'
  );
}

/** The variants among `variantIds` that a viability rule can ever look at. */
export function viabilityRelevantIds(variantIds) {
  return variantIds.filter(viabilityRelevant);
}

/**
 * The policy verdict for variant `a` on one copy meeting variant `b` on the
 * other (a === b is the homozygote), or null when the pair is born. Only two
 * variants of one gene ever form a pair.
 */
function inviablePairVerdict(a, b) {
  if (getVariant(a).gene !== getVariant(b).gene) {
    return null;
  }
  const verdict = evaluateWhitePatternPairViability(a, b);
  return verdict.rerollRequired ? verdict : null;
}

/**
 * True when viability-relevant variant `a` on one copy and `b` on the other
 * would re-roll. The one rule every viability answer below is built from, so a
 * caller that groups gametes by their conflicts agrees with
 * chromosomeViabilityProblems exactly.
 */
export function isInviablePair(a, b) {
  return inviablePairVerdict(a, b) !== null;
}

/**
 * Why these copies would re-roll, or an empty list when they are born.
 *
 * @param {string[][]} copies - variantIds on each copy of one chromosome
 * @returns {Array<{ code: 'homozygousReroll'|'compoundReroll', variantIds: string[], reason: string }>}
 */
export function chromosomeViabilityProblems(copies) {
  if (copies.length < 2) {
    return [];
  }
  const [first, second] = copies.map(viabilityRelevantIds);
  const problems = [];
  for (const id of new Set(first)) {
    if (second.includes(id)) {
      const verdict = inviablePairVerdict(id, id);
      if (verdict) {
        problems.push({ code: 'homozygousReroll', variantIds: [id], reason: verdict.reason });
      }
    }
  }
  for (const a of new Set(first)) {
    for (const b of new Set(second)) {
      const verdict = a === b ? null : inviablePairVerdict(a, b);
      if (verdict) {
        problems.push({
          code: 'compoundReroll',
          variantIds: [a, b].sort(),
          reason: verdict.reason,
        });
      }
    }
  }
  return problems;
}

/** True when the copies are born as they are. */
export function isViableChromosome(copies) {
  return chromosomeViabilityProblems(copies).length === 0;
}
