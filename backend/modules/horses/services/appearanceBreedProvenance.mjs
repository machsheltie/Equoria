/**
 * appearanceBreedProvenance.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): dark, pure breed-provenance and
 * viability/re-roll policy for restricted dilutions and white-pattern
 * variants (W1–W39, SW1–SW10, Snowdrop, Sunshine, Mushroom, EDXW1–3, TO, SB1).
 *
 * Owner rulings enforced:
 *   - q322 (Snowdrop): Gypsy Vanner / Gypsy Cob ONLY, rare founder-line scoped;
 *     no other breeds; Sno/Sun compound biology not established.
 *   - q323 (Sunshine): NO breed eligible under standard generation; research
 *     flag only; Sun/Sun, Cr/Sun, and Sno/Sun biology not established.
 *   - q324 (Mushroom): Shetland + Miniature-derived populations (documented);
 *     Falabella ONLY as a labeled `xGameplayOnly` rare founder; Caspian horse
 *     and Pony Of The Americas explicitly excluded.
 *   - q327 (Dominant White): full W1–W39 registry (no W29/W36) seeded strictly
 *     by documented provenance; cis haplotypes W17, W20+W22, W32+W35, W35+W37
 *     preserved (never standalone W37 founders by default).
 *   - q394 / q422 / q428 / q430 (Viability & Re-roll): zero foal deaths or
 *     abortions; confirmed lethal (EDNRB O/O) and unproven homozygotes (W3,
 *     W5, W10, W13, W22, SW3–SW10, EDXW2, unobserved/unknown W*) re-roll
 *     silently, while confirmed viable homozygotes and pairs (W15, W19, W20,
 *     W32, W34, W35, EDXW1, EDXW3, SW1, SW2, SW1/SW2, W4/W20) stay eligible.
 *   - q404 / q440: DARK until explicit cutover — never imported by live routes
 *     or horse creation/foaling until approved.
 *   - q410: appearance-only; ZERO health-genetics fields or hooks.
 */

import { getVariant, knownCisHaplotypes, variantRegistry } from './appearanceVariantRegistry.mjs';

export const breedProvenanceVersion = 1;

/** Canonical breed names matching backend/data/breeds/*.txt (case-insensitive normalization). */
function normalizeBreedName(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

function breedSet(names) {
  return Object.freeze(new Set(names.map(normalizeBreedName)));
}

/**
 * Multi-breed documented populations for W34 / W35 (q327).
 * Uses canonical Equoria breed names plus documented family populations.
 */
const warmbloodFamilyBreeds = [
  'American Warmblood',
  'Austrian Warmblood',
  'Bavarian Warmblood',
  'Belgian Warmblood',
  'British Warmblood',
  'Czech Warmblood',
  'Danish Warmblood',
  'Dutch Warmblood',
  'Hanoverian horse',
  'Holsteiner',
  'Hungarian Warmblood',
  'Luxembourg Warmblood',
  'Oldenburger',
  'Swedish Warmblood',
  'Swiss Warmblood',
  'Trakehner',
  'Zangersheide',
];

const stockFamilyBreeds = ['American Quarter Horse', 'American Paint Horse'];

const w35DocumentedBreeds = [
  'American Quarter Horse',
  'American Paint Horse',
  'Thoroughbred',
  'Arabian',
  'Anglo-Arabian',
  'Zangersheide',
  ...warmbloodFamilyBreeds,
];

const w34DocumentedBreeds = [
  'American Quarter Horse',
  'American Paint Horse',
  'Thoroughbred',
  'Arabian',
  'Standardbred',
  'Appaloosa',
  ...warmbloodFamilyBreeds,
];

/**
 * Provenance policy records keyed by variantId or haplotype unitId.
 *
 * Fields:
 *   - mode: 'broad' | 'documentedBreeds' | 'researchOnly' | 'haplotypeOnly'
 *   - documentedBreeds: canonical breed names backed by primary literature
 *   - gameplayOnlyBreeds: breeds explicitly authorized as labeled xGameplayOnly
 *   - excludedBreeds: breeds explicitly forbidden by owner ruling (e.g. q324)
 *   - rareFounder: true when restricted to rare founder-line seeding
 *   - requiredHaplotypeId: when a component variant must be generated via haplotype
 *   - notes: concise ruling provenance (never player-facing copy)
 */
const provenanceRules = Object.freeze({
  // q322 — Snowdrop (SLC45A2_Sno)
  SLC45A2_Sno: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Gypsy Vanner', 'Gypsy Cob']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    snoSunCompoundEstablished: false,
    rulingRef: 'q322',
  }),

  // q323 — Sunshine (SLC45A2_Sun)
  SLC45A2_Sun: Object.freeze({
    mode: 'researchOnly',
    documentedBreeds: Object.freeze([]),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    compoundBiologyEstablished: false,
    rulingRef: 'q323',
  }),

  // q324 — Mushroom (MFSD12_Mu)
  MFSD12_Mu: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze([
      'Shetland Pony',
      'American Miniature Horse',
      'Miniature Horse',
      'British Miniature Horse',
      'Mini Shetland Pony',
    ]),
    gameplayOnlyBreeds: Object.freeze(['Falabella']),
    excludedBreeds: Object.freeze(['Caspian horse', 'Pony Of The Americas']),
    rareFounder: true,
    rulingRef: 'q324',
  }),

  // q327 — KIT W1–W39 (no W29, no W36) & cis haplotypes
  KIT_W1: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Freiberger']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W2: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W3: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Arabian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W4: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Camarillo White']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W5: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W6: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W7: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W8: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Icelandic horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W9: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Holsteiner']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W10: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['American Quarter Horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W11: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['South German Coldblood']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W12: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W13: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['American Quarter Horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W14: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W15: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Arabian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W16: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Oldenburger']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W17: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Japanese Draft']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W17_E667D: Object.freeze({
    mode: 'haplotypeOnly',
    requiredHaplotypeId: 'KIT_W17',
    documentedBreeds: Object.freeze(['Japanese Draft']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W17_L674P: Object.freeze({
    mode: 'haplotypeOnly',
    requiredHaplotypeId: 'KIT_W17',
    documentedBreeds: Object.freeze(['Japanese Draft']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W18: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Swiss Warmblood']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W19: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Arabian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W20: Object.freeze({
    mode: 'broad',
    documentedBreeds: Object.freeze([]),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    rulingRef: 'q327',
  }),
  KIT_W20_W22: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W21: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Icelandic horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W22: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W23: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Arabian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W24: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Italian Trotter']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W25: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W26: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W27: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W28: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['German Riding Pony']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W30: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Barb horse', 'Spanish Barb']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W31: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['American Quarter Horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W32: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W32_W35: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W33: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Standardbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W34: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(w34DocumentedBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    rulingRef: 'q327',
  }),
  KIT_W35: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(w35DocumentedBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    rulingRef: 'q327',
  }),
  KIT_W35_W37: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Anglo-Arabian', 'Zangersheide']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W37: Object.freeze({
    mode: 'haplotypeOnly',
    requiredHaplotypeId: 'KIT_W35_W37',
    documentedBreeds: Object.freeze(['Anglo-Arabian', 'Zangersheide']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W38: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(warmbloodFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),
  KIT_W39: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q327',
  }),

  // q408 — Splash White (SW1–SW10)
  MITF_SW1: Object.freeze({
    mode: 'broad',
    documentedBreeds: Object.freeze([]),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    rulingRef: 'q408',
  }),
  PAX3_SW2: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: false,
    rulingRef: 'q408',
  }),
  MITF_SW3: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  PAX3_SW4: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Appaloosa']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  MITF_SW5: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  MITF_SW6: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['American Paint Horse']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  MITF_SW7: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(stockFamilyBreeds),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  MITF_SW8: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Thoroughbred']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  MITF_SW9: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Andalusian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
  PAX3_SW10: Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: Object.freeze(['Andalusian']),
    gameplayOnlyBreeds: Object.freeze([]),
    excludedBreeds: Object.freeze([]),
    rareFounder: true,
    rulingRef: 'q408',
  }),
});

/** Precomputed lowercase Sets per provenance rule for O(1) lookup. */
const ruleIndex = Object.freeze(
  Object.fromEntries(
    Object.entries(provenanceRules).map(([unitId, rule]) => [
      unitId,
      Object.freeze({
        rule,
        documented: breedSet(rule.documentedBreeds),
        gameplayOnly: breedSet(rule.gameplayOnlyBreeds),
        excluded: breedSet(rule.excludedBreeds),
      }),
    ]),
  ),
);

function orderedPairKey(a, b) {
  return a <= b ? `${a}+${b}` : `${b}+${a}`;
}

/** Known viable white-pattern compound pairs explicitly allowed by owner rulings (q422, q428). */
const viableWhiteCompoundPairs = new Set(
  [
    ['MITF_SW1', 'PAX3_SW2'],
    ['KIT_W4', 'KIT_W20'],
    ['KIT_W20', 'KIT_W22'],
    ['KIT_W32', 'KIT_W35'],
    ['KIT_W35', 'KIT_W37'],
  ].map(([a, b]) => orderedPairKey(a, b)),
);

/**
 * Retrieve the provenance rule for a variantId or haplotype unitId, or null
 * when the variant has no special breed-provenance restriction.
 *
 * @param {string} unitId
 * @returns {object|null}
 */
export function getBreedProvenanceRule(unitId) {
  return Object.hasOwn(provenanceRules, unitId) ? provenanceRules[unitId] : null;
}

/**
 * Evaluate whether a breed is eligible to seed a given variant or haplotype
 * unit during founder generation.
 *
 * @param {string} unitId - variantId or haplotype unitId (e.g. 'SLC45A2_Sno', 'KIT_W35_W37')
 * @param {string} breedName - canonical Equoria breed name
 * @param {{ includeResearchOnly?: boolean }} [options]
 * @returns {{
 *   eligible: boolean,
 *   evidenceBasis: 'documented' | 'xGameplayOnly' | 'researchOnly' | 'broad' | 'none',
 *   rareFounder: boolean,
 *   reason: string | null,
 *   requiredHaplotypeId: string | null,
 *   rulingRef: string | null,
 * }}
 */
export function evaluateBreedProvenance(unitId, breedName, { includeResearchOnly = false } = {}) {
  const isKnown =
    Object.hasOwn(variantRegistry, unitId) || Object.hasOwn(knownCisHaplotypes, unitId);
  if (!isKnown) {
    return {
      eligible: false,
      evidenceBasis: 'none',
      rareFounder: false,
      reason: 'unknownUnit',
      requiredHaplotypeId: null,
      rulingRef: null,
    };
  }

  const normalizedBreed = normalizeBreedName(breedName);
  if (!normalizedBreed) {
    return {
      eligible: false,
      evidenceBasis: 'none',
      rareFounder: false,
      reason: 'missingBreedName',
      requiredHaplotypeId: null,
      rulingRef: null,
    };
  }

  const indexed = Object.hasOwn(ruleIndex, unitId) ? ruleIndex[unitId] : null;
  if (!indexed) {
    return {
      eligible: true,
      evidenceBasis: 'broad',
      rareFounder: false,
      reason: null,
      requiredHaplotypeId: null,
      rulingRef: null,
    };
  }

  const { rule, documented, gameplayOnly, excluded } = indexed;

  if (rule.mode === 'researchOnly') {
    if (!includeResearchOnly) {
      return {
        eligible: false,
        evidenceBasis: 'none',
        rareFounder: false,
        reason: 'researchOnly',
        requiredHaplotypeId: null,
        rulingRef: rule.rulingRef,
      };
    }
    return {
      eligible: true,
      evidenceBasis: 'researchOnly',
      rareFounder: false,
      reason: 'researchFlagEnabled',
      requiredHaplotypeId: null,
      rulingRef: rule.rulingRef,
    };
  }

  if (rule.mode === 'haplotypeOnly') {
    return {
      eligible: false,
      evidenceBasis: 'none',
      rareFounder: rule.rareFounder,
      reason: 'requiresHaplotypeGeneration',
      requiredHaplotypeId: rule.requiredHaplotypeId,
      rulingRef: rule.rulingRef,
    };
  }

  if (excluded.has(normalizedBreed)) {
    return {
      eligible: false,
      evidenceBasis: 'none',
      rareFounder: false,
      reason: 'explicitlyExcludedByRuling',
      requiredHaplotypeId: null,
      rulingRef: rule.rulingRef,
    };
  }

  if (rule.mode === 'broad') {
    return {
      eligible: true,
      evidenceBasis: 'broad',
      rareFounder: false,
      reason: null,
      requiredHaplotypeId: null,
      rulingRef: rule.rulingRef,
    };
  }

  if (documented.has(normalizedBreed)) {
    return {
      eligible: true,
      evidenceBasis: 'documented',
      rareFounder: rule.rareFounder,
      reason: null,
      requiredHaplotypeId: null,
      rulingRef: rule.rulingRef,
    };
  }

  if (gameplayOnly.has(normalizedBreed)) {
    return {
      eligible: true,
      evidenceBasis: 'xGameplayOnly',
      rareFounder: rule.rareFounder,
      reason: 'gameplayOnlyRareFounder',
      requiredHaplotypeId: null,
      rulingRef: rule.rulingRef,
    };
  }

  return {
    eligible: false,
    evidenceBasis: 'none',
    rareFounder: false,
    reason: 'outsideDocumentedProvenance',
    requiredHaplotypeId: null,
    rulingRef: rule.rulingRef,
  };
}

/**
 * Evaluate homozygous viability and silent re-roll policy for a single variant
 * (owner rulings q394, q416, q422, q428, q430).
 *
 * Equoria has ZERO foal deaths or abortions: any `lethalConfirmed`,
 * `predictedNonviable`, `UNOBSERVED`, or `UNKNOWN` homozygote on a white-pattern
 * locus triggers a silent re-roll (`rerollRequired: true`). Confirmed viable
 * homozygotes (`observedViable`) never re-roll.
 *
 * @param {string} variantId
 * @returns {{
 *   variantId: string,
 *   homozygousStatus: string,
 *   rerollRequired: boolean,
 *   outcome: 'viable' | 'silentReroll' | 'unknownVariant',
 * }}
 */
export function evaluateHomozygousViability(variantId) {
  const entry = getVariant(variantId);
  if (!entry) {
    return {
      variantId,
      homozygousStatus: 'UNKNOWN',
      rerollRequired: true,
      outcome: 'unknownVariant',
    };
  }
  const status = entry.zygosityEvidence.homozygous;
  if (status === 'observedViable') {
    return {
      variantId,
      homozygousStatus: status,
      rerollRequired: false,
      outcome: 'viable',
    };
  }
  return {
    variantId,
    homozygousStatus: status,
    rerollRequired: true,
    outcome: 'silentReroll',
  };
}

/**
 * Evaluate whether a pair of white-pattern variants (homozygous or compound)
 * is viable or requires silent re-roll (q394, q422, q428).
 *
 * @param {string} variantA
 * @param {string} variantB
 * @returns {{ viable: boolean, rerollRequired: boolean, reason: string }}
 */
export function evaluateWhitePatternPairViability(variantA, variantB) {
  if (variantA === variantB) {
    const hom = evaluateHomozygousViability(variantA);
    return {
      viable: !hom.rerollRequired,
      rerollRequired: hom.rerollRequired,
      reason: hom.rerollRequired
        ? `homozygous_${hom.homozygousStatus}`
        : 'homozygousObservedViable',
    };
  }
  if (!getVariant(variantA) || !getVariant(variantB)) {
    return { viable: false, rerollRequired: true, reason: 'unknownVariant' };
  }
  if (viableWhiteCompoundPairs.has(orderedPairKey(variantA, variantB))) {
    return { viable: true, rerollRequired: false, reason: 'confirmedViableCompound' };
  }
  const aEntry = getVariant(variantA);
  const bEntry = getVariant(variantB);
  if (aEntry.gene !== bEntry.gene) {
    return { viable: true, rerollRequired: false, reason: 'independentLoci' };
  }
  const bothObservedViable =
    aEntry.zygosityEvidence.homozygous === 'observedViable' &&
    bEntry.zygosityEvidence.homozygous === 'observedViable';
  return {
    viable: bothObservedViable,
    rerollRequired: !bothObservedViable,
    reason: bothObservedViable ? 'bothAllelesObservedViable' : 'unprovenSameGeneCompound',
  };
}

export const allProvenanceRuleIds = Object.freeze(Object.keys(provenanceRules));
