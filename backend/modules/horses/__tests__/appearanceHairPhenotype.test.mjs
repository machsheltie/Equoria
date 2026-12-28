/**
 * Equoria-8xxnf.16 (master spec §§4.7, 7.4, 10.2, 16; Q-DESK-643 A; q274,
 * q419, Q-GEN-VET-DISPLAY): the visible hair and what a player may be told.
 * The molecular calls are read through the real resolver from hand-built
 * genomes; hair blocks come from the real builder with a constant 0.5 source
 * (every score 500), then one breeding value is moved to a known score.
 * Pure, no database.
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
import { legacyLocusKeys } from '../services/legacyColorGenotypeConversion.mjs';
import { channelForVariant, resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { buildFoundationHairBlock, hairScorePerLatent, hairTraits } from '../services/appearanceHairModel.mjs';
import {
  brindleStripeField,
  hairObservation,
  isEstablishedVariant,
  playerHairDisclosure,
} from '../services/appearanceHairPhenotype.mjs';

/** A genome holding unphased calls: [[variantId, dosage], ...]. */
function genomeWith(calls, sexChromosomes) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes });
  for (const [variantId, dosage] of calls) {
    const call = { variantId, dosage, ...registryCallRepresentation(variantId) };
    const chromosomeId = variantRegistry[variantId].chromosome;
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

/** The real resolver's interpretation of a hand-built genome. */
function interpret(calls, sex = 'Mare') {
  const genome = genomeWith(calls, sexChromosomesFor(sex));
  expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
  // The old pair says the same brindle copies as the genome, as every stored horse's does (Equoria-cnrz2).
  const brindleCopies = genome.chromosomes.ECAX?.unphasedCalls[0]?.dosage ?? 0;
  const BR1_Brindle1 = ['n/n', 'br1/n', 'br1/br1'][brindleCopies];
  const colorGenotype = { probe: JSON.stringify(genome), BR1_Brindle1 };
  const stored = {
    recordVersion: appearanceGenomeRecordVersion,
    status: 'converted',
    sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
    sexChromosomes: sexChromosomesFor(sex),
    genome,
    unresolved: [],
    reconciliations: [],
    problems: [],
  };
  const result = resolveAppearanceGenome(stored, { colorGenotype, sex });
  expect(result.status).toBe('resolved');
  return result.interpretation;
}

const seed = '0123456789abcdef';

/** A current block at score 500 everywhere, with `scores` moved to the given realized scores. */
function blockWith(scores = {}) {
  const block = buildFoundationHairBlock({ rng: () => 0.5 });
  block.development = { seed, whorls: [{ site: 'forehead', vertical: 0, lateral: 0, direction: 'clockwise' }] };
  for (const [trait, score] of Object.entries(scores)) {
    block.breedingValues[trait] = (score - 500) / hairScorePerLatent(trait);
  }
  return block;
}

const inheritedProvenance = traits => ({
  kind: 'inherited',
  axes: Object.fromEntries(traits.map(trait => [trait, 'inherited'])),
  sources: {},
});

function facialFurnishingsWith({
  upperLip = 0,
  chin = 0,
  whiskerLength = 0,
  whiskerThickness = 0,
  whiskerDensity = 0,
} = {}) {
  return {
    facialFurnishingsVersion: 1,
    status: 'current',
    breedingValues: { upperLipFullness: upperLip, chinFullness: chin },
    residuals: {
      upperLipFullness: 0,
      chinFullness: 0,
      whiskerLength,
      whiskerThickness,
      whiskerDensity,
    },
    provenance: inheritedProvenance(['upperLipFullness', 'chinFullness']),
    problems: [],
  };
}

function longHairDetailWith({ forelock = 0, sharedFineness = 0, mane = 0, tail = 0, forelockFineness = 0 } = {}) {
  return {
    longHairDetailVersion: 1,
    status: 'current',
    breedingValues: { forelockLength: forelock, longHairFineness: sharedFineness },
    residuals: {
      forelockLength: 0,
      maneFineness: mane,
      tailFineness: tail,
      forelockFineness,
    },
    provenance: inheritedProvenance(['forelockLength', 'longHairFineness']),
    problems: [],
  };
}

describe('known hair genes override the quantitative look (spec §10.2)', () => {
  it('realizes facial furnishings and regional long-hair detail without taking over existing hair fields', () => {
    const look = hairObservation({
      hairBlock: blockWith({ maneLength: 800, feathering: 900 }),
      facialFurnishingsBlock: facialFurnishingsWith({
        upperLip: -2,
        chin: 2,
        whiskerLength: -2,
        whiskerThickness: 0,
        whiskerDensity: 2,
      }),
      longHairDetailBlock: longHairDetailWith({
        forelock: 2,
        sharedFineness: 1,
        mane: -2,
        tail: 0,
        forelockFineness: 1,
      }),
      interpretation: interpret([]),
    });

    expect(look).toMatchObject({
      maneLength: 'veryLong',
      feathering: 'heavy',
      coatTexture: 'straight',
      facialFurnishings: {
        upperLipFullness: 'absent',
        chinFullness: 'pronounced',
        whiskers: {
          kind: 'sensoryHair',
          length: 'short',
          thickness: 'medium',
          visibleDensity: 'dense',
        },
      },
      longHairDetail: {
        forelockLength: 'veryLong',
        maneFineness: 'fine',
        tailFineness: 'coarse',
        forelockFineness: 'wiry',
      },
    });
    expect(look.facialFurnishings.whiskers).not.toHaveProperty('present');
    expect(look.facialFurnishings).not.toHaveProperty('beard');
  });

  it('isolates unreadable detail siblings while preserving molecular curl and each readable sibling', () => {
    const facial = facialFurnishingsWith({ upperLip: 2 });
    const longHair = longHairDetailWith({ forelock: 2 });
    const malformedFacial = { ...facial, season: 'winter' };
    const malformedLongHair = { ...longHair, longHairDetailVersion: 2 };

    expect(
      hairObservation({
        hairBlock: blockWith(),
        facialFurnishingsBlock: malformedFacial,
        longHairDetailBlock: longHair,
        interpretation: interpret([['CURLY_SP6', 1]]),
      }),
    ).toMatchObject({
      coatTexture: 'curly',
      facialFurnishings: null,
      longHairDetail: { forelockLength: 'veryLong' },
    });
    expect(
      hairObservation({
        hairBlock: blockWith(),
        facialFurnishingsBlock: facial,
        longHairDetailBlock: malformedLongHair,
        interpretation: interpret([['CURLY_SP6', 1]]),
      }),
    ).toMatchObject({
      coatTexture: 'curly',
      facialFurnishings: { upperLipFullness: 'pronounced' },
      longHairDetail: null,
    });
  });

  it('no curly gene: the wave tendency gives straight or wavy, never curly', () => {
    expect(hairObservation({ hairBlock: blockWith(), interpretation: interpret([]) })).toMatchObject({
      coatTexture: 'straight',
      curlType: null,
      maneDensity: 'full',
    });
    const top = hairObservation({ hairBlock: blockWith({ hairWave: 1000 }), interpretation: interpret([]) });
    expect(top.coatTexture).toBe('wavy');
  });

  it('one KRT25 copy curls the coat and thins the hair one step; two copies leave it sparse', () => {
    expect(hairObservation({ hairBlock: blockWith(), interpretation: interpret([['CURLY_KRT25', 1]]) })).toMatchObject({
      coatTexture: 'curly',
      curlType: 'krt25Like',
      maneDensity: 'thin',
      tailDensity: 'thin',
      forelockDensity: 'thin',
    });
    expect(hairObservation({ hairBlock: blockWith(), interpretation: interpret([['CURLY_KRT25', 2]]) })).toMatchObject({
      coatTexture: 'curly',
      maneDensity: 'sparse',
      tailDensity: 'sparse',
      forelockDensity: 'sparse',
    });
  });

  it('SP6 curls without thinning, one or two copies alike; with KRT25 the coat is KRT25-like', () => {
    for (const copies of [1, 2]) {
      expect(
        hairObservation({ hairBlock: blockWith(), interpretation: interpret([['CURLY_SP6', copies]]) }),
      ).toMatchObject({
        coatTexture: 'curly',
        curlType: 'sp6Like',
        maneDensity: 'full',
      });
    }
    expect(
      hairObservation({
        hairBlock: blockWith(),
        interpretation: interpret([
          ['CURLY_KRT25', 1],
          ['CURLY_SP6', 1],
        ]),
      }),
    ).toMatchObject({ curlType: 'krt25Like', maneDensity: 'thin' });
  });

  it('BR1: a mare with one copy shows her permanent stripe field', () => {
    const look = hairObservation({ hairBlock: blockWith(), interpretation: interpret([['MBTPS2_BR1', 1]]) });
    expect(look.brindleHair).toBe('textureStripes');
    expect(look.maneDensity).toBe('full');
    expect(look.brindleStripes).toEqual([
      { region: 'shoulder', position: 27, width: 2 },
      { region: 'upperForeleg', position: 94, width: 6 },
      { region: 'neck', position: 77, width: 2 },
      { region: 'barrel', position: 57, width: 6 },
      { region: 'upperHindleg', position: 3, width: 5 },
      { region: 'neck', position: 87, width: 2 },
      { region: 'barrel', position: 53, width: 5 },
      { region: 'barrel', position: 62, width: 4 },
      { region: 'upperForeleg', position: 6, width: 2 },
      { region: 'upperHindleg', position: 26, width: 2 },
      { region: 'barrel', position: 37, width: 2 },
    ]);
    expect(brindleStripeField(seed)).toEqual(look.brindleStripes);
  });

  it('BR1: a male with the variant, or a mare with two copies, has a sparse mane and tail and no stripes', () => {
    for (const [calls, sex] of [
      [[['MBTPS2_BR1', 1]], 'Stallion'],
      [[['MBTPS2_BR1', 2]], 'Mare'],
    ]) {
      expect(hairObservation({ hairBlock: blockWith(), interpretation: interpret(calls, sex) })).toMatchObject({
        brindleHair: 'sparseManeTail',
        brindleStripes: null,
        maneDensity: 'sparse',
        tailDensity: 'sparse',
        forelockDensity: 'full',
      });
    }
  });

  it('without a molecular interpretation the gene-driven parts stay unresolved, never guessed', () => {
    expect(hairObservation({ hairBlock: blockWith(), interpretation: null })).toMatchObject({
      molecularStatus: 'unresolved',
      coatTexture: null,
      brindleHair: null,
    });
    expect(hairObservation({ hairBlock: undefined, interpretation: interpret([]) })).toBeNull();
  });

  it('the stored whorl layout is the rendered one', () => {
    const block = blockWith();
    expect(hairObservation({ hairBlock: block, interpretation: interpret([]) }).whorls).toEqual(
      block.development.whorls,
    );
  });
});

describe('player disclosure separates the look, the estimate and the DNA result', () => {
  const krt25Mare = interpret([['CURLY_KRT25', 1]]);
  const looks = [
    { label: 'Mane', value: 'Medium length, thin' },
    { label: 'Tail', value: 'Medium length, thin' },
    { label: 'Forelock', value: 'Thin' },
    { label: 'Feathering', value: 'None' },
    { label: 'Coat texture', value: 'Curly' },
    { label: 'Shine', value: 'Ordinary' },
    { label: 'Mane carriage', value: 'Lies over' },
    { label: 'Hair whorls', value: 'One whorl' },
  ];

  it('an untested horse shows its look only', () => {
    expect(playerHairDisclosure({ hairBlock: blockWith(), interpretation: krt25Mare })).toEqual({
      looks,
      estimates: [],
      dna: [],
    });
  });

  it('after Genetic Testing: Low / Average / High estimates with a confidence word', () => {
    const disclosure = playerHairDisclosure({
      hairBlock: blockWith({ maneLength: 800, feathering: 200 }),
      interpretation: krt25Mare,
      colorGeneticsTested: true,
    });
    expect(disclosure.estimates).toEqual([
      { label: 'Mane length', value: 'High', confidence: 'High' },
      { label: 'Tail length', value: 'Average', confidence: 'Moderate' },
      { label: 'Mane thickness', value: 'Average', confidence: 'Moderate' },
      { label: 'Tail thickness', value: 'Average', confidence: 'Low' },
      { label: 'Forelock thickness', value: 'Average', confidence: 'Moderate' },
      { label: 'Feathering', value: 'Low', confidence: 'Moderate' },
      { label: 'Coat wave', value: 'Average', confidence: 'Low' },
      { label: 'Upright mane', value: 'Average', confidence: 'Moderate' },
      { label: 'Whorl height', value: 'Average', confidence: 'Moderate' },
      { label: 'Number of whorls', value: 'Average', confidence: 'Low' },
    ]);
  });

  // Old contract: a DNA row needed a dated real-lab listing. New contract: the
  // game's own paid test is the only reveal (q274), so the evidence decides.
  it('the paid test gives the DNA rows; without it there are none', () => {
    const input = { hairBlock: blockWith(), interpretation: krt25Mare };
    expect(playerHairDisclosure({ ...input, colorGeneticsTested: true }).dna).toEqual([
      { label: 'Curly Coat, fine-haired type', value: 'One copy' },
      { label: 'Curly Coat, full-haired type', value: 'Not found' },
      { label: 'Brindle', value: 'Not found' },
    ]);
    for (const colorGeneticsTested of [false, undefined, 'true']) {
      expect(playerHairDisclosure({ ...input, colorGeneticsTested }).dna).toEqual([]);
    }
  });

  it.each([null, undefined, {}])(
    'hair that cannot be read (%j) hides the look and the estimates, not the genes',
    hairBlock => {
      const input = { hairBlock, interpretation: krt25Mare };
      expect(playerHairDisclosure({ ...input, colorGeneticsTested: true })).toEqual({
        looks: [],
        estimates: [],
        dna: [
          { label: 'Curly Coat, fine-haired type', value: 'One copy' },
          { label: 'Curly Coat, full-haired type', value: 'Not found' },
          { label: 'Brindle', value: 'Not found' },
        ],
      });
      for (const untestedOrUnread of [
        { colorGeneticsTested: false },
        { colorGeneticsTested: 'true' },
        { colorGeneticsTested: true, interpretation: null },
      ]) {
        expect(playerHairDisclosure({ ...input, ...untestedOrUnread })).toEqual({ looks: [], estimates: [], dna: [] });
      }
    },
  );

  it('only an established gene may have a DNA row', () => {
    for (const id of ['CURLY_KRT25', 'CURLY_SP6', 'MBTPS2_BR1', 'KIT_TO']) {
      expect(isEstablishedVariant(variantRegistry[id])).toBe(true);
    }
    // Candidate, research-only, switched-off and gameplay-only entries.
    for (const id of ['SLC45A2_Sno', 'SLC45A2_Sun', 'KIT_RN1', 'MITF_Mac', 'roanUnknownKit', 'splashUnknownLegacy']) {
      expect(isEstablishedVariant(variantRegistry[id])).toBe(false);
    }
    expect(isEstablishedVariant(undefined)).toBe(false);
  });

  it('curly rows show only for the curly breed or a horse with a copy', () => {
    const labels = (calls, breedName) =>
      playerHairDisclosure({
        hairBlock: blockWith(),
        interpretation: interpret(calls),
        colorGeneticsTested: true,
        breedName,
      }).dna.map(row => row.label);
    const all = ['Curly Coat, fine-haired type', 'Curly Coat, full-haired type', 'Brindle'];
    expect(labels([], 'American Bashkir Curly')).toEqual(all);
    expect(labels([['CURLY_SP6', 1]], 'Thoroughbred')).toEqual(all);
    expect(labels([], 'Thoroughbred')).toEqual(['Brindle']);
    expect(labels([], undefined)).toEqual(['Brindle']);
  });

  it('brindle copies follow the sex, and an unreadable brindle pair is not called Not found', () => {
    const brindle = interpretation =>
      playerHairDisclosure({ hairBlock: blockWith(), interpretation, colorGeneticsTested: true }).dna;
    const unread = interpretation => ({ ...interpretation, unresolvedChannels: ['brindle'] });
    const rowOf = value => [{ label: 'Brindle', value }];
    expect(brindle(interpret([['MBTPS2_BR1', 2]]))).toEqual(rowOf('Two copies'));
    expect(brindle(interpret([['MBTPS2_BR1', 1]], 'Stallion'))).toEqual(rowOf('One copy'));
    expect(brindle(unread(interpret([])))).toEqual([]);
    expect(brindle(unread(interpret([['MBTPS2_BR1', 1]])))).toEqual([]);
    // A male has one X, so one copy found is the whole answer.
    expect(brindle(unread(interpret([['MBTPS2_BR1', 1]], 'Colt')))).toEqual(rowOf('One copy'));
  });

  it('a DNA row is labelled with an authored name, never a gene code', () => {
    const { dna } = playerHairDisclosure({
      hairBlock: blockWith(),
      interpretation: interpret([
        ['CURLY_KRT25', 1],
        ['CURLY_SP6', 2],
        ['MBTPS2_BR1', 1],
      ]),
      colorGeneticsTested: true,
    });
    expect(dna).toEqual([
      { label: 'Curly Coat, fine-haired type', value: 'One copy' },
      { label: 'Curly Coat, full-haired type', value: 'Two copies' },
      { label: 'Brindle', value: 'One copy' },
    ]);
    const words = JSON.stringify(dna);
    expect(words).not.toMatch(/[0-9]/);
    for (const code of ['krt25', 'sp6', 'br1', 'mbtps2', 'curly_', '(']) {
      expect(words.toLowerCase()).not.toContain(code);
    }
  });

  it('never carries a number, a trait code name or a genotype in the look or the estimate', () => {
    const disclosure = playerHairDisclosure({
      hairBlock: blockWith(),
      interpretation: interpret([
        ['MBTPS2_BR1', 1],
        ['CURLY_SP6', 1],
      ]),
      colorGeneticsTested: true,
    });
    const words = JSON.stringify([disclosure.looks, disclosure.estimates]);
    expect(words).not.toMatch(/[0-9]/);
    // Compound camelCase trait ids are code names; a one-word id such as
    // feathering is also the authored English word, so it is not checked.
    for (const code of [
      ...hairTraits.filter(trait => /[A-Z]/.test(trait)),
      'krt25',
      'sp6',
      'br1',
      'mbtps2',
      'textureStripes',
      'sparseManeTail',
    ]) {
      expect(words.toLowerCase()).not.toContain(code.toLowerCase());
    }
    expect(disclosure.looks).toContainEqual({ label: 'Hair stripes', value: 'Striped coat texture' });
  });
});

describe('a gene count the resolver cannot give is unread, never used (Equoria-aferp)', () => {
  const impossible = [-1, 3, 1.5, '1', null, undefined, Number.NaN];
  const read = interpretation => ({
    look: hairObservation({ hairBlock: blockWith(), interpretation }),
    dna: playerHairDisclosure({
      hairBlock: blockWith(),
      interpretation,
      colorGeneticsTested: true,
      breedName: 'American Bashkir Curly',
    }).dna,
  });
  const expectUnread = interpretation => {
    const { look, dna } = read(interpretation);
    expect(look).toMatchObject({
      molecularStatus: 'unresolved',
      coatTexture: null,
      curlType: null,
      brindleHair: null,
      maneDensity: 'full',
      tailDensity: 'full',
      forelockDensity: 'full',
    });
    expect(dna).toEqual([]);
  };
  const withCurl = (gene, entry) => {
    const interpretation = interpret([]);
    return { ...interpretation, hairStructure: { ...interpretation.hairStructure, [gene]: entry } };
  };
  const withBrindle = (variants, sex = 'Mare') => {
    const interpretation = interpret([], sex);
    return { ...interpretation, patterns: { ...interpretation.patterns, brindle: { variants } } };
  };
  const br1 = copies => ({ variantId: 'MBTPS2_BR1', copies });

  it.each(['curlyKrt25', 'curlySp6'])('%s takes 0, 1 or 2 and nothing else', gene => {
    for (const sex of ['Mare', 'Stallion']) {
      for (const copies of [0, 1, 2]) {
        const interpretation = interpret([], sex);
        const hairStructure = { ...interpretation.hairStructure, [gene]: { copies } };
        expect(read({ ...interpretation, hairStructure }).look.molecularStatus).toBe('resolved');
      }
    }
    for (const copies of impossible) {
      expectUnread(withCurl(gene, { copies }));
    }
    expectUnread(withCurl(gene, {}));
    expectUnread(withCurl(gene, undefined));
  });

  it('brindle sits on the X: a mare holds up to two copies, a male only one', () => {
    // The same limit the genome check applies to the stored calls.
    const two = sex => genomeWith([['MBTPS2_BR1', 2]], sexChromosomesFor(sex));
    expect(validateAppearanceGenome(two('Mare')).valid).toBe(true);
    expect(validateAppearanceGenome(two('Stallion')).valid).toBe(false);

    for (const variants of [[], [br1(1)], [br1(2)]]) {
      expect(read(withBrindle(variants)).look.molecularStatus).toBe('resolved');
    }
    expect(read(withBrindle([br1(1)], 'Stallion')).look.molecularStatus).toBe('resolved');
    expect(read({ ...withBrindle([br1(2)]), sexChromosomes: 'UNKNOWN' }).look.molecularStatus).toBe('resolved');
    expectUnread(withBrindle([br1(2)], 'Stallion'));
  });

  it('a brindle count that is impossible or missing is unread', () => {
    // A listed variant always has at least one copy.
    for (const copies of [...impossible, 0]) {
      expectUnread(withBrindle([br1(copies)]));
    }
    expectUnread(withBrindle([br1(-1), br1(2)]));
    expectUnread(withBrindle([br1(2), br1(1)]));
    expectUnread(withBrindle(undefined));
    expectUnread(withBrindle('MBTPS2_BR1'));
    expectUnread({ ...interpret([]), patterns: undefined });
  });
});

describe('damaged genes are unread, never read as none found (Equoria-aferp)', () => {
  const br1 = { variantId: 'MBTPS2_BR1', copies: 1 };
  const curlyMare = interpret([['CURLY_KRT25', 1]]);
  const withBrindle = brindle => ({ ...curlyMare, patterns: { ...curlyMare.patterns, brindle } });
  const lookOf = interpretation => hairObservation({ hairBlock: blockWith(), interpretation });
  const toldOf = (interpretation, breedName = 'American Bashkir Curly') =>
    playerHairDisclosure({ hairBlock: blockWith(), interpretation, colorGeneticsTested: true, breedName });

  /** Told exactly what a horse with no genes on record is told. */
  const expectNothingTold = interpretation => {
    expect(toldOf(interpretation)).toEqual(toldOf(null));
    expect(toldOf(interpretation).dna).toEqual([]);
  };
  const expectUnread = interpretation => {
    expect(lookOf(interpretation)).toEqual(lookOf(null));
    expectNothingTold(interpretation);
  };

  it.each([
    ['null', [null]],
    ['a hole', new Array(1)],
    ['a word', ['MBTPS2_BR1']],
    ['a number', [1]],
    ['a list', [[]]],
    ['an empty object', [{}]],
    ['no variant id', [{ copies: 1 }]],
    ['a null variant id', [{ variantId: null, copies: 1 }]],
    ['an unknown variant id', [{ variantId: 'anotherBrindle', copies: 1 }]],
    ['the id of another gene', [{ variantId: 'KIT_TO', copies: 1 }]],
    ['no copies', [{ variantId: 'MBTPS2_BR1' }]],
    ['a good entry and a null', [br1, null]],
    ['a good entry and one with no id', [br1, { copies: 1 }]],
    ['the same variant twice', [br1, br1]],
  ])('a brindle entry that is %s', (_case, variants) => {
    expectUnread(withBrindle({ present: true, variants }));
    expectUnread(withBrindle({ present: false, variants }));
    expectUnread(withBrindle({ variants }));
  });

  it.each([
    ['present with nothing listed', { present: true, variants: [] }],
    ['absent with a copy listed', { present: false, variants: [br1] }],
    ['a word for present', { present: 'false', variants: [] }],
    ['null for present', { present: null, variants: [] }],
    ['no list', { present: false }],
    ['a null list', { present: false, variants: null }],
    ['an object for the list', { present: false, variants: {} }],
    ['a list for the whole record', []],
    ['null for the whole record', null],
  ])('a brindle record with %s', (_case, brindle) => {
    expectUnread(withBrindle(brindle));
  });

  it.each([
    ['null', null],
    ['a word', 'brindle'],
    ['an object', {}],
    ['a number', 1],
    ['a list with null', [null]],
    ['a list with a hole', new Array(1)],
    ['a list with an empty word', ['']],
    ['a list with a number', [1]],
    ['a list with an unknown channel', ['agouti', 'brindel']],
    ['a list naming a channel twice', ['agouti', 'agouti']],
  ])('a list of unread channels that is %s', (_case, unresolvedChannels) => {
    expectUnread({ ...curlyMare, unresolvedChannels });
  });

  it('a player is told nothing from genes with a missing part', () => {
    // The dark family preview asks only for the look and leaves both parts out.
    const { unresolvedChannels: _channels, ...withoutChannels } = curlyMare;
    for (const partial of [withoutChannels, withBrindle({ variants: [] })]) {
      expect(lookOf(partial).coatTexture).toBe('curly');
      expectNothingTold(partial);
    }
  });

  it.each([[[]], ['XX'], [1], [true], [{}]])('genes that are %j', interpretation => {
    expectUnread(interpretation);
  });

  it.each([null, 'XX/XY', 'xx', 1, undefined])('sex chromosomes that are %j', sexChromosomes => {
    expectUnread({ ...curlyMare, sexChromosomes });
  });

  it.each([null, [], 'curly', { curlyKrt25: null, curlySp6: null }])('curl genes that are %j', hairStructure => {
    expectUnread({ ...curlyMare, hairStructure });
  });
});

describe('everything the resolver gives stays readable (Equoria-aferp)', () => {
  const sexes = ['Mare', 'Filly', 'Stallion', 'Colt', 'Unknown', null];
  const isMale = sex => sex === 'Stallion' || sex === 'Colt';
  const wild = { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w' };

  /** An older horse: its record converted from the old color pairs, then stored and read back. */
  const convertedGenes = (colorGenotype, sex) => {
    const stored = JSON.parse(JSON.stringify(buildAppearanceGenomeRecord(colorGenotype, sex)));
    expect(stored.status).toBe('converted');
    const read = resolveAppearanceGenome(stored, { colorGenotype, sex });
    expect(read.status).toBe('resolved');
    return read.interpretation;
  };
  const read = interpretation => ({
    status: hairObservation({ hairBlock: blockWith(), interpretation }).molecularStatus,
    dna: playerHairDisclosure({
      hairBlock: blockWith(),
      interpretation,
      colorGeneticsTested: true,
      breedName: 'American Bashkir Curly',
    }).dna.map(row => row.value),
  });
  const none = 'Not found';

  it.each(sexes)('older records with any brindle pair (%s)', sex => {
    const male = isMale(sex);
    for (const [pair, brindle] of [
      [undefined, [none]],
      ['n/n', [none]],
      ['br1/n', ['One copy']],
      ['BR1/n', ['One copy']],
      ['br1/br1', [male ? 'One copy' : 'Two copies']],
      // Read in part: only a male's one X can still give the whole answer.
      ['br1/zz', male ? ['One copy'] : []],
      ['zz/n', []],
      ['br1', []],
      [null, []],
    ]) {
      const genes = convertedGenes(pair === undefined ? wild : { ...wild, BR1_Brindle1: pair }, sex);
      expect([pair, read(genes)]).toEqual([pair, { status: 'resolved', dna: [none, none, ...brindle] }]);
    }
  });

  it.each(sexes)('every count of the three hair genes together (%s)', sex => {
    const words = [none, 'One copy', 'Two copies'];
    for (const krt25 of [0, 1, 2]) {
      for (const sp6 of [0, 1, 2]) {
        for (const brindle of isMale(sex) ? [0, 1] : [0, 1, 2]) {
          const calls = [
            ['CURLY_KRT25', krt25],
            ['CURLY_SP6', sp6],
            ['MBTPS2_BR1', brindle],
          ].filter(([, copies]) => copies > 0);
          expect(read(interpret(calls, sex))).toEqual({
            status: 'resolved',
            dna: [words[krt25], words[sp6], words[brindle]],
          });
        }
      }
    }
  });

  it('a record with every old color pair unreadable names every channel there is', () => {
    const loci = legacyLocusKeys;
    for (const sex of sexes) {
      for (const locus of loci) {
        expect(read(convertedGenes({ ...wild, [locus]: 'damaged' }, sex)).status).toBe('resolved');
      }
      const all = convertedGenes(Object.fromEntries(loci.map(locus => [locus, 'damaged'])), sex);
      expect(all.unresolvedChannels).toContain('brindle');
      expect(read(all)).toEqual({ status: 'resolved', dna: [none, none] });
    }
  });

  it('brindle has one variant in the registry', () => {
    // A second one needs its own rule for the look and the DNA row.
    expect(Object.keys(variantRegistry).filter(id => channelForVariant(id) === 'brindle')).toEqual(['MBTPS2_BR1']);
  });
});
