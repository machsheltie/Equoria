/**
 * appearanceBreedProvenance.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): dark, pure breed-provenance and
 * viability/re-roll policy for restricted dilutions and white-pattern
 * variants (W1–W39, SW1–SW10, Snowdrop, Sunshine, Mushroom, EDXW1–3, TO, SB1).
 *
 * Owner rulings enforced:
 *   - q322 (Snowdrop): Gypsy Vanner / Gypsy Cob ONLY (the seed names the breed
 *     Gypsy horse), rare founder-line scoped;
 *     no other breeds; Sno/Sun compound biology not established.
 *   - q323 (Sunshine): NO breed eligible under standard generation; research
 *     flag only; Sun/Sun, Cr/Sun, and Sno/Sun biology not established.
 *   - q324 (Mushroom): Shetland + Miniature-derived populations (documented);
 *     Falabella ONLY as a labeled `xGameplayOnly` rare founder; Caspian horse
 *     and Pony Of The Americas explicitly excluded.
 *   - Q-DESK-496: 4% of new Falabella founders carry one Mushroom copy.
 *   - q327 (Dominant White): full W1–W39 registry (no W29/W36) seeded strictly
 *     by documented provenance; cis haplotypes W17, W20+W22, W32+W35, W35+W37
 *     preserved (never standalone W37 founders by default).
 *   - q394 / q416 / q422 / q428 / q430 (Viability & Re-roll): zero foal deaths
 *     or abortions; confirmed lethal (EDNRB O/O) and unproven homozygotes
 *     re-roll silently, while confirmed viable homozygotes and pairs stay
 *     eligible.
 *   - q404 / q440: DARK until explicit cutover.
 *   - q410: appearance-only; ZERO health-genetics fields or hooks.
 */

import { mildWhites, strongWhites } from './allelePairRules.mjs';
import { getVariant, knownCisHaplotypes, variantRegistry } from './appearanceVariantRegistry.mjs';

export const breedProvenanceVersion = 1;

export function normalizeBreedName(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

function breedSet(names) {
  return Object.freeze(new Set(names.map(normalizeBreedName)));
}

const emptyList = Object.freeze([]);

function uniqueFrozen(items) {
  return Object.freeze([...new Set(items)]);
}

function documentedRule(
  documentedBreeds,
  {
    rulingRef = 'q327',
    rareFounder = true,
    gameplayOnlyBreeds = emptyList,
    excludedBreeds = emptyList,
    extra = {},
  } = {},
) {
  return Object.freeze({
    mode: 'documentedBreeds',
    documentedBreeds: uniqueFrozen(documentedBreeds),
    gameplayOnlyBreeds: uniqueFrozen(gameplayOnlyBreeds),
    excludedBreeds: uniqueFrozen(excludedBreeds),
    rareFounder,
    rulingRef,
    ...extra,
  });
}

function broadRule(rulingRef) {
  return Object.freeze({
    mode: 'broad',
    documentedBreeds: emptyList,
    gameplayOnlyBreeds: emptyList,
    excludedBreeds: emptyList,
    rareFounder: false,
    rulingRef,
  });
}

function haplotypeComponentRule(requiredHaplotypeId, documentedBreeds, rulingRef = 'q327') {
  return Object.freeze({
    mode: 'haplotypeOnly',
    requiredHaplotypeId,
    documentedBreeds: uniqueFrozen(documentedBreeds),
    gameplayOnlyBreeds: emptyList,
    excludedBreeds: emptyList,
    rareFounder: true,
    rulingRef,
  });
}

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

// Equoria-8xxnf.39: a founder may carry every gene its breed file rolls. W10, W22 and
// SW6 were found in both stock-horse books (Avila 2022, PMC9498372). Breeds listed as
// gameplay only have no study of their own: the Quarab carries what its parents, the
// Quarter Horse and Arabian, carry (Q-DESK-946 C), the American Warmblood is an open
// registry (Q-DESK-786 B), and the American Indian Horse keeps a pattern its society
// allows (Q-DESK-1091 A).

const w35DocumentedBreeds = [
  ...stockFamilyBreeds,
  'Thoroughbred',
  'Arabian',
  'Anglo-Arabian',
  ...warmbloodFamilyBreeds,
];

const w34DocumentedBreeds = [
  ...stockFamilyBreeds,
  'Thoroughbred',
  'Arabian',
  'Standardbred',
  'Appaloosa',
  ...warmbloodFamilyBreeds,
];

const provenanceRules = Object.freeze({
  // q322 — Snowdrop (SLC45A2_Sno)
  SLC45A2_Sno: documentedRule(['Gypsy Vanner', 'Gypsy Cob', 'Gypsy horse'], {
    rulingRef: 'q322',
    extra: { snoSunCompoundEstablished: false },
  }),

  // q323 — Sunshine (SLC45A2_Sun)
  SLC45A2_Sun: Object.freeze({
    mode: 'researchOnly',
    documentedBreeds: emptyList,
    gameplayOnlyBreeds: emptyList,
    excludedBreeds: emptyList,
    rareFounder: false,
    compoundBiologyEstablished: false,
    rulingRef: 'q323',
  }),

  // q324 — Mushroom (MFSD12_Mu)
  MFSD12_Mu: documentedRule(
    [
      'Shetland Pony',
      'American Miniature Horse',
      'Miniature Horse',
      'British Miniature Horse',
      'Mini Shetland Pony',
    ],
    {
      rulingRef: 'q324',
      gameplayOnlyBreeds: ['Falabella'],
      excludedBreeds: ['Caspian horse', 'Pony Of The Americas'],
    },
  ),

  // q327 — KIT W1–W39 (no W29, no W36) & cis haplotypes
  KIT_W1: documentedRule(['Freiberger']),
  KIT_W2: documentedRule(['Thoroughbred']),
  // Equoria-fyw3w (Q-DESK-813): the Welara may carry it because its Arabian parent breed does.
  KIT_W3: documentedRule(['Arabian'], { gameplayOnlyBreeds: ['Quarab', 'Welara'] }),
  KIT_W4: documentedRule(['Camarillo White Horse', 'Camarillo White']),
  KIT_W5: documentedRule(['Thoroughbred']),
  KIT_W6: documentedRule(['Thoroughbred']),
  KIT_W7: documentedRule(['Thoroughbred']),
  KIT_W8: documentedRule(['Icelandic horse']),
  KIT_W9: documentedRule(['Holsteiner']),
  KIT_W10: documentedRule(stockFamilyBreeds, { gameplayOnlyBreeds: ['Quarab'] }),
  KIT_W11: documentedRule(['South German Coldblood']),
  KIT_W12: documentedRule(['Thoroughbred']),
  // Equoria-tknio (Q-DESK-683): W13 is also documented in American Miniatures (Genes 12:1985, 1 of 80).
  KIT_W13: documentedRule(['American Quarter Horse', 'American Miniature Horse']),
  KIT_W14: documentedRule(['Thoroughbred']),
  KIT_W15: documentedRule(['Arabian']),
  KIT_W16: documentedRule(['Oldenburger']),
  KIT_W17: documentedRule(['Japanese Draft']),
  KIT_W17_E667D: haplotypeComponentRule('KIT_W17', ['Japanese Draft']),
  KIT_W17_L674P: haplotypeComponentRule('KIT_W17', ['Japanese Draft']),
  KIT_W18: documentedRule(['Swiss Warmblood']),
  KIT_W19: documentedRule(['Arabian']),
  KIT_W20: broadRule('q327'),
  KIT_W20_W22: documentedRule(['Thoroughbred']),
  KIT_W21: documentedRule(['Icelandic horse']),
  // Equoria-0nmvf (Q-DESK-681 A): one tested Oldenburger carries W22 (PMC9498372).
  KIT_W22: documentedRule(['Thoroughbred', 'Oldenburger', ...stockFamilyBreeds], {
    gameplayOnlyBreeds: ['Quarab', 'American Warmblood'],
  }),
  KIT_W23: documentedRule(['Arabian']),
  KIT_W24: documentedRule(['Italian Trotter']),
  KIT_W25: documentedRule(['Thoroughbred']),
  KIT_W26: documentedRule(['Thoroughbred']),
  KIT_W27: documentedRule(['Thoroughbred']),
  KIT_W28: documentedRule(['German Riding Pony']),
  KIT_W30: documentedRule(['Barb horse', 'Spanish Barb']),
  KIT_W31: documentedRule(['American Quarter Horse']),
  KIT_W32: documentedRule(stockFamilyBreeds),
  KIT_W32_W35: documentedRule(stockFamilyBreeds),
  KIT_W33: documentedRule(['Standardbred']),
  KIT_W34: documentedRule(w34DocumentedBreeds, { rareFounder: false }),
  KIT_W35: documentedRule(w35DocumentedBreeds, { rareFounder: false }),
  KIT_W35_W37: documentedRule(['Anglo-Arabian', 'Zangersheide']),
  KIT_W37: haplotypeComponentRule('KIT_W35_W37', ['Anglo-Arabian', 'Zangersheide']),
  KIT_W38: documentedRule(warmbloodFamilyBreeds),
  KIT_W39: documentedRule(stockFamilyBreeds),

  // q408 — Splash White (SW1–SW10)
  MITF_SW1: broadRule('q408'),
  // Druml et al. found PAX3 p.C70Y in Lipizzan and Noriker (Table 1, PMC6001536).
  // Avila et al. identify p.C70Y as SW2 (PMC9498372). Presence alone sets no odds or markings.
  PAX3_SW2: documentedRule([...stockFamilyBreeds, 'Lipizzan', 'Noriker horse'], {
    rulingRef: 'q408',
    rareFounder: false,
    gameplayOnlyBreeds: ['Quarab', 'American Warmblood', 'American Indian Horse'],
  }),
  MITF_SW3: documentedRule(stockFamilyBreeds, {
    rulingRef: 'q408',
    gameplayOnlyBreeds: ['Quarab'],
  }),
  PAX3_SW4: documentedRule(['Appaloosa'], { rulingRef: 'q408' }),
  MITF_SW5: documentedRule(stockFamilyBreeds, { rulingRef: 'q408' }),
  MITF_SW6: documentedRule(stockFamilyBreeds, {
    rulingRef: 'q408',
    gameplayOnlyBreeds: ['Quarab'],
  }),
  MITF_SW7: documentedRule(stockFamilyBreeds, { rulingRef: 'q408' }),
  MITF_SW8: documentedRule(['Thoroughbred'], { rulingRef: 'q408' }),
  MITF_SW9: documentedRule(['Andalusian'], { rulingRef: 'q408' }),
  PAX3_SW10: documentedRule(['Andalusian'], { rulingRef: 'q408' }),
  // Breed names below are Equoria breed names (backend/data/breeds/*.txt). The
  // Vault's Franches-Montagnes stallion is Equoria's 'Freiberger'.
  MITF_Mac: Object.freeze({
    mode: 'singleCaseReference',
    documentedBreeds: uniqueFrozen(['Freiberger']),
    gameplayOnlyBreeds: emptyList,
    excludedBreeds: emptyList,
    rareFounder: false,
    rulingRef: 'q408',
  }),

  // Equoria-8xxnf.10 — Tiger-Eye (SLC24A5_TE1 / SLC24A5_TE2). The Vault's
  // Puerto Rican Paso Fino study population is Equoria's 'Paso Fino'.
  SLC24A5_TE1: documentedRule(['Paso Fino'], { rulingRef: 'q408', rareFounder: false }),
  SLC24A5_TE2: documentedRule(['Paso Fino'], { rulingRef: 'q408', rareFounder: false }),

  // Equoria-8xxnf.10 — Curly coat (CURLY_KRT25 / CURLY_SP6). The study breed of
  // Thomer 2018 (PMC5913262) is the American Bashkir Curly. Its few curly
  // horses of other breeds are single animals, too few to seed a breed.
  CURLY_KRT25: documentedRule(['American Bashkir Curly'], {
    rulingRef: 'q408',
    rareFounder: false,
  }),
  CURLY_SP6: documentedRule(['American Bashkir Curly'], { rulingRef: 'q408', rareFounder: false }),

  // Equoria-8xxnf.10 — Linked classic-roan KIT marker haplotypes (never causal).
  // Breed-scoped per master spec §18.3 and q428: only the populations the Vault
  // names (RN1: the American Quarter Horse of Everts 2025's title; RN2: North
  // American stock ancestry; RN3: Quarter/Paint samples). Roans in other breeds
  // whose seed file allows Rn use the roanUnknownKit route. Never a breed whose
  // seed file allows only rn/rn.
  KIT_RN1: documentedRule(['American Quarter Horse'], {
    rulingRef: 'q408',
    rareFounder: false,
    extra: { linkedMarkerOnly: true },
  }),
  KIT_RN2: documentedRule(stockFamilyBreeds, {
    rulingRef: 'q408',
    rareFounder: false,
    extra: { linkedMarkerOnly: true },
  }),
  KIT_RN3: documentedRule(stockFamilyBreeds, {
    rulingRef: 'q408',
    rareFounder: false,
    extra: { linkedMarkerOnly: true },
  }),
});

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

/**
 * Confirmed viable white-pattern compound/cis pairs (q422, q428, published literature),
 * and the four SW1 pairs the owner allows (Q-DESK-1140). The live game's list is in
 * allelePairRules.mjs; splashedWhitePairs.test.mjs keeps the two in step.
 */
const viableWhiteCompoundPairs = new Set(
  [
    ['MITF_SW1', 'PAX3_SW2'],
    ['MITF_SW1', 'MITF_SW3'],
    ['MITF_SW1', 'MITF_SW5'],
    ['MITF_SW1', 'MITF_SW6'],
    ['MITF_SW1', 'MITF_SW7'],
    ['KIT_W4', 'KIT_W20'],
    ['KIT_W10', 'KIT_W20'],
    ['KIT_W13', 'KIT_SB1'],
    ['KIT_W13', 'KIT_TO'],
    ['KIT_W17_E667D', 'KIT_W17_L674P'],
    ['KIT_W20', 'KIT_W22'],
    ['KIT_W32', 'KIT_W35'],
    ['KIT_W35', 'KIT_W37'],
    ['KIT_RN1', 'KIT_RN2'],
  ].map(([a, b]) => orderedPairKey(a, b)),
);

/** A strong white with a mild one: the owner lets the foal be born (Q-DESK-1161 A). */
const ownerRuledWhitePairs = new Set(
  strongWhites.flatMap(strong =>
    mildWhites.map(mild => orderedPairKey(`KIT_${strong}`, `KIT_${mild}`)),
  ),
);

const homozygousRerollReasonByStatus = Object.freeze({
  UNOBSERVED: 'homozygousUnobserved',
  UNKNOWN: 'homozygousUnknown',
  predictedNonviable: 'homozygousPredictedNonviable',
  lethalConfirmed: 'homozygousLethalConfirmed',
});

/**
 * Retrieve the provenance rule for a variantId or haplotype unitId, or null
 * when the variant has no special breed-provenance restriction.
 *
 * @param {string} unitId
 * @returns {object|null}
 */
export function getBreedProvenanceRule(unitId) {
  return typeof unitId === 'string' && Object.hasOwn(provenanceRules, unitId)
    ? provenanceRules[unitId]
    : null;
}

/**
 * Evaluate whether a breed is eligible to seed a given variant or haplotype
 * unit during founder generation. Never throws.
 *
 * @param {string} unitId
 * @param {string} breedName
 * @param {{ includeResearchOnly?: boolean } | null} [options]
 */
export function evaluateBreedProvenance(unitId, breedName, options = {}) {
  const includeResearchOnly = Boolean(options?.includeResearchOnly);
  const isKnown =
    typeof unitId === 'string' &&
    (Object.hasOwn(variantRegistry, unitId) || Object.hasOwn(knownCisHaplotypes, unitId));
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
    return includeResearchOnly
      ? {
          eligible: true,
          evidenceBasis: 'researchOnly',
          rareFounder: false,
          reason: 'researchFlagEnabled',
          requiredHaplotypeId: null,
          rulingRef: rule.rulingRef,
        }
      : {
          eligible: false,
          evidenceBasis: 'none',
          rareFounder: false,
          reason: 'researchOnly',
          requiredHaplotypeId: null,
          rulingRef: rule.rulingRef,
        };
  }

  if (rule.mode === 'singleCaseReference') {
    return {
      eligible: false,
      evidenceBasis: 'none',
      rareFounder: false,
      reason: 'singleCaseNoOrdinaryFounders',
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
 * (owner rulings q394, q416, q422, q428, q430). Zero foal deaths.
 *
 * @param {string} variantId
 */
export function evaluateHomozygousViability(variantId) {
  const entry = typeof variantId === 'string' ? getVariant(variantId) : null;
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
 * is viable or requires silent re-roll (q394, q422, q428, Q-DESK-1140, Q-DESK-1161).
 *
 * @param {string} variantA
 * @param {string} variantB
 */
export function evaluateWhitePatternPairViability(variantA, variantB) {
  const aEntry = typeof variantA === 'string' ? getVariant(variantA) : null;
  const bEntry = typeof variantB === 'string' ? getVariant(variantB) : null;
  if (!aEntry || !bEntry) {
    return { viable: false, rerollRequired: true, reason: 'unknownVariant' };
  }
  if (variantA === variantB) {
    const hom = evaluateHomozygousViability(variantA);
    return {
      viable: !hom.rerollRequired,
      rerollRequired: hom.rerollRequired,
      reason: hom.rerollRequired
        ? (homozygousRerollReasonByStatus[hom.homozygousStatus] ?? 'homozygousUnknown')
        : 'homozygousObservedViable',
    };
  }
  if (viableWhiteCompoundPairs.has(orderedPairKey(variantA, variantB))) {
    return { viable: true, rerollRequired: false, reason: 'confirmedViableCompound' };
  }
  if (ownerRuledWhitePairs.has(orderedPairKey(variantA, variantB))) {
    return { viable: true, rerollRequired: false, reason: 'bornByOwnerRuling' };
  }
  if (aEntry.gene !== bEntry.gene) {
    return { viable: true, rerollRequired: false, reason: 'independentLoci' };
  }
  // A linked marker haplotype (RN1-RN3) is not a coding allele, so it forms no
  // coding compound with another variant at the same gene. Its own homozygote
  // still follows the zygosity evidence above (q394).
  if (
    aEntry.associationKind === 'linkedHaplotypeMarker' ||
    bEntry.associationKind === 'linkedHaplotypeMarker'
  ) {
    return { viable: true, rerollRequired: false, reason: 'linkedMarkerNotCodingCompound' };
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
