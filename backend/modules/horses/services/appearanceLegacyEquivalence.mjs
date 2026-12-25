/**
 * appearanceLegacyEquivalence.mjs
 *
 * Genetics slice 3 (Equoria-8xxnf): a dark comparison of the live colour engine
 * and the molecular resolver. Both are projected into one small biological form
 * and compared channel by channel. Nothing in the game reads the result; it
 * feeds the read-only audit script and the tests.
 *
 * Owner ruling q413: equivalence is biology only. Compared: base pigment
 * family, dilution dosage or presence, the expression of the recessive
 * dilutions (pearl, snowdrop, sunshine, mushroom: carrier versus expressed,
 * and for mushroom cryptic on a black coat as the resolver reads it),
 * true dun (nd1/nd2 is non-dun), gray presence, major white-pattern presence,
 * and cryptic versus expressed silver.
 * Never compared: colour names, shades, descriptors, gray stage or subtype,
 * portraits, or which pattern shows over another (q409/q411).
 *
 * The live side is read through the live engine's own functions
 * (getBaseColor, readState, dominantWhiteAlleles, calculatePhenotype), never a
 * second copy of its rules. calculatePhenotype hides every other pattern under
 * dominant white and hides roan under gray or appaloosa; that is precedence,
 * which q409/q411 leave out, so pattern presence is read from the same
 * genotype with the hiding locus set to its wild type.
 *
 * Each channel is one of:
 *   match              both engines read the same biology;
 *   expectedLegacyGap  they differ for one named, documented reason below;
 *   notComparable      one side has no reading (an unreadable legacy value,
 *                      no colour genetics, a channel the live engine lacks, an
 *                      SLC45A2 compound whose phase the genome does not know:
 *                      reason phaseUnknown, or an expressing mushroom dose on a
 *                      base the genome cannot read: basePigmentUnresolved);
 *   unexpectedMismatch anything else. Slice 3 accepts none in its domain.
 *
 * Pure: no database.
 */

import { getBaseColor, dominantWhiteAlleles, readState } from './coatColorNaming.mjs';
import { calculatePhenotype } from './phenotypeCalculationService.mjs';
import { resolveAppearanceGenome } from './appearanceMolecularResolver.mjs';

export const equivalenceOutcomes = Object.freeze({
  match: 'match',
  expectedLegacyGap: 'expectedLegacyGap',
  notComparable: 'notComparable',
  unexpectedMismatch: 'unexpectedMismatch',
});

/** The live engine's base colours as biological base-pigment families (q417: A+ and At are bay). */
const familyForLiveBase = Object.freeze({
  chestnut: 'red',
  wildBay: 'bay',
  bay: 'bay',
  sealBrown: 'bay',
  black: 'black',
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Copies of one token in a legacy allele pair; structural only, no colour rule. */
function legacyTokenCopies(pair, token) {
  return typeof pair === 'string' ? pair.split('/').filter(part => part === token).length : 0;
}

/**
 * How the live engine expresses a recessive SLC45A2 dilution. Its state
 * (readState) holds copies only; expression is the rule its naming applies and
 * states: two copies show, and one copy beside any copy of the partner shows as
 * the compound. Pearl beside cream: legacyName and champagneName (cream 1 +
 * pearl), doubleCreamName (q316). Snowdrop beside sunshine:
 * snowdropSunshineName (q313). The live engine reads no phase. The test
 * 'the live expression reading agrees with the live engine on every plain
 * colour' pins this reading to the live names.
 */
function liveCompoundExpression(copies, partnerCopies) {
  if (copies === 0) {
    return 'none';
  }
  return copies >= 2 || partnerCopies >= 1 ? 'expressed' : 'carrier';
}

/**
 * Whether the live engine reads this genotype as non-red only because of its
 * Eden White: getBaseColor gives a non-red base, and the same genotype without
 * EDXW is chestnut (e/e).
 */
function liveNonRedOnlyThroughEdenWhite(colorGenotype) {
  return (
    getBaseColor(colorGenotype) !== 'chestnut' &&
    getBaseColor({ ...colorGenotype, EDXW: 'n/n' }) === 'chestnut'
  );
}

/**
 * The live engine's biological reading of a legacy genotype, or null when it
 * has none (calculatePhenotype names an empty or non-object genotype Unknown).
 *
 * @param {unknown} colorGenotype
 * @returns {object|null}
 */
export function projectLegacyBiology(colorGenotype) {
  if (!isPlainObject(colorGenotype) || Object.keys(colorGenotype).length === 0) {
    return null;
  }
  const state = readState(colorGenotype, false);
  const noWhite = calculatePhenotype({ ...colorGenotype, W_DominantWhite: 'w/w' });
  const roanUnhidden = calculatePhenotype({
    ...colorGenotype,
    W_DominantWhite: 'w/w',
    G_Gray: 'g/g',
    LP_LeopardComplex: 'lp/lp',
  });
  return {
    basePigmentFamily: familyForLiveBase[getBaseColor(colorGenotype)],
    creamCopies: state.cream,
    pearlCopies: state.pearl,
    pearlExpression: liveCompoundExpression(state.pearl, state.cream),
    snowdropCopies: state.snowdrop,
    snowdropExpression: liveCompoundExpression(state.snowdrop, state.sunshine),
    sunshineCopies: state.sunshine,
    sunshineExpression: liveCompoundExpression(state.sunshine, state.snowdrop),
    champagnePresent: state.champagne,
    trueDunPresent: state.dun,
    silverExpressed: state.silver,
    // readState's own reading: mushroom shows from any copy.
    mushroomExpression: state.mushroom ? 'expressed' : 'none',
    // readState keeps only a yes/no for mushroom, so the dose is counted
    // structurally from the same pair it reads (missing = N/N, as live).
    mushroomCopies: legacyTokenCopies(colorGenotype.MFSD12_Mushroom ?? 'N/N', 'M'),
    grayPresent: noWhite.isGrey,
    // Any KIT W allele, W20 included: W20 is in the dominant-white family even
    // though it no longer names the color (Equoria-a5x2w).
    dominantWhitePresent: dominantWhiteAlleles(colorGenotype.W_DominantWhite).length > 0,
    tobianoPresent: noWhite.hasTobiano,
    frameOveroPresent: noWhite.hasFrameOvero,
    sabino1Present: noWhite.hasSabino,
    splashPresent: noWhite.hasSplash,
    classicRoanPresent: roanUnhidden.isRoan,
    leopardComplexPresent: noWhite.isAppaloosa,
    brindlePresent: noWhite.isBrindle,
  };
}

/**
 * The resolver's interpretation in the same form.
 *
 * @param {object} interpretation - resolveAppearanceGenome(...).interpretation
 * @returns {object}
 */
export function projectMolecularBiology(interpretation) {
  const { basePigment, dilutions, limitedCalls, gray, patterns } = interpretation;
  return {
    basePigmentFamily: basePigment.family,
    creamCopies: dilutions.cream.copies,
    pearlCopies: dilutions.pearl.copies,
    pearlExpression: dilutions.pearl.expression,
    snowdropCopies: limitedCalls.snowdrop.copies,
    snowdropExpression: limitedCalls.snowdrop.expression,
    sunshineCopies: limitedCalls.sunshine.copies,
    sunshineExpression: limitedCalls.sunshine.expression,
    champagnePresent: dilutions.champagne.copies > 0,
    trueDunPresent: dilutions.trueDun.copies > 0,
    silverExpressed: dilutions.silver.expression === 'expressed',
    // As the resolver reads it: none, carrier, expressed, cryptic (two copies
    // on a body-wide black coat) or unresolved (the base itself is unread).
    mushroomExpression: dilutions.mushroom.expression,
    mushroomCopies: dilutions.mushroom.copies,
    grayPresent: gray.present,
    dominantWhitePresent: patterns.dominantWhite.present,
    tobianoPresent: patterns.tobiano.present,
    frameOveroPresent: patterns.frameOvero.present,
    sabino1Present: patterns.sabino1.present,
    splashPresent: patterns.splash.present,
    classicRoanPresent: patterns.classicRoan.present,
    leopardComplexPresent: patterns.leopardComplex.present,
    brindlePresent: patterns.brindle.present,
    edenWhitePresent: patterns.edenWhite.present,
    patternOnePresent: patterns.patternOne.present,
  };
}

/**
 * Every compared channel and the legacy loci the live engine reads for it. A
 * channel is not comparable when the record could not read one of its loci.
 */
export const comparedChannels = Object.freeze([
  { channel: 'basePigmentFamily', legacyLoci: ['E_Extension', 'A_Agouti', 'EDXW'] },
  { channel: 'creamCopies', legacyLoci: ['Cr_Cream', 'Prl_Pearl'] },
  { channel: 'pearlCopies', legacyLoci: ['Prl_Pearl'] },
  { channel: 'pearlExpression', legacyLoci: ['Prl_Pearl', 'Cr_Cream'] },
  { channel: 'snowdropCopies', legacyLoci: ['Sdp_Snowdrop'] },
  { channel: 'snowdropExpression', legacyLoci: ['Sdp_Snowdrop', 'Sun_Sunshine'] },
  { channel: 'sunshineCopies', legacyLoci: ['Sun_Sunshine'] },
  { channel: 'sunshineExpression', legacyLoci: ['Sun_Sunshine', 'Sdp_Snowdrop'] },
  { channel: 'champagnePresent', legacyLoci: ['Ch_Champagne'] },
  { channel: 'trueDunPresent', legacyLoci: ['D_Dun'] },
  { channel: 'silverExpressed', legacyLoci: ['Z_Silver', 'E_Extension', 'EDXW'] },
  { channel: 'mushroomExpression', legacyLoci: ['MFSD12_Mushroom'] },
  { channel: 'mushroomCopies', legacyLoci: ['MFSD12_Mushroom'] },
  { channel: 'grayPresent', legacyLoci: ['G_Gray'] },
  { channel: 'dominantWhitePresent', legacyLoci: ['W_DominantWhite'] },
  { channel: 'tobianoPresent', legacyLoci: ['TO_Tobiano'] },
  { channel: 'frameOveroPresent', legacyLoci: ['O_FrameOvero'] },
  { channel: 'sabino1Present', legacyLoci: ['SB1_Sabino1'] },
  { channel: 'splashPresent', legacyLoci: ['SW_SplashWhite'] },
  { channel: 'classicRoanPresent', legacyLoci: ['Rn_Roan'] },
  { channel: 'leopardComplexPresent', legacyLoci: ['LP_LeopardComplex'] },
  { channel: 'brindlePresent', legacyLoci: ['BR1_Brindle1'] },
]);

/**
 * Molecular channels the live engine has no reading of, with the reason. They
 * are always notComparable; the resolver still records them.
 */
export const molecularOnlyChannels = Object.freeze({
  // The live engine reads Eden White only as an Extension allele (see the
  // edxwActsAsExtension gap), never as a white pattern.
  edenWhitePresent: 'liveEngineHasNoEdenWhitePattern',
  // The live engine reads PATN1 only to choose between appaloosa names.
  patternOnePresent: 'liveEngineReadsPatternOneOnlyInNames',
});

function pearlSlotObservedCreams(record, reason) {
  return record.genome.legacyObservations
    .filter(obs => obs.legacyLocus === 'Prl_Pearl' && obs.token === 'cr' && obs.reason === reason)
    .reduce((sum, obs) => sum + obs.count, 0);
}

/**
 * Copies of cream the conversion recovered from the Prl_Pearl slot alone, or 0
 * unless the record accounts for the live pearl slot exactly. Every `cr` in
 * the live slot is either matched to a Cr_Cream cream or added, so: the
 * recorded matched plus added creams equal the slot's `cr` count; the added
 * creams are exactly the slot creams the live Cr_Cream does not already hold;
 * and the genome holds exactly that many more creams than the live engine. A
 * conversion that kept only some of the slot's creams is not this gap.
 */
function pearlSlotCreamsAdded({ record, colorGenotype, legacyForm, interpretation }) {
  const added = pearlSlotObservedCreams(record, 'pearlSlotCreamAdded');
  const matched = pearlSlotObservedCreams(record, 'pearlSlotCreamMatched');
  const slotCreams = legacyTokenCopies(colorGenotype.Prl_Pearl, 'cr');
  const exact =
    added > 0 &&
    matched + added === slotCreams &&
    added === Math.max(0, slotCreams - legacyForm.creamCopies) &&
    interpretation.dilutions.cream.copies - legacyForm.creamCopies === added;
  return exact ? added : 0;
}

/**
 * The known, documented differences between the live engine and the molecular
 * reading. Each names the channels it may explain and predicts the exact
 * disagreement; a difference it does not predict stays unexpected.
 */
export const expectedLegacyGaps = Object.freeze([
  {
    name: 'edxwActsAsExtension',
    channels: ['basePigmentFamily', 'silverExpressed'],
    // Live coatColorNaming.getBaseColor treats any Eden White as a working
    // Extension allele (Equoria-1set), so an e/e horse with EDXW shows bay or
    // black, and its silver shows. Owner q415/q420: EDXW is an HPS5 white
    // pattern only and never changes base pigment, so molecularly the horse is
    // red underneath with cryptic silver. Existing horses are corrected at the
    // later cutover, not in slice 3.
    //
    // Narrow: the genome's Extension is red and it carries Eden White, the live
    // engine is non-red only through EDXW (the same genotype without EDXW is
    // chestnut), and the live base is the family the genome's agouti predicts.
    // For silver the genome must also hold silver, cryptic on its red base; a
    // genome that lost its silver call is not this gap.
    reason: 'liveEngineReadsEdenWhiteAsExtension',
    explains({ channel, legacy, molecular, interpretation, colorGenotype }) {
      const { basePigment, patterns, dilutions } = interpretation;
      if (
        !patterns.edenWhite.present ||
        basePigment.extension.state !== 'red' ||
        !liveNonRedOnlyThroughEdenWhite(colorGenotype)
      ) {
        return false;
      }
      if (channel === 'silverExpressed') {
        return (
          legacy === true &&
          molecular === false &&
          dilutions.silver.copies > 0 &&
          dilutions.silver.expression === 'cryptic'
        );
      }
      const agoutiFamily = basePigment.agouti.state === 'bodyWideBlack' ? 'black' : 'bay';
      return molecular === 'red' && legacy === agoutiFamily;
    },
  },
  {
    name: 'pearlSlotCreamUnreadByLiveEngine',
    channels: ['creamCopies', 'pearlExpression'],
    // A legacy Prl_Pearl pair can name a cream (`cr/prl`, `cr/n`). The live
    // engine counts cream only in Cr_Cream, so a cream named only in the pearl
    // slot does not dilute the live colour. The slice-1 conversion keeps that
    // cream as a real SLC45A2_Cr call (reconciliation pearlSlotCreamAdded), so
    // the molecular reading has exactly that many more creams. With no cream in
    // Cr_Cream, the live engine also leaves that horse's single pearl a carrier,
    // while the genome holds the trans cream/pearl compound, which expresses.
    //
    // Narrow, for both channels: the record accounts for the live pearl slot
    // exactly (pearlSlotCreamsAdded: recorded slot creams equal the slot's `cr`
    // count, the added ones are exactly those Cr_Cream lacks, and the genome's
    // cream excess equals them). Cream: the genome has exactly the added creams
    // more. Pearl: one pearl, trans to a cream, and the live engine sees no
    // cream at all.
    reason: 'liveEngineCountsCreamOnlyInCreamSlot',
    explains(context) {
      const { channel, legacy, molecular, legacyForm, interpretation } = context;
      const added = pearlSlotCreamsAdded(context);
      if (added === 0) {
        return false;
      }
      if (channel === 'pearlExpression') {
        const { pearl } = interpretation.dilutions;
        return (
          legacy === 'carrier' &&
          molecular === 'expressed' &&
          legacyForm.creamCopies === 0 &&
          pearl.copies === 1 &&
          pearl.compoundWithCream === 'trans'
        );
      }
      return molecular - legacy === added;
    },
  },
  {
    name: 'mushroomExpressedFromOneCopy',
    channels: ['mushroomExpression'],
    // Live coatColorNaming.readState shows mushroom from any copy of M, so a
    // one-copy M/N horse is named Mushroom. MFSD12 mushroom is recessive: one
    // copy is a carrier. Decided (Q-DESK-1089 B): from the cutover a new horse is
    // named Mushroom only with a copy from each parent; until then the live rule
    // stays, and horses already born keep their name.
    //
    // Narrow: exactly one mushroom copy on both sides, live expressed, genome a
    // carrier. A genome that lost or gained a copy is not this gap.
    //
    // One copy on a black coat is this gap and only this one: the resolver
    // reads a single copy as a carrier on any base (masking applies only to an
    // expressed dose), so the black-coat gap below never sees one copy.
    reason: 'liveEngineExpressesRecessiveMushroomFromOneCopy',
    explains({ legacy, molecular, interpretation, colorGenotype }) {
      return (
        legacy === 'expressed' &&
        molecular === 'carrier' &&
        interpretation.dilutions.mushroom.copies === 1 &&
        legacyTokenCopies(colorGenotype.MFSD12_Mushroom, 'M') === 1
      );
    },
  },
  {
    name: 'mushroomShownOnNonRedBase',
    channels: ['mushroomExpression'],
    // MFSD12 mushroom dilutes red pigment, so two copies on a body-wide black
    // coat have nothing to act on: the resolver reads them as cryptic. Live
    // coatColorNaming.readState shows mushroom on any base (it names Mushroom
    // Black). Decided (q315/q316): it looks black but is named, so two copies on
    // black keep the Mushroom Black name after the cutover too.
    //
    // Narrow: two mushroom copies on both sides, the genome's base readable and
    // black, the live base black too, live expressed, genome cryptic. A genome
    // that gained or lost a copy, or whose base the live engine does not share,
    // is not this gap.
    reason: 'liveEngineShowsMushroomOnBlackBase',
    explains({ legacy, molecular, interpretation, colorGenotype, legacyForm }) {
      return (
        legacy === 'expressed' &&
        molecular === 'cryptic' &&
        interpretation.basePigment.family === 'black' &&
        legacyForm.basePigmentFamily === 'black' &&
        interpretation.dilutions.mushroom.copies === 2 &&
        legacyTokenCopies(colorGenotype.MFSD12_Mushroom, 'M') === 2
      );
    },
  },
]);

/**
 * Molecular values that are no reading at all, with the notComparable reason.
 * phaseDependent: an SLC45A2 compound whose copies are known but whose phase is
 * not, so the genome cannot say whether it expresses. unresolved: mushroom
 * whose dose would express but whose base the genome cannot read, so it cannot
 * say whether a black coat hides it.
 */
const molecularValuesWithoutReading = Object.freeze({
  phaseDependent: 'phaseUnknown',
  unresolved: 'basePigmentUnresolved',
});

function rejected(reason, problems) {
  return { status: 'rejected', reason, problems, channels: [] };
}

function compareChannel({ channel, legacyLoci }, context) {
  const legacy = context.legacyForm[channel];
  const molecular = context.molecularForm[channel];
  const base = { channel, legacy, molecular };
  const unreadable = legacyLoci.filter(locus => context.unreadableLoci.has(locus));
  if (unreadable.length > 0) {
    return {
      ...base,
      outcome: 'notComparable',
      reason: 'legacyValueUnreadable',
      legacyLoci: unreadable,
    };
  }
  if (Object.hasOwn(molecularValuesWithoutReading, molecular)) {
    return { ...base, outcome: 'notComparable', reason: molecularValuesWithoutReading[molecular] };
  }
  if (legacy === molecular) {
    return { ...base, outcome: 'match' };
  }
  const gap = expectedLegacyGaps.find(
    candidate =>
      candidate.channels.includes(channel) && candidate.explains({ ...context, ...base }),
  );
  if (gap) {
    return { ...base, outcome: 'expectedLegacyGap', gap: gap.name };
  }
  return { ...base, outcome: 'unexpectedMismatch', rule: channel };
}

/**
 * Compare one horse's live colour reading with the molecular reading of its
 * stored appearance genome. Only a current record is compared; anything else
 * is rejected with the reason. Never throws.
 *
 * @param {{ colorGenotype: unknown, sex: unknown, appearanceGenome: unknown }} horse
 * @returns {{ status: 'compared'|'rejected', reason?: string, problems?: object[], channels: object[] }}
 */
export function compareAppearanceEquivalence({ colorGenotype, sex, appearanceGenome }) {
  const resolved = resolveAppearanceGenome(appearanceGenome, { colorGenotype, sex });
  if (resolved.status !== 'resolved') {
    return rejected(resolved.reason, resolved.problems);
  }
  try {
    const { interpretation, record } = resolved;
    const molecularForm = projectMolecularBiology(interpretation);
    const legacyForm = projectLegacyBiology(colorGenotype);
    const molecularOnly = Object.entries(molecularOnlyChannels).map(([channel, reason]) => ({
      channel,
      legacy: null,
      molecular: molecularForm[channel],
      outcome: 'notComparable',
      reason,
    }));
    if (legacyForm === null) {
      const channels = comparedChannels.map(({ channel }) => ({
        channel,
        legacy: null,
        molecular: molecularForm[channel],
        outcome: 'notComparable',
        reason: 'legacyHasNoColorGenetics',
      }));
      return { status: 'compared', channels: [...channels, ...molecularOnly] };
    }
    const unreadableLoci = new Set(
      interpretation.unresolvedLegacyValues
        .filter(value => value.reason !== 'xDosageExceedsCopies')
        .map(value => value.legacyLocus),
    );
    const context = {
      colorGenotype,
      legacyForm,
      molecularForm,
      unreadableLoci,
      interpretation,
      record,
    };
    const channels = comparedChannels.map(spec => compareChannel(spec, context));
    return { status: 'compared', channels: [...channels, ...molecularOnly] };
  } catch (error) {
    return rejected('comparisonFailed', [
      { code: 'comparisonFailed', message: String(error?.message ?? error) },
    ]);
  }
}
