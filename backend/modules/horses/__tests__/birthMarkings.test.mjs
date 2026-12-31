/**
 * Equoria-8xxnf.38: in the hidden genetics a newborn's marking words and its
 * hidden white are made together, so they always agree, and a foal that takes
 * its white from its parents' hidden values still keeps its breed's limits.
 *
 * Owner rulings: Q-DESK-590 (white runs in families), Q-DESK-591 (white-pattern
 * genes raise the chance), Q-DESK-701 B (founder legs by sex), Q-DESK-964 A (face
 * by sex), Q-DESK-1123 A (today's marking words stay), Q-DESK-1143 A (no mark its
 * breed leaves out), q252 (leopard spots need the gene).
 *
 * Real code, the real breed files, seeded random sources, no database.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import { foalBirthMarkings, founderBirthMarkings } from '../services/birthMarkings.mjs';
import {
  generateMarkings,
  inheritMarkings,
  limitFaceToSex,
  limitMarkedLegs,
} from '../services/markingGenerationService.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  ordinaryWhiteLabelsOf,
  ordinaryWhitePairProblems,
} from '../services/appearanceMarkingRecord.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];
const faceWords = ['none', 'star', 'strip', 'blaze', 'snip'];
const legWords = ['none', 'coronet', 'pastern', 'sock', 'stocking'];
const plainGenes = { E_Extension: 'E/e', A_Agouti: 'A/a' };
const w20Genes = { ...plainGenes, W_DominantWhite: 'W20/w' };
const doubleW20Genes = { ...plainGenes, W_DominantWhite: 'W20/W20' };
const leopardGenes = { ...plainGenes, LP_LeopardComplex: 'LP/lp' };

let profiles;
beforeAll(async () => {
  profiles = await loadBreedSourceProfiles();
});

const profileOf = breedName => {
  const profile = profiles.get(breedName);
  expect(profile?.markingBias).toBeDefined();
  return profile;
};

const markedLegs = legs => legNames.filter(leg => legs[leg] !== 'none').length;

/** The plain words the stored mask reads as, in the shape of the markings. */
function wordsOfMask(development) {
  const labels = ordinaryWhiteLabelsOf(development);
  return {
    faceMarking: labels.face.legacyTerm,
    legMarkings: Object.fromEntries(legNames.map(leg => [leg, labels.legs[leg].legacyTerm])),
  };
}

const faceAndLegs = ({ faceMarking, legMarkings }) => ({ faceMarking, legMarkings });

/** A parent that shows these words, with a hidden white block fitted to them. */
function parentShowing(faceMarking, legWord, rng, colorGenotype = plainGenes) {
  const phenotype = {
    colorName: 'Bay',
    faceMarking,
    legMarkings: Object.fromEntries(legNames.map(leg => [leg, legWord])),
    advancedMarkings: {
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: false,
    },
    modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
  };
  const { ordinaryWhite } = buildFoundationOrdinaryWhite({
    colorGenotype,
    liveMarkings: phenotype,
    rng,
  });
  expect(ordinaryWhite.status).toBe('current');
  return { phenotype, colorGenotype, ordinaryWhite };
}

/** Foals of the same two parents. */
function foalsOf(count, { seed, breedName, breedId, sex = 'Filly', sire, dam, colorGenotype = plainGenes }) {
  const rng = seededRng(seed);
  const hiddenRng = seededRng(seed + 1);
  const breedGeneticProfile = breedName ? profileOf(breedName) : null;
  return Array.from({ length: count }, () =>
    foalBirthMarkings({
      sire,
      dam,
      breedId,
      breedName,
      breedGeneticProfile,
      colorName: 'Bay',
      colorGenotype,
      sex,
      rng,
      hiddenRng,
    }),
  );
}

const share = (births, test) => births.filter(({ markings }) => test(markings)).length / births.length;
const hasFaceWhite = markings => markings.faceMarking !== 'none';
const hasLegWhite = markings => markedLegs(markings.legMarkings) > 0;

/** Words, mask and block say the same, and the pair can be stored. */
function expectAgreement({ markings, ordinaryWhite, development }) {
  expect(ordinaryWhite.status).toBe('current');
  expect(ordinaryWhitePairProblems({ ordinaryWhite, development })).toEqual([]);
  expect(wordsOfMask(development)).toEqual(faceAndLegs(markings));
}

describe('founders', () => {
  it.each(['Bardigiano', 'Fjord horse', 'Konik', 'Appaloosa', 'Morgan'])(
    '%s: the same words from the same draws as the live game, both sexes',
    breedName => {
      const breedGeneticProfile = profileOf(breedName);
      const liveRng = seededRng(0x381);
      const rng = seededRng(0x381);
      const hiddenRng = seededRng(0x382);
      for (let i = 0; i < 160; i++) {
        const sex = i % 2 === 0 ? 'Stallion' : 'Mare';
        const colorGenotype = [plainGenes, w20Genes, leopardGenes][i % 3];
        const live = limitFaceToSex(
          generateMarkings(breedGeneticProfile, 'Bay', liveRng, colorGenotype, sex, breedName),
          breedGeneticProfile,
          sex,
        );
        const birth = founderBirthMarkings({
          breedName,
          breedGeneticProfile,
          colorName: 'Bay',
          colorGenotype,
          sex,
          rng,
          hiddenRng,
        });
        expect(Object.keys(birth).sort()).toEqual(['development', 'markings', 'ordinaryWhite']);
        expect(birth.markings).toEqual(live);
        expectAgreement(birth);
        expect(birth.ordinaryWhite.provenance).toMatchObject({
          kind: 'breedSeed',
          conditionedOn: 'liveMarkings',
        });
      }
      expect(rng()).toBe(liveRng());
    },
  );

  it('Bardigiano: at most one white leg for a stallion, two for a mare', () => {
    const { markingBias } = profileOf('Bardigiano');
    // Many white legs, so the limit is reached.
    const breedGeneticProfile = { markingBias: { ...markingBias, legsGeneralProbability: 0.9 } };
    const most = { Stallion: 0, Mare: 0 };
    const rng = seededRng(0x383);
    for (let i = 0; i < 200; i++) {
      const sex = i % 2 === 0 ? 'Stallion' : 'Mare';
      const { markings } = founderBirthMarkings({
        breedName: 'Bardigiano',
        breedGeneticProfile,
        colorName: 'Bay',
        colorGenotype: plainGenes,
        sex,
        rng,
        hiddenRng: rng,
      });
      most[sex] = Math.max(most[sex], markedLegs(markings.legMarkings));
    }
    expect(most).toEqual({ Stallion: 1, Mare: 2 });
  });
});

describe('foals keep their breed limits', () => {
  const whiteParents = seed => {
    const rng = seededRng(seed);
    return { sire: parentShowing('blaze', 'stocking', rng), dam: parentShowing('blaze', 'stocking', rng) };
  };
  const plainParents = seed => {
    const rng = seededRng(seed);
    return { sire: parentShowing('none', 'none', rng), dam: parentShowing('none', 'none', rng) };
  };

  it('two white legs at most in a breed that allows two, though its parents would give more', () => {
    const parents = whiteParents(0x390);
    const free = foalsOf(300, { seed: 0x391, ...parents });
    expect(Math.max(...free.map(({ markings }) => markedLegs(markings.legMarkings)))).toBe(4);
    const limited = foalsOf(300, { seed: 0x391, breedName: 'Camargue horse', ...parents });
    expect(Math.max(...limited.map(({ markings }) => markedLegs(markings.legMarkings)))).toBe(2);
    limited.forEach(expectAgreement);
  });

  it('Bardigiano: a foal of marked parents follows the ordinary limit, one leg, both sexes', () => {
    const parents = whiteParents(0x392);
    for (const sex of ['Colt', 'Filly']) {
      const births = foalsOf(200, { seed: 0x393, breedName: 'Bardigiano', sex, ...parents });
      expect(Math.max(...births.map(({ markings }) => markedLegs(markings.legMarkings)))).toBe(1);
      births.forEach(expectAgreement);
    }
  });

  it('Bardigiano: a foal whose parents have no markings follows the limit of its sex', () => {
    const { sire, dam } = whiteParents(0x394);
    const most = {};
    for (const sex of ['Colt', 'Filly']) {
      const births = foalsOf(200, {
        seed: 0x395,
        breedName: 'Bardigiano',
        sex,
        sire: { ...sire, phenotype: null },
        dam,
      });
      births.forEach(expectAgreement);
      most[sex] = Math.max(...births.map(({ markings }) => markedLegs(markings.legMarkings)));
    }
    expect(most).toEqual({ Colt: 1, Filly: 2 });
  });

  it.each([
    ['Konik', ['none', 'snip', 'star']],
    ['Fjord horse', ['none', 'star']],
  ])('%s: a colt of white-faced parents has no face white, a filly may', (breedName, allowed) => {
    const rng = seededRng(0x396);
    const parents = { sire: parentShowing('star', 'none', rng), dam: parentShowing('star', 'none', rng) };
    const colts = foalsOf(300, { seed: 0x397, breedName, sex: 'Colt', ...parents });
    const fillies = foalsOf(300, { seed: 0x397, breedName, sex: 'Filly', ...parents });
    expect(share(colts, hasFaceWhite)).toBe(0);
    expect(share(fillies, hasFaceWhite)).toBeGreaterThan(0);
    expect(fillies.filter(({ markings }) => !allowed.includes(markings.faceMarking))).toEqual([]);
    [...colts, ...fillies].forEach(expectAgreement);
  });

  it('5,000 foals: the stored mask reads as the words the foal shows, limited or not', () => {
    const breeds = ['Bardigiano', 'Camargue horse', 'Fjord horse', 'Konik', 'Morgan'];
    const plain = plainParents(0x398);
    const white = whiteParents(0x399);
    const families = [white, { sire: white.sire, dam: plain.dam }];
    const births = breeds.flatMap((breedName, b) =>
      families.flatMap((family, f) =>
        ['Colt', 'Filly'].flatMap((sex, s) =>
          foalsOf(250, {
            seed: 0x4000 + b * 100 + f * 10 + s * 2,
            breedName,
            sex,
            colorGenotype: b % 2 === 0 ? plainGenes : w20Genes,
            ...family,
          }),
        ),
      ),
    );
    expect(births).toHaveLength(5000);
    const limited = births.filter(
      ({ ordinaryWhite }) => ordinaryWhite.provenance.conditionedOn === 'liveMarkings',
    ).length;
    const wrong = births.filter(
      ({ markings, ordinaryWhite, development }) =>
        ordinaryWhite.status !== 'current' ||
        JSON.stringify(wordsOfMask(development)) !== JSON.stringify(faceAndLegs(markings)),
    ).length;
    expect(wrong).toBe(0);
    expect(limited).toBeGreaterThan(500);
    expect(5000 - limited).toBeGreaterThan(500);
  }, 120_000);
});

describe('a mark its breed leaves out is left off (Q-DESK-1143 A)', () => {
  const plainMarkings = { faceMarking: 'none', legMarkings: Object.fromEntries(legNames.map(leg => [leg, 'none'])) };
  const pairShowing = (seed, sireWords, damWords = sireWords) => {
    const rng = seededRng(seed);
    return { sire: parentShowing(...sireWords, rng), dam: parentShowing(...damWords, rng) };
  };
  const faceWordsOf = births => [...new Set(births.map(({ markings }) => markings.faceMarking))].sort();
  const legWordsOf = births =>
    [...new Set(births.flatMap(({ markings }) => Object.values(markings.legMarkings)))].sort();

  it.each([
    ['Cleveland Bay', 'strip', ['none', 'snip', 'star', 'strip']],
    ['Friesian', 'strip', ['none', 'snip', 'star', 'strip']],
    ['Bardigiano', 'strip', ['none', 'star', 'strip']],
    ['Castillonnais', 'star', ['none', 'star']],
  ])('%s: a purebred foal has only face marks its breed has', (breedName, parentWord, allowed) => {
    const births = foalsOf(400, { seed: 0x5001, breedName, ...pairShowing(0x5000, [parentWord, 'none']) });
    expect(faceWordsOf(births)).toEqual(allowed);
    births.forEach(expectAgreement);
  });

  it.each([
    ['Bardigiano', 'pastern', ['coronet', 'none', 'pastern']],
    ['Castillonnais', 'coronet', ['coronet', 'none']],
    ['Abaga', 'sock', ['coronet', 'none', 'pastern', 'sock']],
  ])('%s: a purebred foal has only leg marks its breed has', (breedName, parentWord, allowed) => {
    const births = foalsOf(400, { seed: 0x5011, breedName, ...pairShowing(0x5010, ['none', parentWord]) });
    expect(legWordsOf(births)).toEqual(allowed);
    births.forEach(expectAgreement);
  });

  it.each(['Exmoor pony', 'Fjord horse'])(
    '%s: no leg white in a breed without any, even from old parents that show some',
    breedName => {
      const births = foalsOf(200, { seed: 0x5021, breedName, ...pairShowing(0x5020, ['star', 'coronet']) });
      expect(legWordsOf(births)).toEqual(['none']);
      births.forEach(expectAgreement);
    },
  );

  it('clears a left-out leg before it counts the white legs, so an allowed one stays', () => {
    const parents = pairShowing(0x5030, ['strip', 'sock']);
    const allowedFace = ['star', 'strip'];
    const allowedLegs = ['coronet', 'pastern'];
    let laterLegKept = 0;
    for (let seed = 0x5100; seed < 0x5100 + 300; seed++) {
      const drawn = wordsOfMask(
        buildInheritedOrdinaryWhite({
          sireBlock: parents.sire.ordinaryWhite,
          damBlock: parents.dam.ordinaryWhite,
          colorGenotype: plainGenes,
          rng: seededRng(seed + 1),
        }).development,
      );
      const kept = legNames.find(leg => allowedLegs.includes(drawn.legMarkings[leg]));
      const firstMarked = legNames.find(leg => drawn.legMarkings[leg] !== 'none');
      laterLegKept += kept !== undefined && kept !== firstMarked ? 1 : 0;
      const [birth] = foalsOf(1, { seed, breedName: 'Bardigiano', ...parents });
      expect(faceAndLegs(birth.markings)).toEqual({
        faceMarking: allowedFace.includes(drawn.faceMarking) ? drawn.faceMarking : 'none',
        legMarkings: { ...plainMarkings.legMarkings, ...(kept && { [kept]: drawn.legMarkings[kept] }) },
      });
      expectAgreement(birth);
    }
    expect(laterLegKept).toBeGreaterThan(10);
  });

  it('a breed that has every mark keeps every mark its foals draw', () => {
    const births = foalsOf(400, { seed: 0x5041, breedName: 'Morgan', ...pairShowing(0x5040, ['strip', 'sock']) });
    expect(faceWordsOf(births)).toEqual([...faceWords].sort());
    expect(legWordsOf(births)).toEqual([...legWords].sort());
    // Not one was built a second time: nothing was left off.
    births.forEach(({ ordinaryWhite }) => expect(ordinaryWhite.provenance.conditionedOn).toBe('nothing'));
  });

  it('white from the W20 gene stays: one step more than the breed table for each copy', () => {
    const { markingBias } = profileOf('Morgan');
    const breedGeneticProfile = {
      markingBias: {
        ...markingBias,
        face: { none: 0.5, star: 0.5, strip: 0, blaze: 0, snip: 0 },
        legSpecificProbabilities: { coronet: 1, pastern: 0, sock: 0, stocking: 0 },
      },
    };
    const parents = pairShowing(0x5050, ['strip', 'pastern']);
    const birthsWith = colorGenotype => {
      const rng = seededRng(0x5051);
      const hiddenRng = seededRng(0x5052);
      return Array.from({ length: 400 }, () =>
        foalBirthMarkings({
          ...parents,
          breedName: 'Morgan',
          breedGeneticProfile,
          colorName: 'Bay',
          colorGenotype,
          sex: 'Filly',
          rng,
          hiddenRng,
        }),
      );
    };
    const wordsWith = genes => [faceWordsOf(birthsWith(genes)), legWordsOf(birthsWith(genes))];
    expect(wordsWith(plainGenes)).toEqual([
      ['none', 'star'],
      ['coronet', 'none'],
    ]);
    expect(wordsWith(w20Genes)).toEqual([
      ['none', 'star', 'strip'],
      ['coronet', 'none', 'pastern'],
    ]);
    expect(wordsWith(doubleW20Genes)).toEqual([
      ['blaze', 'none', 'star', 'strip'],
      ['coronet', 'none', 'pastern', 'sock'],
    ]);
  });

  it('a purebred foal whose white cannot be built is held to its breed too', () => {
    const { sire, dam } = pairShowing(0x5060, ['blaze', 'stocking']);
    const family = { breedName: 'Bardigiano', sire: { ...sire, ordinaryWhite: null }, dam };
    const births = foalsOf(200, { seed: 0x5061, ...family });
    births.forEach(({ ordinaryWhite }) => expect(ordinaryWhite.status).toBe('quarantined'));
    expect(faceWordsOf(births).filter(word => !['none', 'star', 'strip'].includes(word))).toEqual([]);
    expect(legWordsOf(births).filter(word => !['none', 'coronet', 'pastern'].includes(word))).toEqual([]);
  });

  describe('a foal whose sire is of another breed (a pregnancy from before the same-breed rule)', () => {
    /** Every word the live game gives such foals, by region, over many births. */
    function liveWordsOf({ sire, dam, breedName, sex, colorGenotype }) {
      const profile = profileOf(breedName);
      const rng = seededRng(0x5070);
      const seen = Object.fromEntries(['face', ...legNames].map(region => [region, new Set()]));
      for (let i = 0; i < 3000; i++) {
        const { faceMarking, legMarkings } = limitFaceToSex(
          inheritMarkings(
            sire.phenotype,
            dam.phenotype,
            profile,
            'Bay',
            rng,
            colorGenotype,
            { sire: sire.colorGenotype, dam: dam.colorGenotype },
            breedName,
          ),
          profile,
          sex,
        );
        seen.face.add(faceMarking);
        legNames.forEach(leg => seen[leg].add(legMarkings[leg]));
      }
      return seen;
    }

    const crossbredFoals = (count, seed, breedName, sex, { sire, dam }, colorGenotype = plainGenes) =>
      foalsOf(count, {
        seed,
        breedName,
        sex,
        colorGenotype,
        breedId: 1,
        sire: { ...sire, breedId: 2 },
        dam: { ...dam, breedId: 1 },
      });

    it.each([
      ['Bardigiano', 'Filly', plainGenes],
      ['Castillonnais', 'Colt', plainGenes],
      ['Exmoor pony', 'Filly', plainGenes],
      ['Fjord horse', 'Colt', plainGenes],
    ])('%s %s: shows only marks the live game could give it', (breedName, sex, colorGenotype) => {
      const parents = pairShowing(0x5071, ['blaze', 'stocking'], ['none', 'none']);
      const live = liveWordsOf({ ...parents, breedName, sex, colorGenotype });
      const births = crossbredFoals(400, 0x5072, breedName, sex, parents, colorGenotype);
      const strange = births.filter(
        ({ markings }) =>
          !live.face.has(markings.faceMarking) || legNames.some(leg => !live[leg].has(markings.legMarkings[leg])),
      );
      expect(strange).toEqual([]);
      births.forEach(expectAgreement);
    });

    it('keeps the mark its sire shows, which a purebred foal does not', () => {
      const parents = pairShowing(0x5081, ['blaze', 'stocking'], ['star', 'none']);
      const crossbred = crossbredFoals(400, 0x5082, 'Bardigiano', 'Filly', parents);
      expect(faceWordsOf(crossbred)).toEqual(['blaze', 'none', 'star', 'strip']);
      expect(legWordsOf(crossbred)).toEqual(['coronet', 'none', 'pastern', 'stocking']);
      const purebred = foalsOf(400, { seed: 0x5082, breedName: 'Bardigiano', ...parents });
      expect(faceWordsOf(purebred)).toEqual(['none', 'star', 'strip']);
      expect(legWordsOf(purebred)).toEqual(['coronet', 'none', 'pastern']);
    });

    it('takes the sire’s W20 white off his mark when the foal has no W20', () => {
      const rng = seededRng(0x5090);
      const sire = parentShowing('blaze', 'none', rng, w20Genes);
      const dam = parentShowing('none', 'none', rng);
      const births = crossbredFoals(400, 0x5091, 'Castillonnais', 'Filly', { sire, dam });
      // His blaze without his W20 is a strip, as in the live game.
      expect(faceWordsOf(births)).toEqual(['none', 'star', 'strip']);
      const withGene = crossbredFoals(400, 0x5091, 'Castillonnais', 'Filly', { sire, dam }, w20Genes);
      expect(faceWordsOf(withGene)).toEqual(['blaze', 'none', 'star', 'strip']);
    });
  });
});

describe('foals: everything but the face and legs stays with today’s rules', () => {
  const parents = () => {
    const rng = seededRng(0x3b0);
    const sire = parentShowing('star', 'sock', rng, leopardGenes);
    const dam = parentShowing('none', 'none', rng, leopardGenes);
    sire.phenotype.advancedMarkings.snowflakePresent = true;
    dam.phenotype.advancedMarkings.frostPresent = true;
    sire.phenotype.modifiers.isRabicano = true;
    return { sire, dam };
  };

  it('the other markings are the live ones, from the same live draws', () => {
    const { sire, dam } = parents();
    const breedGeneticProfile = profileOf('Appaloosa');
    const liveRng = seededRng(0x3b1);
    const rng = seededRng(0x3b1);
    const hiddenRng = seededRng(0x3b2);
    for (let i = 0; i < 200; i++) {
      const colorGenotype = i % 2 === 0 ? leopardGenes : w20Genes;
      const live = inheritMarkings(
        sire.phenotype,
        dam.phenotype,
        breedGeneticProfile,
        'Bay',
        liveRng,
        colorGenotype,
        { sire: sire.colorGenotype, dam: dam.colorGenotype },
        'Appaloosa',
      );
      const { markings } = foalBirthMarkings({
        sire,
        dam,
        breedName: 'Appaloosa',
        breedGeneticProfile,
        colorName: 'Bay',
        colorGenotype,
        sex: 'Colt',
        rng,
        hiddenRng,
      });
      expect(markings.advancedMarkings).toEqual(live.advancedMarkings);
      expect(markings.modifiers).toEqual(live.modifiers);
    }
    expect(rng()).toBe(liveRng());
  });

  it('snowflake and frost only with the leopard gene; two W20 copies show body white', () => {
    const { sire, dam } = parents();
    const spotted = ({ advancedMarkings: a }) => a.snowflakePresent || a.frostPresent;
    const family = { breedName: 'Appaloosa', sire, dam };
    expect(share(foalsOf(200, { seed: 0x3b3, ...family }), spotted)).toBe(0);
    expect(share(foalsOf(200, { seed: 0x3b3, ...family, colorGenotype: leopardGenes }), spotted)).toBeGreaterThan(0.3);
    const bodyWhite = ({ advancedMarkings }) => advancedMarkings.bodyWhitePresent;
    expect(share(foalsOf(50, { seed: 0x3b4, ...family, colorGenotype: doubleW20Genes }), bodyWhite)).toBe(1);
    expect(share(foalsOf(50, { seed: 0x3b4, ...family, colorGenotype: w20Genes }), bodyWhite)).toBe(0);
  });

  it('the markings have exactly today’s keys and words', () => {
    const { sire, dam } = parents();
    const births = foalsOf(200, { seed: 0x3b5, breedName: 'Morgan', sire, dam });
    for (const birth of births) {
      expect(Object.keys(birth)).toEqual(['markings', 'ordinaryWhite', 'development']);
      const { markings } = birth;
      expect(Object.keys(markings)).toEqual(['faceMarking', 'legMarkings', 'advancedMarkings', 'modifiers']);
      expect(Object.keys(markings.legMarkings)).toEqual(legNames);
      expect(faceWords).toContain(markings.faceMarking);
      legNames.forEach(leg => expect(legWords).toContain(markings.legMarkings[leg]));
    }
  });
});

describe('white runs in families (Q-DESK-590, Q-DESK-591)', () => {
  it('two white-faced parents give more face white than two plain ones, never always', () => {
    const rng = seededRng(0x3c0);
    const marked = { sire: parentShowing('blaze', 'none', rng), dam: parentShowing('blaze', 'none', rng) };
    const plain = { sire: parentShowing('none', 'none', rng), dam: parentShowing('none', 'none', rng) };
    const fromMarked = share(foalsOf(600, { seed: 0x3c1, ...marked }), hasFaceWhite);
    const fromPlain = share(foalsOf(600, { seed: 0x3c1, ...plain }), hasFaceWhite);
    expect(fromMarked).toBeGreaterThan(fromPlain + 0.15);
    expect(fromMarked).toBeLessThan(1);
    expect(fromPlain).toBeGreaterThan(0);
  });

  it.each([
    ['W20', w20Genes],
    ['splash', { ...plainGenes, SW_SplashWhite: 'SW1/n' }],
  ])('a foal with %s has more face and leg white than one without', (_, colorGenotype) => {
    const rng = seededRng(0x3c2);
    const parents = { sire: parentShowing('none', 'none', rng), dam: parentShowing('none', 'none', rng) };
    const without = foalsOf(600, { seed: 0x3c3, ...parents });
    const withGene = foalsOf(600, { seed: 0x3c3, ...parents, colorGenotype });
    expect(share(withGene, hasFaceWhite)).toBeGreaterThan(share(without, hasFaceWhite) + 0.05);
    expect(share(withGene, hasLegWhite)).toBeGreaterThan(share(without, hasLegWhite) + 0.05);
  });
});

describe('when the hidden white cannot be built, the foal still has complete markings', () => {
  /** The live markings of the same draws, limited as the live game limits them. */
  function liveFoal({ sire, dam, breedName, sex, rng }) {
    const profile = profileOf(breedName);
    const args = [profile, 'Bay', rng, plainGenes];
    const live =
      sire.phenotype && dam.phenotype
        ? inheritMarkings(
            sire.phenotype,
            dam.phenotype,
            ...args,
            { sire: sire.colorGenotype, dam: dam.colorGenotype },
            breedName,
          )
        : generateMarkings(...args, sex, breedName);
    return limitFaceToSex(live, profile, sex);
  }

  it.each([
    ['Konik', 'Colt', true],
    ['Morgan', 'Filly', true],
    ['Bardigiano', 'Filly', false],
  ])('%s %s: a parent without a white block leaves the live words', (breedName, sex, hasPhenotype) => {
    const rng = seededRng(0x3e0);
    const sire = { ...parentShowing('star', 'sock', rng), ordinaryWhite: null };
    const dam = parentShowing('strip', 'none', rng);
    if (!hasPhenotype) {
      sire.phenotype = null;
    }
    const births = foalsOf(100, { seed: 0x3e1, breedName, sex, sire, dam });
    const liveRng = seededRng(0x3e1);
    for (const { markings, ordinaryWhite, development } of births) {
      expect(markings).toEqual(liveFoal({ sire, dam, breedName, sex, rng: liveRng }));
      expect(development).toBeNull();
      expect(ordinaryWhite.status).toBe('quarantined');
      expect(ordinaryWhite.problems).toEqual([
        { code: 'parentOrdinaryWhiteNotCurrent', parent: 'sire', state: 'missing' },
      ]);
    }
  });

  it('a second build that fails leaves the live words, never the unlimited ones', () => {
    const parentRng = seededRng(0x3e2);
    const sire = parentShowing('blaze', 'stocking', parentRng);
    const dam = parentShowing('none', 'sock', parentRng);
    const breedGeneticProfile = profileOf('Camargue horse');
    const family = { sire, dam, breedName: 'Camargue horse', sex: 'Colt' };
    /** One colt; the hidden random source breaks after `usable` draws. */
    const birthWith = (seed, usable) => {
      const source = seededRng(seed + 1);
      let draws = 0;
      const hiddenRng = () => {
        draws += 1;
        if (draws > usable) {
          throw new Error('the random source broke');
        }
        return source();
      };
      const birth = foalBirthMarkings({
        ...family,
        breedGeneticProfile,
        colorName: 'Bay',
        colorGenotype: plainGenes,
        rng: seededRng(seed),
        hiddenRng,
      });
      return { birth, draws };
    };
    const liveWords = seed => liveFoal({ ...family, rng: seededRng(seed) });
    // A colt whose first, free build was limited, so a second one followed, and whose limited
    // words are not the live ones, so the two cannot be mistaken for each other.
    const seed = [...Array(200).keys()].find(s => {
      const { markings, ordinaryWhite } = birthWith(s, Infinity).birth;
      return (
        ordinaryWhite.provenance.conditionedOn === 'liveMarkings' &&
        JSON.stringify(faceAndLegs(markings)) !== JSON.stringify(faceAndLegs(liveWords(s)))
      );
    });
    expect(seed).toBeDefined();
    const { birth } = birthWith(seed, birthWith(seed, Infinity).draws - 1);
    expect(birth.ordinaryWhite.status).toBe('quarantined');
    expect(birth.ordinaryWhite.problems).toEqual([{ code: 'buildFailed', message: 'the random source broke' }]);
    expect(birth.development).toBeNull();
    expect(birth.markings).toEqual(liveWords(seed));
    expect(markedLegs(birth.markings.legMarkings)).toBeLessThanOrEqual(2);
  });

  it('a second build that fails once is tried again for the live words (Equoria-8xxnf.20)', () => {
    const parentRng = seededRng(0x3e2);
    const sire = parentShowing('blaze', 'stocking', parentRng);
    const dam = parentShowing('none', 'sock', parentRng);
    /** One colt; the hidden random source breaks on that one draw only. */
    const birthWith = (seed, brokenDraw) => {
      const source = seededRng(seed + 1);
      let draws = 0;
      const birth = foalBirthMarkings({
        sire,
        dam,
        breedName: 'Camargue horse',
        breedGeneticProfile: profileOf('Camargue horse'),
        colorName: 'Bay',
        colorGenotype: plainGenes,
        sex: 'Colt',
        rng: seededRng(seed),
        hiddenRng: () => {
          draws += 1;
          if (draws === brokenDraw) {
            throw new Error('the random source broke');
          }
          return source();
        },
      });
      return { birth, draws };
    };
    let retried = 0;
    for (let seed = 0; seed < 60; seed++) {
      const whole = birthWith(seed, 0);
      if (whole.birth.ordinaryWhite.provenance.conditionedOn !== 'liveMarkings') {
        continue; // its first, free build was kept
      }
      const { birth } = birthWith(seed, whole.draws);
      const live = liveFoal({ sire, dam, breedName: 'Camargue horse', sex: 'Colt', rng: seededRng(seed) });
      expect(birth.markings).toEqual(live);
      expectAgreement(birth);
      retried += JSON.stringify(faceAndLegs(live)) === JSON.stringify(faceAndLegs(whole.birth.markings)) ? 0 : 1;
    }
    expect(retried).toBeGreaterThan(5);
  });
});

describe('limitMarkedLegs', () => {
  const allMarked = () => ({
    frontLeft: 'sock',
    frontRight: 'coronet',
    hindLeft: 'stocking',
    hindRight: 'pastern',
  });

  it('keeps the first marked legs in leg order, clears the rest and leaves its input alone', () => {
    const legs = { ...allMarked(), frontLeft: 'none' };
    expect(limitMarkedLegs(legs, { maxLegsMarked: 2 })).toEqual({
      frontLeft: 'none',
      frontRight: 'coronet',
      hindLeft: 'stocking',
      hindRight: 'none',
    });
    expect(legs).toEqual({ ...allMarked(), frontLeft: 'none' });
  });

  it('uses the limit by sex only when a sex is given; without a limit four legs stay', () => {
    const bias = { maxLegsMarked: 1, maxLegsMarkedBySex: { male: 1, female: 2 } };
    expect(markedLegs(limitMarkedLegs(allMarked(), bias))).toBe(1);
    expect(markedLegs(limitMarkedLegs(allMarked(), bias, 'Filly'))).toBe(2);
    expect(markedLegs(limitMarkedLegs(allMarked(), bias, 'Colt'))).toBe(1);
    expect(limitMarkedLegs(allMarked(), null)).toEqual(allMarked());
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
