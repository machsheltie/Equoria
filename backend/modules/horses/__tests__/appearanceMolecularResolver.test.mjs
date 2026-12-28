/**
 * Genetics slice 3 (Equoria-8xxnf): the dark molecular resolver. Every
 * registry variant at zero, one and two copies, the compound cream/pearl and
 * cryptic silver rules, the owner's rulings (q408-q411, q415-q417, q420), and
 * rejection of every record that is not current. Pure; no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  appearanceGenomeRecordVersion,
  buildAppearanceGenomeRecord,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { coatColorNames } from '../services/coatColorNames.mjs';
import {
  appearanceRegistryFingerprint,
  channelForVariant,
  molecularResolverVersion,
  patternChannels,
  resolveAppearanceGenome,
} from '../services/appearanceMolecularResolver.mjs';

/** A genome holding unphased calls: [[variantId, dosage], ...]. */
function genomeWith(calls, sexChromosomes = 'XX') {
  const genome = createEmptyAppearanceGenome({ sexChromosomes });
  for (const [variantId, dosage] of calls) {
    if (dosage === 0) {
      continue;
    }
    const call = { variantId, dosage, ...registryCallRepresentation(variantId) };
    const chromosomeId = variantRegistry[variantId].chromosome;
    if (chromosomeId === null) {
      genome.unplacedCalls.push(call);
      continue;
    }
    const hemizygous = chromosomeId === 'ECAX' && sexChromosomes === 'XY';
    genome.chromosomes[chromosomeId] ??= {
      copies: hemizygous
        ? [{ copyId: 'X', phasedVariants: [] }]
        : [
            { copyId: 'A', phasedVariants: [] },
            { copyId: 'B', phasedVariants: [] },
          ],
      unphasedCalls: [],
      phaseResolution: 'UNRESOLVED',
    };
    genome.chromosomes[chromosomeId].unphasedCalls.push(call);
  }
  return genome;
}

/** A current record for a hand-built genome, and the horse values that make it current. */
function current(genome, sex = 'Mare') {
  // The old pair says the same brindle copies as the genome, as every stored horse's does (Equoria-cnrz2).
  const brindleCopies = genome.chromosomes.ECAX?.unphasedCalls[0]?.dosage ?? 0;
  const BR1_Brindle1 = ['n/n', 'br1/n', 'br1/br1'][brindleCopies];
  const colorGenotype = { probe: JSON.stringify(genome), BR1_Brindle1 };
  expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
  const record = {
    recordVersion: appearanceGenomeRecordVersion,
    status: 'converted',
    sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
    sexChromosomes: sexChromosomesFor(sex),
    genome,
    unresolved: [],
    reconciliations: [],
    problems: [],
  };
  return { stored: record, source: { colorGenotype, sex } };
}

function resolveGenome(calls, { sex = 'Mare' } = {}) {
  const { stored, source } = current(genomeWith(calls, sexChromosomesFor(sex)), sex);
  const result = resolveAppearanceGenome(stored, source);
  expect(result.status).toBe('resolved');
  return result.interpretation;
}

function resolveLegacy(colorGenotype, sex = 'Mare') {
  const result = resolveAppearanceGenome(buildAppearanceGenomeRecord(colorGenotype, sex), { colorGenotype, sex });
  expect(result.status).toBe('resolved');
  return result.interpretation;
}

function stringValues(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach(v => stringValues(v, out));
  }
  return out;
}

/** Calls that make one variant's genome valid: a cis-required partner goes with it. */
function callsFor(variantId, copies) {
  const partners = variantRegistry[variantId].requiresCisWith;
  return [variantId, ...partners].map(id => [id, copies]);
}

describe('every registry variant is read into a channel', () => {
  it('no variant is left unclassified', () => {
    const unclassified = Object.keys(variantRegistry).filter(id => channelForVariant(id) === null);
    expect(unclassified).toEqual([]);
  });

  const cases = Object.keys(variantRegistry).flatMap(variantId => {
    const xLinked = variantRegistry[variantId].chromosome === 'ECAX';
    return [
      [variantId, 0, 'Mare'],
      [variantId, 1, 'Mare'],
      [variantId, xLinked ? 1 : 2, xLinked ? 'Stallion' : 'Mare'],
      ...(xLinked ? [[variantId, 2, 'Mare']] : []),
    ];
  });

  it.each(cases)('%s at %i copies (%s)', (variantId, copies, sex) => {
    const interpretation = resolveGenome(callsFor(variantId, copies), { sex });
    const channel = channelForVariant(variantId);
    expect(interpretation.unclassifiedVariantIds).toEqual([]);
    if (patternChannels.includes(channel)) {
      const pattern = interpretation.patterns[channel];
      expect(pattern.present).toBe(copies > 0);
      const listed = pattern.variants.find(v => v.variantId === variantId);
      expect(listed?.copies ?? 0).toBe(copies);
      // Every other pattern stays absent: presence is recorded one pattern at a time.
      for (const other of patternChannels.filter(c => c !== channel)) {
        expect(interpretation.patterns[other].present).toBe(false);
      }
    } else if (channel === 'gray') {
      expect(interpretation.gray.present).toBe(copies > 0);
      expect(interpretation.gray.grayCopies).toBe(copies);
    } else if (channel === 'extension') {
      expect(interpretation.basePigment.extension.redCopies).toBe(copies);
      expect(interpretation.basePigment.family).toBe(copies === 2 ? 'red' : 'bay');
    } else if (channel === 'agouti') {
      expect(interpretation.basePigment.agouti.bodyWideBlackCopies).toBe(copies);
      expect(interpretation.basePigment.family).toBe(copies === 2 ? 'black' : 'bay');
    } else if (channel === 'nonDunPrimitive') {
      expect(interpretation.dilutions.trueDun).toMatchObject({ copies: 0, nonDunPrimitiveCopies: copies });
    } else if (channel === 'snowdrop' || channel === 'sunshine') {
      expect(interpretation.limitedCalls[channel].copies).toBe(copies);
    } else if (channel === 'tigerEye1' || channel === 'tigerEye2') {
      expect(interpretation.iris[channel].copies).toBe(copies);
    } else if (channel === 'curlyKrt25' || channel === 'curlySp6') {
      expect(interpretation.hairStructure[channel].copies).toBe(copies);
    } else {
      expect(interpretation.dilutions[channel].copies).toBe(copies);
    }
  });
});

describe('dilutions', () => {
  it.each([
    [0, 'none'],
    [1, 'expressed'],
    [2, 'expressed'],
  ])('cream at %i copies is %s', (copies, expression) => {
    expect(resolveGenome([['SLC45A2_Cr', copies]]).dilutions.cream).toEqual({ copies, expression });
  });

  it.each([
    [0, 'none'],
    [1, 'carrier'],
    [2, 'expressed'],
  ])('pearl alone at %i copies is %s', (copies, expression) => {
    expect(resolveGenome([['SLC45A2_Prl', copies]]).dilutions.pearl).toMatchObject({ copies, expression });
  });

  it('a legacy cr/prl compound is cream and pearl in trans, so pearl expresses', () => {
    const interpretation = resolveLegacy({ Cr_Cream: 'Cr/n', Prl_Pearl: 'cr/prl' });
    expect(interpretation.dilutions.cream).toEqual({ copies: 1, expression: 'expressed' });
    expect(interpretation.dilutions.pearl).toEqual({ copies: 1, expression: 'expressed', compoundWithCream: 'trans' });
    expect(interpretation.phase.transConstraints).toEqual([['SLC45A2_Cr', 'SLC45A2_Prl']]);
  });

  it('one cream and one pearl with unknown phase depend on phase', () => {
    const interpretation = resolveLegacy({ Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' });
    expect(interpretation.dilutions.pearl).toEqual({
      copies: 1,
      expression: 'phaseDependent',
      compoundWithCream: 'phaseUnknown',
    });
    expect(interpretation.phase.unresolvedChromosomes).toEqual(['ECA21']);
  });

  it('phased cream and pearl: trans expresses, cis carries', () => {
    const phased = together => {
      const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
      const call = id => ({ variantId: id, ...registryCallRepresentation(id), phaseQuality: 'DIRECT' });
      genome.chromosomes.ECA21 = {
        copies: [
          { copyId: 'A', phasedVariants: together ? [call('SLC45A2_Cr'), call('SLC45A2_Prl')] : [call('SLC45A2_Cr')] },
          { copyId: 'B', phasedVariants: together ? [] : [call('SLC45A2_Prl')] },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      };
      const { stored, source } = current(genome);
      return resolveAppearanceGenome(stored, source).interpretation;
    };
    expect(phased(false).dilutions.pearl).toMatchObject({ expression: 'expressed', compoundWithCream: 'trans' });
    expect(phased(true).dilutions.pearl).toMatchObject({ expression: 'carrier', compoundWithCream: 'cis' });
    expect(phased(true).phase.allResolved).toBe(true);
  });

  it('two creams leave pearl no copy without a cream, so it expresses', () => {
    expect(
      resolveGenome([
        ['SLC45A2_Cr', 2],
        ['SLC45A2_Prl', 1],
      ]).dilutions.pearl,
    ).toMatchObject({
      expression: 'expressed',
      compoundWithCream: 'trans',
    });
  });

  it('silver is cryptic on a red base and expressed on bay or black', () => {
    const red = resolveGenome([
      ['MC1R_e', 2],
      ['PMEL_Z', 1],
    ]);
    expect(red.dilutions.silver).toEqual({ copies: 1, expression: 'cryptic' });
    expect(red.crypticStates).toContain('silverOnRedBase');
    expect(resolveGenome([['PMEL_Z', 2]]).dilutions.silver).toEqual({ copies: 2, expression: 'expressed' });
    expect(
      resolveGenome([
        ['PMEL_Z', 1],
        ['ASIP_a', 2],
      ]).dilutions.silver.expression,
    ).toBe('expressed');
  });

  it('silver on an unreadable Extension is unresolved, not guessed', () => {
    const interpretation = resolveLegacy({ E_Extension: 'E/x', Z_Silver: 'Z/n' });
    expect(interpretation.dilutions.silver.expression).toBe('unresolved');
    expect(interpretation.basePigment.family).toBeNull();
    expect(interpretation.unresolvedChannels).toEqual(['extension']);
  });

  it('mushroom is recessive and cannot show on a body-wide black coat', () => {
    expect(resolveGenome([['MFSD12_Mu', 1]]).dilutions.mushroom.expression).toBe('carrier');
    expect(
      resolveGenome([
        ['MFSD12_Mu', 2],
        ['MC1R_e', 2],
      ]).dilutions.mushroom.expression,
    ).toBe('expressed');
    const black = resolveGenome([
      ['MFSD12_Mu', 2],
      ['ASIP_a', 2],
    ]);
    expect(black.dilutions.mushroom.expression).toBe('cryptic');
    expect(black.crypticStates).toContain('mushroomOnBlackBase');
  });

  it('nd1 is non-dun (q395): no true dun, primitive marks recorded', () => {
    const interpretation = resolveLegacy({ D_Dun: 'nd1/nd2' });
    expect(interpretation.dilutions.trueDun).toEqual({ copies: 0, expression: 'none', nonDunPrimitiveCopies: 1 });
    expect(resolveLegacy({ D_Dun: 'D/nd1' }).dilutions.trueDun.expression).toBe('expressed');
  });

  it('snowdrop and sunshine are read like any call, carrying registry evidence (q408)', () => {
    const interpretation = resolveLegacy({ Sdp_Snowdrop: 'sdp/sdp', Sun_Sunshine: 'n/n' });
    expect(interpretation.limitedCalls.snowdrop).toEqual({
      copies: 2,
      expression: 'expressed',
      compoundWithSunshine: 'none',
      evidenceTier: variantRegistry.SLC45A2_Sno.evidence.tier,
      populationScope: 'LINEAGE',
      foundationGeneration: 'lineageBound',
    });
    expect(resolveLegacy({ Sun_Sunshine: 'sun/n' }).limitedCalls.sunshine).toMatchObject({
      copies: 1,
      expression: 'carrier',
      compoundWithSnowdrop: 'none',
      evidenceTier: 'cCandidate',
      foundationGeneration: 'researchOnly',
    });
  });

  // Snowdrop and sunshine are both SLC45A2 (ECA21) alleles, like cream and pearl:
  // one of each in trans is a compound that expresses (q313).
  it('one snowdrop and one sunshine with unknown phase depend on phase', () => {
    const { limitedCalls } = resolveLegacy({ Sdp_Snowdrop: 'sdp/n', Sun_Sunshine: 'sun/n' });
    expect(limitedCalls.snowdrop).toMatchObject({
      copies: 1,
      expression: 'phaseDependent',
      compoundWithSunshine: 'phaseUnknown',
    });
    expect(limitedCalls.sunshine).toMatchObject({
      copies: 1,
      expression: 'phaseDependent',
      compoundWithSnowdrop: 'phaseUnknown',
    });
  });

  it('two of one leave the other no copy alone, so a single snowdrop or sunshine expresses', () => {
    const { limitedCalls } = resolveLegacy({ Sdp_Snowdrop: 'sdp/sdp', Sun_Sunshine: 'sun/n' });
    expect(limitedCalls.snowdrop).toMatchObject({ expression: 'expressed', compoundWithSunshine: 'trans' });
    expect(limitedCalls.sunshine).toMatchObject({ expression: 'expressed', compoundWithSnowdrop: 'trans' });
  });

  it('phased snowdrop and sunshine: trans expresses, cis carries; evidence metadata kept', () => {
    const phased = together => {
      const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
      const call = id => ({ variantId: id, ...registryCallRepresentation(id), phaseQuality: 'DIRECT' });
      genome.chromosomes.ECA21 = {
        copies: [
          {
            copyId: 'A',
            phasedVariants: together ? [call('SLC45A2_Sno'), call('SLC45A2_Sun')] : [call('SLC45A2_Sno')],
          },
          { copyId: 'B', phasedVariants: together ? [] : [call('SLC45A2_Sun')] },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      };
      const { stored, source } = current(genome);
      return resolveAppearanceGenome(stored, source).interpretation.limitedCalls;
    };
    expect(phased(false).snowdrop).toMatchObject({
      expression: 'expressed',
      compoundWithSunshine: 'trans',
      populationScope: 'LINEAGE',
    });
    expect(phased(false).sunshine).toMatchObject({
      expression: 'expressed',
      compoundWithSnowdrop: 'trans',
      foundationGeneration: 'researchOnly',
    });
    expect(phased(true).snowdrop).toMatchObject({ expression: 'carrier', compoundWithSunshine: 'cis' });
    expect(phased(true).sunshine).toMatchObject({ expression: 'carrier', compoundWithSnowdrop: 'cis' });
  });
});

describe('base pigment', () => {
  it('e and eA together are compound red', () => {
    expect(
      resolveGenome([
        ['MC1R_e', 1],
        ['MC1R_eA', 1],
      ]).basePigment,
    ).toMatchObject({
      family: 'red',
      extension: { redCopies: 2, state: 'red' },
    });
  });

  // q417: wild bay and seal brown are ordinary bay DNA plus a black-distribution hint.
  it.each([
    ['A+/a', { low: 1, middle: 0, high: 0 }, 1],
    ['A/a', { low: 0, middle: 1, high: 0 }, 1],
    ['At/a', { low: 0, middle: 0, high: 1 }, 1],
    ['At/At', { low: 0, middle: 0, high: 2 }, 0],
    ['A+/At', { low: 1, middle: 0, high: 1 }, 0],
    ['A/A', { low: 0, middle: 2, high: 0 }, 0],
  ])('legacy agouti %s is bay with hint %p', (pair, hint, blackCopies) => {
    const { basePigment } = resolveLegacy({ E_Extension: 'E/e', A_Agouti: pair });
    expect(basePigment.family).toBe('bay');
    expect(basePigment.agouti).toEqual({
      bodyWideBlackCopies: blackCopies,
      state: 'restrictedToPoints',
      legacyBlackDistributionHint: hint,
    });
  });

  it('a genome not inferred from legacy carries no black-distribution hint', () => {
    expect(resolveGenome([['ASIP_a', 1]]).basePigment.agouti.legacyBlackDistributionHint).toBeNull();
  });

  it('a chestnut masks its agouti state', () => {
    const interpretation = resolveLegacy({ E_Extension: 'e/e', A_Agouti: 'At/a' });
    expect(interpretation.basePigment.family).toBe('red');
    expect(interpretation.crypticStates).toContain('agoutiMaskedByRedBase');
  });

  // q415/q420: Eden White is a white pattern only and never changes base pigment.
  it('Eden White leaves a red base red and is recorded as a pattern', () => {
    const interpretation = resolveLegacy({ E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/EDXW3' });
    expect(interpretation.basePigment.family).toBe('red');
    expect(interpretation.patterns.edenWhite).toEqual({
      present: true,
      variants: [
        expect.objectContaining({ variantId: 'HPS5_EDXW1', copies: 1 }),
        expect.objectContaining({ variantId: 'HPS5_EDXW3', copies: 1 }),
      ],
    });
  });
});

describe('gray and patterns', () => {
  it.each([
    [[['STX17_G2', 1]], 'knownCopyNumber', [{ segmentCopies: 2, copies: 1 }]],
    [[['STX17_G3', 2]], 'knownCopyNumber', [{ segmentCopies: 3, copies: 2 }]],
    [
      [
        ['STX17_G2', 1],
        ['STX17_G3', 1],
      ],
      'knownCopyNumber',
      [
        { segmentCopies: 2, copies: 1 },
        { segmentCopies: 3, copies: 1 },
      ],
    ],
    [[['stx17GrayUnknownCopyNumber', 2]], 'legacyUnknownCopyNumber', []],
    [
      [
        ['STX17_G3', 1],
        ['stx17GrayUnknownCopyNumber', 1],
      ],
      'mixedKnownAndLegacy',
      [{ segmentCopies: 3, copies: 1 }],
    ],
    [[], 'nonGray', []],
  ])('gray %j is %s', (calls, copyState, knownCopyNumbers) => {
    expect(resolveGenome(calls).gray).toMatchObject({ copyState, knownCopyNumbers });
  });

  // q409/q411: each pattern is recorded on its own; no precedence, masks or extent.
  it('records EDXW1 and W20 both present, independently', () => {
    const { patterns } = resolveLegacy({ W_DominantWhite: 'W20/w', EDXW: 'EDXW1/n', TO_Tobiano: 'TO/to' });
    expect(patterns.dominantWhite.variants.map(v => v.variantId)).toEqual(['KIT_W20']);
    expect(patterns.edenWhite.variants.map(v => v.variantId)).toEqual(['HPS5_EDXW1']);
    expect(patterns.tobiano.present).toBe(true);
    expect(Object.keys(patterns.dominantWhite)).toEqual(['present', 'variants']);
  });

  it('legacy sentinels (bare W, SW, roan) are present and marked as legacy', () => {
    const { patterns } = resolveLegacy({ W_DominantWhite: 'W/w', SW_SplashWhite: 'SW/n', Rn_Roan: 'Rn/rn' });
    for (const channel of ['dominantWhite', 'splash', 'classicRoan']) {
      expect(patterns[channel]).toEqual({
        present: true,
        variants: [expect.objectContaining({ copies: 1, isLegacySentinel: true })],
      });
    }
  });

  it('W17 is one haplotype of two calls; W30 shares its site', () => {
    const { patterns } = resolveLegacy({ W_DominantWhite: 'W17/W30' });
    expect(patterns.dominantWhite.variants.map(v => [v.variantId, v.copies])).toEqual([
      ['KIT_W17_E667D', 1],
      ['KIT_W17_L674P', 1],
      ['KIT_W30', 1],
    ]);
  });

  it('pattern 1 without leopard complex is cryptic', () => {
    expect(resolveLegacy({ PATN1_Pattern1: 'PATN1/patn1' }).crypticStates).toEqual(['patternOneWithoutLeopardComplex']);
    expect(resolveLegacy({ PATN1_Pattern1: 'PATN1/patn1', LP_LeopardComplex: 'LP/lp' }).crypticStates).toEqual([]);
  });

  it('brindle on one X is present; a doubled legacy X token is kept as unresolved', () => {
    const interpretation = resolveLegacy({ BR1_Brindle1: 'br1/br1' }, 'Stallion');
    expect(interpretation.patterns.brindle.variants).toEqual([expect.objectContaining({ copies: 1 })]);
    expect(interpretation.unresolvedLegacyValues).toEqual([
      { legacyLocus: 'BR1_Brindle1', reason: 'xDosageExceedsCopies', count: 1 },
    ]);
    expect(interpretation.unresolvedChannels).toEqual([]);
  });
});

describe('the interpretation is internal biology only', () => {
  const everything = {
    E_Extension: 'e/e',
    A_Agouti: 'A+/a',
    Cr_Cream: 'Cr/n',
    Prl_Pearl: 'cr/prl',
    Z_Silver: 'Z/n',
    G_Gray: 'G/g',
    W_DominantWhite: 'W20/w',
    EDXW: 'EDXW1/n',
    LP_LeopardComplex: 'LP/LP',
    O_FrameOvero: 'O/n',
  };

  it('names its registry, resolver version and source', () => {
    const { provenance } = resolveLegacy(everything);
    expect(provenance).toEqual({
      resolverVersion: molecularResolverVersion,
      registryFingerprint: appearanceRegistryFingerprint(),
      recordVersion: appearanceGenomeRecordVersion,
      sourceFingerprint: legacyGenotypeFingerprint(everything),
      migrationProvenance: 'legacyInferred',
    });
    expect(provenance.registryFingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  // q410: no health genetics anywhere in the output.
  it('carries no health field, risk or condition', () => {
    const json = JSON.stringify(resolveLegacy(everything)).toLowerCase();
    for (const word of ['health', 'risk', 'melanoma', 'mcoa', 'lethal', 'night', 'csnb', 'lwos', 'deaf']) {
      expect(json).not.toContain(word);
    }
  });

  it('carries no colour name', () => {
    const names = new Set(coatColorNames);
    expect(stringValues(resolveLegacy(everything)).filter(value => names.has(value))).toEqual([]);
  });
});

describe('only a current record is read', () => {
  const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };

  it.each([
    ['missing', null, { colorGenotype: genotype, sex: 'Mare' }],
    ['unreadable', { recordVersion: 99 }, { colorGenotype: genotype, sex: 'Mare' }],
    [
      'stale',
      buildAppearanceGenomeRecord(genotype, 'Mare'),
      { colorGenotype: { ...genotype, A_Agouti: 'a/a' }, sex: 'Mare' },
    ],
    ['stale', buildAppearanceGenomeRecord(genotype, 'Mare'), { colorGenotype: genotype, sex: 'Stallion' }],
    ['quarantined', buildAppearanceGenomeRecord('E/e', 'Mare'), { colorGenotype: 'E/e', sex: 'Mare' }],
  ])('rejects a %s record with that reason', (reason, stored, source) => {
    expect(resolveAppearanceGenome(stored, source)).toMatchObject({ status: 'rejected', reason });
  });

  it.each([[42], ['text'], [[]], [{ genome: {} }]])('never throws on a malformed stored value (%p)', stored => {
    expect(() => resolveAppearanceGenome(stored, undefined)).not.toThrow();
    expect(resolveAppearanceGenome(stored, undefined).status).toBe('rejected');
  });

  it('reports what a legacy value it could not read leaves open', () => {
    const interpretation = resolveLegacy({ A_Agouti: 'banana', Cr_Cream: 'Cr/n', Mystery: 'x/y' });
    expect(interpretation.unresolvedChannels).toEqual(['agouti']);
    expect(interpretation.basePigment.family).toBeNull();
    expect(interpretation.unresolvedLegacyValues).toEqual([
      { legacyLocus: 'A_Agouti', reason: 'malformedPair', count: null },
      { legacyLocus: 'Mystery', reason: 'unknownLegacyLocus', count: null },
    ]);
  });
});
