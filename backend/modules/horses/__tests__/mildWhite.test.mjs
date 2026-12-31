/**
 * Equoria-lvdh1: the two mild white genes W34 and W35. Owner rulings:
 *   - Q-DESK-1231 A: the horse keeps its own color, and is a Sabino only when the white clearly shows;
 *   - Q-DESK-1273 A: some horses with one copy show it clearly (body white, a stocking or a blaze). The
 *     others still have more of every ordinary mark, and very few have no white at all.
 * Two copies always show. Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { dominantWhiteName } from '../services/coatColorNaming.mjs';
import {
  generateMarkings,
  inheritMarkings,
  limitFaceToSex,
  parentWhiteEnhancementLevel,
  whiteEnhancementLevel,
} from '../services/markingGenerationService.mjs';
import { hasPreW20WhiteName } from '../services/markingWhiteEnhancer.mjs';
import { showsClearWhite, withMildWhite } from '../services/mildWhite.mjs';
import { hasWhiteMarkings, showsWhite, visibleWhitePattern } from '../services/storedMarkings.mjs';
import { withoutHiddenGenotype } from '../services/publicGenotypeView.mjs';
import { vetAppearanceView } from '../services/vetAppearanceView.mjs';
import { founderBirthMarkings, foalBirthMarkings } from '../services/birthMarkings.mjs';
import { newDevelopmentSeed } from '../services/appearanceMarkingGeometry.mjs';
import { ordinaryWhitePatternFacts, ordinaryWhitePatternShifts } from '../services/appearanceMarkingModel.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { auditMolecularPhenotypeNaming } from '../services/appearancePhenotypeNamingAudit.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const plainGenes = {
  E_Extension: 'e/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
};
const genesWith = (W_DominantWhite, others = {}) => ({ ...plainGenes, W_DominantWhite, ...others });
const oneCopyPairs = ['W34/w', 'W35/w'];
const twoCopyPairs = ['W34/W34', 'W35/W35', 'W34/W35'];
const seedsUpTo = count => Array.from({ length: count }, (_, i) => i + 1);

/** A breed with common white, one with little, one with none, and one whose stallions have no big face white. */
const profiles = {
  ordinary: null,
  sparse: {
    markingBias: {
      face: { none: 0.95, star: 0.05 },
      legsGeneralProbability: 0.02,
      legSpecificProbabilities: { coronet: 1 },
      maxLegsMarked: 1,
    },
  },
  noWhite: { markingBias: { face: { none: 1 }, legsGeneralProbability: 0, maxLegsMarked: 0 } },
  faceBySex: {
    markingBias: {
      face: { none: 0.2, blaze: 0.8 },
      faceBySex: { male: { none: 0.8, star: 0.2, blaze: 0 } },
      legsGeneralProbability: 0,
    },
  },
};

/** A new store horse as horseCreation.mjs makes it. */
function storeHorse(seed, colorGenotype, profile = null, sex = 'Mare') {
  const rng = seededRng(seed);
  const color = calculateBreedPhenotype(colorGenotype, profile, rng);
  const phenotype = { ...color, ...generateMarkings(profile, color.colorName, rng, colorGenotype, sex, 'Morgan') };
  return { phenotype, colorGenotype };
}
/** A foal as foalingService.mjs makes it. */
function foalOf(seed, sire, dam, colorGenotype, profile = null, sex = 'Colt') {
  const rng = seededRng(seed);
  const color = calculateBreedPhenotype(colorGenotype, profile, rng, { sire, dam });
  const markings = inheritMarkings(
    sire.phenotype,
    dam.phenotype,
    profile,
    color.colorName,
    rng,
    colorGenotype,
    { sire: sire.colorGenotype, dam: dam.colorGenotype },
    'Morgan',
  );
  return { phenotype: { ...color, ...limitFaceToSex(markings, profile, sex) }, colorGenotype };
}
const parentWith = (faceMarking, leg, wPair = 'w/w') => ({
  phenotype: {
    ...calculatePhenotype(genesWith(wPair)),
    faceMarking,
    legMarkings: { frontLeft: leg, frontRight: leg, hindLeft: leg, hindRight: leg },
    advancedMarkings: { bodyWhitePresent: false },
    modifiers: {},
  },
  colorGenotype: genesWith(wPair),
});
const marksOf = ({ phenotype }) => [phenotype.faceMarking, ...Object.values(phenotype.legMarkings)];
const markedRegions = horse => marksOf(horse).filter(word => word !== 'none').length;
const hasClearWhite = ({ phenotype }) =>
  phenotype.faceMarking === 'blaze' ||
  Object.values(phenotype.legMarkings).includes('stocking') ||
  phenotype.advancedMarkings.bodyWhitePresent === true;
const share = (horses, test) => horses.filter(test).length / horses.length;

describe('the color and the name', () => {
  it.each([...oneCopyPairs, ...twoCopyPairs, 'W20/W34', 'W20/W35'])('%s keeps the horse’s own color', pair => {
    for (const others of [{}, { E_Extension: 'E/e' }, { Cr_Cream: 'Cr/n' }, { TO_Tobiano: 'TO/to' }]) {
      expect(calculatePhenotype(genesWith(pair, others)).isWhite).toBe(false);
      const { colorName } = calculatePhenotype(genesWith(pair, others), null, () => 0.5);
      expect(colorName).toBe(calculatePhenotype(genesWith('w/w', others), null, () => 0.5).colorName);
    }
  });

  it.each([
    ['W5/W35', 'Dominant White Sabino'],
    ['W34/W5', 'Dominant White Sabino'],
    ['W4/W34', 'Dominant White'],
    ['W32/W35', 'Dominant White Sabino'],
    ['W35/W37', 'Dominant White'],
    ['W34/W35', null],
    ['W35/W35', null],
  ])('%s: a stronger gene names the horse, and two mild ones are no compound', (pair, name) => {
    expect(dominantWhiteName(pair)).toBe(name);
  });

  it('the name says Sabino exactly when the saved answer is yes, whatever marks it has', () => {
    for (const shows of [true, false]) {
      const { phenotype, colorGenotype } = storeHorse(1, genesWith('W35/w'));
      const horse = { colorGenotype, phenotype: { ...phenotype, faceMarking: 'blaze', mildWhiteShows: shows } };
      expect(visibleWhitePattern(horse)).toBe(shows ? 'Sabino' : null);
    }
    const besideTobiano = storeHorse(1, genesWith('W35/W35', { TO_Tobiano: 'TO/to' }));
    expect(visibleWhitePattern(besideTobiano)).toBe('Tovero');
    const onWhiteCoat = storeHorse(1, genesWith('W35/W35', { Cr_Cream: 'Cr/Cr' }));
    expect(visibleWhitePattern(onWhiteCoat)).toBeNull();
  });

  it('a horse without the genes has no saved answer, and its blaze never names it', () => {
    for (const pair of ['w/w', 'W20/w', 'W20/W20', 'W5/w']) {
      for (const seed of seedsUpTo(60)) {
        const horse = storeHorse(seed, genesWith(pair));
        expect(horse.phenotype).not.toHaveProperty('mildWhiteShows');
        expect(visibleWhitePattern(horse)).toBeNull();
      }
    }
  });

  it('a horse a stronger gene makes white has nothing more to show', () => {
    for (const seed of seedsUpTo(60)) {
      expect(storeHorse(seed, genesWith('W5/W35')).phenotype).not.toHaveProperty('mildWhiteShows');
    }
  });

  it('is never read as a horse from before the W20 ruling', () => {
    for (const pair of [...oneCopyPairs, ...twoCopyPairs, 'W20/W35']) {
      for (const seed of seedsUpTo(100)) {
        const { phenotype, colorGenotype } = storeHorse(seed, genesWith(pair));
        expect(hasPreW20WhiteName(phenotype, colorGenotype)).toBe(false);
      }
    }
  });
});

describe('how much white', () => {
  it('each mild copy is one step, as one W20 copy is, and is never counted twice', () => {
    const levels = {
      'W35/w': 1,
      'W34/W35': 2,
      'W20/W35': 2,
      'W20/w': 1,
      'W20/W20': 2,
      'W5/W20': 2,
      'W5/W35': 1,
      'w/w': 0,
    };
    for (const [pair, level] of Object.entries(levels)) {
      expect([pair, whiteEnhancementLevel(genesWith(pair))]).toEqual([pair, level]);
      expect(parentWhiteEnhancementLevel({ colorName: 'Bay', isWhite: false }, genesWith(pair))).toBe(level);
    }
    expect(whiteEnhancementLevel(genesWith('W20/W35', { TO_Tobiano: 'TO/to' }))).toBe(3);
    expect(whiteEnhancementLevel(genesWith('W35/w', { TO_Tobiano: 'TO/to' }))).toBe(1);
  });

  describe.each(['ordinary', 'sparse', 'noWhite'])('a breed with %s markings', profileName => {
    const profile = profiles[profileName];

    it.each(oneCopyPairs)('%s: about half show it clearly, and the saved answer is what one sees', pair => {
      const horses = seedsUpTo(2000).map(seed => storeHorse(seed, genesWith(pair), profile));
      for (const horse of horses) {
        expect(hasClearWhite(horse)).toBe(horse.phenotype.mildWhiteShows);
        expect(showsClearWhite(horse.phenotype)).toBe(horse.phenotype.mildWhiteShows);
      }
      const shown = share(horses, hasClearWhite);
      expect(shown).toBeGreaterThan(0.45);
      expect(shown).toBeLessThan(0.55);
    });

    it.each(twoCopyPairs)('%s: always shows it clearly', pair => {
      for (const seed of seedsUpTo(400)) {
        const horse = storeHorse(seed, genesWith(pair), profile);
        expect([seed, horse.phenotype.mildWhiteShows, hasClearWhite(horse)]).toEqual([seed, true, true]);
      }
    });
  });

  it.each(['ordinary', 'sparse'])(
    '%s: horses that do not show it clearly have more marks, and very few have none',
    name => {
      const quiet = seedsUpTo(4000)
        .map(seed => storeHorse(seed, genesWith('W35/w'), profiles[name]))
        .filter(({ phenotype }) => !phenotype.mildWhiteShows);
      const others = seedsUpTo(4000).map(seed => storeHorse(seed, genesWith('w/w'), profiles[name]));
      const isPlain = horse => !hasWhiteMarkings(horse.phenotype);
      expect(share(quiet, isPlain)).toBeGreaterThan(0.02);
      expect(share(quiet, isPlain)).toBeLessThan(0.08);
      const average = horses => horses.reduce((sum, horse) => sum + markedRegions(horse), 0) / horses.length;
      expect(average(quiet)).toBeGreaterThan(average(others));
      expect(share(quiet, isPlain)).toBeLessThan(share(others, isPlain));
    },
  );

  // Q-DESK-1273: they "should still have a higher chance of white markings in general of all types".
  describe('white that another gene gave stays', () => {
    const faceSteps = ['none', 'snip', 'star', 'strip', 'blaze'];
    const legSteps = ['none', 'coronet', 'pastern', 'sock', 'stocking'];
    const white = ({ phenotype }) =>
      Object.values(phenotype.legMarkings).reduce(
        (sum, word) => sum + legSteps.indexOf(word),
        faceSteps.indexOf(phenotype.faceMarking),
      );
    const average = horses => horses.reduce((sum, horse) => sum + white(horse), 0) / horses.length;
    const quietOf = horses => horses.filter(({ phenotype }) => phenotype.mildWhiteShows === false);
    const bold = parentWith('blaze', 'stocking', 'W20/w');
    const bare = parentWith('none', 'none');
    const makers = {
      'a store horse': storeHorse,
      'a store horse of a breed with little white': (seed, genes) => storeHorse(seed, genes, profiles.sparse),
      'a foal': (seed, genes) => foalOf(seed, bold, bare, genes),
    };

    it.each(Object.entries(makers))('%s with W20 and a quiet mild gene has no less than with W20', (_label, make) => {
      const horses = pair => seedsUpTo(3000).map(seed => make(seed, genesWith(pair)));
      const w20Only = horses('W20/w');
      for (const pair of ['W20/W34', 'W20/W35']) {
        const all = horses(pair);
        const shown = share(all, ({ phenotype }) => phenotype.mildWhiteShows);
        expect(shown).toBeGreaterThan(0.45);
        expect(shown).toBeLessThan(0.55);
        const quiet = quietOf(all);
        expect(average(quiet)).toBeGreaterThanOrEqual(average(w20Only));
        expect(share(quiet, horse => markedRegions(horse) === 0)).toBeLessThan(0.06);
        // Its white is no sign of the mild gene, so it never adds to the name.
        quiet.forEach(horse => expect(visibleWhitePattern(horse)).toBeNull());
      }
    });

    it.each([
      ['W20/W35', {}],
      ['W35/w', { TO_Tobiano: 'TO/to' }],
      ['W34/w', { SW_SplashWhite: 'SW1/n' }],
      ['W34/w', { SB1_Sabino1: 'SB1/n' }],
      ['W35/w', { O_FrameOvero: 'O/n' }],
    ])('%s beside %j: a blaze and a stocking stay, and the answer is still no', (pair, others) => {
      const quiet = quietOf(seedsUpTo(1000).map(seed => storeHorse(seed, genesWith(pair, others))));
      expect(quiet.some(({ phenotype }) => phenotype.faceMarking === 'blaze')).toBe(true);
      expect(quiet.some(({ phenotype }) => Object.values(phenotype.legMarkings).includes('stocking'))).toBe(true);
    });
  });

  it('one in twenty of them has no white, but never one whose white another gene gave', () => {
    const marks = {
      faceMarking: 'blaze',
      legMarkings: { frontLeft: 'sock', hindLeft: 'stocking' },
      advancedMarkings: {},
    };
    const decide = colorGenotype => {
      const rolls = [0.9, 0.01]; // the answer is no, and it is the one in twenty
      return withMildWhite(marks, { colorGenotype, colorName: 'Bay', rng: () => rolls.shift(), breedLimits: {} });
    };
    const bare = { faceMarking: 'none', legMarkings: { frontLeft: 'none', hindLeft: 'none' }, mildWhiteShows: false };
    expect(decide(genesWith('W35/w'))).toMatchObject(bare);
    expect(decide(genesWith('W20/W35'))).toEqual({ ...marks, mildWhiteShows: false });
    expect(decide(genesWith('W34/w', { TO_Tobiano: 'TO/to' }))).toEqual({ ...marks, mildWhiteShows: false });
  });

  it('they have every kind of ordinary mark', () => {
    const quiet = seedsUpTo(1500)
      .map(seed => storeHorse(seed, genesWith('W34/w')))
      .filter(({ phenotype }) => !phenotype.mildWhiteShows);
    const words = new Set(quiet.flatMap(marksOf));
    expect([...words].sort()).toEqual(['coronet', 'none', 'pastern', 'snip', 'sock', 'star', 'strip']);
  });

  it('the sign it is given is one the breed allows; body white always is', () => {
    const kinds = { ordinary: new Set(), sparse: new Set(), noWhite: new Set() };
    for (const [name, seen] of Object.entries(kinds)) {
      for (const seed of seedsUpTo(500)) {
        const { phenotype } = storeHorse(seed, genesWith('W35/W35'), profiles[name]);
        const legs = Object.values(phenotype.legMarkings);
        seen.add(phenotype.faceMarking === 'blaze' ? 'blaze' : 'noBlaze');
        seen.add(legs.includes('stocking') ? 'stocking' : 'noStocking');
        seen.add(phenotype.advancedMarkings.bodyWhitePresent ? 'body' : 'noBody');
        const limit = profiles[name]?.markingBias.maxLegsMarked ?? 4;
        expect(legs.filter(word => word !== 'none').length).toBeLessThanOrEqual(limit);
      }
    }
    expect([...kinds.ordinary].sort()).toEqual(['blaze', 'body', 'noBlaze', 'noBody', 'noStocking', 'stocking']);
    expect([...kinds.noWhite].sort()).toEqual(['body', 'noBlaze', 'noStocking']);
  });
});

describe('foals', () => {
  const bold = parentWith('blaze', 'stocking');
  const bare = parentWith('none', 'none');

  it.each([
    ['two boldly marked parents', bold, bold],
    ['two plain parents', bare, bare],
    ['a parent that shows the gene', parentWith('blaze', 'stocking', 'W35/w'), bare],
  ])('of %s roll for themselves: about half show it, very few are plain', (_label, sire, dam) => {
    const foals = seedsUpTo(1500).map(seed => foalOf(seed, sire, dam, genesWith('W35/w')));
    foals.forEach(foal => expect(hasClearWhite(foal)).toBe(foal.phenotype.mildWhiteShows));
    expect(share(foals, hasClearWhite)).toBeGreaterThan(0.45);
    expect(share(foals, hasClearWhite)).toBeLessThan(0.55);
    expect(share(foals, ({ phenotype }) => !hasWhiteMarkings(phenotype))).toBeLessThan(0.05);
  });

  it('take a parent’s marks without the step its gene added', () => {
    const sire = parentWith('blaze', 'stocking', 'W35/w');
    const foals = seedsUpTo(400).map(seed => foalOf(seed, sire, sire, genesWith('w/w')));
    // Four in five regions are the parents' marks one step back; only a fresh roll is a blaze or a stocking.
    expect(share(foals, ({ phenotype }) => phenotype.faceMarking === 'strip')).toBeGreaterThan(0.7);
    expect(share(foals, ({ phenotype }) => phenotype.faceMarking === 'blaze')).toBeLessThan(0.1);
    foals.forEach(({ phenotype }) => expect(phenotype).not.toHaveProperty('mildWhiteShows'));
  });

  it('a blaze its sex may not have is no sign: the foal has body white instead', () => {
    let moved = 0;
    for (const seed of seedsUpTo(300)) {
      const foal = foalOf(seed, bare, bare, genesWith('W35/W35'), profiles.faceBySex, 'Colt');
      const asFilly = foalOf(seed, bare, bare, genesWith('W35/W35'), profiles.faceBySex, 'Filly');
      expect(foal.phenotype.faceMarking).not.toBe('blaze');
      expect(hasClearWhite(foal)).toBe(true);
      moved += asFilly.phenotype.advancedMarkings.bodyWhitePresent ? 0 : 1;
    }
    expect(moved).toBeGreaterThan(30);
  });
});

describe('what a player is told', () => {
  it('the saved answer and the genes never leave the server, and the vet’s test shows the gene', () => {
    const row = { id: 7, userId: 'owner', colorGeneticsTested: false, ...storeHorse(3, genesWith('W35/w')) };
    expect(row.phenotype).toHaveProperty('mildWhiteShows');
    const sent = withoutHiddenGenotype({ horses: [row] }, { userId: 'owner' }).horses[0];
    expect(JSON.stringify(sent)).not.toMatch(/mildWhite|W35/);
    const tested = withoutHiddenGenotype({ ...row, colorGeneticsTested: true }, { userId: 'owner' });
    expect(tested.phenotype).not.toHaveProperty('mildWhiteShows');
    for (const pair of ['W34/w', 'W35/w', 'W34/W35']) {
      const view = vetAppearanceView({
        ...row,
        colorGenotype: genesWith(pair),
        sex: 'Mare',
        colorGeneticsTested: true,
      });
      expect(view.colorGenotype.W_DominantWhite).toBe(pair);
    }
  });

  it('a carrier whose white does not show looks like any horse with those marks', () => {
    const { phenotype } = seedsUpTo(50)
      .map(seed => storeHorse(seed, genesWith('W35/w')))
      .find(horse => !horse.phenotype.mildWhiteShows);
    const { mildWhiteShows: _saved, ...page } = phenotype;
    const twin = { phenotype: page, colorGenotype: genesWith('w/w') };
    const carrier = { phenotype, colorGenotype: genesWith('W35/w') };
    expect([visibleWhitePattern(carrier), showsWhite(carrier)]).toEqual([visibleWhitePattern(twin), showsWhite(twin)]);
  });
});

describe('the hidden genetics', () => {
  const birthOf = (seed, colorGenotype, profile = null) =>
    founderBirthMarkings({
      breedGeneticProfile: profile,
      colorName: calculatePhenotype(colorGenotype).colorName,
      colorGenotype,
      sex: 'Mare',
      rng: seededRng(seed),
      hiddenRng: seededRng(seed + 50000),
    });
  const asHorse = birth => {
    expect(birth.ordinaryWhite.status).toBe('current');
    return { phenotype: birth.markings };
  };

  it('counts the two genes by copies, apart from the strong ones', () => {
    const facts = pair => ordinaryWhitePatternFacts(genesWith(pair));
    expect(facts('W35/w')).toMatchObject({ mildWhiteCopies: 1, dominantWhite: false, w20Copies: 0 });
    expect(facts('W34/W35')).toMatchObject({ mildWhiteCopies: 2, dominantWhite: false });
    expect(facts('W20/W34')).toMatchObject({ mildWhiteCopies: 1, dominantWhite: false, w20Copies: 1 });
    expect(facts('W5/W35')).toMatchObject({ mildWhiteCopies: 1, dominantWhite: true });
    expect(facts('W5/w')).toMatchObject({ mildWhiteCopies: 0, dominantWhite: true });
  });

  it('gives each copy one step of white, as W20 has', () => {
    const totalOf = pair =>
      seedsUpTo(500).reduce((sum, seed) => {
        const shifts = ordinaryWhitePatternShifts({
          seed: newDevelopmentSeed(seededRng(seed)),
          facts: ordinaryWhitePatternFacts(genesWith(pair)),
        });
        return sum + Object.values(shifts).reduce((white, shift) => white + shift, 0);
      }, 0);
    const oneW20 = totalOf('W20/w');
    expect(oneW20).toBeGreaterThan(0);
    for (const [pair, steps] of [...oneCopyPairs.map(one => [one, 1]), ...twoCopyPairs.map(two => [two, 2])]) {
      expect(totalOf(pair) / oneW20).toBeGreaterThan(steps * 0.9);
      expect(totalOf(pair) / oneW20).toBeLessThan(steps * 1.1);
    }
  });

  const namedPairs = [...oneCopyPairs, ...twoCopyPairs, 'W20/W34', 'W5/W35', 'W4/W34'];
  it.each(namedPairs)('names a horse with %s as the live game does', pair => {
    const colorGenotype = genesWith(pair, { E_Extension: 'E/e' });
    const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
    expect(storedGenome).toMatchObject({ unresolved: [], problems: [] });
    expect(auditMolecularPhenotypeNaming({ storedGenome, colorGenotype }).outcome).toBe('match');
  });

  it.each(['W35/w', 'W34/W35', 'W20/W35'])('a store horse with %s shows what the live game shows', pair => {
    for (const seed of seedsUpTo(60)) {
      const colorGenotype = genesWith(pair);
      const birth = birthOf(seed, colorGenotype);
      asHorse(birth);
      const { colorName } = calculatePhenotype(colorGenotype);
      expect(birth.markings).toEqual(generateMarkings(null, colorName, seededRng(seed), colorGenotype, 'Mare'));
    }
  });

  it('a store horse a stronger gene makes white has no saved answer here either', () => {
    for (const seed of seedsUpTo(20)) {
      expect(birthOf(seed, genesWith('W5/W35')).markings).not.toHaveProperty('mildWhiteShows');
    }
  });

  it('beside tobiano a mild gene is rolled as in the live game, and tobiano only adds white', () => {
    const ladders = [
      ['none', 'snip', 'star', 'strip', 'blaze'],
      ...Array(4).fill(['none', 'coronet', 'pastern', 'sock', 'stocking']),
    ];
    const colorGenotype = genesWith('W35/w', { TO_Tobiano: 'TO/to' });
    const { colorName } = calculatePhenotype(colorGenotype);
    let quietBlazes = 0;
    for (const seed of seedsUpTo(150)) {
      const live = generateMarkings(null, colorName, seededRng(seed), colorGenotype, 'Mare');
      const shown = marksOf(asHorse(birthOf(seed, colorGenotype)));
      marksOf({ phenotype: live }).forEach((word, i) =>
        expect(ladders[i].indexOf(shown[i])).toBeGreaterThanOrEqual(ladders[i].indexOf(word)),
      );
      quietBlazes += !live.mildWhiteShows && live.faceMarking === 'blaze' ? 1 : 0;
    }
    expect(quietBlazes).toBeGreaterThan(0);
  });

  it('a foal’s saved answer is what one sees, and another gene keeps its own white', () => {
    const parent = seed => {
      const birth = birthOf(seed, plainGenes);
      return {
        phenotype: { colorName: 'Bay', ...birth.markings },
        colorGenotype: plainGenes,
        ordinaryWhite: birth.ordinaryWhite,
      };
    };
    const foal = (seed, colorGenotype) =>
      foalBirthMarkings({
        sire: parent(9001),
        dam: parent(9002),
        breedGeneticProfile: null,
        colorName: 'Red Chestnut',
        colorGenotype,
        sex: 'Filly',
        rng: seededRng(seed),
        hiddenRng: seededRng(seed + 70000),
      });
    const foals = seedsUpTo(200).map(seed => asHorse(foal(seed, genesWith('W35/w'))));
    foals.forEach(horse => expect(hasClearWhite(horse)).toBe(horse.phenotype.mildWhiteShows));
    expect(share(foals, hasClearWhite)).toBeGreaterThan(0.38);
    expect(share(foals, hasClearWhite)).toBeLessThan(0.62);
    expect(share(foals, ({ phenotype }) => !hasWhiteMarkings(phenotype))).toBeLessThan(0.08);
    // W20 and tobiano whiten by themselves, so a clear sign beside them says nothing about the mild gene.
    for (const genes of [genesWith('W20/W35'), genesWith('W35/w', { TO_Tobiano: 'TO/to' })]) {
      const beside = seedsUpTo(200).map(seed => asHorse(foal(seed, genes)));
      expect(beside.some(horse => !horse.phenotype.mildWhiteShows && hasClearWhite(horse))).toBe(true);
    }
  });
});
