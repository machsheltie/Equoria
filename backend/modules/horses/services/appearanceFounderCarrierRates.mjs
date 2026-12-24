/**
 * appearanceFounderCarrierRates.mjs
 *
 * What a NEW founder of a breed is drawn with beyond its breed file's colour
 * odds: the owner-approved carrier rates and the curl genes. Which breeds may
 * carry a variant at all is decided in appearanceBreedProvenance.mjs, which
 * never imports this file. Pure functions, no Prisma. Dark until the genetics
 * cutover (Q-GEN-CUTOVER). Never expose these odds to players (q274).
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

/**
 * Q-DESK-1013: about 5 in 6 American Bashkir Curly founders are curly. The mix
 * is Thomer 2018 Table 1 (PMC5913262, 157 horses), straight raised to 1 in 6.
 * Each row: weight, variants on copy A, variants on copy B. Secret odds.
 */
const founderCurlRows = Object.freeze({
  'american bashkir curly': Object.freeze([
    [110, ['CURLY_KRT25'], ['CURLY_KRT25']],
    [430, ['CURLY_KRT25'], []],
    [15, ['CURLY_SP6'], ['CURLY_SP6']],
    [80, ['CURLY_SP6'], []],
    [30, ['CURLY_KRT25'], ['CURLY_SP6']],
    [133, [], []],
  ]),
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

function drawRoll(random, caller) {
  const roll = random();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`${caller}: random() must return [0, 1), got ${roll}`);
  }
  return roll;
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
  const roll = drawRoll(random, 'drawFounderVariantCopies');
  const carrier = roll < rate;
  return {
    unitId,
    copies: carrier ? 1 : 0,
    evidenceBasis: carrier ? evidenceBasis : 'none',
    reason: carrier ? reason : 'notDrawn',
    rulingRef,
  };
}

/**
 * The curl genes a NEW founder starts with on each copy of chromosome 11, or
 * null for a breed that is never curly. These are not carrier rates: a founder
 * may start with two copies. Reads `random` (returns [0, 1)) once, and only
 * for a breed with rows.
 *
 * @param {string} breedName
 * @param {() => number} random
 * @returns {{ copyA: string[], copyB: string[] }|null}
 */
export function drawFounderCurls(breedName, random) {
  const breed = normalizeBreedName(breedName);
  if (!Object.hasOwn(founderCurlRows, breed)) {
    return null;
  }
  const rows = founderCurlRows[breed];
  const total = rows.reduce((sum, [weight]) => sum + weight, 0);
  let left = drawRoll(random, 'drawFounderCurls') * total;
  const [, copyA, copyB] =
    rows.find(([weight]) => {
      left -= weight;
      return left < 0;
    }) ?? rows.at(-1);
  return { copyA: [...copyA], copyB: [...copyB] };
}
