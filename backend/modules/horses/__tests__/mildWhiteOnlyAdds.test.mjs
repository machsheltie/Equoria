/**
 * Equoria-lvdh1: the mild white genes W34 and W35 only add white (owner ruling Q-DESK-1273 A).
 *
 * Every horse here is compared with its twin: the same seed, the same draws and the same genes, but
 * without the mild gene. Averages over many horses hide a single horse that lost a mark, so each one
 * is checked by itself, on all four ways a horse is made: store horse and foal, in the live game and
 * in the hidden genetics.
 *   - no face, leg or body has less white than the twin's;
 *   - the saved answer, which makes the name say Sabino, is yes exactly when the horse has a clear
 *     sign (a blaze, a stocking or body white) that its twin has not.
 * The last part shows that a horse without the genes is as it was before they came into the game.
 *
 * Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings, limitFaceToSex } from '../services/markingGenerationService.mjs';
import { bornMarkings } from '../services/foalMarkings.mjs';
import { founderBirthMarkings, foalBirthMarkings } from '../services/birthMarkings.mjs';
import { visibleWhitePattern } from '../services/storedMarkings.mjs';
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
const genesWith = others => ({ ...plainGenes, ...others });
const seedsUpTo = count => Array.from({ length: count }, (_, i) => i + 1);

const legSpecificProbabilities = { coronet: 0.4, pastern: 0.3, sock: 0.2, stocking: 0.1 };
const profiles = {
  'ordinary marks': null,
  'one white leg': {
    markingBias: {
      face: { none: 0.5, star: 0.3, strip: 0.15, blaze: 0.05 },
      legsGeneralProbability: 0.4,
      legSpecificProbabilities,
      maxLegsMarked: 1,
    },
  },
  'no big face white on stallions': {
    markingBias: {
      face: { none: 0.2, star: 0.4, strip: 0.2, blaze: 0.2 },
      faceBySex: { male: { none: 0.3, star: 0.7, strip: 0, blaze: 0 } },
      legsGeneralProbability: 0.3,
      legSpecificProbabilities,
      maxLegsMarked: 4,
    },
  },
};

const liveStore = (seed, colorGenotype, profile) => {
  const rng = seededRng(seed);
  const color = calculateBreedPhenotype(colorGenotype, profile, rng);
  const markings = generateMarkings(profile, color.colorName, rng, colorGenotype, 'Stallion', 'Morgan');
  return { phenotype: { ...color, ...limitFaceToSex(markings, profile, 'Stallion') }, colorGenotype };
};
const hiddenStore = (seed, colorGenotype, profile) => {
  const rng = seededRng(seed);
  const color = calculateBreedPhenotype(colorGenotype, profile, rng);
  const { markings, ...hidden } = founderBirthMarkings({
    breedName: 'Morgan',
    breedGeneticProfile: profile,
    colorName: color.colorName,
    colorGenotype,
    sex: 'Stallion',
    rng,
    hiddenRng: seededRng(seed + 40000),
  });
  return { phenotype: { ...color, ...markings }, colorGenotype, ...hidden };
};
/** Parents without a white gene: one with much ordinary white, one with little. */
const parents = [9001, 9002].map(seed => hiddenStore(seed, plainGenes, null));
/** The markings of a foal of two marked parents, as the live game makes them. */
const bornTo = ({ sire, dam, profile, colorName, colorGenotype, rng }) => {
  const foal = { sire, dam, breedName: 'Morgan', breedGeneticProfile: profile, colorName, colorGenotype, rng };
  return bornMarkings({ ...foal, drawSex: () => 'Colt' }).markings;
};
const liveFoal = (seed, colorGenotype, profile) => {
  const rng = seededRng(seed);
  const [sire, dam] = parents;
  const color = calculateBreedPhenotype(colorGenotype, profile, rng, { sire, dam });
  const markings = bornTo({ sire, dam, profile, colorName: color.colorName, colorGenotype, rng });
  return { phenotype: { ...color, ...markings }, colorGenotype };
};
const hiddenFoal = (seed, colorGenotype, profile) => {
  const rng = seededRng(seed);
  const [sire, dam] = parents;
  const color = calculateBreedPhenotype(colorGenotype, profile, rng, { sire, dam });
  const { markings, ...hidden } = foalBirthMarkings({
    sire,
    dam,
    breedName: 'Morgan',
    breedGeneticProfile: profile,
    colorName: color.colorName,
    colorGenotype,
    sex: 'Colt',
    rng,
    hiddenRng: seededRng(seed + 60000),
  });
  return { phenotype: { ...color, ...markings }, colorGenotype, ...hidden };
};
const routes = {
  'store horse, live game': { make: liveStore, count: 600 },
  'foal, live game': { make: liveFoal, count: 600 },
  'store horse, hidden genetics': { make: hiddenStore, count: 40 },
  'foal, hidden genetics': { make: hiddenFoal, count: 40 },
};

const faceSteps = ['none', 'snip', 'star', 'strip', 'blaze'];
const legSteps = ['none', 'coronet', 'pastern', 'sock', 'stocking'];
/** The white of the face, each leg and the body, as numbers. */
const whiteOf = ({ phenotype }) => [
  faceSteps.indexOf(phenotype.faceMarking),
  ...Object.values(phenotype.legMarkings).map(word => legSteps.indexOf(word)),
  phenotype.advancedMarkings.bodyWhitePresent ? 1 : 0,
];
const mostWhite = [4, 4, 4, 4, 4, 1];
/** Whether a horse has a clear sign somewhere that its twin has none. */
const gaveClearSign = (horse, twin) => {
  const without = whiteOf(twin);
  return whiteOf(horse).some((steps, i) => steps === mostWhite[i] && without[i] !== mostWhite[i]);
};
const pairOf = (make, seed, mild, others, profile) => ({
  horse: make(seed, genesWith({ ...others, W_DominantWhite: mild }), profile),
  twin: make(
    seed,
    genesWith({ ...others, W_DominantWhite: mild.replace(/W3[45]/g, 'w').replace(/^w\/(W.*)$/, '$1/w') }),
    profile,
  ),
});

/** Each other white gene beside a mild one; the last two have more than one other. */
const besideOthers = [
  ['W20', 'W20/W35', {}],
  ['tobiano', 'W35/w', { TO_Tobiano: 'TO/to' }],
  ['frame', 'W34/w', { O_FrameOvero: 'O/n' }],
  ['sabino', 'W35/w', { SB1_Sabino1: 'SB1/n' }],
  ['splash', 'W34/w', { SW_SplashWhite: 'SW1/n' }],
  ['a strong white', 'W5/W35', {}],
  ['W20 and tobiano', 'W20/W34', { TO_Tobiano: 'TO/to' }],
  ['frame and splash, two mild copies', 'W34/W35', { O_FrameOvero: 'O/n', SW_SplashWhite: 'SW1/n' }],
];

describe.each(Object.entries(routes))('%s', (_route, { make, count }) => {
  describe.each(Object.entries(profiles))('a breed with %s', (_breed, profile) => {
    it.each(besideOthers)('%s: no horse has less white than without the mild gene', (_gene, mild, others) => {
      let withMore = 0;
      for (const seed of seedsUpTo(count)) {
        const { horse, twin } = pairOf(make, seed, mild, others, profile);
        const [has, had] = [whiteOf(horse), whiteOf(twin)];
        expect([seed, has.map((steps, i) => Math.max(steps, had[i]))]).toEqual([seed, has]);
        expect(horse.phenotype.colorName).toBe(twin.phenotype.colorName);
        withMore += has.some((steps, i) => steps > had[i]) ? 1 : 0;
      }
      expect(withMore).toBeGreaterThan(count / 10); // the gene does add: the check above is not empty
    });

    it.each([
      ['no other white gene', 'W35/w', {}],
      ['no other white gene, two mild copies', 'W34/W35', {}],
      ...besideOthers.filter(([gene]) => gene !== 'a strong white'),
    ])('%s: the answer is yes exactly when the mild gene itself gave a clear sign', (_gene, mild, others) => {
      const answers = { true: 0, false: 0 };
      for (const seed of seedsUpTo(count)) {
        const { horse, twin } = pairOf(make, seed, mild, others, profile);
        expect([seed, horse.phenotype.mildWhiteShows]).toEqual([seed, gaveClearSign(horse, twin)]);
        expect(twin.phenotype).not.toHaveProperty('mildWhiteShows');
        answers[horse.phenotype.mildWhiteShows] += 1;
        if (others.O_FrameOvero && !others.SW_SplashWhite) {
          // Frame is never named, so the name tells of the mild gene alone.
          expect(visibleWhitePattern(horse)).toBe(gaveClearSign(horse, twin) ? 'Sabino' : null);
        }
      }
      const isTwoCopies = !mild.includes('w') && !mild.includes('W20');
      expect(answers.true / count).toBeGreaterThan(isTwoCopies ? 0.999 : 0.25);
      expect(answers.true / count).toBeLessThan(isTwoCopies ? 1.001 : 0.75);
    });
  });
});

describe('the two horses of the second review', () => {
  /** The listed draws, then 0.95 for ever. */
  const listed = draws => {
    const left = [...draws];
    return () => left.shift() ?? 0.95;
  };

  it('a stocking that W20 gave is still there beside a mild gene', () => {
    const draws = [0.1, 0.5, 0.35, 0.8];
    const legsOf = pair =>
      generateMarkings(null, 'Chestnut', listed(draws), genesWith({ W_DominantWhite: pair })).legMarkings;
    expect(legsOf('W20/w')).toMatchObject({ frontRight: 'stocking' });
    expect(legsOf('W20/W35')).toMatchObject({ frontRight: 'stocking' });
  });

  it('a foal with frame whose mild gene made a blaze of its parent’s strip is a Sabino, or has no such blaze', () => {
    const strip = {
      phenotype: {
        colorName: 'Chestnut',
        faceMarking: 'strip',
        legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
        advancedMarkings: {},
        modifiers: {},
      },
      colorGenotype: plainGenes,
    };
    let kept = 0;
    let raised = 0;
    for (const seed of seedsUpTo(1000)) {
      const colorGenotype = genesWith({ W_DominantWhite: 'W35/w', O_FrameOvero: 'O/n' });
      const birth = { sire: strip, dam: strip, profile: null, colorName: 'Chestnut' };
      const foal = bornTo({ ...birth, colorGenotype, rng: seededRng(seed) });
      const twin = bornTo({ ...birth, colorGenotype: genesWith({ O_FrameOvero: 'O/n' }), rng: seededRng(seed) });
      if (twin.faceMarking !== 'strip') {
        continue;
      }
      const name = visibleWhitePattern({ colorGenotype, phenotype: { colorName: 'Chestnut', ...foal } });
      expect(['strip', 'blaze']).toContain(foal.faceMarking);
      if (foal.faceMarking === 'blaze') {
        expect([seed, name]).toEqual([seed, 'Sabino']);
        raised += 1;
      } else {
        kept += 1;
      }
    }
    expect(raised).toBeGreaterThan(200);
    expect(kept).toBeGreaterThan(200);
  });
});

describe('the hidden genetics', () => {
  it.each(besideOthers)('%s: a horse with a mild gene passes on what its twin passes on', (_gene, mild, others) => {
    for (const make of [hiddenStore, hiddenFoal]) {
      for (const seed of seedsUpTo(40)) {
        const { horse, twin } = pairOf(make, seed, mild, others, null);
        expect(horse.ordinaryWhite.status).toBe('current');
        expect(horse.ordinaryWhite.breedingValues).toEqual(twin.ordinaryWhite.breedingValues);
      }
    }
  });

  it('a horse whose hidden white cannot be made again keeps its twin’s, and shows its mild white on the body', () => {
    /** Usable numbers for the first `count` draws, then none that a draw can use. */
    const broken = (seed, count) => {
      const rng = seededRng(seed);
      let used = 0;
      return () => (used++ < count ? rng() : 1);
    };
    const birthOf = (seed, colorGenotype, hiddenRng) =>
      founderBirthMarkings({
        breedName: 'Morgan',
        breedGeneticProfile: null,
        colorName: 'Chestnut',
        colorGenotype,
        sex: 'Mare',
        rng: seededRng(seed),
        hiddenRng,
      });
    let onBody = 0;
    for (const seed of seedsUpTo(60)) {
      const counted = seededRng(seed + 500);
      let draws = 0;
      const twin = birthOf(seed, plainGenes, () => {
        draws += 1;
        return counted();
      });
      const horse = birthOf(seed, genesWith({ W_DominantWhite: 'W34/W35' }), broken(seed + 500, draws));
      const { faceMarking, legMarkings } = twin.markings;
      expect(horse.ordinaryWhite).toEqual(twin.ordinaryWhite);
      expect(horse.development).toEqual(twin.development);
      expect(horse.markings.mildWhiteShows).toBe(true);
      if (horse.markings.faceMarking === faceMarking) {
        expect(horse.markings).toMatchObject({
          faceMarking,
          legMarkings,
          advancedMarkings: { bodyWhitePresent: true },
        });
        onBody += 1;
      }
    }
    expect(onBody).toBe(60);
  });
});

/**
 * Recorded on master 62e430df4, before the two genes were in the game: the markings, the hidden
 * white and the next number of both random sources, for 40 horses of each kind below.
 */
describe('a horse without the genes is exactly as it was before them', () => {
  const kinds = {
    'no white gene': {},
    W20: { W_DominantWhite: 'W20/w' },
    'two W20': { W_DominantWhite: 'W20/W20' },
    'a strong white': { W_DominantWhite: 'W5/w' },
    tobiano: { TO_Tobiano: 'TO/to' },
    'W20 and tobiano': { W_DominantWhite: 'W20/w', TO_Tobiano: 'TO/to' },
    'frame, sabino and splash': { O_FrameOvero: 'O/n', SB1_Sabino1: 'SB1/n', SW_SplashWhite: 'SW1/n' },
  };
  const digestOf = others => {
    const hash = createHash('sha256');
    const colorGenotype = genesWith(others);
    for (const profile of Object.values(profiles)) {
      for (const seed of seedsUpTo(40)) {
        const [sire, dam] = parents;
        const common = { breedName: 'Morgan', breedGeneticProfile: profile, colorName: 'Chestnut', colorGenotype };
        const sources = () => ({ rng: seededRng(seed), hiddenRng: seededRng(seed + 1000) });
        const store = { ...common, sex: 'Stallion', ...sources() };
        const foal = { ...common, sire, dam, sex: 'Colt', ...sources() };
        hash.update(JSON.stringify([founderBirthMarkings(store), store.rng(), store.hiddenRng()]));
        hash.update(JSON.stringify([foalBirthMarkings(foal), foal.rng(), foal.hiddenRng()]));
      }
    }
    return hash.digest('hex').slice(0, 16);
  };

  it.each(Object.entries(kinds))('%s', (kind, others) => {
    expect(digestOf(others)).toBe(recordedOnMaster[kind]);
  });
});

const recordedOnMaster = {
  'no white gene': 'd811e20278672cc0',
  W20: 'a761b1c500d85853',
  'two W20': '4d60eddfb2cd5f3c',
  'a strong white': '3600e2a624ffebbd',
  tobiano: 'a82ff17aa33c14fa',
  'W20 and tobiano': '5d95372921798950',
  'frame, sabino and splash': '9b34bed6e5e2ebb5',
};
