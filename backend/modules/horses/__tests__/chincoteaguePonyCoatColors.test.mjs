/**
 * Chincoteague pony coat colors (Equoria-owk1n, corrected by Equoria-ftq41).
 *
 * Old contract (Equoria-owk1n): no splash white among starting horses (splash waited on Q-DESK-665);
 * the 7 splash points were spread over the other coats. New contract (Q-DESK-665 answered A: breeds
 * that really carry splash white get it): the Chincoteague breed standard names Splash White 1, so
 * SW1/n is admitted. Research gives presence only, no rate, so the rare-known-gene default of about 1
 * in 200 founders applies (Q-DESK-681 A): SW1/n 0.005. The splash locus rolls independently of base
 * coat, cream and tobiano, so every other target is unchanged. A splash horse keeps its base coat name
 * (splash is a pattern flag, like tobiano), so the splash share is read from the hasSplash flag.
 *
 * Targets are hard-coded constants, percent of the whole breed. Tobiano horses are counted apart (a
 * pattern on any coat), so every coat share is of the 58 percent that is not tobiano. The fit (loci
 * roll independently) is E e/e 0.395, A a/a 0.315 of E/- horses with 20 percent of A copies as At
 * (Q-DESK-672), cream n/Cr 0.182 and Cr/Cr 0.019. Bay family 19.205 (plain bay 17.091, Seal Brown
 * 2.114), chestnut 18.305, plain black 8.832, palomino 4.170, buckskin 3.893 (plus Seal Buckskin
 * 0.482), Smoky Black 2.012, double cream 1.102 (Cremello, Perlino, Smoky Cream, Seal Perlino).
 * Wild Bay rolls rarely. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. No gray, dun, roan, silver, champagne or leopard, so none
 * of the seal brown modifiers except Seal Buckskin and Seal Perlino (cream) may roll; every other
 * seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed, so this covers
 * starting horses only.
 *
 * DOCUMENTED COST (Q-DESK-664 / Q-DESK-667, cream fit): cream rolls on every base coat, so Smoky
 * Black lands at 2.012 against the bead's 1.14 scaled share, and palomino 4.170 / buckskin 4.375
 * (with Seal Buckskin) against 4.6 scaled. The cost check below is constants only.
 *
 * Streams (each its own seed): family stream 450000 rolls, tolerance at most 0.3 and at least 4
 * sampling deviations; shade stream 650000 rolls, tolerance at most 0.15 and at least 4 deviations.
 * Five other seed pairs also passed (worst deviation in the bead report) before these were fixed.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two splash genes and two copies of W20 (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it
 * authorizes changing this test). Old contract: one copy only in a new horse. New contract: a fifth of the carriers have
 * two; no more horses carry either gene, and no share here moves.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Chincoteague pony.txt', import.meta.url);
const familyRolls = 450000;
const shadeRolls = 650000;
const familyCap = 0.3;
const shadeCap = 0.15;
const sigmas = 4.2;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const doubleCreamNames = ['Cremello', 'Perlino', 'Wild Perlino', 'Smoky Cream', 'Seal Perlino'];
const absentSealModifiers = ['Seal Brown Roan', 'Seal Dun', 'Seal Brown Dunskin'];

const familyTargets = [
  { label: 'Bay family (bay + Seal Brown)', names: [...bayNames, ...sealNames], percent: 19.205 },
  { label: 'Seal Brown', names: sealNames, percent: 2.114 },
  { label: 'Chestnut', names: chestnutNames, percent: 18.305 },
  { label: 'plain Black', names: blackNames, percent: 8.832 },
  { label: 'Palomino', names: palominoNames, percent: 4.17 },
  { label: 'Buckskin', names: [...buckskinNames, 'Wild Buckskin'], percent: 3.893 },
  { label: 'Seal Buckskin', names: ['Seal Buckskin'], percent: 0.482 },
  { label: 'Smoky Black', names: ['Smoky Black'], percent: 2.012 },
  { label: 'double cream', names: doubleCreamNames, percent: 1.102 },
];

const shadeTargets = [
  ...[
    ['Standard Bay', 8.3073],
    ['Golden Bay', 1.5258],
    ['Blood Bay', 2.0344],
    ['Copper Bay', 1.5258],
    ['Mahogany Bay', 2.7126],
    ['Honey Bay', 0.8477],
    ['Wild Bay', 0.1374],
    ['Wild Buckskin', 0.0313],
    ['Standard Chestnut', 5.309],
    ['Red Chestnut', 5.858],
    ['Light Chestnut', 2.014],
    ['Golden Chestnut', 1.281],
    ['Nonfading Black', 6.8],
    ['Fading Black', 2.031],
    ['Classic Palomino', 1.459],
    ['Golden Palomino', 1.042],
    ['Light Palomino', 0.625],
    ['Dark Palomino', 0.5],
    ['Chocolate Palomino', 0.334],
    ['Isabella Palomino', 0.209],
    ['Classic Buckskin', 1.7378],
    ['Golden Buckskin', 1.0813],
    ['Buttermilk Buckskin', 0.6565],
    ['Copper Buckskin', 0.3862],
    ['Cremello', 0.435],
    ['Perlino', 0.4027],
    ['Smoky Cream', 0.21],
    ['Seal Perlino', 0.05],
  ].map(([name, percent]) => ({ names: [name], percent })),
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.844 },
  ...sealNames.map(name => ({ names: [name], percent: 2.114 / 6 })),
];

function roll(profile, seed, rolls) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;
  let splash = 0;
  let splashTobiano = 0;
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    for (const flag of ['isAppaloosa', 'isWhite', 'isRoan', 'isGrey', 'hasFrameOvero', 'hasSabino', 'isBrindle']) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.hasSplash) {
      splash++;
      if (phenotype.hasTobiano) {
        splashTobiano++;
      }
    }
    if (phenotype.hasTobiano) {
      tobiano++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, rolls, tobiano, splash, splashTobiano };
}

// A tolerance is sigmas sampling deviations of the share, capped at the family or shade limit.
const tolerance = (percent, rolls, cap) => {
  const p = percent / 100;
  return Math.min(cap, Math.ceil(sigmas * Math.sqrt((p * (1 - p)) / rolls) * 10000) / 100);
};

// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Perlino'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Chincoteague pony coat colors (Equoria-owk1n, Equoria-ftq41)', () => {
  let name;
  let profile;
  let familyStream;
  let shadeStream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Chincoteague pony.txt'));
    familyStream = roll(profile, 4829153, familyRolls);
    shadeStream = roll(profile, 7310467, shadeRolls);
  }, 120000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, cap) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < tolerance(percent, stream.rolls, cap)]).toEqual([
      names,
      true,
    ]);
  const nearPercent = (value, percent, rolls, cap) =>
    expect(Math.abs(value * 100 - percent) < tolerance(percent, rolls, cap)).toBe(true);

  it('reads the Chincoteague pony seed and pins the splash white and tobiano weights', () => {
    expect(name).toBe('Chincoteague pony');
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.58, 'TO/to': 0.42 });
  });

  it('rolls only the named coats and tobiano, with no pattern or overlay flag other than splash', () => {
    for (const stream of [familyStream, shadeStream]) {
      const known = new Set([
        ...bayNames,
        ...sealNames,
        'Seal Buckskin',
        'Wild Buckskin',
        ...chestnutNames,
        ...blackNames,
        'Smoky Black',
        ...palominoNames,
        ...buckskinNames,
        ...doubleCreamNames,
      ]);
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('never rolls a seal brown modifier the breed has no gene for (checked by name)', () => {
    for (const modifier of absentSealModifiers) {
      expect([modifier, familyStream.counts.has(modifier) || shadeStream.counts.has(modifier)]).toEqual([
        modifier,
        false,
      ]);
    }
  });

  it('rolls tobiano at 42 of the whole breed', () => {
    nearPercent(familyStream.tobiano / familyRolls, 42, familyRolls, familyCap);
  });

  it('rolls splash white at 0.5 of the whole breed (1 in 200, Q-DESK-681 A) and 0.21 with tobiano', () => {
    nearPercent(familyStream.splash / familyRolls, 0.5, familyRolls, familyCap);
    nearPercent(familyStream.splashTobiano / familyRolls, 0.21, familyRolls, familyCap);
    nearPercent(shadeStream.splash / shadeRolls, 0.5, shadeRolls, shadeCap);
  });

  it('rolls each family at its fit share of the whole breed', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyCap);
    }
  });

  it('rolls each coat shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeTargets) {
      near(shadeStream, names, percent, shadeCap);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(familyStream.counts.has('Wild Bay') && shadeStream.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('documents the cream fit cost against the bead scaled targets (Q-DESK-664, constants only)', () => {
    const fit = { smokyBlack: 2.012, palomino: 4.17, buckskinWithSeal: 3.893 + 0.482 };
    const scaled = { smokyBlack: 1.14, palomino: 4.6, buckskinWithSeal: 4.6 };
    expect(fit.smokyBlack - scaled.smokyBlack).toBeCloseTo(0.872, 3);
    expect(scaled.palomino - fit.palomino).toBeCloseTo(0.43, 3);
    expect(scaled.buckskinWithSeal - fit.buckskinWithSeal).toBeCloseTo(0.225, 3);
  });

  it('keeps the seed file to base color, cream, tobiano, splash and W20: every other locus has one allowed pair', () => {
    // W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test).
    // Old contract: w/w only. New contract: W20/w on 1 in 200 founders; it only adds white to the markings.
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'TO_Tobiano', 'SW_SplashWhite', 'W_DominantWhite'];
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, familyStream.counts.has(name) || shadeStream.counts.has(name)]).toEqual([name, false]);
  });
});
