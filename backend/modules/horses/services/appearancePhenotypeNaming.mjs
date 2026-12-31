/**
 * appearancePhenotypeNaming.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): dark, pure molecular phenotype naming
 * and quantitative modifier naming over stored `Horse.appearanceGenome` and
 * `Horse.appearanceTendencies` records.
 *
 * Owner rulings and biological contract enforced:
 *   - q404 / q411 / q440: DARK until explicit Slice 8 cutover — never imported
 *     by any live route, controller, horse creation, foaling, or horses barrel.
 *   - q410: STRICTLY appearance-only — zero health-genetics or melanoma hooks.
 *   - q325 / q326 / q417 & 2026-11-18 Saddlebred ruling: no molecular A+ or At
 *     allele. Wild Bay comes from `bayBlackDistribution` restrictedPoints
 *     (0..349); Saddlebred seal brown comes from extendedShading / nearBodyWide.
 *   - q328 / q418: quantitative `sooty` (fixed for life), `flaxen` (undiluted
 *     red-base only), and `pangare` modifiers compose into `displayColorName`
 *     while keeping `baseColorName` portrait-key compatible with `coatColorNaming.mjs`.
 *   - q329: continuous shade axes classify Honey Bay, Isabella Palomino,
 *     Copper Buckskin, and all six color families without fictional `I1-I4` loci.
 *   - q420: EDXW is white-pattern-only (`hasEdenWhite`) and never changes
 *     underlying chestnut base pigment.
 *   - Equoria-8xxnf.9: pigment axes come from the stored, inherited pigment
 *     block (breeding value + stable residual), never from a hash. Without a
 *     current block they are neutral. Sun fade changes black quality, never
 *     black distribution.
 *   - Equoria-8xxnf.12: the continuous pigment vector (birth channels plus
 *     dilution channel transforms) is reported as `pigmentVector`, and the
 *     family shade names read their axes from its birth channels.
 *   - Equoria-8xxnf.35: names and shades match the live game. Grey and appaloosa
 *     names and shades come from `calculatePhenotype` itself; every other name
 *     outside the six families takes its shade from the breed's `shadeBias`; a
 *     family shade is inherited and only kept inside what the breed gives.
 *     `options.shadeBias` is the breed's table and `options.shadeRng` a new
 *     horse's roll, consumed as the live engine consumes it (a family shade takes
 *     none). The individual seed only picks a shade when nothing is rolled, and
 *     one of two names for an explicit shade.
 *   - Equoria-yew2m: a leopard name always fits the horse's copies of LP and PATN1
 *     (leopardPattern.mjs is the only table), and `options.familyWhite` is a new
 *     foal's family lean, used as the live engine uses it.
 *
 * Pure: no database access, never throws.
 */

import { createHash } from 'node:crypto';
import { resolveAppearanceGenome } from './appearanceMolecularResolver.mjs';
import { legacyAgoutiAnchors } from './appearanceTendencyModel.mjs';
import { canDrawWildBay, readAppearanceTendencyRecord } from './appearanceTendencyRecord.mjs';
import { pigmentExpressionScore, pigmentObservations } from './appearancePigmentModel.mjs';
import { realizedPigmentScoresOf } from './appearancePigmentRecord.mjs';
import { resolvePigmentVector } from './appearancePigmentVector.mjs';
import {
  dilutedColorName,
  familyShadeName,
  familyShadeNames,
  mildWhiteAlleles,
  spottedDominantWhiteAlleles,
  whiteEnhancerAllele,
} from './coatColorNaming.mjs';
import { selectShade } from './coatShade.mjs';
import { drawLeopardName, leopardGenes } from './leopardPattern.mjs';
import { calculatePhenotype, greyColorNames } from './phenotypeCalculationService.mjs';
import {
  bayProfileClassifierVersion,
  buildBayAppearanceProfile,
  clampScore,
  classifyBayBlackDistribution,
  classifyBayBodyTone,
  classifyBlackPigmentQuality,
  evaluateQuantitativeModifiers,
  nearestBreedFamilyShade,
  quantitativeModifierThreshold,
  resolveContinuousFamilyShade,
} from './appearanceBayShadeProfile.mjs';

export {
  bayProfileClassifierVersion,
  buildBayAppearanceProfile,
  classifyBayBlackDistribution,
  classifyBayBodyTone,
  classifyBlackPigmentQuality,
  evaluateQuantitativeModifiers,
  quantitativeModifierThreshold,
  resolveContinuousFamilyShade,
};

export const molecularPhenotypeNamingVersion = 1;

const neutralTendencyValue = 500;
const storedDistributionSource = 'appearanceTendencies';
const spottedWhiteSet = new Set(spottedDominantWhiteAlleles);
/** W20, W34 and W35: they add white and never name the color, as in the live dominantWhiteName. */
const namelessWhites = new Set(
  [whiteEnhancerAllele, ...mildWhiteAlleles].map(allele => `KIT_${allele}`),
);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSeed(seed) {
  if (typeof seed === 'string' && seed.length > 0) {
    return seed;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return String(seed);
  }
  return 'default';
}

function stableHashUint32(seed) {
  return createHash('sha256')
    .update(
      `equoria:molecularPhenotypeNaming:v${molecularPhenotypeNamingVersion}:${normalizeSeed(seed)}`,
    )
    .digest()
    .readUInt32BE(0);
}

/**
 * Resolve dominant-white coat name from molecular KIT dominant-white variants.
 * Collapses the cis-only KIT_W17_E667D + KIT_W17_L674P haplotype into 1 allele.
 * KIT_W20 (owner 2026-12-07, Equoria-a5x2w), KIT_W34 and KIT_W35 (Q-DESK-1231 A) name nothing.
 */
function resolveMolecularDominantWhiteName(dominantWhitePattern) {
  if (!dominantWhitePattern?.present || !Array.isArray(dominantWhitePattern.variants)) {
    return null;
  }
  const alleleTokens = [];
  let w17Copies = 0;

  for (const { variantId, copies } of dominantWhitePattern.variants) {
    if (!Number.isInteger(copies) || copies <= 0) {
      continue;
    }
    if (variantId === 'KIT_W17_E667D' || variantId === 'KIT_W17_L674P') {
      w17Copies = Math.max(w17Copies, copies);
      continue;
    }
    if (namelessWhites.has(variantId)) {
      continue;
    }
    const match = /^KIT_(W\d+)$/.exec(variantId);
    const token = match ? match[1] : variantId;
    for (let i = 0; i < copies; i += 1) {
      alleleTokens.push(token);
    }
  }
  for (let i = 0; i < w17Copies; i += 1) {
    alleleTokens.push('W17');
  }

  if (alleleTokens.length === 0) {
    return null;
  }
  if (alleleTokens.length >= 2) {
    return 'Compound Dominant White';
  }
  return spottedWhiteSet.has(alleleTokens[0]) ? 'Dominant White Sabino' : 'Dominant White';
}

function resolveBayDistributionScore(tendencyRead, interpretation) {
  if (tendencyRead.state === 'current') {
    return {
      score: tendencyRead.record.values.bayBlackDistribution,
      source: storedDistributionSource,
    };
  }
  const hint = interpretation.basePigment.agouti.legacyBlackDistributionHint;
  if (hint) {
    if (hint.low > 0) {
      return { score: 200, source: 'legacyAgoutiHint' };
    }
    if (hint.middle > 0) {
      return { score: 500, source: 'legacyAgoutiHint' };
    }
    if (hint.high > 0) {
      return { score: 800, source: 'legacyAgoutiHint' };
    }
  }
  return { score: neutralTendencyValue, source: 'neutralFallback' };
}

function isExpressedOrUnphasedCompound(expr) {
  return expr === 'expressed' || expr === 'phaseDependent';
}

function buildCanonicalNamingProjection(interpretation, bayDistributionClass) {
  const { basePigment, dilutions, limitedCalls } = interpretation;
  let ext = 'E/e';
  let ag = 'A/a';
  if (basePigment.family === 'red') {
    ext = 'e/e';
  } else if (basePigment.family === 'black') {
    ag = 'a/a';
  } else if (bayDistributionClass === 'restrictedPoints') {
    ag = 'A+/a';
  } else if (
    bayDistributionClass === 'extendedShading' ||
    bayDistributionClass === 'nearBodyWide'
  ) {
    ag = 'At/a';
  }

  const crCopies = dilutions.cream.copies;
  const crPair = crCopies >= 2 ? 'Cr/Cr' : crCopies === 1 ? 'Cr/n' : 'n/n';

  let prlPair = 'n/n';
  if (isExpressedOrUnphasedCompound(dilutions.pearl.expression)) {
    prlPair = dilutions.pearl.copies >= 2 ? 'prl/prl' : 'prl/n';
  }

  let sdpPair = 'n/n';
  if (isExpressedOrUnphasedCompound(limitedCalls.snowdrop.expression)) {
    sdpPair = limitedCalls.snowdrop.copies >= 2 ? 'sdp/sdp' : 'sdp/n';
  }

  let sunPair = 'n/n';
  if (isExpressedOrUnphasedCompound(limitedCalls.sunshine.expression)) {
    sunPair = limitedCalls.sunshine.copies >= 2 ? 'sun/sun' : 'sun/n';
  }

  const mushroomActive =
    dilutions.mushroom.expression === 'expressed' || dilutions.mushroom.expression === 'cryptic';

  return {
    E_Extension: ext,
    A_Agouti: ag,
    Cr_Cream: crPair,
    Prl_Pearl: prlPair,
    Sdp_Snowdrop: sdpPair,
    Sun_Sunshine: sunPair,
    D_Dun: dilutions.trueDun.copies > 0 ? 'D/nd2' : 'nd2/nd2',
    Z_Silver: dilutions.silver.expression === 'expressed' ? 'Z/n' : 'n/n',
    Ch_Champagne: dilutions.champagne.copies > 0 ? 'Ch/n' : 'n/n',
    MFSD12_Mushroom: mushroomActive ? 'M/M' : 'N/N',
    EDXW: 'n/n', // q420: EDXW is a white pattern only, never Extension.
  };
}

/**
 * Resolve explicit shade strictly within molecular bayBlackDistribution rules
 * (`q325`/`q326`/`q417`) and known `familyShadeNames` keys (never echoing
 * unknown or prototype strings).
 */
function resolveExplicitFamilyShade(familyName, explicitShade, bayDistributionClass, hash) {
  const family = familyShadeNames[familyName];
  if (typeof explicitShade !== 'string' || !Object.hasOwn(family, explicitShade)) {
    return { colorName: family.standard, shadeKey: 'standard' };
  }
  // q325/q326: Wild Bay requires restrictedPoints; never produce it from Bay + standardPoints.
  if (
    familyName === 'Bay' &&
    explicitShade === 'wild' &&
    bayDistributionClass !== 'restrictedPoints'
  ) {
    return { colorName: family.standard, shadeKey: 'standard' };
  }
  const mapped = familyShadeName(familyName, explicitShade, hash);
  return { colorName: mapped.colorName, shadeKey: explicitShade };
}

/** The copies of LP in the genome record, 0 to 2. */
const leopardCopiesOf = ({ variants }) =>
  Math.min(
    2,
    (variants ?? []).reduce((sum, { copies }) => sum + (copies ?? 0), 0),
  );

/**
 * A grey or appaloosa name and shade, exactly as the live engine gives them. Its
 * genotype reading decides; when it does not read the horse as grey (or not with
 * these leopard genes), the hash picks both and nothing more is rolled.
 */
function resolveOverlayNameAndShade(
  { isGrey, leopard },
  colorGenotype,
  { shadeBias, shadeRng, familyWhite, hash },
) {
  const live = calculatePhenotype(colorGenotype, shadeBias, shadeRng, familyWhite);
  const read = leopardGenes(colorGenotype);
  const readAlike = isGrey
    ? live.isGrey
    : live.isAppaloosa &&
      !live.isGrey &&
      read.lpCopies === leopard.lpCopies &&
      read.hasPattern1 === leopard.hasPattern1;
  if (readAlike) {
    return { colorName: live.colorName, shade: live.shade };
  }
  const colorName = isGrey
    ? greyColorNames[hash % greyColorNames.length]
    : drawLeopardName(leopard, 0, () => hash / 2 ** 32);
  return { colorName, shade: selectShade(colorName, shadeBias, hash) };
}

/**
 * Resolve dark molecular phenotype naming & quantitative modifier naming
 * from stored `Horse.appearanceGenome` + `Horse.appearanceTendencies`.
 * Pure, deterministic unless `options.shadeRng` is given, never throws, strictly
 * dark until Slice 8 cutover.
 */
export function resolveMolecularPhenotypeName(
  storedGenome,
  source,
  storedTendencies = null,
  options = {},
) {
  try {
    const safeOptions = isPlainObject(options) ? options : {};
    const genomeRes = resolveAppearanceGenome(storedGenome, source ?? {});
    if (genomeRes.status !== 'resolved') {
      return { status: 'rejected', reason: genomeRes.reason, problems: genomeRes.problems };
    }

    const { interpretation, record } = genomeRes;
    if (interpretation.basePigment.family === null) {
      return {
        status: 'rejected',
        reason: 'unresolvedBasePigment',
        problems: [{ code: 'unresolvedBasePigment', channels: interpretation.unresolvedChannels }],
      };
    }

    const tendencyRead = readAppearanceTendencyRecord(storedTendencies);
    const seed = normalizeSeed(safeOptions.individualSeed ?? record.sourceFingerprint);
    const hash = stableHashUint32(seed);
    const shadeBias = isPlainObject(safeOptions.shadeBias) ? safeOptions.shadeBias : null;
    const shadeRng = typeof safeOptions.shadeRng === 'function' ? safeOptions.shadeRng : null;
    const familyWhite = Number.isFinite(safeOptions.familyWhite) ? safeOptions.familyWhite : 0;

    // Equoria-8xxnf.9: the stored pigment axes (explicit shadeAxes still win).
    const pigmentScores =
      tendencyRead.state === 'current'
        ? realizedPigmentScoresOf(tendencyRead.record.pigment)
        : null;
    const storedAxis = key => (pigmentScores ? pigmentScores[key] : neutralTendencyValue);
    const axesInput = isPlainObject(safeOptions.shadeAxes) ? safeOptions.shadeAxes : {};
    const pheomelaninDepth = clampScore(axesInput.pheomelaninDepth, storedAxis('pheomelaninDepth'));
    const saturation = clampScore(axesInput.saturation, storedAxis('pigmentSaturation'));
    const eumelaninDepth = clampScore(axesInput.eumelaninDepth, storedAxis('eumelaninDepth'));
    const sunFaded = pigmentScores
      ? pigmentScores.sunFadeLiability >= pigmentExpressionScore
      : undefined;

    const isBayFamily = interpretation.basePigment.family === 'bay';
    const bayDist = isBayFamily
      ? resolveBayDistributionScore(tendencyRead, interpretation)
      : { score: null, source: null };
    const bayDistributionClass = isBayFamily ? classifyBayBlackDistribution(bayDist.score) : null;

    // Equoria-8xxnf.12: the shade names read the vector's birth channels.
    const pigmentVector = resolvePigmentVector(interpretation, {
      scores: {
        pheomelaninDepth,
        pheomelaninHue: storedAxis('pheomelaninHue'),
        pigmentSaturation: saturation,
        eumelaninDepth,
        maneTailContrast: storedAxis('maneTailContrast'),
      },
      bayBlackDistribution: bayDist.score,
    });
    // Defensive: unreachable with the current resolver, which always resolves a read interpretation.
    if (pigmentVector?.status !== 'resolved') {
      return {
        status: 'rejected',
        reason: 'pigmentVectorRejected',
        problems: [{ code: 'pigmentVectorRejected', vectorReason: pigmentVector?.reason ?? null }],
      };
    }
    const vectorAxes = {
      pheomelaninDepth: pigmentVector.birth.redHair.depth,
      saturation: pigmentVector.birth.redHair.saturation,
      eumelaninDepth: pigmentVector.birth.blackHair.depth,
    };

    const { patterns, gray, dilutions, limitedCalls } = interpretation;
    const dominantWhiteName = resolveMolecularDominantWhiteName(patterns.dominantWhite);
    const isWhite = dominantWhiteName !== null;
    const isGrey = gray.present === true;
    const leopard = {
      lpCopies: leopardCopiesOf(patterns.leopardComplex),
      hasPattern1: patterns.patternOne.present === true,
    };
    const isAppaloosa = leopard.lpCopies > 0;
    const isRoan = patterns.classicRoan.present === true && !isWhite && !isGrey && !isAppaloosa;
    const isBrindle = patterns.brindle.present === true && !isWhite;

    const projection = buildCanonicalNamingProjection(interpretation, bayDistributionClass);
    const familyOrDilutedName = dilutedColorName(projection, isRoan);

    const pearlExpressed = isExpressedOrUnphasedCompound(dilutions.pearl.expression);
    const snowdropOrSunshineExpressed =
      isExpressedOrUnphasedCompound(limitedCalls.snowdrop.expression) ||
      isExpressedOrUnphasedCompound(limitedCalls.sunshine.expression);

    const modifiers = evaluateQuantitativeModifiers({
      tendencies: tendencyRead.state === 'current' ? tendencyRead.record.values : null,
      baseFamily: interpretation.basePigment.family,
      creamCopies: dilutions.cream.copies,
      pearlExpressed,
      champagnePresent: dilutions.champagne.copies > 0,
      trueDunPresent: dilutions.trueDun.copies > 0,
      snowdropOrSunshineExpressed,
      isWhite,
      isGrey,
      isBrindle,
      isAppaloosa,
    });

    let bayAppearanceProfile = isBayFamily
      ? buildBayAppearanceProfile({
          bayBlackDistribution: bayDist.score,
          bodyToneScore: vectorAxes.pheomelaninDepth,
          saturation: vectorAxes.saturation,
          eumelaninDepth: vectorAxes.eumelaninDepth,
          sootyActive: modifiers.isSooty,
          pangareActive: modifiers.hasPangare,
          sunFaded,
        })
      : null;

    let underlyingColorName = familyOrDilutedName;
    let resolvedShadeKey =
      isBayFamily &&
      bayDistributionClass === 'restrictedPoints' &&
      familyOrDilutedName === 'Wild Bay'
        ? 'wild'
        : 'standard';
    if (Object.hasOwn(familyShadeNames, familyOrDilutedName)) {
      if (typeof safeOptions.explicitShade === 'string' && safeOptions.explicitShade.length > 0) {
        const mapped = resolveExplicitFamilyShade(
          familyOrDilutedName,
          safeOptions.explicitShade,
          bayDistributionClass,
          hash,
        );
        underlyingColorName = mapped.colorName;
        resolvedShadeKey = mapped.shadeKey;
      } else {
        const inherited = resolveContinuousFamilyShade(familyOrDilutedName, {
          ...vectorAxes,
          sunFaded,
          bayProfile: bayAppearanceProfile,
        });
        const kept = nearestBreedFamilyShade(familyOrDilutedName, inherited, shadeBias);
        underlyingColorName = kept.colorName;
        resolvedShadeKey = kept.shadeKey;
        if (familyOrDilutedName === 'Bay' || familyOrDilutedName === 'Seal Brown') {
          bayAppearanceProfile = { ...bayAppearanceProfile, compositeName: kept.colorName };
        }
      }
    }

    let baseColorName = underlyingColorName;
    let shade = 'standard';
    if ((isGrey || isAppaloosa) && !isWhite && !isBrindle) {
      const overlay = resolveOverlayNameAndShade({ isGrey, leopard }, source.colorGenotype, {
        shadeBias,
        shadeRng,
        familyWhite,
        hash,
      });
      baseColorName = overlay.colorName;
      shade = overlay.shade;
    } else if (isWhite || isBrindle || !Object.hasOwn(familyShadeNames, familyOrDilutedName)) {
      if (isWhite) {
        baseColorName = dominantWhiteName;
      } else if (isBrindle) {
        baseColorName = 'Brindle';
        if ((isGrey || isAppaloosa) && shadeRng) {
          shadeRng(); // the live engine rolls the grey or leopard name before brindle hides it
        }
      }
      shade = selectShade(baseColorName, shadeBias, hash, shadeRng);
    }

    const includeModifiers = safeOptions.includeModifiersInDisplayName !== false;
    const displayColorName =
      includeModifiers &&
      modifiers.labels.length > 0 &&
      !isWhite &&
      !isGrey &&
      !isBrindle &&
      !isAppaloosa
        ? `${modifiers.labels.join(' ')} ${baseColorName}`
        : baseColorName;

    const phaseDependentCompounds = [];
    if (dilutions.pearl.expression === 'phaseDependent') {
      phaseDependentCompounds.push('pearlWithCream');
    }
    if (
      limitedCalls.snowdrop.expression === 'phaseDependent' ||
      limitedCalls.sunshine.expression === 'phaseDependent'
    ) {
      phaseDependentCompounds.push('snowdropWithSunshine');
    }

    const unresolvedChannels = [...interpretation.unresolvedChannels];
    const unclassifiedVariantIds = [...interpretation.unclassifiedVariantIds];
    const hasUnresolvedChannels =
      unresolvedChannels.length > 0 || unclassifiedVariantIds.length > 0;

    return {
      status: 'resolved',
      phenotype: {
        namingVersion: molecularPhenotypeNamingVersion,
        sourceFingerprint: record.sourceFingerprint,
        breed: typeof safeOptions.breed === 'string' ? safeOptions.breed : null,
        baseColorName,
        displayColorName,
        underlyingColorName,
        shade,
        continuousShadeKey: resolvedShadeKey,
        basePigmentFamily: interpretation.basePigment.family,
        bayDistributionSource: bayDist.source,
        bayAppearanceProfile,
        tendencyStatus: tendencyRead.state,
        namingConfidence: hasUnresolvedChannels ? 'partial' : 'complete',
        hasUnresolvedChannels,
        unresolvedChannels,
        unclassifiedVariantIds,
        phaseDependentCompounds,
        modifiers,
        patterns: {
          isWhite,
          isGrey,
          isRoan,
          isAppaloosa,
          isBrindle,
          hasTobiano: patterns.tobiano.present === true,
          hasFrameOvero: patterns.frameOvero.present === true,
          hasSabino: patterns.sabino1.present === true,
          hasSplash: patterns.splash.present === true,
          hasWhiteEnhancer: (patterns.dominantWhite.variants ?? []).some(
            variant => variant.variantId === 'KIT_W20' && variant.copies > 0,
          ),
          hasEdenWhite: patterns.edenWhite.present === true,
          hasPatternOne: leopard.hasPattern1,
          leopardCopies: leopard.lpCopies,
        },
        continuousAxes: vectorAxes,
        pigmentVector,
        pigmentAxesSource: pigmentScores ? 'storedPigment' : 'neutralFallback',
        pigmentObservations: pigmentObservations(pigmentScores, {
          baseFamily: interpretation.basePigment.family,
          isWhite,
          isGrey,
        }),
      },
      record,
    };
  } catch (error) {
    return {
      status: 'rejected',
      reason: 'namingFailed',
      problems: [{ code: 'namingFailed', message: String(error?.message ?? error) }],
    };
  }
}

/**
 * Q624 audit counterfactual. Return the same founder's name with only its
 * restricted points restored to ordinary bay, or null if this cannot be verified.
 */
export function resolveOrdinaryBayFounderName(storedGenome, source, storedTendencies, options) {
  const { state, record } = readAppearanceTendencyRecord(storedTendencies);
  if (
    state !== 'current' ||
    record.provenance.kind !== 'breedSeed' ||
    !canDrawWildBay(source?.colorGenotype) ||
    classifyBayBlackDistribution(record.values.bayBlackDistribution) !== 'restrictedPoints'
  ) {
    return null;
  }
  const ordinary = resolveMolecularPhenotypeName(
    storedGenome,
    source,
    {
      ...record,
      values: { ...record.values, bayBlackDistribution: legacyAgoutiAnchors.A },
    },
    options,
  );
  if (
    ordinary.status !== 'resolved' ||
    ordinary.phenotype.hasUnresolvedChannels ||
    ordinary.phenotype.bayDistributionSource !== storedDistributionSource ||
    ordinary.phenotype.bayAppearanceProfile?.blackDistribution !== 'standardPoints'
  ) {
    return null;
  }
  return ordinary.phenotype.baseColorName;
}
