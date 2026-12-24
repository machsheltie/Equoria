/**
 * appearanceFounderCarrierRates.mjs
 *
 * What a NEW founder of a breed is drawn with beyond its breed file's colour
 * odds: the owner-approved carrier rates. Which breeds may carry a variant at
 * all is decided in appearanceBreedProvenance.mjs, which never imports this
 * file. Pure functions, no Prisma. Dark until the genetics cutover
 * (Q-GEN-CUTOVER). Never expose these odds to players (q274).
 */

import { evaluateBreedProvenance, normalizeBreedName } from './appearanceBreedProvenance.mjs';

/**
 * Owner-approved founder carrier rates: the share of new founders of a breed
 * that start with ONE copy of a variant (never two). An eligible breed with no
 * rate here seeds nothing. Keys are normalized breed names. MFSD12_Mu
 * Falabella 0.04: Q-DESK-496 (use the real breed's prevalence); research
 * Equoria-8xxnf.26 took the closest genotyped breed, the American Miniature
 * Horse (5 of 129 N/Mu, none Mu/Mu; Tanaka 2019, Genes 10:826, Table 4).
 */
const approvedFounderCarrierRates = Object.freeze({
  MFSD12_Mu: Object.freeze({ falabella: 0.04 }),
});

/** The approved founder carrier rate for an eligible breed, else null. Never throws. */
export function getApprovedFounderCarrierRate(unitId, breedName) {
  if (!evaluateBreedProvenance(unitId, breedName).eligible) {
    return null;
  }
  const rates = approvedFounderCarrierRates[unitId];
  const breed = normalizeBreedName(breedName);
  return rates && Object.hasOwn(rates, breed) ? rates[breed] : null;
}

/**
 * Copies (0 or 1) of a variant a NEW founder starts with, plus the label a
 * carrier keeps (Equoria-8xxnf.11 calls this; existing horses are never
 * drawn). Reads `random` (returns [0, 1)) once, only when a rate applies.
 */
export function drawFounderVariantCopies(unitId, breedName, random) {
  const { eligible, evidenceBasis, reason, rulingRef } = evaluateBreedProvenance(unitId, breedName);
  const rate = getApprovedFounderCarrierRate(unitId, breedName);
  if (rate === null) {
    const why = eligible ? 'noApprovedFounderRate' : reason;
    return { unitId, copies: 0, evidenceBasis: 'none', reason: why, rulingRef };
  }
  const roll = random();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`drawFounderVariantCopies: random() must return [0, 1), got ${roll}`);
  }
  const carrier = roll < rate;
  return {
    unitId,
    copies: carrier ? 1 : 0,
    evidenceBasis: carrier ? evidenceBasis : 'none',
    reason: carrier ? reason : 'notDrawn',
    rulingRef,
  };
}
