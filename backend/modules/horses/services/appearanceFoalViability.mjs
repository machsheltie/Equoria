/**
 * appearanceFoalViability.mjs
 *
 * Phase-aware viability of one chromosome's copies (Equoria-8xxnf.11). Owner
 * rulings q394 / q416 / q422 / q428 / q430: Equoria has no foal deaths and no
 * aborted foals. A combination that is fatal, or unproven and owner-designated
 * to re-roll, is silently re-rolled before the foal exists; confirmed viable
 * homozygotes and pairs are born (W15/W15, W19/W19, W20/W20, EDXW1/EDXW1,
 * EDXW3/EDXW3, SW1/SW1, SW2/SW2, SW1/SW2, W4/W20, TO/TO, SB1/SB1, ...).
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
  const [first, second] = copies.map(ids => ids.filter(viabilityRelevant));
  const problems = [];
  for (const id of new Set(first)) {
    if (second.includes(id)) {
      const verdict = evaluateWhitePatternPairViability(id, id);
      if (verdict.rerollRequired) {
        problems.push({ code: 'homozygousReroll', variantIds: [id], reason: verdict.reason });
      }
    }
  }
  for (const a of new Set(first)) {
    for (const b of new Set(second)) {
      if (a === b || getVariant(a).gene !== getVariant(b).gene) {
        continue;
      }
      const verdict = evaluateWhitePatternPairViability(a, b);
      if (verdict.rerollRequired) {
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
