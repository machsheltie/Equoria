/**
 * tigerEyeGenome.test.mjs
 *
 * Equoria-zmlf9: a genome with Tiger Eye (the two variants of SLC24A5, chromosome 1)
 * can be saved, read back and bred. The old colour record has no place for the gene
 * and the gene changes no coat, so the record keeps it and the colorGenotype beside
 * it does not. Two copies, or one of each variant on opposite copies, give a
 * tiger-coloured iris. Hidden until the genetics cutover (Q-GEN-CUTOVER).
 *
 * New Paso Finos can have it (Q-DESK-969 A): five founder rows, one of them without
 * the gene, drawn after everything else about the horse's genes. The weights are
 * secret and live only in the code; nothing here prints them.
 *
 * Real seed data from backend/data/breeds, real code, seeded and fixed random
 * sources, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import {
  appearanceGenomeRecordVersion,
  buildGenomeNativeRecord,
  legacyGenotypeFingerprint,
  readAppearanceGenomeRecord,
} from '../services/appearanceGenomeRecord.mjs';
import { addFounderTigerEye, generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import {
  drawFounderTigerEye,
  founderTigerEyeRows,
  getApprovedFounderCarrierRate,
} from '../services/appearanceFounderCarrierRates.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
import { validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { patternMolecularInput } from '../services/appearancePatternExpressionModel.mjs';
import { resolveLocalPigmentAnatomy } from '../services/appearanceLocalPigmentAnatomy.mjs';
import { gameteDistribution, parentChromosomeCopies, produceGameteCopy } from '../services/appearanceMeiosis.mjs';
import { linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { foalBirthAppearance, foundBirthAppearance } from '../services/birthAppearance.mjs';
import { vetAppearanceView } from '../services/vetAppearanceView.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { countedRng, foalInput, foalSexOf, founderInput, profiles, rowOf } from './birthAppearanceTestUtils.mjs';

const te1 = 'SLC24A5_TE1';
const te2 = 'SLC24A5_TE2';
const pasoFino = 'Paso Fino';
const otherBreed = 'Arabian';
const mode = linkageModes.phasedMap;

/** The six genomes that hold the gene: what each copy of chromosome 1 carries. */
const carriers = [
  { label: 'one TE1', copyA: [te1], copyB: [], tiger: false },
  { label: 'one TE2', copyA: [te2], copyB: [], tiger: false },
  { label: 'TE1/TE1', copyA: [te1], copyB: [te1], tiger: true },
  { label: 'TE2/TE2', copyA: [te2], copyB: [te2], tiger: true },
  { label: 'one of each on opposite copies', copyA: [te1], copyB: [te2], tiger: true },
  { label: 'one of each on the same copy', copyA: [te1, te2], copyB: [], tiger: false },
];
const [, , twoTe1, twoTe2, opposite, sameCopy] = carriers;
const clear = { copyA: [], copyB: [] };

const clone = value => JSON.parse(JSON.stringify(value));
const call = variantId => ({
  variantId,
  ...registryCallRepresentation(variantId),
  phaseQuality: 'STATISTICAL',
});
const sorted = ids => [...ids].sort();

/** The genome with one chromosome, 1 unless named, replaced by these copies; no block when both are empty. */
function withCopies(genome, { copyA, copyB }, chromosomeId = 'ECA1') {
  const next = clone(genome);
  delete next.chromosomes[chromosomeId];
  if (copyA.length + copyB.length > 0) {
    next.chromosomes[chromosomeId] = {
      copies: [
        { copyId: 'A', phasedVariants: copyA.map(call) },
        { copyId: 'B', phasedVariants: copyB.map(call) },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  return next;
}

const variantsOn = block => block.copies.map(copy => copy.phasedVariants.map(c => c.variantId));

/** A real founder of the breed, its chromosome 1 replaced, as the row it is saved as. */
function horseWith(genes, { sex = 'Mare', seed = 41, breedName = pasoFino } = {}) {
  const born = foundBirthAppearance(founderInput(breedName, sex, seed));
  expect(born.source).toBe('new');
  const built = buildGenomeNativeRecord(withCopies(born.appearanceGenome.genome, genes));
  expect(built.status).toBe('built');
  return rowOf(
    { ...born, appearanceGenome: built.record, colorGenotype: built.colorGenotype },
    { id: seed * 2 + (sex === 'Mare' ? 2 : 1), sex, breedName },
  );
}

const sireWith = (genes, options = {}) => horseWith(genes, { sex: 'Stallion', seed: 41, ...options });
const damWith = (genes, options = {}) => horseWith(genes, { sex: 'Mare', seed: 42, ...options });

const brownMasks = {
  eyes: {
    left: { iris: 'brown', sclera: 'ordinary', sources: [] },
    right: { iris: 'brown', sclera: 'ordinary', sources: [] },
  },
};

/** Both eyes of a saved horse, through the real reader and resolver. */
function eyesOf(row, savedMaskAnatomy = brownMasks) {
  const source = { colorGenotype: row.colorGenotype, sex: row.sex };
  const read = readAppearanceGenomeRecord(row.appearanceGenome, source);
  expect(read.state).toBe('current');
  const resolved = resolveAppearanceGenome(row.appearanceGenome, source);
  expect(resolved.status).toBe('resolved');
  return resolveLocalPigmentAnatomy({
    molecular: patternMolecularInput(read.record.genome),
    interpretation: resolved.interpretation,
    savedMaskAnatomy,
    ageDays: 0,
  }).eyes;
}
const irises = row => {
  const { left, right } = eyesOf(row);
  return [left.visibleIris, right.visibleIris];
};
const tigerEyes = ['tigerEye', 'tigerEye'];

/** A foal born new, never by the fallback, as the row it is saved as after a round through JSON. */
function foalOf(pair, seed, changes = {}) {
  const born = foalBirthAppearance(foalInput(pasoFino, pair, seed, changes));
  expect([born.source, born.fallbackReason]).toEqual(['new', null]);
  return clone(rowOf(born, { id: 100_000 + seed, sex: foalSexOf(seed), breedName: pasoFino }));
}

/** What the foal has on the copy from each parent. A foal with neither variant has no block. */
function foalCopies(foal) {
  const block = foal.appearanceGenome.genome.chromosomes.ECA1;
  if (!block) {
    return { sire: [], dam: [] };
  }
  expect([block.phaseResolution, block.unphasedCalls]).toEqual(['RESOLVED', []]);
  expect(block.copies.map(copy => copy.copyId)).toEqual(['sire', 'dam']);
  const [sire, dam] = variantsOn(block);
  return { sire, dam };
}

/** The first rolls are these; every later one comes from the seed. */
function rollsThenSeed(rolls, seed) {
  const source = seededRng(seed);
  let i = 0;
  return () => (i < rolls.length ? rolls[i++] : source());
}

const parentCopies = row => {
  const read = parentChromosomeCopies(row.appearanceGenome.genome, 'ECA1');
  expect(read.status).toBe('ready');
  return read.copies;
};

describe('a genome with Tiger Eye is saved and read back', () => {
  const founder = generateFounderAppearanceGenome({
    breedName: pasoFino,
    breedGeneticProfile: profiles.get(pasoFino),
    sex: 'Mare',
    rng: seededRng(7),
  }).genome;
  const without = buildGenomeNativeRecord(withCopies(founder, clear));

  it.each(carriers)('$label is built, keeps the gene on its copies and leaves the colour as it was', row => {
    expect(without.status).toBe('built');
    const genome = withCopies(founder, row);
    const built = buildGenomeNativeRecord(genome);
    expect(built.status).toBe('built');
    expect(built.record.genome).toEqual(genome);
    expect(variantsOn(built.record.genome.chromosomes.ECA1)).toEqual([row.copyA, row.copyB]);
    expect(built.colorGenotype).toEqual(without.colorGenotype);
    expect(built.record.sourceFingerprint).toBe(legacyGenotypeFingerprint(without.colorGenotype));
  });

  it.each(carriers)('$label reads back current with the eyes its copies decide', row => {
    const horse = clone(horseWith(row));
    const ordinary = irises(horseWith(clear));
    expect(ordinary).not.toEqual(tigerEyes);
    expect(irises(horse)).toEqual(row.tiger ? tigerEyes : ordinary);
  });
});

// Equoria-zmlf9: the study does not establish how Tiger Eye and two Creams or Champagne act
// together; Tiger Eye on top is a game rule.
describe('Tiger Eye beside two Creams and Champagne', () => {
  const cream = { copyA: ['SLC45A2_Cr'], copyB: ['SLC45A2_Cr'] };
  const champagne = { copyA: ['SLC36A1_Ch'], copyB: [] };
  const champagneChromosome = variantRegistry.SLC36A1_Ch.chromosome;

  it.each(carriers)('a horse with two Creams and $label has its eyes, with Champagne or without', row => {
    const founder = horseWith(clear).appearanceGenome.genome;
    const doubleCream = withCopies(withCopies(founder, row), cream, 'ECA21');
    for (const genome of [doubleCream, withCopies(doubleCream, champagne, champagneChromosome)]) {
      const built = buildGenomeNativeRecord(genome);
      expect(built.status).toBe('built');
      const horse = { sex: 'Mare', colorGenotype: built.colorGenotype, appearanceGenome: built.record };
      expect(irises(horse)).toEqual(row.tiger ? tigerEyes : ['paleBlueGreen', 'paleBlueGreen']);
    }
  });
});

describe('foals of parents with Tiger Eye', () => {
  const seeds = [1, 2, 3, 4, 5, 6];

  it.each([
    ['TE1/TE1', 'TE1/TE1', twoTe1, twoTe1],
    ['TE2/TE2', 'TE2/TE2', twoTe2, twoTe2],
    ['TE1/TE1', 'TE2/TE2', twoTe1, twoTe2],
  ])('a %s sire and a %s dam give one variant each, on its own copy', (_sire, _dam, sireGenes, damGenes) => {
    const pair = { sire: sireWith(sireGenes), dam: damWith(damGenes) };
    for (const seed of seeds) {
      const foal = foalOf(pair, seed);
      expect(foalCopies(foal)).toEqual({ sire: sireGenes.copyA, dam: damGenes.copyA });
      expect(irises(foal)).toEqual(tigerEyes);
    }
  });

  const manySeeds = Array.from({ length: 24 }, (_, i) => 200 + i);

  it.each([
    ['TE1', te1, 'sire', pasoFino],
    ['TE1', te1, 'dam', otherBreed],
    ['TE2', te2, 'dam', pasoFino],
    ['TE2', te2, 'sire', otherBreed],
  ])(
    'a parent with one %s (%s), the %s, and a clear %s mate pass it to some foals',
    (_label, variantId, side, mateBreed) => {
      const mateSide = side === 'sire' ? 'dam' : 'sire';
      const horse = { sire: sireWith, dam: damWith };
      const pair = {
        [side]: horse[side]({ copyA: [variantId], copyB: [] }),
        [mateSide]: horse[mateSide](clear, { breedName: mateBreed }),
      };
      const passed = manySeeds.map(seed => {
        const foal = foalOf(pair, seed);
        const copies = foalCopies(foal);
        expect(copies[mateSide]).toEqual([]);
        expect(irises(foal)).not.toEqual(tigerEyes);
        return copies[side].join();
      });
      expect([...new Set(passed)].sort()).toEqual(['', variantId]);
    },
  );
});

describe('a parent with one of each variant', () => {
  // The two sites are 0.033307 cM apart on the map (138.499582 and 138.532889).
  const r = (1 - Math.exp(-2 * (0.033307 / 100))) / 2;

  it.each([
    ['on opposite copies', opposite, [(1 - r) / 2, (1 - r) / 2, r / 2, r / 2]],
    ['on the same copy', sameCopy, [r / 2, r / 2, (1 - r) / 2, (1 - r) / 2]],
  ])('%s makes the four gametes at the rates of the map', (_label, genes, expected) => {
    const copies = parentCopies(horseWith(genes));
    const gametes = gameteDistribution(copies, 'ECA1', { mode });
    const chances = new Map(gametes.map(g => [sorted(g.variantIds).join('+'), g.probability]));
    expect(chances.size).toBe(4);
    [te1, te2, `${te1}+${te2}`, ''].forEach((key, i) => expect(chances.get(key)).toBeCloseTo(expected[i], 12));
    expect([...chances.values()].reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 12);
  });

  /** The first roll picks a copy, the second one below the rate of the map switches copies. */
  const rollPairs = [
    [0.1, 0.9],
    [0.9, 0.9],
    [0.1, 0],
    [0.9, 0],
  ];

  it('bred with a clear mate, gives each of the four gametes, the recombined ones too', () => {
    const pair = { sire: sireWith(opposite), dam: damWith(clear) };
    const seen = rollPairs.map((rolls, i) => {
      const gamete = sorted(
        produceGameteCopy(parentCopies(pair.sire), 'ECA1', rollsThenSeed(rolls, 1), { mode }).map(c => c.variantId),
      );
      const seed = 300 + i;
      const foal = foalOf(pair, seed, { rng: rollsThenSeed(rolls, seed) });
      const copies = foalCopies(foal);
      expect([sorted(copies.sire), copies.dam]).toEqual([gamete, []]);
      // "Neither" leaves no chromosome-1 block at all; "both" arrive together on one copy.
      expect(Object.hasOwn(foal.appearanceGenome.genome.chromosomes, 'ECA1')).toBe(gamete.length > 0);
      expect(irises(foal)).not.toEqual(tigerEyes);
      return gamete.join('+');
    });
    expect(seen.sort()).toEqual(['', te1, `${te1}+${te2}`, te2]);
  });

  it('bred with another such parent, can give a tiger-eyed foal without recombining', () => {
    const pair = { sire: sireWith(opposite), dam: damWith(opposite) };
    const foals = [
      [0.1, 0.9, 0.9, 0.9],
      [0.9, 0.9, 0.1, 0.9],
    ].map((rolls, i) => foalOf(pair, 310 + i, { rng: rollsThenSeed(rolls, 310 + i) }));
    for (const foal of foals) {
      const { sire, dam } = foalCopies(foal);
      expect(sorted([...sire, ...dam])).toEqual([te1, te2]);
      expect([sire.length, dam.length]).toEqual([1, 1]);
      expect(irises(foal)).toEqual(tigerEyes);
    }
  });

  it.each(carriers)('a saved parent with $label is read, bred, saved and read again', row => {
    const pair = { sire: sireWith(clear), dam: clone(damWith(row)) };
    const possible = gameteDistribution(parentCopies(pair.dam), 'ECA1', { mode }).map(g => sorted(g.variantIds).join());
    for (const seed of [401, 402, 403]) {
      const foal = foalOf(pair, seed);
      const copies = foalCopies(foal);
      expect(copies.sire).toEqual([]);
      expect(possible).toContain(sorted(copies.dam).join());
      const source = { colorGenotype: foal.colorGenotype, sex: foal.sex };
      const read = readAppearanceGenomeRecord(foal.appearanceGenome, source);
      expect(read.state).toBe('current');
      expect(read.record.genome).toEqual(foal.appearanceGenome.genome);
    }
  });
});

describe('what stays as it was', () => {
  /** The same horse with this genome in its hidden record, written by hand as a reader meets it. */
  const withStoredGenome = (row, genome) => ({
    ...row,
    appearanceGenome: {
      recordVersion: appearanceGenomeRecordVersion,
      status: 'genomeNative',
      sourceFingerprint: legacyGenotypeFingerprint(row.colorGenotype),
      sexChromosomes: genome.sexChromosomes,
      genome,
      unresolved: [],
      reconciliations: [],
      problems: [],
    },
  });
  const withStoredCopies = (row, genes) => withStoredGenome(row, withCopies(row.appearanceGenome.genome, genes));

  it('gives the ordinary eye to one of each variant when the copies are unknown', () => {
    const horse = horseWith(clear);
    const genome = clone(horse.appearanceGenome.genome);
    genome.chromosomes.ECA1 = {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [te1, te2].map(variantId => ({ ...call(variantId), dosage: 1 })),
      phaseResolution: 'UNRESOLVED',
    };
    expect(irises(horse)).not.toEqual(tigerEyes);
    expect(irises(withStoredGenome(horse, genome))).toEqual(irises(horse));
  });

  it('lets blue from white markings win over Tiger Eye, eye by eye', () => {
    const horse = withStoredCopies(horseWith(clear), twoTe1);
    const rightBlue = { eyes: { ...brownMasks.eyes, right: { iris: 'blue', sclera: 'ordinary', sources: [] } } };
    const eyes = eyesOf(horse, rightBlue);
    expect([eyes.left.visibleIris, eyes.right.visibleIris]).toEqual(['tigerEye', 'blue']);
    expect(eyes.right.baseIris).toBe('tigerEye');
  });

  it.each(carriers)('says nothing new in the paid result of a horse with $label', row => {
    const horse = { ...horseWith(clear), breedName: pasoFino, colorGeneticsTested: true };
    const answer = vetAppearanceView(horse);
    expect(answer.estimates.length).toBeGreaterThan(0);
    expect(vetAppearanceView(withStoredCopies(horse, row))).toEqual(answer);
  });
});

// Equoria-zmlf9 piece B: a new Paso Fino (a horse without parents) can have the gene.
const founderRows = founderTigerEyeRows['paso fino'];
const noGene = { label: 'no Tiger Eye', ...clear, tiger: false };
const founderCases = [carriers[0], carriers[1], twoTe1, opposite, noGene];
const geneCases = founderCases.slice(0, -1);

const sum = numbers => numbers.reduce((total, n) => total + n, 0);
const totalWeight = () => sum(founderRows.map(([weight]) => weight));
const copiesKey = (copyA, copyB) => JSON.stringify([copyA, copyB]);

/** A roll in the middle of the row with these copies, worked out from the table itself. */
function rollFor({ copyA, copyB }) {
  const at = founderRows.findIndex(([, a, b]) => copiesKey(a, b) === copiesKey(copyA, copyB));
  expect(at).toBeGreaterThanOrEqual(0);
  return (sum(founderRows.slice(0, at).map(([weight]) => weight)) + founderRows[at][0] / 2) / totalWeight();
}

const founderGenes = (breedName, rng) =>
  generateFounderAppearanceGenome({ breedName, breedGeneticProfile: profiles.get(pasoFino), sex: 'Mare', rng });

/** A seeded source whose read for the Tiger Eye row, the last one of the founder's genes, is `roll`. */
function rngWithRow(seed, roll) {
  const counted = countedRng(seed);
  founderGenes(pasoFino, counted);
  const source = seededRng(seed);
  let reads = 0;
  return () => {
    const value = source();
    reads += 1;
    return reads === counted.draws ? roll : value;
  };
}

/** A new Paso Fino as the game would make it, in the given row. */
function bornInRow(genes, { sex = 'Mare', seed = 42 } = {}) {
  return foundBirthAppearance(founderInput(pasoFino, sex, seed, { rng: rngWithRow(seed, rollFor(genes)) }));
}

const savedFounder = (genes, { sex = 'Mare', seed = 42 } = {}) =>
  clone(rowOf(bornInRow(genes, { sex, seed }), { id: seed, sex, breedName: pasoFino }));

const founderCall = variantId => ({
  ...call(variantId),
  provenanceLabel: { unitId: variantId, evidenceBasis: 'documented', reason: null, rulingRef: 'Q-DESK-969' },
});

const neverCalled = () => {
  throw new Error('the random source must not be read');
};

describe('the founder rows for Tiger Eye', () => {
  it('are of one breed, for which both variants are documented, and are not also carrier rates', () => {
    expect(Object.keys(founderTigerEyeRows)).toEqual(['paso fino']);
    for (const id of [te1, te2]) {
      expect(evaluateBreedProvenance(id, pasoFino).eligible).toBe(true);
      expect(getApprovedFounderCarrierRate(id, pasoFino)).toBeNull();
    }
  });

  it('are these five genotypes and no other: no TE2/TE2 and none with both on one copy', () => {
    const named = founderRows.map(([, copyA, copyB]) => copiesKey(copyA, copyB));
    expect(named.sort()).toEqual(founderCases.map(row => copiesKey(row.copyA, row.copyB)).sort());
  });

  // Each check is true or false before `expect`, so a failure prints no weight.
  it('have positive whole weights, and the rows with the gene stay together within the ceiling', () => {
    const ceiling = { horses: 1, of: 200 }; // Q-DESK-969 A
    const whole = founderRows.every(([weight]) => Number.isSafeInteger(weight) && weight > 0);
    const withGene = sum(founderRows.filter(([, a, b]) => a.length + b.length > 0).map(([weight]) => weight));
    const within = withGene * ceiling.of <= totalWeight() * ceiling.horses;
    expect({ everyWeightIsAPositiveWholeNumber: whole, combinedShareIsWithinTheCeiling: within }).toEqual({
      everyWeightIsAPositiveWholeNumber: true,
      combinedShareIsWithinTheCeiling: true,
    });
  });
});

describe('the founder draw for Tiger Eye', () => {
  it.each(founderCases)('gives $label for a roll inside its row, on these copies', row => {
    expect(drawFounderTigerEye(pasoFino, () => rollFor(row))).toEqual({ copyA: row.copyA, copyB: row.copyB });
  });

  it('changes row exactly at each edge and covers the whole range', () => {
    const at = roll => drawFounderTigerEye(pasoFino, () => roll);
    const copiesOf = ([, copyA, copyB]) => ({ copyA, copyB });
    let edge = 0;
    for (let i = 0; i < founderRows.length - 1; i++) {
      edge += founderRows[i][0];
      expect(at((edge - 0.5) / totalWeight())).toEqual(copiesOf(founderRows[i]));
      expect(at((edge + 0.5) / totalWeight())).toEqual(copiesOf(founderRows[i + 1]));
    }
    expect(at(0)).toEqual(copiesOf(founderRows[0]));
    expect(at(1 - Number.EPSILON / 2)).toEqual(copiesOf(founderRows.at(-1)));
  });

  it('reads the random source once, ignores case and spaces in the name, and refuses a bad value', () => {
    let reads = 0;
    const drawn = drawFounderTigerEye('  paso FINO ', () => {
      reads++;
      return 0.5;
    });
    expect([drawn === null, reads]).toEqual([false, 1]);
    for (const value of [1, -0.01, NaN, undefined]) {
      expect(() => drawFounderTigerEye(pasoFino, () => value)).toThrow(RangeError);
    }
  });

  it('gives no other breed the gene and never reads its random source', () => {
    const others = [...profiles.keys()].filter(name => name !== pasoFino);
    expect(others.length).toBeGreaterThan(300);
    const genome = horseWith(clear).appearanceGenome.genome;
    for (const name of [...others, 'constructor', '', null, undefined]) {
      expect([name, drawFounderTigerEye(name, neverCalled)]).toEqual([name, null]);
      const same = clone(genome);
      addFounderTigerEye(same, name, neverCalled);
      expect(same).toEqual(genome);
    }
  });

  it('stays out of the horses barrel until the cutover', async () => {
    const barrel = await import('../index.mjs');
    for (const name of ['drawFounderTigerEye', 'founderTigerEyeRows', 'addFounderTigerEye']) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});

describe('the genes of a new Paso Fino', () => {
  it.each(founderCases)('hold $label, labelled and phased', row => {
    const { genome, carrierDraws } = founderGenes(pasoFino, rngWithRow(7, rollFor(row)));
    expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
    expect(carrierDraws).toEqual([]);
    if (row === noGene) {
      expect(Object.hasOwn(genome.chromosomes, 'ECA1')).toBe(false);
      return;
    }
    expect(genome.chromosomes.ECA1).toEqual({
      copies: [
        { copyId: 'A', phasedVariants: row.copyA.map(founderCall) },
        { copyId: 'B', phasedVariants: row.copyB.map(founderCall) },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    });
  });

  // The other genes and their copies are drawn first and in the same order as before.
  it('take one more read than a breed without the gene, and it is the last: nothing else moves', () => {
    let compared = 0;
    for (let seed = 0; seed < 100; seed++) {
      const plainRng = countedRng(seed);
      const plain = founderGenes('Bashkir horse', plainRng);
      if (plain.provenanceAdjustments.length > 0) {
        continue;
      }
      const pasoRng = countedRng(seed);
      founderGenes(pasoFino, pasoRng);
      expect(pasoRng.draws).toBe(plainRng.draws + 1);
      const { genome } = founderGenes(pasoFino, rngWithRow(seed, rollFor(opposite)));
      const { ECA1: tiger, ...chromosomes } = genome.chromosomes;
      expect(variantsOn(tiger)).toEqual([opposite.copyA, opposite.copyB]);
      expect({ ...genome, chromosomes }).toEqual(plain.genome);
      compared++;
    }
    expect(compared).toBeGreaterThan(20);
  });

  it.each([
    ['one copy', ['TRPM1_LP'], []],
    ['the other copy', [], ['TRPM1_LP']],
    ['both copies', ['TRPM1_LP'], ['TRPM1_LP']],
  ])('keep Leopard on %s of chromosome 1, with the new gene beside it', (_label, lpA, lpB) => {
    const leopard = withCopies(horseWith(clear).appearanceGenome.genome, { copyA: lpA, copyB: lpB });
    for (const row of founderCases) {
      const genome = clone(leopard);
      addFounderTigerEye(genome, pasoFino, () => rollFor(row));
      expect(variantsOn(genome.chromosomes.ECA1)).toEqual([
        [...lpA, ...row.copyA],
        [...lpB, ...row.copyB],
      ]);
      expect(genome.chromosomes.ECA1.phaseResolution).toBe('RESOLVED');
      expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
      expect(buildGenomeNativeRecord(genome).status).toBe('built');
    }
  });
});

describe('a new Paso Fino with Tiger Eye, and its foals', () => {
  it.each(geneCases)('with $label is born new and saved, and nothing a player sees says so', row => {
    const born = bornInRow(row);
    const plain = bornInRow(noGene);
    expect([born.source, born.fallbackReason]).toEqual(['new', null]);
    expect(Object.keys(born.colorGenotype).filter(locus => locus.includes('SLC24A5'))).toEqual([]);
    for (const field of ['colorGenotype', 'phenotype', 'appearanceTendencies']) {
      expect(born[field]).toEqual(plain[field]);
    }
    const horse = savedFounder(row);
    expect(variantsOn(horse.appearanceGenome.genome.chromosomes.ECA1)).toEqual([row.copyA, row.copyB]);
    const without = savedFounder(noGene);
    expect(irises(without)).not.toEqual(tigerEyes);
    expect(irises(horse)).toEqual(row.tiger ? tigerEyes : irises(without));
    const paid = saved => vetAppearanceView({ ...saved, breedName: pasoFino, colorGeneticsTested: true });
    expect(paid(horse)).toEqual(paid(without));
  });

  const seeds = Array.from({ length: 32 }, (_, i) => 500 + i);

  /** What each side gives the foals of a new mare and a new stallion, as "sire|dam". */
  function passedOn(damGenes, sireGenes) {
    const pair = { sire: savedFounder(sireGenes, { sex: 'Stallion', seed: 41 }), dam: savedFounder(damGenes) };
    const seen = seeds.map(seed => {
      const foal = foalOf(pair, seed);
      const { sire, dam } = foalCopies(foal);
      // Tiger only with a variant from each side, so one on each copy.
      expect(irises(foal).join() === tigerEyes.join()).toBe(sire.length > 0 && dam.length > 0);
      return `${sire.join('+')}|${dam.join('+')}`;
    });
    return [...new Set(seen)].sort();
  }

  const gametesOf = new Map([
    [carriers[0], ['', te1]],
    [carriers[1], ['', te2]],
    [twoTe1, [te1]],
    [opposite, [te1, te2]],
  ]);

  it.each(geneCases)('with $label passes it to the foals of a mate without it', row => {
    expect(passedOn(row, noGene)).toEqual(
      gametesOf
        .get(row)
        .map(gamete => `|${gamete}`)
        .sort(),
    );
  });

  // Two parents with one TE2 each have TE2/TE2 foals, which no new horse is.
  it.each(geneCases)('with $label and a second such horse has every foal their copies allow', row => {
    const each = gametesOf.get(row);
    expect(passedOn(row, row)).toEqual(each.flatMap(sire => each.map(dam => `${sire}|${dam}`)).sort());
  });
});
