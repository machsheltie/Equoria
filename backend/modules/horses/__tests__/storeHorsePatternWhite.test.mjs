/**
 * Equoria-iz9sf: in the hidden genetics a horse without parents shows its white-pattern genes
 * in face and leg white, as a likelihood (Q-DESK-1328). Its marks are rolled and its hidden
 * white is fitted as if it had no tobiano, frame, splash, sabino or strong white, so it passes
 * on what its twin without the gene passes on; then the gene adds its white, held to what its
 * breed and sex may show (Q-DESK-1143, Q-DESK-964, Q-DESK-701 B).
 *
 * A twin here is the same horse, from the same random numbers, without the pattern gene. A twin
 * always shows the marks it rolled. Every block that is compared goes through `usable`: two
 * failed blocks are equal too. Real code, seeded random sources, no database.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import { createHash } from 'node:crypto';
import { foalBirthMarkings, founderBirthMarkings } from '../services/birthMarkings.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  readOrdinaryWhiteBlock,
} from '../services/appearanceMarkingRecord.mjs';
import { buildBreedSeedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  builders,
  legNames,
  listedSeeds,
  plainMarks,
  regions,
  usable,
  whiteMarks,
  wordsOf,
} from './splashWhiteTestUtils.mjs';

const w20 = { W_DominantWhite: 'W20/w' };
/** Each pattern gene, one copy: alone, and beside one W20 (a strong white takes its place in the pair). */
const patternGenes = {
  tobiano: { alone: { TO_Tobiano: 'TO/to' }, withW20: { ...w20, TO_Tobiano: 'TO/to' } },
  frame: { alone: { O_FrameOvero: 'O/n' }, withW20: { ...w20, O_FrameOvero: 'O/n' } },
  splash: { alone: { SW_SplashWhite: 'SW1/n' }, withW20: { ...w20, SW_SplashWhite: 'SW1/n' } },
  sabino: { alone: { SB1_Sabino1: 'SB1/n' }, withW20: { ...w20, SB1_Sabino1: 'SB1/n' } },
  strongWhite: { alone: { W_DominantWhite: 'W5/w' }, withW20: { W_DominantWhite: 'W5/W20' } },
};
const geneNames = Object.keys(patternGenes);
/** The pattern genes by the names the hidden white knows them by: all of them, and never W20. */
const leftOutOfFit = ['tobiano', 'frameOvero', 'splashWhite', 'sabino1', 'dominantWhite'];
const everyPattern = {
  SW_SplashWhite: 'SW1/SW3',
  W_DominantWhite: 'W5/W20',
  TO_Tobiano: 'TO/to',
  O_FrameOvero: 'O/n',
  SB1_Sabino1: 'SB1/n',
};

const faceLadder = ['none', 'snip', 'star', 'strip', 'blaze'];
const legLadder = ['none', 'coronet', 'pastern', 'sock', 'stocking'];
/** How much white each region shows, in steps: the face, then the legs in order. */
const whiteOf = ({ faceMarking, legMarkings }) => [
  faceLadder.indexOf(faceMarking),
  ...legNames.map(leg => legLadder.indexOf(legMarkings[leg])),
];
const whiteLegs = ({ legMarkings }) => legNames.filter(leg => legMarkings[leg] !== 'none');
const marksOf = ({ faceMarking, legMarkings }) => ({ faceMarking, legMarkings });
const sexOf = seed => (seed % 2 === 0 ? 'Mare' : 'Stallion');

/** A random source that counts its draws and breaks on one of them (0: never). */
function countedSource(seed, brokenDraw = 0) {
  const source = seededRng(seed);
  const counted = { draws: 0 };
  counted.rng = () => {
    counted.draws += 1;
    if (counted.draws === brokenDraw) {
      throw new Error('the random source broke');
    }
    return source();
  };
  return counted;
}
const hiddenSource = (seed, brokenDraw) => countedSource(seed + 5000, brokenDraw);

/** One new horse without parents, and how many random numbers of each source it used. */
function storeHorse({ seed, colorGenotype, profile = null, breedName, brokenDraw }) {
  const live = countedSource(seed);
  const hidden = hiddenSource(seed, brokenDraw);
  const birth = founderBirthMarkings({
    breedName,
    breedGeneticProfile: profile,
    colorName: 'Bay',
    colorGenotype,
    sex: sexOf(seed),
    rng: live.rng,
    hiddenRng: hidden.rng,
  });
  return { birth, liveDraws: live.draws, hiddenDraws: hidden.draws };
}

/** A horse, its twin, and whether the horse was cut back: only then it needs more hidden numbers. */
function withTwin({ seed, gene, beside = 'alone', profile }) {
  const twin = storeHorse({ seed, colorGenotype: beside === 'withW20' ? w20 : {}, profile });
  const horse = storeHorse({ seed, colorGenotype: patternGenes[gene][beside], profile });
  usable(twin.birth);
  usable(horse.birth);
  return { seed, horse, twin, wasCut: horse.hiddenDraws !== twin.hiddenDraws };
}

/** The builds of that horse one by one: its first, and a way to build again from the same source. */
function buildsOf({ seed, colorGenotype, profile, rolled, brokenDraw }) {
  const { rng } = hiddenSource(seed, brokenDraw);
  const build = options =>
    buildFoundationOrdinaryWhite({ markingBias: profile?.markingBias, colorGenotype, rng, ...options });
  return { first: usable(build({ liveMarkings: rolled, leftOutOfFit, showLeftOutWhite: true })), build };
}

// Invented breeds with narrow rules, so many horses are cut back.
const strictBreed = {
  markingBias: {
    face: { none: 0.6, star: 0.4, strip: 0 },
    legsGeneralProbability: 0.25,
    legSpecificProbabilities: { coronet: 1 },
    maxLegsMarked: 2,
  },
};
const legsBySexBreed = {
  markingBias: { legsGeneralProbability: 0.3, maxLegsMarked: 3, maxLegsMarkedBySex: { male: 1, female: 2 } },
};
const faceBySexBreed = {
  markingBias: {
    face: { none: 0.5, star: 0.3, strip: 0.2 },
    faceBySex: { male: { none: 0.8, star: 0.2, strip: 0 } },
  },
};

let profiles;
beforeAll(async () => {
  profiles = await loadBreedSourceProfiles();
});

describe('new horses with a pattern gene show more face and leg white than their twins', () => {
  const average = (pairs, part) =>
    pairs.reduce((sum, { horse, twin }) => {
      const [shown, plain] = [horse, twin].map(({ birth }) => whiteOf(birth.markings).slice(...part));
      return sum + shown.reduce((gain, steps, i) => gain + steps - plain[i], 0) / shown.length;
    }, 0) / pairs.length;
  const favors = { tobiano: 'legs', frame: 'face', splash: 'face' };

  it.each(geneNames)('%s: more white on average, never less anywhere, and some horses stay plain', gene => {
    const pairs = listedSeeds(600).map(seed => withTwin({ seed, gene }));
    for (const { horse, twin } of pairs) {
      const plain = whiteOf(twin.birth.markings);
      whiteOf(horse.birth.markings).forEach((steps, i) => expect(steps).toBeGreaterThanOrEqual(plain[i]));
    }
    const gain = { face: average(pairs, [0, 1]), legs: average(pairs, [1]) };
    expect(gain.face).toBeGreaterThan(0);
    expect(gain.legs).toBeGreaterThan(0);
    if (favors[gene]) {
      const other = favors[gene] === 'face' ? 'legs' : 'face';
      expect(gain[favors[gene]]).toBeGreaterThan(gain[other]);
    }

    // A likelihood, never a certainty (Q-DESK-591 A).
    const isPlain = ({ horse }) => whiteOf(horse.birth.markings).every(steps => steps === 0);
    const isLikeTwin = ({ horse, twin }) =>
      whiteOf(horse.birth.markings).join() === whiteOf(twin.birth.markings).join();
    expect(pairs.filter(isPlain).length).toBeGreaterThan(0);
    expect(pairs.filter(isLikeTwin).length).toBeGreaterThan(0);
    expect(pairs.filter(isLikeTwin).length).toBeLessThan(pairs.length / 2);
  });
});

/**
 * Saved from master e19caaa83 before the change: marks, hidden white and the count of both
 * random sources of 60 horses of both sexes, without a white gene, with one W20 and with two.
 */
describe('a new horse without a pattern gene is exactly what it was', () => {
  it.each([
    ['Morgan', 'f1890f0b85c6a217eb191761', '06693fe412842f62a079555b', 'b1fa9438eee931349ae1ba5c'],
    ['Bardigiano', '7944407d2c2d78b39d65c462', 'f933199b0f16411f8a96dc10', '80d1f05c0548191bb5adce4c'],
    ['Konik', 'ca4a7d83125745466663cf6f', 'de2bb31e9e6cb5c9fde0638d', 'bced1eda2e660161690df5f9'],
  ])('%s', (breedName, ...saved) => {
    const digests = [{}, w20, { W_DominantWhite: 'W20/W20' }].map(colorGenotype => {
      const horses = listedSeeds(60).map(seed => {
        const horse = storeHorse({ seed, colorGenotype, breedName, profile: profiles.get(breedName) });
        usable(horse.birth);
        return horse;
      });
      return createHash('sha256').update(JSON.stringify(horses)).digest('hex').slice(0, 24);
    });
    expect(digests).toEqual(saved);
  });
});

describe('no mark, number of white legs or face white its breed or sex may not have', () => {
  const allFace = faceLadder;
  const allLegs = legLadder;
  /** Each breed's rules written out: allowed face words by sex, leg words, and white legs by sex. */
  const breeds = {
    'Friesian Sporthorse': {
      face: { Stallion: ['none', 'snip', 'star', 'strip'], Mare: ['none', 'snip', 'star', 'strip'] },
      legWords: allLegs,
      maxLegs: { Stallion: 1, Mare: 1 },
    },
    Haflinger: { face: { Stallion: allFace, Mare: allFace }, legWords: allLegs, maxLegs: { Stallion: 1, Mare: 1 } },
    'star and coronet only': {
      profile: strictBreed,
      face: { Stallion: ['none', 'star'], Mare: ['none', 'star'] },
      legWords: ['none', 'coronet'],
      maxLegs: { Stallion: 2, Mare: 2 },
    },
    // The same breed for a horse with W20 beside the gene: W20 is then two steps (whiteEnhancementLevel).
    'star and coronet only, and W20': {
      profile: strictBreed,
      face: { Stallion: ['none', 'star', 'strip', 'blaze'], Mare: ['none', 'star', 'strip', 'blaze'] },
      legWords: ['none', 'coronet', 'pastern', 'sock'],
      mustShow: 'sock', // the second step, which only W20 beside a pattern gene gives
      maxLegs: { Stallion: 2, Mare: 2 },
    },
    'white legs by sex': {
      profile: legsBySexBreed,
      face: { Stallion: allFace, Mare: allFace },
      legWords: allLegs,
      maxLegs: { Stallion: 1, Mare: 2 },
    },
    'face by sex': {
      profile: faceBySexBreed,
      face: { Stallion: ['none', 'star'], Mare: ['none', 'star', 'strip'] },
      legWords: allLegs,
      maxLegs: { Stallion: 4, Mare: 4 },
    },
  };

  it.each([
    ['star and coronet only, and W20', 'tobiano', 220, 'withW20'],
    ['Friesian Sporthorse', 'tobiano', 450],
    ['Haflinger', 'sabino', 220],
    ...geneNames.map(gene => ['star and coronet only', gene, 220]),
    ['white legs by sex', 'tobiano', 220],
    ['white legs by sex', 'strongWhite', 220],
    ['face by sex', 'splash', 320],
    ['face by sex', 'frame', 380],
  ])('%s, %s', (breed, gene, count, beside = 'alone') => {
    const { profile = profiles.get(breed), face, legWords, maxLegs, mustShow = 'none' } = breeds[breed];
    const shownLegWords = new Set();
    let cut = 0;
    for (const seed of listedSeeds(count)) {
      const pair = withTwin({ seed, gene, profile, beside });
      const { markings } = pair.horse.birth;
      expect(face[sexOf(seed)]).toContain(markings.faceMarking);
      expect(whiteLegs(markings).length).toBeLessThanOrEqual(maxLegs[sexOf(seed)]);
      const rolled = whiteOf(pair.twin.birth.markings);
      legNames.forEach(leg => {
        expect(legWords).toContain(markings.legMarkings[leg]);
        shownLegWords.add(markings.legMarkings[leg]);
      });
      whiteOf(markings).forEach((steps, i) => expect(steps).toBeGreaterThanOrEqual(rolled[i]));
      cut += pair.wasCut ? 1 : 0;
    }
    expect([...shownLegWords]).toContain(mustShow);
    expect(cut).toBeGreaterThanOrEqual(100);
  });

  it('too many white legs: the rolled ones stay, then the first others, each as white as drawn', () => {
    const profile = legsBySexBreed;
    let cut = 0;
    let passedOver = 0;
    for (const seed of listedSeeds(220)) {
      const { horse, twin, wasCut } = withTwin({ seed, gene: 'tobiano', profile });
      const { markings: rolled } = twin.birth;
      const { first } = buildsOf({ seed, colorGenotype: patternGenes.tobiano.alone, profile, rolled });
      const drawn = wordsOf(first.development);
      const inOrder = [
        ...whiteLegs(rolled),
        ...whiteLegs(drawn).filter(leg => rolled.legMarkings[leg] === 'none'),
      ].slice(0, sexOf(seed) === 'Mare' ? 2 : 1);
      expect(marksOf(horse.birth.markings)).toEqual({
        faceMarking: drawn.faceMarking,
        legMarkings: Object.fromEntries(
          legNames.map(leg => [leg, inOrder.includes(leg) ? drawn.legMarkings[leg] : 'none']),
        ),
      });
      cut += wasCut ? 1 : 0;
      passedOver += whiteLegs(drawn)[0] === inOrder[0] ? 0 : 1;
    }
    expect(cut).toBeGreaterThanOrEqual(100);
    // Real cases where simply keeping the first white legs would have been wrong.
    expect(passedOver).toBeGreaterThan(0);
  });
});

describe('a new horse passes on what its twin without the pattern gene passes on', () => {
  const inheritedPart = ({ birth }) => birth.ordinaryWhite.breedingValues;

  describe.each(geneNames)('%s', gene => {
    it.each(['alone', 'withW20'])('%s, cut to its breed’s limits or not', beside => {
      const seen = { cut: 0, uncut: 0 };
      for (const profile of [null, strictBreed]) {
        for (const seed of listedSeeds(100)) {
          const { horse, twin, wasCut } = withTwin({ seed, gene, beside, profile });
          expect(inheritedPart(horse)).toEqual(inheritedPart(twin));
          // The marks are rolled from the same live numbers.
          expect(horse.liveDraws).toBe(twin.liveDraws);
          const { faceMarking: _face, legMarkings: _legs, ...otherMarks } = horse.birth.markings;
          expect(twin.birth.markings).toMatchObject(otherMarks);
          if (wasCut) {
            seen.cut += 1;
          } else {
            seen.uncut += 1;
            // Its own part is the twin's too: only the white of the gene is added.
            expect(horse.birth.ordinaryWhite.residuals).toEqual(twin.birth.ordinaryWhite.residuals);
            expect(horse.birth.development.seed).toBe(twin.birth.development.seed);
          }
        }
      }
      expect(seen.cut).toBeGreaterThanOrEqual(20);
      expect(seen.uncut).toBeGreaterThanOrEqual(100);
    });
  });
});

const breedMeans = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 450, status: 'derived' },
  pangare: { value: 300, status: 'derived' },
  flaxen: { value: 400, status: 'derived' },
};

/** The whole record saved as text and read back: usable, and its mask reads as the marks shown. */
function expectReadable(seed, { markings, ...white }) {
  usable(white);
  const record = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, white, rng: seededRng(seed) });
  const read = readAppearanceTendencyRecord(JSON.parse(JSON.stringify(record)));
  expect(read.state).toBe('current');
  expect(read.ignoredOrdinaryWhite).toBeUndefined();
  expect(readOrdinaryWhiteBlock(read.record.ordinaryWhite).state).toBe('current');
  expect(wordsOf(read.record.development)).toEqual(marksOf(markings));
}

describe('the saved hidden white reads as the marks shown', () => {
  it.each([
    ['any breed', null],
    ['star and coronet only', strictBreed],
    ['white legs by sex', legsBySexBreed],
    ['face by sex', faceBySexBreed],
  ])('%s', (_, profile) => {
    const genotypes = [{}, ...geneNames.flatMap(gene => Object.values(patternGenes[gene])), everyPattern];
    for (const colorGenotype of genotypes) {
      for (const seed of listedSeeds(30)) {
        expectReadable(seed, storeHorse({ seed, colorGenotype, profile }).birth);
      }
    }
  });

  // Nearly every leg white, one shown at most: without the limit check on a fit, each of these
  // would save an own part below -12.
  const leggyBreed = { markingBias: { legsGeneralProbability: 0.99, maxLegsMarked: 1 } };
  it.each([189, 240, 259, 639, 1115, 1407])('a limited fit past the limit (seed %i) is tried again', seed => {
    const twin = storeHorse({ seed, colorGenotype: w20, profile: leggyBreed });
    const horse = storeHorse({ seed, colorGenotype: everyPattern, profile: leggyBreed });
    expect(horse.hiddenDraws).toBeGreaterThan(twin.hiddenDraws);
    expectReadable(seed, horse.birth);
    expect(whiteLegs(horse.birth.markings)).toHaveLength(1);
    regions.forEach(region => expect(horse.birth.ordinaryWhite.residuals[region]).toBeGreaterThanOrEqual(-12));
  });
});

describe('a horse cut back to its breed’s limits', () => {
  it.each(geneNames)('%s: fitted again with its gene; if that fails, it shows the marks it rolled', gene => {
    const colorGenotype = patternGenes[gene].alone;
    const profile = strictBreed;
    let cut = 0;
    for (const seed of listedSeeds(60)) {
      const { horse, twin, wasCut } = withTwin({ seed, gene, profile });
      if (!wasCut) {
        continue;
      }
      cut += 1;
      const { markings: rolled } = twin.birth;
      const replay = brokenDraw => buildsOf({ seed, colorGenotype, profile, rolled, brokenDraw });
      const limitedFit = ({ first, build }) =>
        build({
          liveMarkings: horse.birth.markings,
          keptBreedingValues: first.ordinaryWhite.breedingValues,
          leftOutOfFit: [],
        });
      const { markings, ...white } = horse.birth;
      expect(white).toEqual(limitedFit(replay()));
      expect(markings).toMatchObject(wordsOf(white.development));

      // The hidden source breaks once, on the last number of that second fit.
      const { birth } = storeHorse({ seed, colorGenotype, profile, brokenDraw: horse.hiddenDraws });
      usable(birth);
      expect(birth.markings).toEqual(rolled);
      expect(wordsOf(birth.development)).toEqual(marksOf(rolled));
      expect(birth.ordinaryWhite.breedingValues).toEqual(twin.birth.ordinaryWhite.breedingValues);
      const broken = replay(horse.hiddenDraws);
      expect(limitedFit(broken).ordinaryWhite.status).toBe('quarantined');
      // These marks know nothing of its gene: that white is left out of the fit and taken off.
      const { markings: _shown, ...fallbackWhite } = birth;
      expect(fallbackWhite).toEqual(
        broken.build({
          liveMarkings: rolled,
          keptBreedingValues: broken.first.ordinaryWhite.breedingValues,
          leftOutOfFit,
        }),
      );
    }
    expect(cut).toBeGreaterThanOrEqual(20);
  });

  it('a horse whose first fit fails shows the marks it rolled, and its block says why', () => {
    for (const seed of listedSeeds(10)) {
      const twin = storeHorse({ seed, colorGenotype: {} });
      const { birth } = storeHorse({ seed, colorGenotype: patternGenes.sabino.alone, brokenDraw: 1 });
      expect(birth.markings).toEqual(twin.birth.markings);
      expect(birth.development).toBeNull();
      expect(birth.ordinaryWhite.status).toBe('quarantined');
      expect(birth.ordinaryWhite.problems).toEqual([{ code: 'buildFailed', message: 'the random source broke' }]);
    }
  });
});

describe('any horse fitted to marks rolled without its pattern gene passes on what its twin passes on', () => {
  const twins = new Map();
  /** The twin of each seed, built once: every pattern gene is compared with the same one. */
  const twinOf = ({ builder, beside, marks, seed }) => {
    const key = [builder, beside, marks === plainMarks, seed].join();
    if (!twins.has(key)) {
      const colorGenotype = beside === 'withW20' ? w20 : {};
      twins.set(key, usable(builders[builder]({ seed, colorGenotype, marks })));
    }
    return twins.get(key);
  };

  describe.each(Object.keys(builders))('%s', builder => {
    it.each(geneNames)('%s: the same inherited part, seed and masks', gene => {
      for (const beside of ['alone', 'withW20']) {
        for (const marks of [plainMarks, whiteMarks]) {
          for (const seed of listedSeeds(10)) {
            const twin = twinOf({ builder, beside, marks, seed });
            const horse = usable(builders[builder]({ seed, colorGenotype: patternGenes[gene][beside], marks }));
            expect(horse.ordinaryWhite.breedingValues).toEqual(twin.ordinaryWhite.breedingValues);
            expect(horse.development).toEqual(twin.development);
            expect(wordsOf(horse.development)).toEqual(marks);
            // Its own part did change: the white of the gene is saved as gene white.
            expect(horse.ordinaryWhite.patternShifts).not.toEqual(twin.ordinaryWhite.patternShifts);
          }
        }
      }
    });
  });

  const parentShowing = (seed, marks) => ({
    phenotype: { colorName: 'Bay', ...marks, advancedMarkings: {}, modifiers: {} },
    colorGenotype: {},
    ordinaryWhite: usable(builders.storeHorse({ seed, colorGenotype: {}, marks })).ordinaryWhite,
  });

  it.each(geneNames)('a foal with %s whose limited fit fails shows the live marks, that white taken off', gene => {
    const colorGenotype = patternGenes[gene].alone;
    const [sire, dam] = [parentShowing(9001, plainMarks), parentShowing(9002, whiteMarks)];
    const newborn = (seed, { brokenDraw, sireWhite = sire.ordinaryWhite } = {}) => {
      const hidden = hiddenSource(seed, brokenDraw);
      const birth = foalBirthMarkings({
        sire: { ...sire, ordinaryWhite: sireWhite },
        dam,
        breedGeneticProfile: strictBreed,
        colorName: 'Bay',
        colorGenotype,
        sex: sexOf(seed),
        rng: seededRng(seed),
        hiddenRng: hidden.rng,
      });
      return { birth, draws: hidden.draws };
    };
    let fellBack = 0;
    for (const seed of listedSeeds(60)) {
      const whole = newborn(seed);
      if (usable(whole.birth).ordinaryWhite.provenance.conditionedOn !== 'liveMarkings') {
        continue;
      }
      const { birth } = newborn(seed, { brokenDraw: whole.draws });
      const { markings, ...white } = birth;
      expect(marksOf(markings)).toEqual(marksOf(newborn(seed, { sireWhite: null }).birth.markings));
      expect(wordsOf(usable(birth).development)).toEqual(marksOf(markings));

      const { rng } = hiddenSource(seed, whole.draws);
      const build = options =>
        buildInheritedOrdinaryWhite({
          sireBlock: sire.ordinaryWhite,
          damBlock: dam.ordinaryWhite,
          colorGenotype,
          rng,
          ...options,
        });
      const { breedingValues: keptBreedingValues } = usable(build()).ordinaryWhite;
      expect(birth.ordinaryWhite.breedingValues).toEqual(keptBreedingValues);
      const limited = build({ liveMarkings: whole.birth.markings, keptBreedingValues, leftOutOfFit: [] });
      expect(limited.ordinaryWhite.status).toBe('quarantined');
      expect(white).toEqual(build({ liveMarkings: markings, keptBreedingValues, leftOutOfFit }));
      fellBack += 1;
    }
    expect(fellBack).toBeGreaterThanOrEqual(20);
  });
});
