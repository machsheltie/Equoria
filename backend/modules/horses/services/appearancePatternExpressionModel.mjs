/**
 * appearancePatternExpressionModel.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.1-8.4): the arithmetic of the
 * family-specific white-pattern expression vectors. Dark until the cutover
 * (q404, q440); appearance only (q410).
 *
 *   - Inherited state: every horse carries breeding values on every axis of
 *     every family (background axes), carrier or not. A foal's breeding
 *     values are its parents' average plus Mendelian sampling; only the
 *     parents' breeding values are read, so a parent's masks, residuals and
 *     developmental seed never enter a gamete (spec §8.4).
 *   - Molecular input: each carried variant (or phased cis haplotype) is a
 *     unit with a variant-specific prior. KIT phase is honoured: a known cis
 *     haplotype on one phased copy uses its joint prior; unresolved phase
 *     never asserts cis; W20 scales its partner instead of adding white
 *     points, and its face and leg white is left to the ordinary marks when
 *     those are drawn (Equoria-vt530); several units in one family take the strongest shift plus a
 *     share of the next, never a plain sum (spec §8.3, §8.7).
 *   - Realization: breeding value + variant mean + a developmental residual
 *     drawn from the permanent developmental seed. The residual draws never
 *     depend on genotype, so a horse's development stays fixed for its seed.
 *
 * Pure: no database access.
 */

import {
  boxMullerNormal,
  isDevelopmentSeed,
  seededDevelopmentRandom,
} from './appearanceMarkingGeometry.mjs';
import { mendelianSamplingScale } from './appearancePigmentModel.mjs';
import { knownCisHaplotypes } from './appearanceVariantRegistry.mjs';
import {
  patternAxisIds,
  patternExpressionFamilies,
  patternFamilyDefinitions,
} from './appearancePatternExpressionPriors.mjs';
import {
  patternHaplotypePriors,
  patternInteractionRules,
  patternVariantPriors,
} from './appearancePatternVariantPriors.mjs';
import { round4 } from './appearanceRounding.mjs';

export const patternExpressionModelVersion = 2;

const kitChromosome = 'ECA3';
const finiteOr = (value, fallback) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

// --- inherited state -------------------------------------------------------

/**
 * One family's correlated deviation: a shared family factor plus an own part
 * per axis (within-family correlation rho), scaled per axis. Always draws the
 * same number of values, whatever the scales.
 */
function familyDeviation(family, scaleOf, rng) {
  const definition = patternFamilyDefinitions[family];
  const rho = definition.withinFamilyCorrelation;
  const shared = boxMullerNormal(rng);
  const deviation = {};
  for (const axis of definition.axes) {
    const z = Math.sqrt(rho) * shared + Math.sqrt(1 - rho) * boxMullerNormal(rng);
    deviation[axis.axisId] = z * scaleOf(axis);
  }
  return deviation;
}

/**
 * A foundation horse's expression breeding values around its breed means
 * (spec §8.1 breedMean; zero when the breed has none).
 *
 * @param {() => number} rng
 * @param {{ breedMeans?: Object<string, Object<string, number>> }} [options]
 */
export function foundationPatternExpressionGenome(rng, { breedMeans } = {}) {
  const byFamily = {};
  for (const family of patternExpressionFamilies) {
    const deviation = familyDeviation(family, a => Math.sqrt(a.gameplayAdditiveVariance), rng);
    byFamily[family] = Object.fromEntries(
      patternAxisIds(family).map(axisId => [
        axisId,
        round4(finiteOr(breedMeans?.[family]?.[axisId], 0) + deviation[axisId]),
      ]),
    );
  }
  return { modelVersion: patternExpressionModelVersion, byFamily };
}

/**
 * A foal's expression breeding values: the parents' average plus Mendelian
 * sampling. Reads nothing from a parent but its breeding values.
 *
 * @param {{ byFamily: object }} sire
 * @param {{ byFamily: object }} dam
 * @param {() => number} rng
 * @param {{ sireInbreeding?: number, damInbreeding?: number }} [relatedness]
 */
export function inheritedPatternExpressionGenome(sire, dam, rng, relatedness = {}) {
  const sireValues = sire.byFamily ?? {};
  const damValues = dam.byFamily ?? {};
  const sampling = mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding);
  const byFamily = {};
  for (const family of patternExpressionFamilies) {
    const deviation = familyDeviation(
      family,
      a => sampling * Math.sqrt(a.gameplayAdditiveVariance),
      rng,
    );
    byFamily[family] = Object.fromEntries(
      patternAxisIds(family).map(axisId => {
        const parentAverage =
          (finiteOr(sireValues[family]?.[axisId], 0) + finiteOr(damValues[family]?.[axisId], 0)) /
          2;
        return [axisId, round4(parentAverage + deviation[axisId])];
      }),
    );
  }
  return { modelVersion: patternExpressionModelVersion, byFamily };
}

// --- molecular input -------------------------------------------------------

/**
 * The molecular facts the expression model reads from a validated genome:
 * dosage per variant, and the KIT copies with their phase state.
 *
 * @param {object} genome - a validated appearance genome
 */
export function patternMolecularInput(genome) {
  const dosages = {};
  const add = (variantId, n) => {
    dosages[variantId] = (dosages[variantId] ?? 0) + n;
  };
  for (const chromosome of Object.values(genome.chromosomes)) {
    for (const copy of chromosome.copies) {
      copy.phasedVariants.forEach(call => add(call.variantId, 1));
    }
    chromosome.unphasedCalls.forEach(call => add(call.variantId, call.dosage));
  }
  genome.unplacedCalls.forEach(call => add(call.variantId, call.dosage));

  const kit = genome.chromosomes[kitChromosome];
  const kitPhase = !kit
    ? 'none'
    : kit.phaseResolution === 'RESOLVED' && kit.unphasedCalls.length === 0
      ? 'resolved'
      : 'unresolved';
  return {
    dosages,
    kitPhase,
    kitCopies: kit ? kit.copies.map(copy => copy.phasedVariants.map(c => c.variantId).sort()) : [],
  };
}

// --- variant means ---------------------------------------------------------

const priorOf = unit =>
  unit.kind === 'haplotype'
    ? patternHaplotypePriors[unit.unitId]
    : patternVariantPriors[unit.unitId];

/** A unit's mean shift with its copy number (spec §19: unknown homozygotes stay unknown). */
function unitMeanShift(unit, axes, interactions) {
  const p = priorOf(unit);
  const shift = Object.fromEntries(axes.map(a => [a, p.meanShift[a] ?? 0]));
  if (unit.copies >= 2) {
    const second = p.secondCopy;
    for (const a of axes) {
      shift[a] +=
        second.kind === 'added' ? (second.meanShift[a] ?? 0) : 0.5 * (p.meanShift[a] ?? 0);
    }
    interactions.push({ ruleId: 'secondCopy', unitId: unit.unitId, kind: second.kind });
  }
  return shift;
}

/** The strongest shift per axis plus a share of the next (never a plain sum). */
function combineUnits(shifts, axes) {
  const share = patternInteractionRules.secondUnitShare.share;
  return Object.fromEntries(
    axes.map(a => {
      const values = shifts.map(s => s[a]).sort((x, y) => y - x);
      return [a, values.length === 0 ? 0 : values[0] + share * Math.max(0, values[1] ?? 0)];
    }),
  );
}

const isKitWhite = id => patternVariantPriors[id]?.family === 'kitWhite';

const dependsOnCompound = id => patternVariantPriors[id]?.profileId === 'compoundDependent';

/**
 * Claim the known cis haplotypes on one phased KIT copy. Returns the claimed
 * haplotype ids and the variants left standalone.
 *
 * Candidates are ranked, never taken in table order: a haplotype holding a
 * compound-dependent variant (W37: its standalone profile, still used when
 * phase is unresolved, is marked compoundDependent because its documented
 * expression requires the W35+W37 compound) claims first, then the larger
 * haplotype, then the id. So a copy
 * carrying W32+W35+W37 resolves as W35+W37 plus a standalone W32 whatever
 * order the registry lists its haplotypes in.
 */
export function matchKitCisHaplotypes(variantIds, table = knownCisHaplotypes) {
  const candidates = Object.entries(table)
    .filter(
      ([haplotypeId, hap]) =>
        hap.chromosome === kitChromosome &&
        Object.hasOwn(patternHaplotypePriors, haplotypeId) &&
        hap.variantIds.every(id => variantIds.includes(id)),
    )
    .sort(
      ([idA, a], [idB, b]) =>
        b.variantIds.filter(dependsOnCompound).length -
          a.variantIds.filter(dependsOnCompound).length ||
        b.variantIds.length - a.variantIds.length ||
        idA.localeCompare(idB, 'en'),
    );
  const haplotypeIds = [];
  let remaining = [...variantIds];
  for (const [haplotypeId, hap] of candidates) {
    if (hap.variantIds.every(id => remaining.includes(id))) {
      haplotypeIds.push(haplotypeId);
      remaining = remaining.filter(id => !hap.variantIds.includes(id));
    }
  }
  return { haplotypeIds, remaining };
}

/** KIT-white units: phased copies keep cis haplotypes; unresolved phase never asserts one. */
function kitWhiteUnits(molecular, interactions) {
  const counted = new Map();
  const count = (unitId, kind) => {
    const key = `${kind}:${unitId}`;
    const unit = counted.get(key) ?? { unitId, kind, copies: 0 };
    unit.copies += 1;
    counted.set(key, unit);
  };
  if (molecular.kitPhase === 'resolved') {
    for (const copy of molecular.kitCopies) {
      const { haplotypeIds, remaining } = matchKitCisHaplotypes(copy.filter(isKitWhite));
      for (const haplotypeId of haplotypeIds) {
        count(haplotypeId, 'haplotype');
        interactions.push({ ruleId: 'kitCisHaplotype', haplotypeId });
      }
      remaining.forEach(id => count(id, 'variant'));
    }
  } else {
    for (const [id, dosage] of Object.entries(molecular.dosages)) {
      if (isKitWhite(id) && dosage > 0) {
        counted.set(`variant:${id}`, { unitId: id, kind: 'variant', copies: Math.min(2, dosage) });
      }
    }
  }
  const units = [...counted.values()].sort((a, b) => a.unitId.localeCompare(b.unitId, 'en'));
  if (molecular.kitPhase === 'unresolved' && units.length >= 2) {
    interactions.push({ ruleId: 'kitPhaseUnresolved' });
  }
  return units;
}

/** The widest spread any of the units gives its family. */
const largestSdScale = units => Math.max(1, ...units.map(u => priorOf(u).sdScale));

const scalePositive = (shift, factor) =>
  Object.fromEntries(Object.entries(shift).map(([a, v]) => [a, v > 0 ? v * factor : v]));

/** The face and leg axes of the KIT and Eden White families. */
const faceAndLegAxes = ['facialWhite', 'legWhite'];

/** How far W20 pushes its partners toward near-white (patternInteractionRules.w20Enhancer). */
function w20NearWhiteShift({ dosages, kitPhase, kitCopies }) {
  const { anyArrangement, oppositeChromosome } = patternInteractionRules.w20Enhancer.nearWhiteShift;
  const isOpposite = id =>
    kitPhase === 'resolved' &&
    kitCopies.some(
      (copy, i) =>
        copy.includes(id) && kitCopies.some((other, j) => j !== i && other.includes('KIT_W20')),
    );
  return Math.max(
    0,
    ...Object.keys(anyArrangement)
      .filter(id => (dosages[id] ?? 0) > 0)
      .map(id => anyArrangement[id]),
    ...Object.keys(oppositeChromosome)
      .filter(isOpposite)
      .map(id => oppositeChromosome[id]),
  );
}

function kitWhiteMeans(molecular, ordinaryWhiteDrawn) {
  const interactions = [];
  const units = kitWhiteUnits(molecular, interactions);
  if (units.length === 0) {
    return null;
  }
  const axes = patternAxisIds('kitWhite');
  const partners = units.filter(u => u.unitId !== 'KIT_W20');
  const enhancer = units.find(u => u.unitId === 'KIT_W20');
  let meanShift;
  let axisSdScale = {};
  if (enhancer && partners.length > 0) {
    const rule = patternInteractionRules.w20Enhancer;
    const partnerShift = combineUnits(
      partners.map(u => unitMeanShift(u, axes, interactions)),
      axes,
    );
    meanShift = scalePositive(partnerShift, rule.meanFactor);
    meanShift.nearWhiteLiability += w20NearWhiteShift(molecular);
    if (ordinaryWhiteDrawn) {
      const partnerSdScale = largestSdScale(partners);
      faceAndLegAxes.forEach(a => {
        meanShift[a] = partnerShift[a];
      });
      axisSdScale = Object.fromEntries(faceAndLegAxes.map(a => [a, partnerSdScale]));
    }
    enhancer.appliedAs = 'enhancer';
    interactions.push({
      ruleId: 'w20Enhancer',
      phase: molecular.kitPhase === 'resolved' ? 'phased' : 'unresolved',
      partnerUnits: partners.map(u => u.unitId),
    });
  } else {
    meanShift = combineUnits(
      units.map(u => unitMeanShift(u, axes, interactions)),
      axes,
    );
    // The W20 of a joined W20+W22 chromosome pushes SB1 too (Equoria-vt530). Its factor and
    // spread are already in the joined value, so only the push is added.
    const joined = units.some(u => u.unitId === 'KIT_W20_W22');
    if (joined && (molecular.dosages.KIT_SB1 ?? 0) > 0) {
      const { anyArrangement } = patternInteractionRules.w20Enhancer.nearWhiteShift;
      meanShift.nearWhiteLiability += anyArrangement.KIT_SB1;
      interactions.push({ ruleId: 'w20JoinedNearWhite', partnerUnits: ['KIT_SB1'] });
    }
  }
  return { units, interactions, meanShift, axisSdScale };
}

function plainFamilyMeans(family, molecular) {
  const interactions = [];
  const units = Object.entries(molecular.dosages)
    .filter(([id, dosage]) => dosage > 0 && patternVariantPriors[id]?.family === family)
    .map(([id, dosage]) => ({ unitId: id, kind: 'variant', copies: Math.min(2, dosage) }))
    .sort((a, b) => a.unitId.localeCompare(b.unitId, 'en'));
  const patterns = units.filter(u => priorOf(u).role !== 'modifier');
  if (patterns.length === 0) {
    // PATN1 without LP is cryptic: no leopard expression.
    return null;
  }
  const axes = patternAxisIds(family);
  const meanShift = combineUnits(
    patterns.map(u => unitMeanShift(u, axes, interactions)),
    axes,
  );
  for (const modifier of units.filter(u => priorOf(u).role === 'modifier')) {
    const shift = unitMeanShift(modifier, axes, interactions);
    axes.forEach(a => {
      meanShift[a] += shift[a];
    });
    interactions.push({ ruleId: 'modifier', unitId: modifier.unitId });
  }
  return { units, interactions, meanShift };
}

/**
 * The variant-specific mean shift of every carried family, with its units and
 * the interaction rules applied. Families the horse does not carry are absent.
 *
 * W20's face and leg white has one owner (Equoria-vt530): with `ordinaryWhiteDrawn` the horse's
 * ordinary marks, which count each W20 copy, are drawn too, so W20 changes no face or leg value
 * here, neither its partner's nor Eden White's. A W20-only pattern keeps its own values;
 * developPatternMasks draws no head or leg from them unless the pattern is near-white.
 *
 * @param {{ dosages: object, kitPhase: string, kitCopies: string[][] }} molecular
 * @param {{ ordinaryWhiteDrawn?: boolean }} [options]
 */
export function patternVariantMeans(molecular, { ordinaryWhiteDrawn = false } = {}) {
  const byFamily = {};
  for (const family of patternExpressionFamilies) {
    const means =
      family === 'kitWhite'
        ? kitWhiteMeans(molecular, ordinaryWhiteDrawn)
        : plainFamilyMeans(family, molecular);
    if (means) {
      byFamily[family] = means;
    }
  }
  const w20 = (molecular.dosages.KIT_W20 ?? 0) > 0;
  if (w20 && byFamily.edenWhite) {
    const rule = patternInteractionRules.w20EdenEnhancer;
    const own = byFamily.edenWhite.meanShift;
    byFamily.edenWhite.meanShift = {
      ...scalePositive(own, rule.meanFactor),
      ...(ordinaryWhiteDrawn && Object.fromEntries(faceAndLegAxes.map(a => [a, own[a]]))),
    };
    byFamily.edenWhite.interactions.push({ ruleId: 'w20EdenEnhancer' });
  }
  const splash = byFamily.splash;
  const compound = patternInteractionRules.splashSw1Compound;
  const partner = compound.partners.find(id => (molecular.dosages[id] ?? 0) > 0);
  if (splash && (molecular.dosages.MITF_SW1 ?? 0) > 0 && partner) {
    for (const [a, v] of Object.entries(compound.meanShift)) {
      splash.meanShift[a] += v;
    }
    splash.interactions.push({ ruleId: 'splashSw1Compound', partner });
  }
  for (const means of Object.values(byFamily)) {
    means.sdScale = largestSdScale(means.units);
    means.meanShift = Object.fromEntries(
      Object.entries(means.meanShift).map(([a, v]) => [a, round4(v)]),
    );
  }
  return { byFamily };
}

// --- realization -----------------------------------------------------------

/**
 * Realize every family's expression vector for one horse. A family the horse
 * does not carry is `{ present: false }`; its breeding values still pass on.
 * `ordinaryWhiteDrawn`: see patternVariantMeans.
 *
 * @param {{ molecular: object, expressionGenome?: { byFamily: object } | null, seed: string,
 *   ordinaryWhiteDrawn?: boolean }} input
 */
export function realizePatternExpression({
  molecular,
  expressionGenome = null,
  seed,
  ordinaryWhiteDrawn = false,
}) {
  if (!isDevelopmentSeed(seed)) {
    throw new Error('developmentSeedInvalid');
  }
  const means = patternVariantMeans(molecular, { ordinaryWhiteDrawn });
  const breedingValueSource = expressionGenome?.byFamily ? 'inherited' : 'populationMean';
  const byFamily = {};
  for (const family of patternExpressionFamilies) {
    const rng = seededDevelopmentRandom(seed, `patternExpressionResidual:${family}`);
    const residual = familyDeviation(family, a => a.gameplayResidualSd, rng);
    const familyMeans = means.byFamily[family];
    if (!familyMeans) {
      byFamily[family] = { present: false };
      continue;
    }
    const values = expressionGenome?.byFamily?.[family] ?? {};
    const axes = Object.fromEntries(
      patternAxisIds(family).map(axisId => [
        axisId,
        round4(
          finiteOr(values[axisId], 0) +
            familyMeans.meanShift[axisId] +
            residual[axisId] * (familyMeans.axisSdScale?.[axisId] ?? familyMeans.sdScale),
        ),
      ]),
    );
    byFamily[family] = {
      present: true,
      axes,
      units: familyMeans.units,
      interactions: familyMeans.interactions,
      breedingValueSource,
    };
  }
  return { modelVersion: patternExpressionModelVersion, kitPhase: molecular.kitPhase, byFamily };
}
