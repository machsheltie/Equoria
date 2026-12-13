/**
 * appearancePhenotypeNamingAudit.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): dark equivalence audit harness comparing
 * `resolveMolecularPhenotypeName` against the live `calculatePhenotype` engine.
 * Every `expectedMolecularGap` is verified counterfactually so unrelated naming
 * regressions can never be masked.
 *
 * Strictly dark until explicit Slice 8 cutover (q404 / q411 / q440).
 * Pure: no database access, never throws.
 */

import {
  appaloosaMinimalNames,
  appaloosaPatternNames,
  calculatePhenotype,
  greyColorNames,
} from './phenotypeCalculationService.mjs';
import { resolveMolecularPhenotypeName } from './appearancePhenotypeNaming.mjs';
import { legacyAgoutiAnchorAllele, legacyAgoutiAnchors } from './appearanceTendencyModel.mjs';
import { familyShadeNames } from './coatColorNaming.mjs';

const greySet = new Set(greyColorNames);
const appaloosaFullSet = new Set(appaloosaPatternNames);
const appaloosaMinimalSet = new Set(appaloosaMinimalNames);
const darkChestnutSet = new Set(['Dark Chestnut', 'Liver Chestnut']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSameSubtypePool(live, molecularPhenotype, family, explicitShade) {
  const liveName = live.colorName;
  const molName = molecularPhenotype.baseColorName;
  if (
    live.isGrey &&
    molecularPhenotype.patterns.isGrey &&
    !live.isBrindle &&
    !molecularPhenotype.patterns.isBrindle
  ) {
    return greySet.has(liveName) && greySet.has(molName);
  }
  if (
    live.isAppaloosa &&
    molecularPhenotype.patterns.isAppaloosa &&
    !live.isGrey &&
    !molecularPhenotype.patterns.isGrey &&
    !live.isBrindle &&
    !molecularPhenotype.patterns.isBrindle
  ) {
    const pool = molecularPhenotype.patterns.hasPatternOne ? appaloosaFullSet : appaloosaMinimalSet;
    return pool.has(liveName) && pool.has(molName);
  }
  if (family === 'Chestnut' && explicitShade === 'dark') {
    return darkChestnutSet.has(liveName) && darkChestnutSet.has(molName);
  }
  return false;
}

function matchesLiveWithGenotypePatch(
  colorGenotype,
  patch,
  shadeBias,
  molecularPhenotype,
  family,
  explicitShade,
) {
  const adjustedLive = calculatePhenotype({ ...colorGenotype, ...patch }, shadeBias);
  return (
    adjustedLive.colorName === molecularPhenotype.baseColorName ||
    isSameSubtypePool(adjustedLive, molecularPhenotype, family, explicitShade)
  );
}

/**
 * Compare dark molecular phenotype naming against live `calculatePhenotype`.
 * Every `expectedMolecularGap` is strictly verified by counterfactual re-evaluation
 * against the other engine's name so unrelated naming bugs can never be masked.
 */
export function auditMolecularPhenotypeNaming(input = {}) {
  const safe = isPlainObject(input) ? input : {};
  const {
    storedGenome,
    colorGenotype,
    sex = 'Mare',
    storedTendencies = null,
    family = null,
    explicitShade = null,
  } = safe;
  const shadeBias = family && explicitShade ? { [family]: { [explicitShade]: 1 } } : null;
  const live = calculatePhenotype(colorGenotype, shadeBias);
  const shade = explicitShade ?? 'standard';
  const resolveWithTendencies = tendencies =>
    resolveMolecularPhenotypeName(storedGenome, { colorGenotype, sex }, tendencies, {
      explicitShade: shade,
      includeModifiersInDisplayName: false,
    });
  const molecular = resolveWithTendencies(storedTendencies);
  if (molecular.status !== 'resolved') {
    return {
      outcome: 'unexpectedMismatch',
      reason: molecular.reason,
      liveName: live.colorName,
      molecularName: null,
    };
  }
  const { phenotype, record } = molecular;
  if (phenotype.hasUnresolvedChannels) {
    return {
      outcome: 'notComparable',
      reason: 'unresolvedChannels',
      unresolvedChannels: phenotype.unresolvedChannels,
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  if (
    phenotype.baseColorName === live.colorName ||
    isSameSubtypePool(live, phenotype, family, explicitShade)
  ) {
    return {
      outcome: 'match',
      reason: null,
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  // Verified counterfactual gap 1: heterozygous M/N mushroom is recessive (Mu/Mu) in molecular.
  const mPair = colorGenotype?.MFSD12_Mushroom;
  if (
    (mPair === 'M/N' || mPair === 'N/M') &&
    matchesLiveWithGenotypePatch(
      colorGenotype,
      { MFSD12_Mushroom: 'N/N' },
      shadeBias,
      phenotype,
      family,
      explicitShade,
    )
  ) {
    return {
      outcome: 'expectedMolecularGap',
      reason: 'mushroomHeterozygousRecessive',
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  // Verified counterfactual gap 2: EDXW is white-pattern-only on chestnut (q420).
  if (
    colorGenotype?.E_Extension === 'e/e' &&
    phenotype.patterns.hasEdenWhite &&
    matchesLiveWithGenotypePatch(
      colorGenotype,
      { EDXW: 'n/n' },
      shadeBias,
      phenotype,
      family,
      explicitShade,
    )
  ) {
    return {
      outcome: 'expectedMolecularGap',
      reason: 'edxwWhitePatternOnly',
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  // Verified counterfactual gap 3: legacy Prl_Pearl cr/prl encodes a cream the live engine ignores.
  const pearlCreamsAdded = record.genome.legacyObservations
    .filter(
      obs =>
        obs.legacyLocus === 'Prl_Pearl' &&
        obs.token === 'cr' &&
        obs.reason === 'pearlSlotCreamAdded',
    )
    .reduce((sum, obs) => sum + obs.count, 0);
  if (pearlCreamsAdded > 0) {
    const existingCr =
      typeof colorGenotype?.Cr_Cream === 'string'
        ? colorGenotype.Cr_Cream.split('/').filter(t => t === 'Cr').length
        : 0;
    const totalCr = Math.min(2, existingCr + pearlCreamsAdded);
    const patchedCr = totalCr === 2 ? 'Cr/Cr' : 'Cr/n';
    if (
      matchesLiveWithGenotypePatch(
        colorGenotype,
        { Cr_Cream: patchedCr },
        shadeBias,
        phenotype,
        family,
        explicitShade,
      )
    ) {
      return {
        outcome: 'expectedMolecularGap',
        reason: 'pearlSlotCreamUnreadByLiveEngine',
        liveName: live.colorName,
        molecularName: phenotype.baseColorName,
      };
    }
  }
  // Verified counterfactual gap 4: Wild Bay requires restrictedPoints (q325/q326), not Bay + shade='wild'.
  if (
    family === 'Bay' &&
    explicitShade === 'wild' &&
    live.colorName === 'Wild Bay' &&
    phenotype.bayAppearanceProfile?.blackDistribution !== 'restrictedPoints' &&
    calculatePhenotype(colorGenotype, { Bay: { standard: 1 } }).colorName ===
      phenotype.baseColorName
  ) {
    return {
      outcome: 'expectedMolecularGap',
      reason: 'wildBayRequiresRestrictedPoints',
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  // Q624: an ordinary A founder can draw restricted points. The live wild
  // shade must reproduce the molecular name, and changing only the points
  // back to ordinary must recover the exact live shade.
  if (
    phenotype.baseColorName === 'Wild Bay' &&
    phenotype.bayAppearanceProfile?.blackDistribution === 'restrictedPoints' &&
    phenotype.tendencyStatus === 'current' &&
    storedTendencies.provenance.kind === 'breedSeed' &&
    legacyAgoutiAnchorAllele(colorGenotype) === 'A' &&
    // drawFounderBlackDistribution requires explicit Extension, even when live naming defaults to E/e.
    ['E/E', 'E/e', 'e/E'].includes(colorGenotype.E_Extension) &&
    (family === null || family === 'Bay') &&
    typeof shade === 'string' &&
    Object.hasOwn(familyShadeNames.Bay, shade) &&
    calculatePhenotype(colorGenotype, { Bay: { wild: 1 } }).colorName === phenotype.baseColorName
  ) {
    const ordinary = resolveWithTendencies({
      ...storedTendencies,
      values: { ...storedTendencies.values, bayBlackDistribution: legacyAgoutiAnchors.A },
    });
    if (
      ordinary.status === 'resolved' &&
      !ordinary.phenotype.hasUnresolvedChannels &&
      ordinary.phenotype.bayDistributionSource === 'appearanceTendencies' &&
      ordinary.phenotype.bayAppearanceProfile?.blackDistribution === 'standardPoints' &&
      ordinary.phenotype.baseColorName === live.colorName
    ) {
      return {
        outcome: 'expectedMolecularGap',
        reason: 'restrictedPointsOnBayFounder',
        liveName: live.colorName,
        molecularName: phenotype.baseColorName,
      };
    }
  }
  // Verified counterfactual gap 5: Sealskin requires nearBodyWide (851..1000).
  if (
    family === 'Seal Brown' &&
    explicitShade === 'sealskin' &&
    live.colorName === 'Sealskin' &&
    phenotype.bayAppearanceProfile?.blackDistribution !== 'nearBodyWide' &&
    calculatePhenotype(colorGenotype, { 'Seal Brown': { standard: 1 } }).colorName ===
      phenotype.baseColorName
  ) {
    return {
      outcome: 'expectedMolecularGap',
      reason: 'sealskinRequiresNearBodyWide',
      liveName: live.colorName,
      molecularName: phenotype.baseColorName,
    };
  }
  return {
    outcome: 'unexpectedMismatch',
    reason: 'nameDiverged',
    liveName: live.colorName,
    molecularName: phenotype.baseColorName,
  };
}
