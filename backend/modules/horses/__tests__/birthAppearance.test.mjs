/**
 * Equoria-8xxnf.20: one function makes a newborn's finished coat. Everything it
 * returns (old genes, what the horse shows, hidden genes, hidden values) agrees, and
 * when the new genetics refuses or fails the same call gives today's result, so no
 * birth or purchase is lost.
 *
 * Owner rulings: Q-DESK-1097 A and Q-DESK-1100 A (a coat is fixed at birth), Q-DESK-1123 A
 * (today's marking words), Q-DESK-1143 A (marks a breed leaves out), Q-DESK-496 (hidden
 * Mushroom in Falabellas), Q-DESK-1052 A (every shade a breed carries stays reachable),
 * Q-DESK-1252 A (leopard spotting is inherited with family likeness).
 *
 * Real code, the real breed files, seeded random sources, no database. The only spy
 * listens to the real logger and changes nothing.
 */

import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { createHash } from 'node:crypto';
import { foalBirthAppearance, foundBirthAppearance } from '../services/birthAppearance.mjs';
import { buildAppearanceGenomeRecord, readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  quarantinedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { buildFoundationOrdinaryWhite, ordinaryWhiteLabelsOf } from '../services/appearanceMarkingRecord.mjs';
import { agoutiBandOf } from '../services/appearanceTendencyModel.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateMarkings, inheritMarkings, limitFaceToSex } from '../services/markingGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import logger from '../../../utils/logger.mjs';
import {
  breakingRng,
  breedIdOf,
  countedRng,
  foalInput,
  foalsOf,
  founderInput,
  founderPair,
  olderHorse,
  rowOf,
} from './birthAppearanceTestUtils.mjs';
import { thirteenNames } from './leopardSpellings.mjs';

const resultKeys = [
  'appearanceGenome',
  'appearanceTendencies',
  'colorGenotype',
  'fallbackReason',
  'phenotype',
  'source',
];
const phenotypeKeys = [
  'advancedMarkings',
  'colorName',
  'faceMarking',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'hasTobiano',
  'isAppaloosa',
  'isBrindle',
  'isFemaleOnly',
  'isGrey',
  'isRoan',
  'isWhite',
  'legMarkings',
  'modifiers',
  'shade',
];
const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];
const seeds = count => Array.from({ length: count }, (_, i) => i + 1);

/** A coat the game can store and show, whichever way it was made. */
function expectCompleteCoat(birth) {
  expect(Object.keys(birth).sort()).toEqual(resultKeys);
  // A horse drawn with a leopard pattern, or born to a family that leans, keeps a record for its own foals
  // (Q-DESK-1252). Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 (R2; it authorises this change and
  // the one below). Old contract: a loose familyWhite key, on foals only. New: the versioned record, and a leopard
  // founder has it too, leaning neither way.
  const { leopardFamily, ...shown } = birth.phenotype;
  expect(Object.keys(shown).sort()).toEqual(phenotypeKeys);
  const leopard = thirteenNames.includes(birth.phenotype.colorName);
  if (leopard || leopardFamily !== undefined) {
    expect(leopardFamily).toEqual({ version: 1, familyWhite: expect.any(Number) });
    expect(Math.abs(leopardFamily.familyWhite)).toBeLessThanOrEqual(1);
    expect(leopard || leopardFamily.familyWhite !== 0).toBe(true);
  }
  expect(birth.phenotype.colorName).toMatch(/^[A-Z]/);
  expect(birth.phenotype.colorName).not.toBe('Unknown');
  expect(Object.keys(birth.phenotype.legMarkings).sort()).toEqual(legNames);
  expect(Object.keys(birth.colorGenotype).length).toBeGreaterThan(10);
  expect(birth.appearanceGenome).toBeTruthy();
  expect(birth.appearanceTendencies).toBeTruthy();
}

function expectNew(birth) {
  expect(birth).toMatchObject({ source: 'new', fallbackReason: null });
  expectCompleteCoat(birth);
}

function expectFallback(birth, reason) {
  expect(birth).toMatchObject({ source: 'fallback', fallbackReason: reason });
  expectCompleteCoat(birth);
}

function expectBothRecordsCurrent(birth, sex) {
  const stored = JSON.parse(JSON.stringify(birth));
  for (const { appearanceGenome, colorGenotype, appearanceTendencies } of [birth, stored]) {
    expect(readAppearanceGenomeRecord(appearanceGenome, { colorGenotype, sex }).state).toBe('current');
    expect(appearanceGenome.status).toBe('genomeNative');
    const read = readAppearanceTendencyRecord(appearanceTendencies);
    expect(read.state).toBe('current');
    expect(Object.keys(read).filter(key => key.startsWith('ignored') && read[key].length > 0)).toEqual([]);
    for (const block of ['pigment', 'ordinaryWhite', 'hair']) {
      expect(read.record[block].status).toBe('current');
    }
  }
}

/** The face and leg words the stored mask reads as. */
function wordsOfMask({ appearanceTendencies }) {
  const { face, legs } = ordinaryWhiteLabelsOf(appearanceTendencies.development);
  return {
    faceMarking: face.legacyTerm,
    legMarkings: Object.fromEntries(legNames.map(leg => [leg, legs[leg].legacyTerm])),
  };
}
const wordsOf = ({ phenotype: { faceMarking, legMarkings } }) => ({ faceMarking, legMarkings });

const morganPair = founderPair('Morgan', 0x200);

describe('a finished coat', () => {
  it.each(['Stallion', 'Mare', 'Colt', 'Filly'])('a %s founder: new, complete, both records current', sex => {
    for (const seed of seeds(20)) {
      const birth = foundBirthAppearance(founderInput('Morgan', sex, seed));
      expectNew(birth);
      expectBothRecordsCurrent(birth, sex);
      expect(wordsOfMask(birth)).toEqual(wordsOf(birth));
    }
  });

  it.each(['Colt', 'Filly'])('a %s: new, complete, both records current', sex => {
    for (const birth of foalsOf('Morgan', morganPair, 20, 0x210, { sex })) {
      expectNew(birth);
      expectBothRecordsCurrent(birth, sex);
      expect(wordsOfMask(birth)).toEqual(wordsOf(birth));
    }
  });

  it('a founder’s stored white is the one its markings were made with', () => {
    for (const seed of seeds(10)) {
      const { breedGeneticProfile, hiddenRng } = founderInput('Morgan', 'Mare', seed);
      const { colorGenotype, phenotype, appearanceTendencies } = foundBirthAppearance(
        founderInput('Morgan', 'Mare', seed),
      );
      const { ordinaryWhite, development } = appearanceTendencies;
      const { markingBias } = breedGeneticProfile;
      // The hidden source is first used for the white, and only once.
      expect({ ordinaryWhite, development }).toEqual(
        buildFoundationOrdinaryWhite({ markingBias, colorGenotype, liveMarkings: phenotype, rng: hiddenRng }),
      );
    }
  });

  it('the same seeds give the same coat, and the parents are not changed', () => {
    const before = JSON.stringify(morganPair);
    const twice = [1, 2].map(() => foalBirthAppearance(foalInput('Morgan', morganPair, 0x220)));
    expect(twice[0]).toEqual(twice[1]);
    expect(JSON.stringify(morganPair)).toBe(before);
    const founders = [1, 2].map(() => foundBirthAppearance(founderInput('Morgan', 'Mare', 0x221)));
    expect(founders[0]).toEqual(founders[1]);
  });

  it('a curly American Bashkir Curly founder is new, not a fallback', () => {
    let curly = 0;
    for (const seed of seeds(40)) {
      const birth = foundBirthAppearance(founderInput('American Bashkir Curly', 'Mare', seed));
      expectNew(birth);
      curly += birth.appearanceGenome.genome.chromosomes.ECA11 ? 1 : 0;
    }
    expect(curly).toBeGreaterThan(0);
  });
});

describe('two random sources: live rolls and hidden values never mix', () => {
  /** The same live seed with 25 different hidden seeds. */
  const withHiddenSeeds = birthOf =>
    seeds(25).map(hidden => {
      const [rng, hiddenRng] = [countedRng(0x230), countedRng(hidden)];
      const birth = birthOf({ rng, hiddenRng });
      expectNew(birth);
      expect(hiddenRng.draws).toBeGreaterThan(0);
      return { birth, draws: rng.draws };
    });
  const different = values => new Set(values.map(value => JSON.stringify(value))).size;
  const expectHiddenValuesVary = births => {
    for (const part of ['values', 'pigment', 'ordinaryWhite', 'development', 'hair']) {
      expect(different(births.map(({ birth }) => birth.appearanceTendencies[part]))).toBe(births.length);
    }
  };

  it('a founder’s genes and everything it shows come from the live source alone', () => {
    const births = withHiddenSeeds(sources => foundBirthAppearance(founderInput('Morgan', 'Mare', 1, sources)));
    expect(different(births.map(({ birth }) => [birth.colorGenotype, birth.phenotype]))).toBe(1);
    expect(different(births.map(({ birth }) => birth.appearanceGenome))).toBe(1);
    expect(different(births.map(({ draws }) => draws))).toBe(1);
    expectHiddenValuesVary(births);
  });

  it.each(['Morgan', 'Kladruber'])(
    '%s: a foal’s genes, flags and other markings come from the live source alone',
    breedName => {
      // Of its genes, only the spelling of its Agouti pair follows its hidden black score.
      const live = ({ colorGenotype: { A_Agouti, ...genes }, phenotype }) => {
        const { colorName, faceMarking: _face, legMarkings: _legs, modifiers, ...shown } = phenotype;
        return [
          genes,
          splitAlleles(A_Agouti).filter(allele => allele === 'a').length,
          shown,
          modifiers.isSooty,
          // A grey's name is a live roll too.
          phenotype.isGrey ? colorName : null,
        ];
      };
      const pair = founderPair(breedName, 0x232);
      const births = withHiddenSeeds(sources => foalBirthAppearance(foalInput(breedName, pair, 1, sources)));
      expect(different(births.map(({ birth }) => live(birth)))).toBe(1);
      expect(different(births.map(({ draws }) => draws))).toBe(1);
      expectHiddenValuesVary(births);
    },
  );
});

describe('nothing the caller gives is dropped on the way', () => {
  it('a hidden Falabella Mushroom carrier passes the gene on (Q-DESK-496), and only with the breed name', () => {
    const carries = birth => splitAlleles(birth.colorGenotype.MFSD12_Mushroom).includes('M');
    const { sire, dam } = founderPair('Falabella', 0x240);
    const carrierSeed = seeds(400).find(seed => carries(foundBirthAppearance(founderInput('Falabella', 'Mare', seed))));
    expect(carrierSeed).toBeDefined();
    const carrier = rowOf(foundBirthAppearance(founderInput('Falabella', 'Mare', carrierSeed)), {
      ...dam,
      breedName: 'Falabella',
    });
    const foals = foalsOf('Falabella', { sire, dam: carrier }, 40, 0x241);
    foals.forEach(expectNew);
    expect(foals.some(carries)).toBe(true);
    for (const breedName of [undefined, null, '']) {
      const nameless = foalInput('Falabella', { sire, dam: carrier }, 0x242, { breedName });
      expectFallback(foalBirthAppearance(nameless), 'breedNameMissing');
    }
    expectFallback(
      foundBirthAppearance(founderInput('Falabella', 'Mare', 1, { breedName: undefined })),
      'breedNameMissing',
    );
  });

  it('the sparse mane and tail roll needs the breed name (Q-DESK-830 A)', () => {
    const rolled = ({ phenotype }) => typeof phenotype.advancedMarkings.sparseManeTailPresent;
    for (const [breedName, type] of [
      ['Appaloosa', 'boolean'],
      ['Morgan', 'undefined'],
    ]) {
      const pair = founderPair(breedName, 0x248);
      const births = [foundBirthAppearance(founderInput(breedName, 'Mare', 1)), ...foalsOf(breedName, pair, 5, 0x249)];
      births.forEach(expectNew);
      // Only a foal has a family, and only a leopard family has a lean.
      const leans = births.map(({ phenotype }) => (phenotype.leopardFamily?.familyWhite ?? 0) !== 0);
      expect(leans).toEqual(births.map((_, i) => breedName === 'Appaloosa' && i > 0));
      expect(births.map(rolled)).toEqual(births.map(() => type));
    }
  });

  it('a mark the breed leaves out stays only when the sire is of another breed (Q-DESK-1143 A)', () => {
    const { sire: _sire, dam } = founderPair('Bardigiano', 0x250);
    const blazeSeed = seeds(200).find(
      seed => foundBirthAppearance(founderInput('Morgan', 'Stallion', seed)).phenotype.faceMarking === 'blaze',
    );
    const morgan = rowOf(foundBirthAppearance(founderInput('Morgan', 'Stallion', blazeSeed)), {
      id: 9001,
      sex: 'Stallion',
      breedName: 'Morgan',
    });
    const facesWithSireOf = breedName => {
      const sire = { ...morgan, breedId: breedIdOf(breedName) };
      const foals = foalsOf('Bardigiano', { sire, dam }, 60, 0x251);
      foals.forEach(expectNew);
      return new Set(foals.map(({ phenotype }) => phenotype.faceMarking));
    };
    expect(facesWithSireOf('Morgan')).toContain('blaze');
    expect(facesWithSireOf('Bardigiano')).not.toContain('blaze');
  });

  it.each([
    ['the foal', input => ({ ...input, breedId: undefined }), 'breedIdMissing'],
    ['the sire', input => ({ ...input, sire: { ...input.sire, breedId: undefined } }), 'breedIdMissing'],
    ['the dam', input => ({ ...input, dam: { ...input.dam, breedId: null } }), 'breedIdMissing'],
    ['a text id', input => ({ ...input, breedId: '7' }), 'breedIdMissing'],
  ])('no whole breed id for %s goes to today’s path', (_who, change, reason) => {
    expectFallback(foalBirthAppearance(change(foalInput('Morgan', morganPair, 0x252))), reason);
  });

  it('a founder’s hidden values start from every average its breed has', () => {
    const bardigiano = foundBirthAppearance(founderInput('Bardigiano', 'Mare', 0x260)).appearanceTendencies;
    expect(new Set(Object.values(bardigiano.ordinaryWhite.provenance.regions))).toEqual(new Set(['breedPrior']));
    expect(Object.values(bardigiano.hair.provenance.axes)).toContain('breedEvidence');
    const nonius = foundBirthAppearance(founderInput('Nonius', 'Mare', 0x261)).appearanceTendencies;
    expect(Object.values(nonius.pigment.provenance.axes)).toContain('breedEvidence');
    // Two breeds whose rabicano input differs: it shows among the unmarked horses too.
    const [higher, lower] = ['Dutch Harness', 'Abaga'].map(breedName => {
      const liabilities = seeds(60)
        .map(seed => foundBirthAppearance(founderInput(breedName, 'Mare', seed)))
        .filter(({ phenotype }) => !phenotype.modifiers.isRabicano)
        .map(birth => birth.appearanceTendencies.pigment.breedingValues.rabicanoLiability);
      return liabilities.reduce((a, b) => a + b, 0) / liabilities.length;
    });
    expect(higher).toBeGreaterThan(lower + 1);
  });

  it('a parent whose gene arrangement is unknown has the same one for all its foals', () => {
    const { sire, dam } = founderPair('American Paint Horse', 0x264);
    const plainDam = olderHorse(dam, { E_Extension: 'E/E', TO_Tobiano: 'to/to' });
    /** The two genes lie close: both sit on one copy of the chromosome, or one on each. They rarely part. */
    const foalsWithBothOrNeither = id => {
      const carrier = { ...olderHorse(sire, { E_Extension: 'E/e', TO_Tobiano: 'TO/to' }), id };
      const foals = foalsOf('American Paint Horse', { sire: carrier, dam: plainDam }, 20, 0x265);
      foals.forEach(expectNew);
      return foals.filter(
        ({ colorGenotype: { E_Extension, TO_Tobiano } }) =>
          splitAlleles(E_Extension).includes('e') === splitAlleles(TO_Tobiano).includes('TO'),
      ).length;
    };
    const seen = new Set();
    for (const id of seeds(12)) {
      const together = foalsWithBothOrNeither(id);
      expect(Math.max(together, 20 - together)).toBeGreaterThanOrEqual(17);
      seen.add(together >= 17);
    }
    expect(seen.size).toBe(2);
  });

  it('a chestnut foal’s flaxen flag and hidden flaxen value agree', () => {
    const [sire, dam] = [morganPair.sire, morganPair.dam].map(row => olderHorse(row, { E_Extension: 'e/e' }));
    const foals = foalsOf('Morgan', { sire, dam }, 60, 0x266);
    foals.forEach(expectNew);
    const flags = foals.map(({ phenotype, appearanceTendencies }) => {
      expect(phenotype.colorName).toMatch(/Chestnut$/);
      expect(appearanceTendencies.values.flaxen >= 500).toBe(phenotype.modifiers.isFlaxen);
      return phenotype.modifiers.isFlaxen;
    });
    expect(new Set(flags).size).toBe(2);
  });

  it.each([
    ['a chestnut', 'n/n', 'Chestnut', { colorName: 'Light Chestnut', shade: 'standard' }],
    ['a cremello', 'Cr/Cr', 'Cremello', { colorName: 'Cremello', shade: 'light' }],
  ])('%s foal only has a shade its breed gives', (_what, Cr_Cream, color, expected) => {
    const breedName = 'American Quarter Horse';
    const { sire, dam } = founderPair(breedName, 0x26a);
    const [first, second] = [sire, dam].map(row => olderHorse(row, { E_Extension: 'e/e', Cr_Cream }));
    const pair = { sire: first, dam: second };
    const profile = foalInput(breedName, pair, 1).breedGeneticProfile;
    const breedGeneticProfile = { ...profile, shadeBias: { [color]: { light: 1 } } };
    const foals = foalsOf(breedName, pair, 20, 0x26b, { breedGeneticProfile });
    foals.forEach(expectNew);
    foals.forEach(({ phenotype }) => expect(phenotype).toMatchObject(expected));
  });

  it('a wild bay foal is written with a pair its breed lists', () => {
    const breedName = 'Baixadeiro';
    const { sire, dam } = founderPair(breedName, 0x267);
    const wildBay = row => {
      const older = olderHorse(row, { E_Extension: 'E/E', A_Agouti: 'A/A' });
      const { appearanceTendencies } = older;
      const values = { ...appearanceTendencies.values, bayBlackDistribution: 100 };
      return { ...older, appearanceTendencies: { ...appearanceTendencies, values } };
    };
    const profile = foalInput(breedName, { sire, dam }, 1).breedGeneticProfile;
    const allowedAlleles = { ...profile.allowedAlleles, A_Agouti: ['A/A', 'A+/A+'] };
    const breedGeneticProfile = { ...profile, allowedAlleles };
    const pair = { sire: wildBay(sire), dam: wildBay(dam) };
    const foals = foalsOf(breedName, pair, 20, 0x268, { breedGeneticProfile });
    foals.forEach(expectNew);
    const pairs = new Set(foals.map(({ colorGenotype }) => colorGenotype.A_Agouti));
    expect(pairs).toContain('A+/A+');
    expect(pairs).not.toContain('A+/A');
  });

  it('a parent whose hidden white has no mask counts as having none yet', () => {
    const { development: _development, ...tendencies } = morganPair.sire.appearanceTendencies;
    const sire = { ...morganPair.sire, appearanceTendencies: tendencies };
    for (const birth of foalsOf('Morgan', { ...morganPair, sire }, 5, 0x269)) {
      expectNew(birth);
      expect(birth.appearanceTendencies.ordinaryWhite).toMatchObject({
        status: 'quarantined',
        problems: [{ code: 'parentOrdinaryWhiteNotCurrent' }],
      });
    }
  });

  it('foals of inbred parents vary less than the same seeds without relatedness', () => {
    /** How far the foals' hidden breeding values lie apart, per block. */
    const spread = relatedness => {
      const foals = foalsOf('Morgan', morganPair, 60, 0x262, { relatedness });
      foals.forEach(expectNew);
      return ['pigment', 'ordinaryWhite', 'hair'].map(block => {
        const rows = foals.map(foal => Object.values(foal.appearanceTendencies[block].breedingValues));
        return rows[0].reduce((sum, _value, trait) => {
          const values = rows.map(row => row[trait]);
          const mean = values.reduce((a, b) => a + b, 0) / values.length;
          return sum + values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
        }, 0);
      });
    };
    const inbred = spread({ sireInbreeding: 0.9, damInbreeding: 0.9 });
    const unrelated = spread(undefined);
    inbred.forEach((variance, block) => expect(variance).toBeLessThan(unrelated[block] / 2));
  });

  it('a Fjord foal’s pangare follows its parents, not its flag: the breed average is no share', () => {
    const foals = foalsOf('Fjord horse', founderPair('Fjord horse', 0x270), 60, 0x271);
    foals.forEach(expectNew);
    const disagrees = ({ phenotype, appearanceTendencies }) =>
      phenotype.modifiers.hasPangare !== appearanceTendencies.values.pangare >= 600;
    expect(foals.some(disagrees)).toBe(true);
    // A trait whose average is a share agrees with the flag in every foal.
    const sooty = foals.map(foal => [foal.phenotype.modifiers.isSooty, foal.appearanceTendencies.values.sooty]);
    const [shown, notShown] = [true, false].map(flag => sooty.filter(([is]) => is === flag).map(([, v]) => v));
    expect(Math.min(...shown)).toBeGreaterThan(Math.max(...notShown));
  });

  it('an Abaga foal is never bay, and a Haflinger foal never holds a wild bay score', () => {
    for (const birth of foalsOf('Abaga', founderPair('Abaga', 0x280), 40, 0x281)) {
      expectNew(birth);
      expect(getBaseColor(birth.colorGenotype)).not.toMatch(/bay/i);
      expect(agoutiBandOf(birth.appearanceTendencies.values.bayBlackDistribution)).toBe('At');
    }
    // Parents pushed to the wild bay side by hand: the breed's own list still holds.
    const { sire, dam } = founderPair('Haflinger', 0x282);
    const pushed = Object.fromEntries(
      Object.entries({ sire, dam }).map(([role, parent]) => [
        role,
        {
          ...parent,
          appearanceTendencies: {
            ...parent.appearanceTendencies,
            values: { ...parent.appearanceTendencies.values, bayBlackDistribution: 200 },
          },
        },
      ]),
    );
    for (const birth of foalsOf('Haflinger', pushed, 40, 0x283)) {
      expect(agoutiBandOf(birth.appearanceTendencies.values.bayBlackDistribution)).not.toBe('A+');
    }
  });
});

describe('the name follows the genes', () => {
  it('Eden White never changes the base color, and stays in the stored genes (q420)', () => {
    const [sire, dam] = [morganPair.sire, morganPair.dam].map(row => olderHorse(row, { E_Extension: 'e/e' }));
    const carrier = olderHorse(dam, { E_Extension: 'e/e', EDXW: 'EDXW1/n' });
    const { breedGeneticProfile: profile } = foalInput('Morgan', morganPair, 1);
    const allowedAlleles = { ...profile.allowedAlleles, EDXW: ['n/n', 'EDXW1/n'] };
    const breedGeneticProfile = { ...profile, allowedAlleles };
    const foals = foalsOf('Morgan', { sire, dam: carrier }, 20, 0x290, { breedGeneticProfile });
    foals.forEach(expectNew);
    foals.forEach(({ phenotype }) => expect(phenotype.colorName).toMatch(/Chestnut$/));
    expect(new Set(foals.map(({ colorGenotype }) => colorGenotype.EDXW))).toEqual(new Set(['n/n', 'EDXW1/n']));
  });

  it('a brindle foal is named for its brindle, whatever its base color', () => {
    // Equoria-nmnbp (owner ruling Q-DESK-1207 B): the Noriker is no longer brindle and the Quarter Horse is.
    const { sire, dam } = founderPair('American Quarter Horse', 0x292);
    const pair = { sire: olderHorse(sire, {}), dam: olderHorse(dam, { BR1_Brindle1: 'BR1/n' }) };
    const foals = foalsOf('American Quarter Horse', pair, 20, 0x293);
    foals.forEach(expectNew);
    const brindles = foals.filter(({ phenotype }) => phenotype.isBrindle);
    expect(brindles.length).toBeGreaterThan(0);
    brindles.forEach(({ phenotype }) => expect(phenotype.colorName).toBe('Brindle'));
  });

  it('a gene the breed’s file does not name still counts when the foal has it', () => {
    const genes = { E_Extension: 'e/e', Cr_Cream: 'Cr/Cr', Sdp_Snowdrop: 'sdp/sdp' };
    const { sire, dam } = founderPair('American Quarter Horse', 0x294);
    const pair = { sire: olderHorse(sire, genes), dam: olderHorse(dam, { ...genes, Cr_Cream: 'n/n' }) };
    const [foal] = foalsOf('American Quarter Horse', pair, 1, 0x295);
    expectNew(foal);
    expect(foal.colorGenotype.Sdp_Snowdrop).toBe('sdp/sdp');
    expect(foal.phenotype.colorName).toMatch(/Snowdrop/);
  });
});

describe('today’s path', () => {
  let warnings;
  beforeEach(() => {
    warnings = jest.spyOn(logger, 'warn');
  });
  const fallbackWarnings = () =>
    warnings.mock.calls.filter(([message]) => String(message).includes('fell back to old inheritance'));

  /** One warning: the reason and the parents' ids, and no gene, score or error text. */
  function expectOneWarning(reason, { sire, dam } = {}) {
    const calls = fallbackWarnings();
    expect(calls).toHaveLength(1);
    const text = JSON.stringify(calls[0]);
    expect(text).toContain(reason);
    if (sire && dam) {
      expect(text).toContain(String(sire.id));
      expect(text).toContain(String(dam.id));
    }
    expect(text).not.toMatch(/[A-Za-z0-9+]+\/[A-Za-z0-9+]+|_|broke|\d\.\d/);
  }

  const abagaPair = founderPair('Abaga', 0x300);
  const withTendencies = (parent, appearanceTendencies) => ({ ...parent, appearanceTendencies });
  const { pigment: _pigment, ...noPigment } = abagaPair.dam.appearanceTendencies;
  it.each([
    ['no hidden record', null, 'tendencyRecordUnusable'],
    [
      'a quarantined record',
      quarantinedTendencyRecord('inherited', [{ code: 'parentNotCurrent' }]),
      'tendencyRecordUnusable',
    ],
    ['no pigment block', noPigment, 'pigmentUnknown'],
  ])('a parent with %s: today’s coat, and an Abaga foal is never bay', (_what, stored, reason) => {
    const pair = { sire: abagaPair.sire, dam: withTendencies(abagaPair.dam, stored) };
    for (const birth of foalsOf('Abaga', pair, 30, 0x301)) {
      expectFallback(birth, reason);
      expect(getBaseColor(birth.colorGenotype)).not.toMatch(/bay/i);
    }
  });

  it.each([
    ['an empty genotype', pair => ({ ...pair, dam: { ...pair.dam, colorGenotype: {} } }), 'parentGenomeUnusable'],
    ['no genotype', pair => ({ ...pair, sire: { ...pair.sire, colorGenotype: null } }), 'parentGenomeUnusable'],
    ['no row for the dam', pair => ({ ...pair, dam: null }), 'parentMissing'],
    ['no row for the sire', pair => ({ ...pair, sire: undefined }), 'parentMissing'],
  ])('%s: a complete coat and one warning', (_what, change, reason) => {
    const pair = change(morganPair);
    expectFallback(foalBirthAppearance(foalInput('Morgan', pair, 0x310)), reason);
    expectOneWarning(reason, pair);
  });

  it('no sex: a complete coat for a foal and a founder', () => {
    expectFallback(foalBirthAppearance(foalInput('Morgan', morganPair, 0x311, { sex: null })), 'foalSexUnknown');
    expectOneWarning('foalSexUnknown', morganPair);
    warnings.mockClear();
    expectFallback(foundBirthAppearance(founderInput('Morgan', undefined, 0x312)), 'founderSexUnknown');
    expectOneWarning('founderSexUnknown');
  });

  it('a parent whose stored genome is gone is rebuilt from its genes, not refused', () => {
    const dam = { ...morganPair.dam, appearanceGenome: null };
    expectNew(foalBirthAppearance(foalInput('Morgan', { ...morganPair, dam }, 0x313)));
    expect(fallbackWarnings()).toEqual([]);
  });

  it('a normal birth warns of nothing', () => {
    foalsOf('Morgan', morganPair, 5, 0x314).forEach(expectNew);
    expect(fallbackWarnings()).toEqual([]);
  });

  /** The live random source fails once, at every place in turn. */
  function expectEveryLiveFailureFallsBack(birthWith, pair) {
    const whole = countedRng(0x320);
    expectNew(birthWith(whole));
    expect(whole.draws).toBeGreaterThan(10);
    for (let place = 1; place <= whole.draws; place++) {
      warnings.mockClear();
      const birth = birthWith(breakingRng(0x320, draw => draw === place));
      expectFallback(birth, birth.fallbackReason);
      expectOneWarning(birth.fallbackReason, pair);
    }
  }

  it('a founder: the live source fails at each draw in turn', () => {
    expectEveryLiveFailureFallsBack(rng => foundBirthAppearance(founderInput('Morgan', 'Mare', 0x320, { rng })));
  });

  it('a foal: the live source fails at each draw in turn', () => {
    expectEveryLiveFailureFallsBack(
      rng => foalBirthAppearance(foalInput('Morgan', morganPair, 0x320, { rng })),
      morganPair,
    );
  });

  it('a foal: the hidden source fails for good at each draw in turn', () => {
    const seed = 0x330;
    const whole = countedRng(seed);
    expectNew(foalBirthAppearance(foalInput('Morgan', morganPair, seed, { hiddenRng: whole })));
    const seen = new Set();
    for (let usable = 0; usable < whole.draws; usable++) {
      const hiddenRng = breakingRng(seed, draw => draw > usable);
      const birth = foalBirthAppearance(foalInput('Morgan', morganPair, seed, { hiddenRng }));
      expectCompleteCoat(birth);
      const { state, record } = readAppearanceTendencyRecord(birth.appearanceTendencies);
      if (birth.source === 'new') {
        // One failed white block is no reason to throw the genes away.
        expect(state).toBe('current');
        expect(record.pigment.status).toBe('current');
        seen.add(record.ordinaryWhite.status);
        if (record.ordinaryWhite.status === 'current') {
          expect(wordsOfMask(birth)).toEqual(wordsOf(birth));
        }
      } else {
        expect(state).toBe('quarantined');
        seen.add('fallback');
      }
    }
    expect([...seen].sort()).toEqual(['fallback', 'quarantined']);
  });

  describe('is exactly what the game does now', () => {
    /** foalingService.mjs, written out: genes, name (with the parents, Q-DESK-1252), markings, face limit. */
    function gameFoal({ sire, dam, breedName, breedGeneticProfile, sex, rng }) {
      const colorGenotype =
        sire?.colorGenotype && dam?.colorGenotype
          ? inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, breedGeneticProfile, rng)
          : generateGenotype(breedGeneticProfile, rng);
      const baseColor = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, rng, { sire, dam });
      const args = [breedGeneticProfile, baseColor.colorName, rng, colorGenotype];
      const markings =
        sire?.phenotype && dam?.phenotype
          ? inheritMarkings(
              sire.phenotype,
              dam.phenotype,
              ...args,
              { sire: sire.colorGenotype, dam: dam.colorGenotype },
              breedName,
            )
          : generateMarkings(...args, sex, breedName, [sire?.phenotype, dam?.phenotype]); // Q-DESK-1315 A
      return { colorGenotype, phenotype: { ...baseColor, ...limitFaceToSex(markings, breedGeneticProfile, sex) } };
    }

    // The input is refused before the first draw, so both sides see the same draws.
    it.each([
      ['two whole parents', pair => pair],
      [
        'parents with W20 and a blaze',
        pair =>
          Object.fromEntries(
            Object.entries(pair).map(([role, row]) => [
              role,
              {
                ...row,
                colorGenotype: { ...row.colorGenotype, W_DominantWhite: 'W20/w' },
                phenotype: { ...row.phenotype, faceMarking: 'blaze' },
              },
            ]),
          ),
      ],
      ['a dam without markings', ({ sire, dam }) => ({ sire, dam: { ...dam, phenotype: null } })],
      ['a sire without genes', ({ sire, dam }) => ({ sire: { ...sire, colorGenotype: null }, dam })],
      ['a dam with empty genes', ({ sire, dam }) => ({ sire, dam: { ...dam, colorGenotype: {} } })],
      ['one parent', ({ dam }) => ({ sire: null, dam })],
      ['no parent rows at all', () => ({ sire: null, dam: null })],
    ])('a foal of %s', (_what, change) => {
      const relatedness = { sireInbreeding: 0.5, damInbreeding: 0.25 };
      for (const breedName of ['Morgan', 'Bardigiano', 'Appaloosa', 'Konik', 'Abaga']) {
        const pair = change(founderPair(breedName, 0x340));
        for (const seed of seeds(20)) {
          const birth = foalBirthAppearance(foalInput(breedName, pair, seed, { relatedness, breedId: undefined }));
          expect(birth.source).toBe('fallback');
          const { sex, breedGeneticProfile, rng } = foalInput(breedName, pair, seed);
          const game = gameFoal({ ...pair, breedName, breedGeneticProfile, sex, rng });
          expect(birth).toMatchObject(game);
          expect(birth.appearanceGenome).toEqual(buildAppearanceGenomeRecord(game.colorGenotype, sex));
          const tendencies = buildInheritedTendencyRecord({
            sireTendencies: pair.sire?.appearanceTendencies ?? null,
            damTendencies: pair.dam?.appearanceTendencies ?? null,
            rng: foalInput(breedName, pair, seed).hiddenRng,
            relatedness,
            ...game,
          });
          expect(birth.appearanceTendencies).toEqual(tendencies);
        }
      }
    });

    // The live source fails on its first draw, so the new genetics stops before it has drawn anything.
    it.each([
      ['Bardigiano', 'Mare'],
      ['Appaloosa', 'Stallion'],
    ])('a %s founder, %s', (breedName, sex) => {
      for (const seed of seeds(20)) {
        const { breedGeneticProfile, rng, hiddenRng } = founderInput(breedName, sex, seed);
        const colorGenotype = generateGenotype(breedGeneticProfile, rng);
        const baseColor = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, rng);
        const markings = generateMarkings(breedGeneticProfile, baseColor.colorName, rng, colorGenotype, sex, breedName);
        const phenotype = { ...baseColor, ...limitFaceToSex(markings, breedGeneticProfile, sex) };
        const failing = breakingRng(seed, draw => draw === 1);
        const birth = foundBirthAppearance(founderInput(breedName, sex, seed, { rng: failing }));
        expect(birth).toMatchObject({ source: 'fallback', colorGenotype });
        expect(birth.phenotype).toEqual(phenotype);
        expect(birth.appearanceTendencies).toEqual(
          buildBreedSeedTendencyRecord({
            breedMeans: breedGeneticProfile.appearanceTendencyMeans,
            colorGenotype,
            rabicanoPrevalence: breedGeneticProfile.booleanModifiersPrevalence.rabicano,
            pigmentPriorScores: breedGeneticProfile.pigmentPriorScores,
            markingBias: breedGeneticProfile.markingBias,
            phenotype,
            hairPriorScores: breedGeneticProfile.hairPriorScores,
            rng: hiddenRng,
          }),
        );
      }
    });

    it('a breed without a profile still gives a complete coat', () => {
      expectFallback(
        foundBirthAppearance(founderInput('No such breed', 'Mare', 1, { breedGeneticProfile: null })),
        'tendencyRecordUnusable',
      );
    });
  });
});

describe('the ready white both hidden builders accept', () => {
  const colorGenotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };
  const phenotype = {
    colorName: 'Standard Bay',
    faceMarking: 'star',
    legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'none', hindRight: 'coronet' },
    modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
  };
  const derived = value => ({ value, status: 'derived' });
  const breedInputs = {
    breedMeans: {
      modelVersion: 1,
      bayBlackDistribution: derived(540),
      sooty: derived(410),
      pangare: derived(360),
      flaxen: derived(380),
    },
    rabicanoPrevalence: 0.04,
    markingBias: {
      face: { none: 0.4, star: 0.3, strip: 0.2, blaze: 0.1 },
      legsGeneralProbability: 0.45,
    },
    colorGenotype,
    phenotype,
  };
  const founderWith = (seed, extra = {}) => {
    const rng = countedRng(seed);
    const record = buildBreedSeedTendencyRecord({ ...breedInputs, ...extra, rng });
    return { record, draws: rng.draws };
  };
  const foalWith = (seed, extra = {}) => {
    const rng = countedRng(seed);
    const record = buildInheritedTendencyRecord({
      sireTendencies: founderWith(0x401).record,
      damTendencies: founderWith(0x402).record,
      colorGenotype,
      phenotype,
      ...extra,
      rng,
    });
    return { record, draws: rng.draws };
  };
  const digest = record => createHash('sha256').update(JSON.stringify(record)).digest('hex').slice(0, 16);

  // Recorded on 3697bb83c, before the option existed: the live callers must not notice.
  it('left out, the live callers get the same record from the same number of draws', () => {
    const recorded = ({ record, draws }) => [digest(record), draws];
    expect(recorded(founderWith(0x401))).toEqual(['3b66226a82af2e9e', 397]);
    expect(recorded(founderWith(0x402))).toEqual(['942bed4988866d56', 400]);
    expect(recorded(foalWith(0x403))).toEqual(['738707b5a17500ef', 318]);
  });

  it('given, it is stored as it is and none is drawn; null means none yet', () => {
    const { ordinaryWhite, development } = founderWith(0x404).record;
    const white = { ordinaryWhite, development };
    for (const build of [founderWith, foalWith]) {
      const plain = build(0x405);
      const given = build(0x405, { white });
      expect(given.record).toMatchObject(white);
      expect(given.draws).toBeLessThan(plain.draws);
      expect(given.record.values).toEqual(plain.record.values);
      const none = build(0x405, { white: null });
      expect(none.draws).toBe(given.draws);
      expect(none.record.status).toBe('current');
      expect(Object.keys(none.record)).not.toContain('ordinaryWhite');
      expect(Object.keys(none.record)).not.toContain('development');
    }
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
