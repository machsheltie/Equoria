/**
 * appearanceMolecularResolver.mjs
 *
 * Genetics slice 3 (Equoria-8xxnf): a dark, pure reading of a stored appearance
 * genome. It turns the molecular calls of a `current` record into an internal
 * interpretation of what the calls mean biologically. Nothing in the game reads
 * it: `colorGenotype` stays the live colour source, and no request,
 * transaction or response calls this file (appearanceResolverNotLive.test.mjs).
 *
 * Owner rulings it follows:
 *   - q410: no health genetics. Nothing here reads health rules or reports risk.
 *   - q409/q411: patterns are recorded as present or absent, each on its own;
 *     no masks, extent, layering, precedence, names or labels.
 *   - q408: limited calls (snowdrop, sunshine, the newer W and SW numbers) are
 *     read like every other call; their registry evidence rides along as
 *     internal metadata and never makes them "unknown".
 *   - q417: there is no molecular wild bay or seal brown. A legacy A+ or At is
 *     ordinary bay DNA; its old token survives only as a hint of how far black
 *     spreads (A+ low, A middle, At high). The tendency itself is a later slice.
 *   - q415/q420: Eden White (HPS5) is a white-pattern call only; it never
 *     changes base pigment.
 *
 * The output carries no colour names, shades or player-facing wording.
 * Registry variant ids appear only as internal keys. Pure: no database.
 */

import { createHash } from 'node:crypto';
import { readAppearanceGenomeRecord } from './appearanceGenomeRecord.mjs';
import { getVariant, knownCisHaplotypes, variantRegistry } from './appearanceVariantRegistry.mjs';

export const molecularResolverVersion = 1;

/**
 * Base-pigment, dilution and gray channel of each call that is not a white
 * pattern. A Map, because registry ids such as MC1R_e are not identifiers.
 */
const callChannels = new Map([
  ['MC1R_e', 'extension'],
  ['MC1R_eA', 'extension'],
  ['ASIP_a', 'agouti'],
  ['SLC45A2_Cr', 'cream'],
  ['SLC45A2_Prl', 'pearl'],
  ['SLC45A2_Sno', 'snowdrop'],
  ['SLC45A2_Sun', 'sunshine'],
  ['SLC36A1_Ch', 'champagne'],
  ['TBX3_D', 'trueDun'],
  ['TBX3_nd1', 'nonDunPrimitive'],
  ['PMEL_Z', 'silver'],
  ['MFSD12_Mu', 'mushroom'],
  ['SLC24A5_TE1', 'tigerEye1'],
  ['SLC24A5_TE2', 'tigerEye2'],
  ['CURLY_KRT25', 'curlyKrt25'],
  ['CURLY_SP6', 'curlySp6'],
  ['STX17_G2', 'gray'],
  ['STX17_G3', 'gray'],
  ['stx17GrayUnknownCopyNumber', 'gray'],
]);

/** White-pattern family of a call, by its registry phenotype model. */
const patternChannelsByModel = Object.freeze({
  kitWhiteSpotting: 'dominantWhite',
  kitSabino1: 'sabino1',
  kitTobiano: 'tobiano',
  kitClassicRoan: 'classicRoan',
  ednrbFrame: 'frameOvero',
  splashWhite: 'splash',
  hps5EdenWhite: 'edenWhite',
  brindle1Mbtps2: 'brindle',
});

/** The leopard-complex model covers two genes with different roles. */
const patternChannelsByGene = Object.freeze({ TRPM1: 'leopardComplex', RFWD3: 'patternOne' });

export const patternChannels = Object.freeze([
  'dominantWhite',
  'tobiano',
  'sabino1',
  'classicRoan',
  'splash',
  'frameOvero',
  'edenWhite',
  'leopardComplex',
  'patternOne',
  'brindle',
]);

/**
 * The channels a legacy locus fed. A legacy value the conversion could not
 * read leaves these channels unresolved. A Prl_Pearl pair can name a cream
 * (`cr/prl`), so an unreadable one leaves cream unresolved too.
 */
const channelsForLegacyLocus = Object.freeze({
  E_Extension: ['extension'],
  A_Agouti: ['agouti'],
  Cr_Cream: ['cream'],
  Prl_Pearl: ['pearl', 'cream'],
  Sdp_Snowdrop: ['snowdrop'],
  Sun_Sunshine: ['sunshine'],
  D_Dun: ['trueDun', 'nonDunPrimitive'],
  Z_Silver: ['silver'],
  Ch_Champagne: ['champagne'],
  G_Gray: ['gray'],
  Rn_Roan: ['classicRoan'],
  W_DominantWhite: ['dominantWhite'],
  TO_Tobiano: ['tobiano'],
  O_FrameOvero: ['frameOvero'],
  SB1_Sabino1: ['sabino1'],
  SW_SplashWhite: ['splash'],
  LP_LeopardComplex: ['leopardComplex'],
  PATN1_Pattern1: ['patternOne'],
  EDXW: ['edenWhite'],
  MFSD12_Mushroom: ['mushroom'],
  BR1_Brindle1: ['brindle'],
});

/** Legacy agouti tokens that are not DNA (q417): how far black spread on the old bay. */
const blackDistributionHintForToken = Object.freeze({ 'A+': 'low', At: 'high' });

/** Conversion reasons that mean a legacy value could not be read without guessing. */
const unreadableReasons = new Set(['malformedPair', 'unmappableWithoutGuessing']);

/**
 * The pattern or base/dilution channel a registry variant is read into, or
 * null when the resolver does not know it (a registry addition it predates).
 *
 * @param {string} variantId
 * @returns {string|null}
 */
export function channelForVariant(variantId) {
  if (callChannels.has(variantId)) {
    return callChannels.get(variantId);
  }
  const entry = getVariant(variantId);
  if (!entry) {
    return null;
  }
  if (Object.hasOwn(patternChannelsByGene, entry.gene)) {
    return patternChannelsByGene[entry.gene];
  }
  return Object.hasOwn(patternChannelsByModel, entry.phenotypeModelId)
    ? patternChannelsByModel[entry.phenotypeModelId]
    : null;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Canonical JSON: object keys sorted at every depth, array order kept. */
function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

let registryFingerprintCache = null;

/**
 * SHA-256 of the variant registry and its haplotypes, so an interpretation
 * names the registry it was read with; any registry edit changes it.
 *
 * @returns {string} 64 hex characters
 */
export function appearanceRegistryFingerprint() {
  registryFingerprintCache ??= createHash('sha256')
    .update(canonicalJson({ variantRegistry, knownCisHaplotypes }))
    .digest('hex');
  return registryFingerprintCache;
}

/** Every call with its dosage: phased copies count one each. */
function callDosages(genome) {
  const dosage = new Map();
  const add = (id, n) => dosage.set(id, (dosage.get(id) ?? 0) + n);
  for (const chromosome of Object.values(genome.chromosomes)) {
    for (const copy of chromosome.copies) {
      copy.phasedVariants.forEach(call => add(call.variantId, 1));
    }
    chromosome.unphasedCalls.forEach(call => add(call.variantId, call.dosage));
  }
  genome.unplacedCalls.forEach(call => add(call.variantId, call.dosage));
  return dosage;
}

/** Legacy values the conversion kept but could not read, and the channels they leave open. */
function legacyGaps(genome) {
  const unresolvedLegacyValues = [];
  const unresolvedChannels = new Set();
  const markLocus = legacyLocus => {
    const channels = Object.hasOwn(channelsForLegacyLocus, legacyLocus)
      ? channelsForLegacyLocus[legacyLocus]
      : [];
    channels.forEach(channel => unresolvedChannels.add(channel));
  };
  for (const { legacyLocus, reason } of genome.legacyRawValues) {
    unresolvedLegacyValues.push({ legacyLocus, reason, count: null });
    if (unreadableReasons.has(reason)) {
      markLocus(legacyLocus);
    }
  }
  for (const { legacyLocus, reason, count } of genome.legacyObservations) {
    if (unreadableReasons.has(reason)) {
      unresolvedLegacyValues.push({ legacyLocus, reason, count });
      markLocus(legacyLocus);
    } else if (reason === 'xDosageExceedsCopies') {
      // The variant is placed; only copies beyond the horse's single X were doubtful.
      unresolvedLegacyValues.push({ legacyLocus, reason, count });
    }
  }
  return { unresolvedLegacyValues, unresolvedChannels };
}

function legacyBlackDistributionHint(genome, agoutiBlackCopies) {
  if (genome.migrationProvenance !== 'legacyInferred') {
    return null;
  }
  const hint = { low: 0, middle: 0, high: 0 };
  for (const { legacyLocus, token, count, reason } of genome.legacyObservations) {
    const level = Object.hasOwn(blackDistributionHintForToken, token)
      ? blackDistributionHintForToken[token]
      : null;
    if (legacyLocus === 'A_Agouti' && reason === 'notAMolecularAllele' && level) {
      hint[level] += count;
    }
  }
  hint.middle = Math.max(0, 2 - agoutiBlackCopies - hint.low - hint.high);
  return hint;
}

function resolveBasePigment(genome, copiesOf, unresolved) {
  const redCopies = copiesOf('MC1R_e') + copiesOf('MC1R_eA');
  const blackCopies = copiesOf('ASIP_a');
  let extensionState = redCopies >= 2 ? 'red' : 'nonRed';
  if (unresolved.has('extension')) {
    extensionState = 'unresolved';
  }
  let agoutiState = blackCopies >= 2 ? 'bodyWideBlack' : 'restrictedToPoints';
  if (unresolved.has('agouti')) {
    agoutiState = 'unresolved';
  }
  let family = null;
  if (extensionState === 'red') {
    family = 'red';
  } else if (extensionState === 'nonRed' && agoutiState !== 'unresolved') {
    family = agoutiState === 'bodyWideBlack' ? 'black' : 'bay';
  }
  return {
    family,
    extension: { redCopies, state: extensionState },
    agouti: {
      bodyWideBlackCopies: blackCopies,
      state: agoutiState,
      legacyBlackDistributionHint:
        agoutiState === 'unresolved' ? null : legacyBlackDistributionHint(genome, blackCopies),
    },
  };
}

/**
 * Whether one copy each of two SLC45A2 (ECA21) calls sit on opposite copies:
 * 'trans', 'cis', or 'phaseUnknown' when neither the copies nor a legacy
 * constraint says.
 */
function chromosomePhase(genome, chromosomeId, firstId, secondId) {
  const chromosome = genome.chromosomes[chromosomeId];
  if (!chromosome) {
    return 'phaseUnknown';
  }
  const declaredTrans = (chromosome.phaseConstraints ?? []).some(
    ({ kind, variantIds }) =>
      kind === 'TRANS' && variantIds.includes(firstId) && variantIds.includes(secondId),
  );
  if (declaredTrans) {
    return 'trans';
  }
  if (chromosome.phaseResolution !== 'RESOLVED') {
    return 'phaseUnknown';
  }
  const together = chromosome.copies.some(copy => {
    const ids = copy.phasedVariants.map(call => call.variantId);
    return ids.includes(firstId) && ids.includes(secondId);
  });
  return together ? 'cis' : 'trans';
}

function slc45a2Phase(genome, firstId, secondId) {
  return chromosomePhase(genome, 'ECA21', firstId, secondId);
}

/**
 * A recessive SLC45A2 allele with a partner it forms a compound with: two
 * copies express; one copy opposite the partner expresses (pearl opposite a
 * cream, Cr/Prl; snowdrop opposite sunshine, owner q313); on the same copy as
 * the partner, the other copy has neither, so it is carried. Two partners leave
 * no copy without one, so the single copy is opposite a partner.
 *
 * @returns {{ expression: string, compound: 'none'|'trans'|'cis'|'phaseUnknown' }}
 */
function slc45a2CompoundExpression(genome, { id, copies, partnerId, partnerCopies }) {
  if (copies === 0) {
    return { expression: 'none', compound: 'none' };
  }
  if (copies >= 2) {
    return { expression: 'expressed', compound: partnerCopies > 0 ? 'trans' : 'none' };
  }
  if (partnerCopies === 0) {
    return { expression: 'carrier', compound: 'none' };
  }
  const phase = partnerCopies >= 2 ? 'trans' : slc45a2Phase(genome, id, partnerId);
  const expression = { trans: 'expressed', cis: 'carrier', phaseUnknown: 'phaseDependent' }[phase];
  return { expression, compound: phase };
}

function pearlExpression(genome, pearlCopies, creamCopies) {
  const { expression, compound } = slc45a2CompoundExpression(genome, {
    id: 'SLC45A2_Prl',
    copies: pearlCopies,
    partnerId: 'SLC45A2_Cr',
    partnerCopies: creamCopies,
  });
  return { expression, compoundWithCream: compound };
}

function dosageExpression(copies, expressedFrom) {
  if (copies === 0) {
    return 'none';
  }
  return copies >= expressedFrom ? 'expressed' : 'carrier';
}

/**
 * Snowdrop and sunshine are both SLC45A2 (ECA21) alleles, so like cream and
 * pearl they form a compound: one of each in trans expresses (the live rule,
 * owner q313, and the trans reading the resolver gives Cr/Prl). Phase comes
 * from the record; a legacy pair cannot hold it, so one of each is
 * phaseDependent. Registry evidence rides along as metadata (q408).
 */
function limitedCalls(genome, copiesOf) {
  const call = (variantId, partnerId, compoundKey) => {
    const { evidence, foundationGeneration } = getVariant(variantId);
    const copies = copiesOf(variantId);
    const { expression, compound } = slc45a2CompoundExpression(genome, {
      id: variantId,
      copies,
      partnerId,
      partnerCopies: copiesOf(partnerId),
    });
    return {
      copies,
      expression,
      [compoundKey]: compound,
      evidenceTier: evidence.tier,
      populationScope: evidence.populationScope,
      foundationGeneration,
    };
  };
  return {
    snowdrop: call('SLC45A2_Sno', 'SLC45A2_Sun', 'compoundWithSunshine'),
    sunshine: call('SLC45A2_Sun', 'SLC45A2_Sno', 'compoundWithSnowdrop'),
  };
}

function resolveDilutions(genome, copiesOf, base) {
  const cream = copiesOf('SLC45A2_Cr');
  const pearl = copiesOf('SLC45A2_Prl');
  const champagne = copiesOf('SLC36A1_Ch');
  const silver = copiesOf('PMEL_Z');
  const mushroom = copiesOf('MFSD12_Mu');
  let silverExpression = 'none';
  if (silver > 0) {
    // Silver dilutes black pigment only: carried silently on a red base.
    silverExpression = base.extension.state === 'red' ? 'cryptic' : 'expressed';
    silverExpression = base.extension.state === 'unresolved' ? 'unresolved' : silverExpression;
  }
  let mushroomExpression = dosageExpression(mushroom, 2);
  if (mushroomExpression === 'expressed') {
    // Mushroom dilutes red pigment, so it cannot show on a body-wide black coat.
    mushroomExpression = base.family === 'black' ? 'cryptic' : 'expressed';
    mushroomExpression = base.family === null ? 'unresolved' : mushroomExpression;
  }
  return {
    cream: { copies: cream, expression: dosageExpression(cream, 1) },
    pearl: { copies: pearl, ...pearlExpression(genome, pearl, cream) },
    champagne: { copies: champagne, expression: dosageExpression(champagne, 1) },
    trueDun: {
      copies: copiesOf('TBX3_D'),
      expression: dosageExpression(copiesOf('TBX3_D'), 1),
      // nd1 is non-dun (owner q395): primitive marks without dilution.
      nonDunPrimitiveCopies: copiesOf('TBX3_nd1'),
    },
    silver: { copies: silver, expression: silverExpression },
    mushroom: { copies: mushroom, expression: mushroomExpression },
  };
}

function resolveIris(genome, copiesOf) {
  const te1 = copiesOf('SLC24A5_TE1');
  const te2 = copiesOf('SLC24A5_TE2');
  let compoundPhase = 'none';
  if (te1 > 0 && te2 > 0) {
    compoundPhase =
      te1 >= 2 || te2 >= 2
        ? 'trans'
        : chromosomePhase(genome, 'ECA1', 'SLC24A5_TE1', 'SLC24A5_TE2');
  }
  return {
    tigerEye1: { copies: te1 },
    tigerEye2: { copies: te2 },
    compoundPhase,
  };
}

function resolveHairStructure(copiesOf) {
  return {
    curlyKrt25: { copies: copiesOf('CURLY_KRT25') },
    curlySp6: { copies: copiesOf('CURLY_SP6') },
  };
}

function resolveGray(copiesOf) {
  const g2 = copiesOf('STX17_G2');
  const g3 = copiesOf('STX17_G3');
  const legacy = copiesOf('stx17GrayUnknownCopyNumber');
  const known = g2 + g3;
  let copyState = 'nonGray';
  if (known > 0 && legacy > 0) {
    copyState = 'mixedKnownAndLegacy';
  } else if (known > 0) {
    copyState = 'knownCopyNumber';
  } else if (legacy > 0) {
    copyState = 'legacyUnknownCopyNumber';
  }
  return {
    present: known + legacy > 0,
    grayCopies: known + legacy,
    copyState,
    knownCopyNumbers: [
      ...(g2 > 0 ? [{ segmentCopies: 2, copies: g2 }] : []),
      ...(g3 > 0 ? [{ segmentCopies: 3, copies: g3 }] : []),
    ],
  };
}

function resolvePatterns(dosage) {
  const patterns = Object.fromEntries(
    patternChannels.map(channel => [channel, { present: false, variants: [] }]),
  );
  for (const [variantId, copies] of dosage) {
    const channel = channelForVariant(variantId);
    if (!Object.hasOwn(patterns, channel)) {
      continue;
    }
    const entry = getVariant(variantId);
    patterns[channel].present = true;
    patterns[channel].variants.push({
      variantId,
      copies,
      evidenceTier: entry.evidence.tier,
      isLegacySentinel: entry.isSentinel,
    });
  }
  for (const pattern of Object.values(patterns)) {
    pattern.variants.sort((a, b) => a.variantId.localeCompare(b.variantId, 'en'));
  }
  return patterns;
}

function crypticStates(base, dilutions, patterns) {
  const states = [];
  if (base.family === 'red') {
    states.push('agoutiMaskedByRedBase');
  }
  if (dilutions.silver.expression === 'cryptic') {
    states.push('silverOnRedBase');
  }
  if (dilutions.mushroom.expression === 'cryptic') {
    states.push('mushroomOnBlackBase');
  }
  if (patterns.patternOne.present && !patterns.leopardComplex.present) {
    states.push('patternOneWithoutLeopardComplex');
  }
  return states;
}

function phaseSummary(genome) {
  const resolved = [];
  const unresolved = [];
  const transConstraints = [];
  for (const [chromosomeId, chromosome] of Object.entries(genome.chromosomes)) {
    (chromosome.phaseResolution === 'RESOLVED' ? resolved : unresolved).push(chromosomeId);
    for (const { variantIds } of chromosome.phaseConstraints ?? []) {
      transConstraints.push([...variantIds]);
    }
  }
  return {
    allResolved: unresolved.length === 0,
    resolvedChromosomes: resolved.sort(),
    unresolvedChromosomes: unresolved.sort(),
    transConstraints,
  };
}

function interpret(record) {
  const { genome } = record;
  const dosage = callDosages(genome);
  const copiesOf = variantId => dosage.get(variantId) ?? 0;
  const { unresolvedLegacyValues, unresolvedChannels } = legacyGaps(genome);
  const basePigment = resolveBasePigment(genome, copiesOf, unresolvedChannels);
  const dilutions = resolveDilutions(genome, copiesOf, basePigment);
  const patterns = resolvePatterns(dosage);
  return {
    provenance: {
      resolverVersion: molecularResolverVersion,
      registryFingerprint: appearanceRegistryFingerprint(),
      recordVersion: record.recordVersion,
      sourceFingerprint: record.sourceFingerprint,
      migrationProvenance: genome.migrationProvenance,
    },
    sexChromosomes: genome.sexChromosomes,
    basePigment,
    dilutions,
    iris: resolveIris(genome, copiesOf),
    hairStructure: resolveHairStructure(copiesOf),
    limitedCalls: limitedCalls(genome, copiesOf),
    gray: resolveGray(copiesOf),
    patterns,
    crypticStates: crypticStates(basePigment, dilutions, patterns),
    phase: phaseSummary(genome),
    unresolvedChannels: [...unresolvedChannels].sort(),
    unresolvedLegacyValues,
    unclassifiedVariantIds: [...dosage.keys()].filter(id => channelForVariant(id) === null).sort(),
  };
}

/**
 * Read a horse's stored appearance genome and interpret it. Only a `current`
 * record is read; anything else is rejected with the reader's state as the
 * reason. Never throws.
 *
 * @param {unknown} stored - Horse.appearanceGenome
 * @param {{ colorGenotype: unknown, sex: unknown }} source - the horse's current values
 * @returns {{ status: 'resolved', interpretation: object, record: object }
 *   | { status: 'rejected', reason: string, problems: object[] }}
 */
export function resolveAppearanceGenome(stored, source) {
  try {
    const read = readAppearanceGenomeRecord(stored, source ?? {});
    if (read.state !== 'current') {
      return { status: 'rejected', reason: read.state, problems: read.problems };
    }
    return { status: 'resolved', interpretation: interpret(read.record), record: read.record };
  } catch (error) {
    return {
      status: 'rejected',
      reason: 'resolverFailed',
      problems: [{ code: 'resolverFailed', message: String(error?.message ?? error) }],
    };
  }
}
