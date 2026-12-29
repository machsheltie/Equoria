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

import { leopardGenes, leopardNameFits, leopardPatternNames } from './leopardPattern.mjs';
import { calculatePhenotype, greyColorNames } from './phenotypeCalculationService.mjs';
import {
  resolveMolecularPhenotypeName,
  resolveOrdinaryBayFounderName,
} from './appearancePhenotypeNaming.mjs';
import { familyShadeNames } from './coatColorNaming.mjs';

const greySet = new Set(greyColorNames);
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
    const { leopardCopies } = molecularPhenotype.patterns;
    return [liveName, molName].every(
      name => leopardPatternNames.includes(name) && leopardNameFits(name, leopardCopies),
    );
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
 * The first comparison of one horse's two names. Each is checked against its own reading of the
 * genes before the two are compared, so two engines with the same fault are not a match
 * (Equoria-yew2m).
 *
 * @returns {{ outcome: string, reason: string|null }|null} null when the names differ
 */
export function compareNames({
  colorGenotype,
  live,
  molecular,
  family = null,
  explicitShade = null,
}) {
  if (
    !leopardNameFits(live.colorName, leopardGenes(colorGenotype).lpCopies) ||
    !leopardNameFits(molecular.baseColorName, molecular.patterns.leopardCopies)
  ) {
    return { outcome: 'unexpectedMismatch', reason: 'leopardNameDoesNotFit' };
  }
  if (
    molecular.baseColorName === live.colorName ||
    isSameSubtypePool(live, molecular, family, explicitShade)
  ) {
    return { outcome: 'match', reason: null };
  }
  return null;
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
  const source = { colorGenotype, sex };
  const options = { explicitShade: shade, includeModifiersInDisplayName: false };
  const molecular = resolveMolecularPhenotypeName(storedGenome, source, storedTendencies, options);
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
  const compared = compareNames({
    colorGenotype,
    live,
    molecular: phenotype,
    family,
    explicitShade,
  });
  if (compared) {
    return { ...compared, liveName: live.colorName, molecularName: phenotype.baseColorName };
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
    (family === null || family === 'Bay') &&
    typeof shade === 'string' &&
    Object.hasOwn(familyShadeNames.Bay, shade) &&
    calculatePhenotype(colorGenotype, { Bay: { wild: 1 } }).colorName === phenotype.baseColorName
  ) {
    const ordinaryName = resolveOrdinaryBayFounderName(
      storedGenome,
      source,
      storedTendencies,
      options,
    );
    if (ordinaryName !== null && ordinaryName === live.colorName) {
      return {
        outcome: 'expectedMolecularGap',
        reason: 'restrictedPointsOnBayFounder',
        liveName: live.colorName,
        molecularName: phenotype.baseColorName,
      };
    }
  }
  return {
    outcome: 'unexpectedMismatch',
    reason: 'nameDiverged',
    liveName: live.colorName,
    molecularName: phenotype.baseColorName,
  };
}
