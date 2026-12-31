/**
 * strongWhitePairs.test.mjs
 *
 * Owner ruling Q-DESK-1161 A (2026-12-26, Equoria-8xxnf.47): two different strong
 * whites are never together in a foal, it gets one or neither; a strong white with a
 * mild white is born. Strong: W3, W4, W5, W10, W13, W22. Mild: W20, tobiano (TO),
 * sabino (SB1) and, since Q-DESK-1231 A (Equoria-lvdh1), W34 and W35; two mild whites are
 * born together too. Horses already in the game keep their genes, name and picture. A pair
 * that is refused is bred again, so a birth always ends in a foal (q394).
 *
 * Equoria-5faem adds W1, W8 and W21 to the strong ones: they came into the game after
 * the ruling (Q-DESK-681 A), and no horse with two of them is on record. Old contract:
 * the ruling did not name them, so W1 with W3 was born in the live game and bred again
 * in the hidden one. New contract: one answer in both.
 *
 * The live game and the hidden genetics must give the same answer for every pair. Two
 * differences are meant to stay, both from linkage (Q-GEN-LINKAGE): a stored W20/W22
 * parent hands on both or neither in the hidden genetics, and a parent with a strong
 * white and TO or SB1 hands on one of them, where the live game mixes them freely.
 *
 * The pairs are written out by hand here, so the rule is not compared with itself.
 * Real code, real breed files, seeded random sources; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { evaluateWhitePatternPairViability } from '../services/appearanceBreedProvenance.mjs';
import { isInviablePair } from '../services/appearanceFoalViability.mjs';
import { breedFoalGenes } from '../services/appearanceFoalGenes.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { readyParentGenome } from '../services/appearanceParentGenome.mjs';
import {
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  projectLegacyColorGenotype,
} from '../services/appearanceGenomeRecord.mjs';
import { genericDefaults, generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { inheritColorGenotype, inheritLocus } from '../services/breedingColorInheritanceService.mjs';
import { isLethalCombination, splitAlleles } from '../services/allelePairRules.mjs';
import { foalsOf, founderPair, olderHorse, profiles } from './birthAppearanceTestUtils.mjs';

const locus = 'W_DominantWhite';

/** The breeds whose own lists hold two strong whites and the mild one, found by that alone. */
const breedsWithBoth = [...profiles].filter(([, profile]) => {
  const own = new Set((profile.allowedAlleles?.[locus] ?? []).flatMap(splitAlleles));
  return ['W10', 'W20', 'W22'].every(allele => own.has(allele));
});

const strongPairs = [
  ['W3', 'W4'],
  ['W3', 'W5'],
  ['W3', 'W10'],
  ['W3', 'W13'],
  ['W3', 'W22'],
  ['W4', 'W5'],
  ['W4', 'W10'],
  ['W4', 'W13'],
  ['W4', 'W22'],
  ['W5', 'W10'],
  ['W5', 'W13'],
  ['W5', 'W22'],
  ['W10', 'W13'],
  ['W10', 'W22'],
  ['W13', 'W22'],
  // Equoria-5faem
  ['W1', 'W3'],
  ['W1', 'W4'],
  ['W1', 'W5'],
  ['W1', 'W8'],
  ['W1', 'W10'],
  ['W1', 'W13'],
  ['W1', 'W21'],
  ['W1', 'W22'],
  ['W3', 'W8'],
  ['W3', 'W21'],
  ['W4', 'W8'],
  ['W4', 'W21'],
  ['W5', 'W8'],
  ['W5', 'W21'],
  ['W8', 'W10'],
  ['W8', 'W13'],
  ['W8', 'W21'],
  ['W8', 'W22'],
  ['W10', 'W21'],
  ['W13', 'W21'],
  ['W21', 'W22'],
];
const strongWithMildPairs = [
  ['W3', 'W20'],
  ['W4', 'W20'],
  ['W5', 'W20'],
  ['W10', 'W20'],
  ['W13', 'W20'],
  ['W22', 'W20'],
  ['W3', 'TO'],
  ['W4', 'TO'],
  ['W5', 'TO'],
  ['W10', 'TO'],
  ['W13', 'TO'],
  ['W22', 'TO'],
  ['W3', 'SB1'],
  ['W4', 'SB1'],
  ['W5', 'SB1'],
  ['W10', 'SB1'],
  ['W13', 'SB1'],
  ['W22', 'SB1'],
  // Equoria-5faem
  ['W1', 'W20'],
  ['W1', 'TO'],
  ['W1', 'SB1'],
  ['W8', 'W20'],
  ['W8', 'TO'],
  ['W8', 'SB1'],
  ['W21', 'W20'],
  ['W21', 'TO'],
  ['W21', 'SB1'],
  // Equoria-lvdh1: W34 and W35 are mild (Q-DESK-1231 A)
  ['W1', 'W34'],
  ['W1', 'W35'],
  ['W3', 'W34'],
  ['W3', 'W35'],
  ['W4', 'W34'],
  ['W4', 'W35'],
  ['W5', 'W34'],
  ['W5', 'W35'],
  ['W8', 'W34'],
  ['W8', 'W35'],
  ['W10', 'W34'],
  ['W10', 'W35'],
  ['W13', 'W34'],
  ['W13', 'W35'],
  ['W21', 'W34'],
  ['W21', 'W35'],
  ['W22', 'W34'],
  ['W22', 'W35'],
];
const mildPairs = [
  ['W20', 'W34'],
  ['W20', 'W35'],
  ['W34', 'W35'],
  ['W20', 'W20'],
  ['W34', 'W34'],
  ['W35', 'W35'],
];

const isW = allele => /^W\d+$/.test(allele);
const bothWays = ([a, b]) => [
  [a, b],
  [b, a],
];
const pairName = pair => [...pair].sort().join('+');

/** Would the live game breed this pair again? Tobiano and sabino are places of their own there. */
const liveReRolls = ([a, b]) => isW(a) && isW(b) && isLethalCombination(locus, `${a}/${b}`);
const hiddenAnswer = ([a, b]) => evaluateWhitePatternPairViability(`KIT_${a}`, `KIT_${b}`);

/** The old genes of a plain bay with only these white genes, and no other gene on their chromosome. */
const genesOf = ({ w = 'w/w', to = 'to/to', sb1 = 'n/n' } = {}) => ({
  ...genericDefaults,
  E_Extension: 'E/E',
  [locus]: w,
  TO_Tobiano: to,
  SB1_Sabino1: sb1,
});
const carrierOf = allele =>
  ({ TO: genesOf({ to: 'TO/to' }), SB1: genesOf({ sb1: 'SB1/n' }) })[allele] ?? genesOf({ w: `${allele}/w` });

let nextId = 1;
const horse = (sex, colorGenotype) => ({
  id: nextId++,
  sex,
  colorGenotype,
  appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
});

const noBreed = [null, null];
const liveFoal = (sire, dam, rng, [, profile] = noBreed) =>
  inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, profile, rng);
const breedHidden = (sire, dam, rng, [breedName, profile] = noBreed) =>
  breedFoalGenes({ sire, dam, foalSex: 'Filly', breedName, breedGeneticProfile: profile, rng });
const hiddenFoal = (...args) => {
  const result = breedHidden(...args);
  expect(result).toMatchObject({ status: 'bred' });
  return projectLegacyColorGenotype(result.genome).colorGenotype;
};
const systems = [
  ['live', liveFoal],
  ['hidden', hiddenFoal],
];

const strongAndW20 = genes => splitAlleles(genes[locus]).filter(allele => allele !== 'w');
/** The white genes a horse has, for example 'TO+W10', or 'none'. */
const whitesOf = genes =>
  [
    ...strongAndW20(genes),
    ...splitAlleles(genes.TO_Tobiano).filter(allele => allele === 'TO'),
    ...splitAlleles(genes.SB1_Sabino1).filter(allele => allele === 'SB1'),
  ]
    .sort()
    .join('+') || 'none';

const foals = (breedOne, sire, dam, seed, count, breed) => {
  const rng = seededRng(seed);
  return Array.from({ length: count }, () => breedOne(sire, dam, rng, breed));
};
const seen = (list, read = whitesOf) => [...new Set(list.map(read))].sort();

describe('the ruling, pair by pair', () => {
  it.each(strongPairs)('%s with %s, both strong: bred again in both systems and both spellings', (...pair) => {
    for (const spelled of bothWays(pair)) {
      expect(liveReRolls(spelled)).toBe(true);
      expect(hiddenAnswer(spelled)).toEqual({
        viable: false,
        rerollRequired: true,
        reason: 'unprovenSameGeneCompound',
      });
      expect(isInviablePair(...spelled.map(allele => `KIT_${allele}`))).toBe(true);
    }
  });

  it.each(strongWithMildPairs)('%s with %s, strong and mild: born in both systems and both spellings', (...pair) => {
    for (const spelled of bothWays(pair)) {
      expect(liveReRolls(spelled)).toBe(false);
      expect(hiddenAnswer(spelled)).toMatchObject({ viable: true, rerollRequired: false });
      expect(isInviablePair(...spelled.map(allele => `KIT_${allele}`))).toBe(false);
    }
  });

  it.each(mildPairs)('%s with %s, both mild: born in both systems and both spellings', (...pair) => {
    for (const spelled of bothWays(pair)) {
      expect(liveReRolls(spelled)).toBe(false);
      expect(hiddenAnswer(spelled)).toMatchObject({ viable: true, rerollRequired: false });
    }
  });

  it('a pair seen in living horses says so; the others say that the owner chose them', () => {
    const seenAlive = ['W4+W20', 'W10+W20', 'W13+SB1', 'W13+TO', 'W20+W22'].map(name => pairName(name.split('+')));
    for (const pair of strongWithMildPairs) {
      expect([pairName(pair), hiddenAnswer(pair).reason]).toEqual([
        pairName(pair),
        seenAlive.includes(pairName(pair)) ? 'confirmedViableCompound' : 'bornByOwnerRuling',
      ]);
    }
  });

  it('leaves two copies of one gene, and the genes the ruling does not name, as they were', () => {
    for (const allele of ['W1', 'W3', 'W5', 'W8', 'W10', 'W13', 'W21', 'W22']) {
      expect(liveReRolls([allele, allele])).toBe(true);
      expect(hiddenAnswer([allele, allele]).rerollRequired).toBe(true);
    }
    // Two copies of W4: refused by the breed's own list in the live game, by the pair rule in the hidden genetics.
    expect(liveReRolls(['W4', 'W4'])).toBe(false);
    expect(hiddenAnswer(['W4', 'W4']).rerollRequired).toBe(true);
    for (const allele of ['W20', 'TO', 'SB1']) {
      expect(hiddenAnswer([allele, allele]).rerollRequired).toBe(false);
    }
    for (const pair of [
      ['W31', 'TO'],
      ['W31', 'W20'],
      ['W2', 'W3'],
    ]) {
      expect(hiddenAnswer(pair)).toMatchObject({ rerollRequired: true, reason: 'unprovenSameGeneCompound' });
      expect(liveReRolls(pair)).toBe(false);
    }
  });
});

describe('the breed files', () => {
  it('some breeds have two strong whites and the mild one: the tests below need them', () => {
    expect(breedsWithBoth.length).toBeGreaterThan(0);
  });

  it('every pair a breed can make from its own genes gets one answer in both systems', () => {
    const reachable = new Map();
    for (const profile of profiles.values()) {
      const genes = new Set(
        [locus, 'TO_Tobiano', 'SB1_Sabino1'].flatMap(place =>
          [...(profile.allowedAlleles?.[place] ?? []), ...Object.keys(profile.alleleWeights?.[place] ?? {})]
            .flatMap(splitAlleles)
            .filter(allele => isW(allele) || allele === 'TO' || allele === 'SB1'),
        ),
      );
      const list = [...genes].sort();
      list.forEach((a, i) => list.slice(i + 1).forEach(b => reachable.set(pairName([a, b]), [a, b])));
    }
    for (const [name, pair] of reachable) {
      expect([name, hiddenAnswer(pair).rerollRequired]).toEqual([name, liveReRolls(pair)]);
    }
    // The pairs known when this was written: an empty search must fail.
    const known = [
      ...['W10+W22', 'W3+W10', 'W3+W22', 'W10+W20', 'W13+TO', 'W13+SB1', 'W3+W20', 'W3+SB1'],
      ...['W1+W20', 'W8+W21', 'W8+TO', 'W21+TO', 'W8+SB1', 'W21+SB1'],
      ...['W10+SB1', 'W22+SB1', 'W10+TO', 'W22+TO', 'W20+W22', 'W20+TO', 'W20+SB1', 'TO+SB1'],
    ].map(name => pairName(name.split('+')));
    expect([...reachable.keys()]).toEqual(expect.arrayContaining(known));
  });
});

describe('foals of two carriers', () => {
  describe.each(systems)('%s', (_name, breedOne) => {
    it.each([
      ['W10', 'W22'],
      ['W3', 'W10'],
      ['W22', 'W3'],
      ['W8', 'W21'],
      ['W1', 'W10'],
    ])('%s with %s gives one or neither, never both', (a, b) => {
      const born = foals(breedOne, horse('Stallion', carrierOf(a)), horse('Mare', carrierOf(b)), 201, 120);
      expect(seen(born)).toEqual([a, b, 'none'].sort());
    });

    it.each([
      ['W10', 'W20'],
      ['W3', 'W20'],
      ['W10', 'TO'],
      ['W13', 'TO'],
      ['W13', 'SB1'],
      ['W1', 'W20'],
      ['W8', 'TO'],
      ['W21', 'SB1'],
    ])('%s with %s can give both together', (a, b) => {
      const born = foals(breedOne, horse('Stallion', carrierOf(a)), horse('Mare', carrierOf(b)), 202, 120);
      expect(seen(born)).toEqual([a, b, 'none', pairName([a, b])].sort());
    });

    it('a breed with its own rules: W10 with W22 never both, W10 with W20 can be both', () => {
      const sire = horse('Stallion', carrierOf('W10'));
      for (const breed of breedsWithBoth) {
        const strong = foals(breedOne, sire, horse('Mare', carrierOf('W22')), 203, 120, breed);
        expect(seen(strong)).toEqual(['W10', 'W22', 'none']);
        const mild = foals(breedOne, sire, horse('Mare', carrierOf('W20')), 204, 120, breed);
        expect(seen(mild)).toEqual(['W10', 'W10+W20', 'W20', 'none']);
      }
    });

    it('a parent with two tobiano genes can have foals with W10', () => {
      const sire = horse('Stallion', genesOf({ to: 'TO/TO' }));
      const born = foals(breedOne, sire, horse('Mare', carrierOf('W10')), 205, 60);
      expect(seen(born)).toEqual(['TO', 'TO+W10']);
    });
  });

  // A refused foal is bred again. What to expect is worked out from the two parents, not written down.
  it.each(systems)('%s: breeding a refused foal again gives what the two parents allow', (_name, breedOne) => {
    const born = foals(breedOne, horse('Stallion', carrierOf('W10')), horse('Mare', carrierOf('W22')), 206, 1500);
    const refused = pairName(['W10', 'W22']);
    const accepted = [['W10'], []]
      .flatMap(fromSire => [['W22'], []].map(fromDam => pairName([...fromSire, ...fromDam]) || 'none'))
      .filter(which => which !== refused);
    expect(seen(born)).toEqual([...new Set(accepted)].sort());
    for (const which of accepted) {
      const share = born.filter(genes => whitesOf(genes) === which).length / born.length;
      const expected = accepted.filter(one => one === which).length / accepted.length;
      expect(Math.abs(share - expected)).toBeLessThan(0.06);
    }
  });
});

describe('a birth always ends in a foal', () => {
  it.each(strongPairs)('live: when every try lands on %s with %s, the foal has the first one alone', (a, b) => {
    expect(inheritLocus(locus, `${a}/w`, `${b}/w`, () => 0.1)).toBe(`${a}/w`);
  });

  it('live: two parents that both have W3 and W10 have a foal with one of them', () => {
    const pair = ['Stallion', 'Mare'].map(sex => horse(sex, genesOf({ w: 'W3/W10' })));
    expect(seen(foals(liveFoal, ...pair, 207, 40))).toEqual(['W3']);
    expect(inheritLocus(locus, 'W3/W10', 'W3/W10', () => 0.1)).toBe('W3/w');
  });

  it('the whole new birth: the same two parents still have a foal, with at most one strong white', () => {
    for (const [breedName] of breedsWithBoth) {
      const { sire, dam } = founderPair(breedName, 208);
      const parents = {
        sire: olderHorse(sire, { [locus]: 'W3/W10' }),
        dam: olderHorse(dam, { [locus]: 'W3/W10' }),
      };
      for (const birth of foalsOf(breedName, parents, 12, 209)) {
        expect(strongAndW20(birth.colorGenotype).length).toBeLessThanOrEqual(1);
        expect(birth.phenotype.colorName).toMatch(/^[A-Z]/);
      }
    }
  });
});

describe('a parent already in the game with two W genes', () => {
  const plain = horse('Stallion', genesOf());

  // The old pair says one gene came from each parent, so they sit on opposite copies.
  it.each([
    ['W10/W22', {}],
    ['W10/W20', {}],
    ['W10/W20', { to: 'TO/to' }],
    ['W3/W22', { sb1: 'SB1/n' }],
  ])('%s %j: hands on one of the two, never both', (w, others) => {
    for (let i = 0; i < 12; i++) {
      const dam = horse('Mare', genesOf({ w, ...others }));
      const wGenes = genes => strongAndW20(genes).join('+') || 'none';
      expect(seen(foals(liveFoal, plain, dam, 210, 60), wGenes)).toEqual(splitAlleles(w).sort());
      // A crossover between the two genes gives a foal neither, so those foals are left out here.
      const hidden = seen(foals(hiddenFoal, plain, dam, 211, 60), wGenes).filter(genes => genes !== 'none');
      expect(hidden).toEqual(splitAlleles(w).sort());
    }
  });

  const copiesOf = colorGenotype =>
    readyParentGenome(horse('Mare', colorGenotype)).genome.chromosomes.ECA3.copies.map(copy =>
      copy.phasedVariants.map(call => call.variantId).sort(),
    );

  it.each([
    ['W20/W22', ['KIT_W20', 'KIT_W22']],
    ['W32/W35', ['KIT_W32', 'KIT_W35']],
    ['W35/W37', ['KIT_W35', 'KIT_W37']],
  ])('%s: genes known to share one copy still do', (w, together) => {
    for (let i = 0; i < 20; i++) {
      expect(copiesOf(genesOf({ w })).sort((a, b) => a.length - b.length)).toEqual([[], together]);
    }
  });

  it('W17 with W20: the two halves of W17 stay together, opposite W20', () => {
    for (let i = 0; i < 20; i++) {
      expect(copiesOf(genesOf({ w: 'W17/W20' })).sort((a, b) => a.length - b.length)).toEqual([
        ['KIT_W20'],
        ['KIT_W17_E667D', 'KIT_W17_L674P'],
      ]);
    }
  });

  /** A mare whose record knows the copy of some genes and not of others. */
  const partlyKnownMare = (chromosomeId, onA, onB, unplaced = []) => {
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.migrationProvenance = 'inherited';
    const call = variantId => ({ variantId, phaseQuality: 'DIRECT', ...registryCallRepresentation(variantId) });
    genome.chromosomes[chromosomeId] = {
      copies: [
        { copyId: 'A', phasedVariants: onA.map(call) },
        { copyId: 'B', phasedVariants: onB.map(call) },
      ],
      unphasedCalls: unplaced.map(variantId => ({ variantId, dosage: 1, ...registryCallRepresentation(variantId) })),
      phaseResolution: unplaced.length === 0 ? 'RESOLVED' : 'UNRESOLVED',
    };
    const built = buildGenomeNativeRecord(genome);
    expect(built.status).toBe('built');
    return { id: nextId++, sex: 'Mare', colorGenotype: built.colorGenotype, appearanceGenome: built.record };
  };
  /** Which genes each copy ends up with, as [gene, what the record says about its copy]. */
  const settledCopies = (mare, chromosomeId) => {
    const ready = readyParentGenome(mare);
    expect(ready).toMatchObject({ status: 'ready', source: 'stored' });
    return ready.genome.chromosomes[chromosomeId].copies.map(copy =>
      copy.phasedVariants.map(call => [call.variantId, call.phaseQuality]).sort(),
    );
  };

  it('two strong whites on one copy are never handed on together', () => {
    const dam = partlyKnownMare('ECA3', ['KIT_W10', 'KIT_W22'], []);
    expect(readyParentGenome(dam)).toMatchObject({ status: 'ready', source: 'stored' });
    for (const genes of foals(hiddenFoal, plain, dam, 212, 120)) {
      expect(strongAndW20(genes).length).toBeLessThanOrEqual(1);
    }
  });

  describe.each([
    ['W10', 'W22'],
    ['W22', 'W10'],
    ['W3', 'W10'],
    ['W10', 'W3'],
    ['W10', 'W20'],
    ['W20', 'W10'],
  ])('the copy of %s is known and that of %s is not', (known, open) => {
    const placed = [[`KIT_${known}`, 'DIRECT']];
    const chosen = [[`KIT_${open}`, 'UNKNOWN']];

    it('the open one goes on the opposite copy, and the known one does not move', () => {
      for (let i = 0; i < 12; i++) {
        const onA = partlyKnownMare('ECA3', [`KIT_${known}`], [], [`KIT_${open}`]);
        expect(settledCopies(onA, 'ECA3')).toEqual([placed, chosen]);
        const onB = partlyKnownMare('ECA3', [], [`KIT_${known}`], [`KIT_${open}`]);
        expect(settledCopies(onB, 'ECA3')).toEqual([chosen, placed]);
      }
    });

    it('every foal gets one of the two', () => {
      const dam = partlyKnownMare('ECA3', [`KIT_${known}`], [], [`KIT_${open}`]);
      // As above: foals with neither, from a crossover, are left out.
      const handedOn = seen(foals(hiddenFoal, plain, dam, 215, 120)).filter(genes => genes !== 'none');
      expect(handedOn).toEqual([known, open].sort());
    });
  });

  it('two splashed whites of one gene follow the same rule', () => {
    for (const [known, open] of bothWays(['MITF_SW3', 'MITF_SW5'])) {
      const mare = partlyKnownMare('ECA16', [known], [], [open]);
      expect(settledCopies(mare, 'ECA16')).toEqual([[[known, 'DIRECT']], [[open, 'UNKNOWN']]]);
    }
  });

  it('two strong whites whose copies are both known stay there, while another gene is still open', () => {
    const onlyWhites = copies => copies.map(copy => copy.filter(([id]) => id !== 'MC1R_e'));
    for (let i = 0; i < 12; i++) {
      const together = partlyKnownMare('ECA3', ['KIT_W10', 'KIT_W22'], [], ['MC1R_e']);
      expect(onlyWhites(settledCopies(together, 'ECA3'))).toEqual([
        [
          ['KIT_W10', 'DIRECT'],
          ['KIT_W22', 'DIRECT'],
        ],
        [],
      ]);
      const apart = partlyKnownMare('ECA3', ['KIT_W10'], ['KIT_W22'], ['MC1R_e']);
      expect(onlyWhites(settledCopies(apart, 'ECA3'))).toEqual([[['KIT_W10', 'DIRECT']], [['KIT_W22', 'DIRECT']]]);
    }
  });

  it('genes known to share one copy still do when only one of them is placed', () => {
    for (const [known, open] of bothWays(['KIT_W20', 'KIT_W22'])) {
      const mare = partlyKnownMare('ECA3', [known], [], [open]);
      const both = [
        [known, 'DIRECT'],
        [open, 'UNKNOWN'],
      ];
      expect(settledCopies(mare, 'ECA3')).toEqual([both.sort(), []]);
    }
  });
});

describe('horses the ruling does not change', () => {
  it('a living horse with W10 and W22 keeps its genes, its name and its picture', () => {
    const paintedBreed = 'American Saddlebred'; // the pictures of this name are checked in coatImages.test.mjs
    const living = horse('Mare', genesOf({ w: 'W10/W22' }));
    const before = JSON.parse(JSON.stringify(living));
    const { colorName, shade, isWhite } = calculateBreedPhenotype(
      living.colorGenotype,
      profiles.get(paintedBreed),
      seededRng(213),
    );
    expect({ colorName, isWhite }).toEqual({ colorName: 'Compound Dominant White', isWhite: true });
    expect(coatImageUrl(paintedBreed, { colorName, shade })).toMatch(/\/compounddominantwhite\.webp$/);
    expect(living.appearanceGenome.status).toBe('converted');
    const ready = readyParentGenome(living);
    expect(ready).toMatchObject({ status: 'ready', source: 'stored' });
    expect(projectLegacyColorGenotype(ready.genome).colorGenotype[locus]).toBe('W10/W22');
    expect(living).toEqual(before);
  });

  it('a new starting horse never has two strong whites, even if a breed file listed them', () => {
    const profile = {
      allowedAlleles: { [locus]: ['w/w', 'W10/W20', 'W10/W22', 'W22/W3'] },
      alleleWeights: { [locus]: { 'w/w': 0.2, 'W10/W20': 0.2, 'W10/W22': 0.3, 'W22/W3': 0.3 } },
    };
    const rng = seededRng(214);
    const rolled = Array.from({ length: 300 }, () => generateGenotype(profile, rng)[locus]);
    expect([...new Set(rolled)].sort()).toEqual(['W10/W20', 'w/w']);
  });

  it('a new starting horse with two tobiano genes and W10 is made at once in the hidden genetics', () => {
    for (const [breedName, own] of breedsWithBoth) {
      const profile = JSON.parse(JSON.stringify(own));
      for (const [place, pair] of [
        ['TO_Tobiano', 'TO/TO'],
        [locus, 'W10/w'],
      ]) {
        profile.alleleWeights[place] = { [pair]: 1 };
        profile.allowedAlleles[place] = [pair];
      }
      for (const place of ['O_FrameOvero', 'SW_SplashWhite', 'SB1_Sabino1', 'Rn_Roan']) {
        const [plainPair] = profile.allowedAlleles[place];
        profile.alleleWeights[place] = { [plainPair]: 1 };
      }
      for (let seed = 0; seed < 20; seed++) {
        const result = generateFounderAppearanceGenome({
          breedName,
          breedGeneticProfile: profile,
          sex: 'Mare',
          rng: seededRng(seed),
        });
        expect(result).toMatchObject({ status: 'generated', attempts: 1 });
        expect(whitesOf(projectLegacyColorGenotype(result.genome).colorGenotype)).toBe('TO+TO+W10');
      }
    }
  });
});
