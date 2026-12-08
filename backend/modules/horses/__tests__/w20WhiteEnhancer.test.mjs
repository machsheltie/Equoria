/**
 * W20 adds white, it does not make a white horse (owner ruling 2026-12-07,
 * Q-DESK-534, Equoria-a5x2w).
 *
 * Real horses: W20 (KIT p.Arg682His) has "a very subtle white-increasing
 * effect" (Hauswirth et al. 2013, Anim Genet 44:763); it adds face, leg and
 * body white (Negro et al. 2017, Anim Genet 48:349; Brooks et al. 2020, Anim
 * Genet 51:707); W20/W20 horses live and are not white; W20 with W5 or W22 is
 * white or nearly white (Hauswirth 2013; McFadden et al. 2024, Animals 14:451).
 *
 * W20's white is added to the rolled markings, and Morgans carry W20 at the
 * estimated real rate. The color name is covered in w20ColorName.test.mjs.
 * Pure functions, real breed data; no DB.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import {
  generateMarkings,
  inheritMarkings,
  parentWhiteEnhancementLevel,
  whiteEnhancementLevel,
} from '../services/markingGenerationService.mjs';
import { hasPreW20WhiteName, hasW20BodyWhite } from '../services/markingWhiteEnhancer.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const morganProfile = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Morgan USA.txt'), 'utf8'),
  'Morgan USA.txt',
).profile;

const wildType = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

describe('W20 adds white to the markings (Equoria-a5x2w)', () => {
  it('counts W20 white steps: one per copy, one more with another white gene', () => {
    const level = extra => whiteEnhancementLevel({ ...wildType, ...extra });
    expect(level({})).toBe(0);
    expect(level({ TO_Tobiano: 'TO/to' })).toBe(0);
    expect(level({ W_DominantWhite: 'W20/w' })).toBe(1);
    expect(level({ W_DominantWhite: 'W20/W20' })).toBe(2);
    expect(level({ W_DominantWhite: 'W20/w', TO_Tobiano: 'TO/to' })).toBe(2);
    expect(level({ W_DominantWhite: 'W20/w', SW_SplashWhite: 'SW1/n' })).toBe(2);
    expect(level({ W_DominantWhite: 'W20/w', O_FrameOvero: 'O/n' })).toBe(2);
    expect(level({ W_DominantWhite: 'W20/w', SB1_Sabino1: 'SB1/n' })).toBe(2);
    expect(level({ W_DominantWhite: 'W5/W20' })).toBe(2);
    expect(level({ W_DominantWhite: 'W20/W20', SW_SplashWhite: 'SW1/n' })).toBe(3);
    expect(whiteEnhancementLevel(null)).toBe(0);
  });

  it('a W20 horse rolls bigger face and leg markings, W20/W20 bigger again', () => {
    const profile = {
      markingBias: {
        face: { star: 1 },
        legsGeneralProbability: 1,
        legSpecificProbabilities: { coronet: 1 },
        maxLegsMarked: 4,
      },
    };
    const roll = pair =>
      generateMarkings(profile, 'Standard Bay', seededRng(7), { ...wildType, W_DominantWhite: pair });
    const none = roll('w/w');
    const one = roll('W20/w');
    const two = roll('W20/W20');
    expect([none.faceMarking, one.faceMarking, two.faceMarking]).toEqual(['star', 'strip', 'blaze']);
    expect(Object.values(none.legMarkings)).toEqual(['coronet', 'coronet', 'coronet', 'coronet']);
    expect(Object.values(one.legMarkings)).toEqual(['pastern', 'pastern', 'pastern', 'pastern']);
    expect(Object.values(two.legMarkings)).toEqual(['sock', 'sock', 'sock', 'sock']);
  });

  it('only two W20 copies give the sabino-like body white, read from the genes and stored as a drawn marking', () => {
    const genes = pair => ({ ...wildType, W_DominantWhite: pair });
    expect(hasW20BodyWhite(genes('w/w'))).toBe(false);
    expect(hasW20BodyWhite(genes('W20/w'))).toBe(false);
    expect(hasW20BodyWhite(genes('W20/W20'))).toBe(true);
    expect(hasW20BodyWhite(null)).toBe(false);

    // Review 2 F1: a stored body-white flag that the horse page did not draw
    // told the genotype. Owner Q-DESK-534 A (2026-12-08) and the Codex review of
    // 352b6e560: W20/W20 shows a sabino-like body white, so the horse page now
    // draws it (MarkingsPanel 'Body White'). Every horse has the same advanced
    // marking keys, whatever the W20 copies; only the drawn value differs.
    const drawn = ['bloodyShoulderPresent', 'bodyWhitePresent', 'frostPresent', 'snowflakePresent'];
    for (const pair of ['w/w', 'W20/w', 'W20/W20']) {
      const rolled = generateMarkings(morganProfile, 'Standard Bay', seededRng(3), genes(pair));
      expect([pair, Object.keys(rolled.advancedMarkings).sort()]).toEqual([pair, drawn]);
      expect([pair, rolled.advancedMarkings.bodyWhitePresent]).toEqual([pair, pair === 'W20/W20']);
    }

    const parent = {
      faceMarking: 'blaze',
      advancedMarkings: { bloodyShoulderPresent: false, snowflakePresent: false, frostPresent: false },
    };
    for (const pair of ['W20/w', 'W20/W20']) {
      const foal = inheritMarkings(parent, parent, morganProfile, 'Standard Bay', () => 0.1, genes(pair), {
        sire: genes('W20/W20'),
        dam: genes('W20/W20'),
      });
      expect([pair, Object.keys(foal.advancedMarkings).sort()]).toEqual([pair, drawn]);
      expect([pair, foal.advancedMarkings.bodyWhitePresent]).toEqual([pair, pair === 'W20/W20']);
    }
  });

  it('a two-copy W20 foal of unmarked parents still shows white: the sabino-like body white (Codex review of 352b6e560)', () => {
    // Owner Q-DESK-534 A (2026-12-08): W20 keeps the horse's own color and only
    // adds white, a sabino-like look; the bead specifies a body-white overlay
    // for W20/W20. A 'none' face or leg is never stepped, so before this fix a
    // W20/W20 foal that took its parents' bare face and legs showed no white.
    const genes = pair => ({ ...wildType, W_DominantWhite: pair });
    const unmarked = {
      colorName: 'Standard Bay',
      faceMarking: 'none',
      legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
      advancedMarkings: { bloodyShoulderPresent: false, snowflakePresent: false, frostPresent: false },
      modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
    };
    /** Any white a player sees on the horse page: face, legs or body white. */
    const showsWhite = markings =>
      markings.faceMarking !== 'none' ||
      Object.values(markings.legMarkings).some(leg => leg !== 'none') ||
      markings.advancedMarkings.bodyWhitePresent === true;
    // rng 0.1: every slot comes from the sire, so face and legs are bare.
    const foal = pair =>
      inheritMarkings(unmarked, unmarked, morganProfile, 'Standard Bay', () => 0.1, genes(pair), {
        sire: genes('W20/w'),
        dam: genes('W20/w'),
      });
    const double = foal('W20/W20');
    expect(double.faceMarking).toBe('none');
    expect(Object.values(double.legMarkings)).toEqual(['none', 'none', 'none', 'none']);
    expect(double.advancedMarkings.bodyWhitePresent).toBe(true);
    expect(showsWhite(double)).toBe(true);
    // The body white is the foal's own (from its genes), never a parent's.
    expect(foal('W20/w').advancedMarkings.bodyWhitePresent).toBe(false);
    expect(foal('w/w').advancedMarkings.bodyWhitePresent).toBe(false);
    const bodyWhiteParent = {
      ...unmarked,
      advancedMarkings: { ...unmarked.advancedMarkings, bodyWhitePresent: true },
    };
    const fromDouble = inheritMarkings(
      bodyWhiteParent,
      bodyWhiteParent,
      morganProfile,
      'Standard Bay',
      () => 0.1,
      genes('W20/w'),
      {
        sire: genes('W20/W20'),
        dam: genes('W20/W20'),
      },
    );
    expect(fromDouble.advancedMarkings.bodyWhitePresent).toBe(false);

    // A fresh roll: every W20/W20 horse has body white, no other horse has it,
    // and its base color stays.
    const rng = seededRng(23);
    for (let i = 0; i < 200; i++) {
      for (const pair of ['w/w', 'W20/w', 'W20/W20']) {
        const colorName = calculatePhenotype(genes(pair)).colorName;
        expect([pair, colorName]).toEqual([pair, 'Standard Bay']);
        const rolled = generateMarkings(morganProfile, colorName, rng, genes(pair));
        expect([pair, rolled.advancedMarkings.bodyWhitePresent]).toEqual([pair, pair === 'W20/W20']);
      }
    }
  });

  it('over many Morgans, W20 means fewer bare faces and legs and more big white', () => {
    const tally = (extra, seed) => {
      const rng = seededRng(seed);
      const n = 20000;
      let bareFace = 0;
      let blaze = 0;
      let markedLegs = 0;
      let stockings = 0;
      for (let i = 0; i < n; i++) {
        const { faceMarking, legMarkings } = generateMarkings(morganProfile, 'Standard Bay', rng, {
          ...wildType,
          ...extra,
        });
        bareFace += faceMarking === 'none' ? 1 : 0;
        blaze += faceMarking === 'blaze' ? 1 : 0;
        for (const leg of Object.values(legMarkings)) {
          markedLegs += leg !== 'none' ? 1 : 0;
          stockings += leg === 'stocking' ? 1 : 0;
        }
      }
      return { bareFace: bareFace / n, blaze: blaze / n, legs: markedLegs / n, stockings: stockings / n };
    };
    const plain = tally({}, 11);
    const one = tally({ W_DominantWhite: 'W20/w' }, 11);
    const two = tally({ W_DominantWhite: 'W20/W20' }, 11);
    const oneWithSplash = tally({ W_DominantWhite: 'W20/w', SW_SplashWhite: 'SW1/n' }, 11);

    // The Morgan's own odds without W20: 28% bare faces, 0.45 chance per leg.
    expect(plain.bareFace).toBeGreaterThan(0.26);
    expect(plain.bareFace).toBeLessThan(0.3);
    expect(plain.legs).toBeGreaterThan(1.7);
    expect(plain.legs).toBeLessThan(1.9);
    for (const key of ['blaze', 'legs', 'stockings']) {
      expect([key, one[key] > plain[key]]).toEqual([key, true]);
      expect([key, two[key] > one[key]]).toEqual([key, true]);
      expect([key, oneWithSplash[key] >= two[key] * 0.95]).toEqual([key, true]);
    }
    expect(one.bareFace).toBeLessThan(plain.bareFace);
    expect(two.bareFace).toBeLessThan(one.bareFace);
  });

  it('a foal takes a parent marking without the parent W20 white, then adds its own', () => {
    const w20Parent = {
      colorName: 'Standard Bay',
      isWhite: false,
      faceMarking: 'strip',
      legMarkings: { frontLeft: 'pastern', frontRight: 'none', hindLeft: 'sock', hindRight: 'coronet' },
      advancedMarkings: { bloodyShoulderPresent: false },
    };
    const plainParent = {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'coronet', frontRight: 'none', hindLeft: 'pastern', hindRight: 'coronet' },
      advancedMarkings: {},
    };
    // rng 0.1: every slot comes from the sire.
    const parentGenes = new Map([
      [w20Parent, { ...wildType, W_DominantWhite: 'W20/w' }],
      [plainParent, wildType],
    ]);
    const foal = (sire, pair) =>
      inheritMarkings(
        sire,
        plainParent,
        morganProfile,
        'Standard Bay',
        () => 0.1,
        { ...wildType, W_DominantWhite: pair },
        { sire: parentGenes.get(sire), dam: wildType },
      );

    // W20 parent to W20 foal: the same white, not stacked again.
    const w20Foal = foal(w20Parent, 'W20/w');
    expect(w20Foal.faceMarking).toBe('strip');
    expect(w20Foal.legMarkings).toEqual(w20Parent.legMarkings);

    // W20 parent to a foal without W20: the parent's own marking under its W20 white.
    const plainFoal = foal(w20Parent, 'w/w');
    expect(plainFoal.faceMarking).toBe('star');
    expect(plainFoal.legMarkings).toEqual({
      frontLeft: 'coronet',
      frontRight: 'none',
      hindLeft: 'pastern',
      hindRight: 'coronet',
    });

    // Parent without W20 to a W20/W20 foal: two steps more white.
    const doubleFoal = foal(plainParent, 'W20/W20');
    expect(doubleFoal.faceMarking).toBe('blaze');
    expect(doubleFoal.legMarkings).toEqual({
      frontLeft: 'sock',
      frontRight: 'none',
      hindLeft: 'stocking',
      hindRight: 'sock',
    });
  });

  it('reads a parent W20 white from its genes, and none from a parent still stored with its pre-ruling white name', () => {
    const w20 = { ...wildType, W_DominantWhite: 'W20/w' };
    const w20w20 = { ...wildType, W_DominantWhite: 'W20/W20' };
    const w5w20 = { ...wildType, W_DominantWhite: 'W5/W20' };
    const own = { colorName: 'Standard Bay', isWhite: false };
    expect(parentWhiteEnhancementLevel(own, w20)).toBe(1);
    expect(parentWhiteEnhancementLevel(own, w20w20)).toBe(2);
    expect(parentWhiteEnhancementLevel({ colorName: 'Dominant White Sabino', isWhite: true }, w5w20)).toBe(2);
    expect(parentWhiteEnhancementLevel(own, wildType)).toBe(0);
    expect(parentWhiteEnhancementLevel(own, null)).toBe(0);
    // Stored before the ruling: named white, markings without W20 white.
    expect(parentWhiteEnhancementLevel({ colorName: 'Dominant White', isWhite: true }, w20)).toBe(0);
    expect(parentWhiteEnhancementLevel({ colorName: 'Compound Dominant White', isWhite: true }, w20w20)).toBe(0);
    expect(parentWhiteEnhancementLevel({ colorName: 'Compound Dominant White', isWhite: true }, w5w20)).toBe(0);

    // Review 2 N1: W20 with another W allele under the oldest name, Dominant
    // White, or the name rename-coat-colors.mjs gives it after the ruling. The
    // markings tell it from a horse made after the ruling, whose face and legs
    // are never below W20's two steps (strip, sock).
    const w3w20 = { ...wildType, W_DominantWhite: 'W3/W20' };
    const w22w20 = { ...wildType, W_DominantWhite: 'W22/W20' };
    const oldMarkings = {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'coronet', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
    };
    const newMarkings = {
      faceMarking: 'strip',
      legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
    };
    const named = (colorName, markings) => ({ colorName, isWhite: true, ...markings });
    expect(hasPreW20WhiteName(named('Dominant White', oldMarkings), w3w20)).toBe(true);
    expect(hasPreW20WhiteName(named('Dominant White', oldMarkings), w22w20)).toBe(true);
    expect(hasPreW20WhiteName(named('Dominant White Sabino', oldMarkings), w22w20)).toBe(true);
    expect(parentWhiteEnhancementLevel(named('Dominant White', oldMarkings), w3w20)).toBe(0);
    expect(parentWhiteEnhancementLevel(named('Dominant White Sabino', oldMarkings), w22w20)).toBe(0);
    // One low leg is enough.
    const oneLowLeg = { ...newMarkings, legMarkings: { ...newMarkings.legMarkings, hindRight: 'pastern' } };
    expect(hasPreW20WhiteName(named('Dominant White', oneLowLeg), w3w20)).toBe(true);
    // Made after the ruling: read from the genes.
    expect(hasPreW20WhiteName(named('Dominant White', newMarkings), w3w20)).toBe(false);
    expect(hasPreW20WhiteName(named('Dominant White Sabino', newMarkings), w22w20)).toBe(false);
    expect(parentWhiteEnhancementLevel(named('Dominant White', newMarkings), w3w20)).toBe(2);
    // A W horse without W20 is never pre-ruling W20, whatever its markings.
    expect(hasPreW20WhiteName(named('Dominant White', oldMarkings), { ...wildType, W_DominantWhite: 'W3/w' })).toBe(
      false,
    );
    // The pre-ruling W3/W20 parent's star passes to a W20/w foal one step bigger.
    const oldFoal = inheritMarkings(named('Dominant White', oldMarkings), null, null, 'Standard Bay', () => 0.1, w20, {
      sire: w3w20,
    });
    expect(oldFoal.faceMarking).toBe('strip');

    // A pre-ruling W20/w parent's strip passes to a W20/w foal one step bigger.
    const preRuling = { colorName: 'Dominant White', isWhite: true, faceMarking: 'strip' };
    const foal = inheritMarkings(preRuling, null, null, 'Standard Bay', () => 0.1, w20, { sire: w20 });
    expect(foal.faceMarking).toBe('blaze');
  });

  it('a horse without W20 rolls draw for draw what it rolled before W20 white existed', () => {
    // Recorded from origin/master c3aee089b (no W20 white) with this seed and
    // the Morgan profile: five horses' face, legs and bloody shoulder.
    const before = [
      ['none', 'none', 'none', 'none', 'stocking', true],
      ['star', 'none', 'coronet', 'none', 'none', false],
      ['snip', 'none', 'stocking', 'pastern', 'none', false],
      ['none', 'none', 'none', 'none', 'none', false],
      ['none', 'none', 'none', 'none', 'sock', false],
    ];
    const rng = seededRng(99);
    const now = [];
    for (let i = 0; i < before.length; i++) {
      const markings = generateMarkings(morganProfile, 'Standard Bay', rng, wildType);
      now.push([
        markings.faceMarking,
        ...Object.values(markings.legMarkings),
        markings.advancedMarkings.bloodyShoulderPresent,
      ]);
      // Every new horse records body white (Q-DESK-534 A); without W20 it is false.
      expect(Object.keys(markings.advancedMarkings).sort()).toEqual([
        'bloodyShoulderPresent',
        'bodyWhitePresent',
        'frostPresent',
        'snowflakePresent',
      ]);
      expect(markings.advancedMarkings.bodyWhitePresent).toBe(false);
    }
    expect(now).toEqual(before);
  });
});

describe('Morgans carry W20 at the estimated population rate (Equoria-a5x2w)', () => {
  // Avila et al. 2022 (Genes 13:1641): 73 W20/N and 9 W20/W20 of 464
  // VGL-tested Morgans, allele frequency 0.092 after removing relatives; the
  // samples were sent in for color testing. Corrected for that, about 0.051:
  // one copy 9.7%, two copies 0.26% (see Morgan USA.txt).
  it('rolls one W20 copy in about 1 Morgan in 10 and two copies rarely, never a white Morgan', () => {
    const rng = seededRng(5241);
    const n = 100000;
    let one = 0;
    let two = 0;
    let white = 0;
    for (let i = 0; i < n; i++) {
      const genotype = generateGenotype(morganProfile, rng);
      const copies = genotype.W_DominantWhite.split('/').filter(allele => allele === 'W20').length;
      one += copies === 1 ? 1 : 0;
      two += copies === 2 ? 1 : 0;
      white += calculatePhenotype(genotype).isWhite ? 1 : 0;
    }
    expect(one / n).toBeGreaterThan(0.09);
    expect(one / n).toBeLessThan(0.104);
    expect(two / n).toBeGreaterThan(0.0015);
    expect(two / n).toBeLessThan(0.0037);
    expect(white).toBe(0);
  });
});
