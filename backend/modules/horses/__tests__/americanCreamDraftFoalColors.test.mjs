/**
 * Every purebred American Cream Draft foal is Gold Champagne or Gold Cream Champagne (Equoria-ivxf3).
 *
 * Owner ruling 2026-12-30 (chat-1230-cream-draft): the breed "only comes in the two colors I created colors for. The rest
 * are incorrect for the breed". Foals too, whatever genes the two parents carry.
 *
 * The rule is in the breed's file, not in code: a gene the breed lacks is not in allowedAlleles, and a pair it must not
 * have is in disallowedCombinations. The birth code re-rolls such a pair. When two parents cannot give an allowed pair at
 * all, the foal gets the first allowed pair of the file, so it is always born and always in a color of the breed.
 *
 * Genes are inherited one locus at a time, so the first two tests together cover every pair of parents: what each locus
 * can give for any two parents, then the color of every combination of those. The third and fourth breed all 729 pairs of
 * parents over the three genes that decide the color, through the birth code of today and that of the new genetics.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { canonicalAllelePair } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalInput, founderPair, olderHorse } from './birthAppearanceTestUtils.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const breedName = 'American Cream Draft';
const breedColors = ['Gold Champagne', 'Gold Cream Champagne'];
const { profile } = readBreed(breedName);

/** Genes a parent may carry, of this breed or not. */
const alleles = {
  E_Extension: ['E', 'e'],
  A_Agouti: ['A+', 'A', 'At', 'a'],
  Cr_Cream: ['Cr', 'n'],
  D_Dun: ['D', 'nd1', 'nd2'],
  Z_Silver: ['Z', 'n'],
  Ch_Champagne: ['Ch', 'n'],
  G_Gray: ['G', 'g'],
  Rn_Roan: ['Rn', 'rn'],
  W_DominantWhite: ['W4', 'W13', 'W20', 'W22', 'w'],
  TO_Tobiano: ['TO', 'to'],
  O_FrameOvero: ['O', 'n'],
  SB1_Sabino1: ['SB1', 'n'],
  SW_SplashWhite: ['SW1', 'SW2', 'SW3', 'n'],
  LP_LeopardComplex: ['LP', 'lp'],
  PATN1_Pattern1: ['PATN1', 'patn1'],
  EDXW: ['EDXW1', 'EDXW2', 'n'],
  MFSD12_Mushroom: ['M', 'N'],
  Prl_Pearl: ['prl', 'n'],
  BR1_Brindle1: ['br1', 'n'],
  Sdp_Snowdrop: ['sdp', 'n'],
  Sun_Sunshine: ['sun', 'n'],
};
const pairsOf = locus =>
  alleles[locus].flatMap((first, i) => alleles[locus].slice(i).map(second => `${first}/${second}`));

/** Every pair a foal of the breed can have at a locus, typed. A locus that is not here has one pair, the plain one. */
const bornPairs = {
  A_Agouti: ['A+/A', 'A+/A+', 'A+/At', 'A+/a', 'A/A', 'A/At', 'A/a', 'At/At', 'At/a', 'a/a'],
  Cr_Cream: ['Cr/n', 'n/n'],
  D_Dun: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  Ch_Champagne: ['Ch/Ch', 'Ch/n'],
  SB1_Sabino1: ['SB1/SB1', 'SB1/n', 'n/n'],
  Sdp_Snowdrop: ['n/n', 'sdp/n', 'sdp/sdp'],
  Sun_Sunshine: ['n/n', 'sun/n', 'sun/sun'],
};
const plainPairs = {
  E_Extension: 'e/e',
  Z_Silver: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

const colorGenes = ['E_Extension', 'Cr_Cream', 'Ch_Champagne'];
const colorGenotypes = colorGenes.reduce(
  (genotypes, locus) => genotypes.flatMap(genes => pairsOf(locus).map(pair => ({ ...genes, [locus]: pair }))),
  [{}],
);
const parentPairs = colorGenotypes.flatMap(sire => colorGenotypes.map(dam => [sire, dam]));
const describePair = ([sire, dam]) => `${Object.values(sire).join(' ')} x ${Object.values(dam).join(' ')}`;

describe('American Cream Draft foals come only in the two colors of the breed (Equoria-ivxf3)', () => {
  it('a foal gets only pairs the breed has, whatever pair each parent has', () => {
    const rng = seededRng(20301201);
    for (const locus of Object.keys(alleles)) {
      const born = new Set();
      for (const sirePair of pairsOf(locus)) {
        for (const damPair of pairsOf(locus)) {
          for (let i = 0; i < 30; i++) {
            const foal = inheritColorGenotype({ [locus]: sirePair }, { [locus]: damPair }, profile, rng);
            born.add(canonicalAllelePair(locus, foal[locus]));
          }
        }
      }
      expect([locus, [...born].sort()]).toEqual([locus, [...(bornPairs[locus] ?? [plainPairs[locus]])].sort()]);
    }
  }, 120000);

  it('every combination of those pairs is one of the two colors', () => {
    let genotypes = [{ ...plainPairs }];
    for (const [locus, pairs] of Object.entries(bornPairs)) {
      genotypes = genotypes.flatMap(genes => pairs.map(pair => ({ ...genes, [locus]: pair })));
    }
    expect(genotypes).toHaveLength(10 * 2 * 3 * 2 * 3 * 3 * 3);
    const rng = seededRng(20301202);
    const names = new Set(genotypes.map(genes => calculateBreedPhenotype(genes, profile, rng).colorName));
    expect([...names].sort()).toEqual(breedColors);
  });

  it('all 729 pairs of parents have foals of the two colors, in all three shades', () => {
    expect(parentPairs).toHaveLength(729);
    const rng = seededRng(20301203);
    const wrong = new Map();
    const shades = new Set();
    for (const pair of parentPairs) {
      for (let i = 0; i < 40; i++) {
        const { colorName, shade } = calculateBreedPhenotype(inheritColorGenotype(...pair, profile, rng), profile, rng);
        shades.add(`${colorName} ${shade}`);
        if (!breedColors.includes(colorName)) {
          wrong.set(describePair(pair), colorName);
        }
      }
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
    expect([...shades].sort()).toEqual(
      breedColors.flatMap(color => ['dark', 'light', 'standard'].map(shade => `${color} ${shade}`)),
    );
  }, 120000);

  it('the new genetics keeps the rule too: bred by it, or by the inheritance of today where it cannot', () => {
    const { sire, dam } = founderPair(breedName, 20301);
    const sources = new Set();
    const wrong = new Map();
    for (const [i, pair] of parentPairs.entries()) {
      const parents = { sire: olderHorse(sire, pair[0]), dam: olderHorse(dam, pair[1]) };
      const foal = foalBirthAppearance(foalInput(breedName, parents, 20301204 + i));
      sources.add(foal.source);
      if (!breedColors.includes(foal.phenotype.colorName)) {
        wrong.set(describePair(pair), foal.phenotype.colorName);
      }
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
    expect([...sources].sort()).toEqual(['fallback', 'new']);
  }, 240000);

  it('two parents that can give no allowed pair still have a foal, with the first allowed pair of the breed', () => {
    const rng = seededRng(20301205);
    const parent = { E_Extension: 'E/E', Cr_Cream: 'Cr/Cr', Ch_Champagne: 'n/n' };
    for (let i = 0; i < 50; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      expect(foal).toMatchObject({ E_Extension: 'e/e', Cr_Cream: 'Cr/n', Ch_Champagne: 'Ch/n' });
      expect(calculateBreedPhenotype(foal, profile, rng).colorName).toBe('Gold Cream Champagne');
    }
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
