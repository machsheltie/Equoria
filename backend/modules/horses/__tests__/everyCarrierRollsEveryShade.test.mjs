/**
 * Every breed that carries a color rolls every shade of it (Equoria-j6cg4).
 *
 * Owner rulings: 2026-12-17 (all shades of chestnut, bay, grey and seal brown in every carrier),
 * Q-DESK-1052 (palomino and buckskin too) and 2026-12-22 (Wild Bay in every bay breed, Liver
 * Chestnut in every chestnut breed, and every combination a breed's genes can make).
 *
 * Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away. All are seal
 * buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, and plain seal browns never are.
 *
 * Reads the real seed files and drives the real color engine; the rolls are evenly spaced instead
 * of random, so a shade weighted 0.05 or more is always met. The names are written out here, never
 * read from the seed or the engine's own tables.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';

const plain = {
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const chestnut = { ...plain, E_Extension: 'e/e', A_Agouti: 'a/a' };
const bay = { ...plain, E_Extension: 'E/E', A_Agouti: 'A/A' };
const sealBrown = { ...plain, E_Extension: 'E/E', A_Agouti: 'At/At' };
const black = { ...plain, E_Extension: 'E/E', A_Agouti: 'a/a' };

const alleles = (profile, locus) => new Set((profile.allowedAlleles[locus] ?? []).flatMap(pair => pair.split('/')));
const carries = (profile, locus, allele) => alleles(profile, locus).has(allele);
const allows = (profile, locus, pair) => (profile.allowedAlleles[locus] ?? []).includes(pair);
// A foal keeps any pair whose two alleles its breed has (owner q428), so carrying e, a or Cr is enough:
// two carriers can have a chestnut, black or double cream foal even where no founder rolls that pair.
const canBeChestnut = p => carries(p, 'E_Extension', 'e');
const canBeBay = p => carries(p, 'E_Extension', 'E') && carries(p, 'A_Agouti', 'A');
const hasCream = p => carries(p, 'Cr_Cream', 'Cr');
const canBeBlack = p => carries(p, 'E_Extension', 'E') && carries(p, 'A_Agouti', 'a');

// The Fjord, Heck horse, Konik and Sorraia are always dun, so they never show a plain coat.
const alwaysDun = p => (p.allowedAlleles.D_Dun ?? ['nd2/nd2']).every(pair => pair.split('/').includes('D'));
const dunIsRight = (p, genotype) => genotype.G_Gray !== 'g/g' || genotype.D_Dun === 'D/D' || !alwaysDun(p);

const families = [
  {
    color: 'chestnut',
    when: canBeChestnut,
    genotype: chestnut,
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
  },
  {
    color: 'bay',
    when: canBeBay,
    genotype: bay,
    names: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'],
  },
  {
    color: 'seal brown',
    when: p => carries(p, 'E_Extension', 'E') && carries(p, 'A_Agouti', 'At'),
    genotype: sealBrown,
    names: [
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ],
  },
  { color: 'black', when: canBeBlack, genotype: black, names: ['Nonfading Black', 'Fading Black'] },
  {
    color: 'palomino',
    when: p => canBeChestnut(p) && hasCream(p),
    genotype: { ...chestnut, Cr_Cream: 'Cr/n' },
    names: [
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
  },
  {
    color: 'buckskin',
    when: p => canBeBay(p) && hasCream(p),
    genotype: { ...bay, Cr_Cream: 'Cr/n' },
    names: ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'],
  },
  {
    color: 'grey',
    when: p => carries(p, 'G_Gray', 'G'),
    genotype: { ...bay, G_Gray: 'G/g' },
    names: ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'],
  },
];

// Colors whose shade is a word beside the name (Q-DESK-804..810: light, standard, dark).
const three = ['dark', 'light', 'standard'];
const worded = [
  ['red roan', p => canBeChestnut(p) && carries(p, 'Rn_Roan', 'Rn'), { ...chestnut, Rn_Roan: 'Rn/rn' }, three],
  ['bay roan', p => canBeBay(p) && carries(p, 'Rn_Roan', 'Rn'), { ...bay, Rn_Roan: 'Rn/rn' }, three],
  ['blue roan', p => canBeBlack(p) && carries(p, 'Rn_Roan', 'Rn'), { ...black, Rn_Roan: 'Rn/rn' }, three],
  ['red dun', p => canBeChestnut(p) && carries(p, 'D_Dun', 'D'), { ...chestnut, D_Dun: 'D/D' }, three],
  ['bay dun', p => canBeBay(p) && carries(p, 'D_Dun', 'D'), { ...bay, D_Dun: 'D/D' }, three],
  [
    'grulla',
    p => canBeBlack(p) && carries(p, 'D_Dun', 'D'),
    { ...black, D_Dun: 'D/D' },
    ['dark', 'light', 'mouse', 'slate', 'standard'],
  ],
  ['cremello', p => canBeChestnut(p) && hasCream(p), { ...chestnut, Cr_Cream: 'Cr/Cr' }, three],
  ['perlino', p => canBeBay(p) && hasCream(p), { ...bay, Cr_Cream: 'Cr/Cr' }, three],
];

const steps = 200;
const spread = (genotype, profile, read) => {
  const met = new Set();
  for (let i = 0; i < steps; i++) {
    met.add(read(calculatePhenotype(genotype, profile.shadeBias, () => (i + 0.5) / steps)));
  }
  return [...met].sort();
};

describe('every carrier rolls every shade (Equoria-j6cg4)', () => {
  let profiles;
  beforeAll(async () => {
    profiles = await loadBreedSourceProfiles();
  });

  it('knows which breeds are always dun', () => {
    const found = [...profiles].filter(([, profile]) => alwaysDun(profile)).map(([name]) => name);
    expect(found.sort()).toEqual(['Fjord horse', 'Heck horse', 'Konik', 'Sorraia']);
  });

  it.each(families)('$color: every breed that can be it reaches every name', ({ when, genotype, names }) => {
    const carriers = [...profiles].filter(([, profile]) => when(profile) && dunIsRight(profile, genotype));
    expect(carriers.length).toBeGreaterThan(100);
    const wanted = [...names].sort();
    const short = carriers
      .map(([name, profile]) => {
        const met = spread(genotype, profile, phenotype => phenotype.colorName);
        return [name, wanted.filter(color => !met.includes(color))];
      })
      .filter(([, missing]) => missing.length > 0);
    expect(short).toEqual([]);
  });

  it.each(worded)('%s: every breed that can be it reaches every shade word', (color, when, genotype, words) => {
    const carriers = [...profiles].filter(([, profile]) => when(profile) && dunIsRight(profile, genotype));
    expect(carriers.length).toBeGreaterThan(100);
    const off = carriers
      .map(([name, profile]) => [name, spread(genotype, profile, phenotype => phenotype.shade)])
      .filter(([, met]) => met.join() !== words.join());
    expect(off).toEqual([]);
  });

  it('every bay breed can be Wild Bay, and rarely', () => {
    const off = [];
    for (const [name, profile] of profiles) {
      if (!canBeBay(profile)) {
        continue;
      }
      const weights = Object.entries(profile.alleleWeights.A_Agouti);
      const share = weights
        .filter(([pair]) => pair.split('/').includes('A+'))
        .reduce((sum, [, weight]) => sum + weight, 0);
      const weightedPairsAllowed = weights.every(([pair, weight]) => weight === 0 || allows(profile, 'A_Agouti', pair));
      if (!(share > 0 && share < 0.05 && weightedPairsAllowed)) {
        off.push([name, share]);
      }
    }
    expect(off).toEqual([]);
    const wild = { ...bay, A_Agouti: 'A+/a' };
    for (const hackney of ['Hackney Horse', 'Hackney Pony']) {
      expect(calculatePhenotype(wild, profiles.get(hackney).shadeBias, () => 0.5).colorName).toBe('Wild Bay');
    }
  });

  it('every seal horse with one cream is Seal Buckskin, in three even shades, and plain seal browns never are', () => {
    const rolls = 300;
    const off = [];
    let checked = 0;
    for (const [name, profile] of profiles) {
      if (!carries(profile, 'E_Extension', 'E') || !carries(profile, 'A_Agouti', 'At')) {
        continue;
      }
      if (spread(sealBrown, profile, phenotype => phenotype.colorName).includes('Seal Buckskin')) {
        off.push(`${name}: Seal Buckskin without cream`);
      }
      if (!hasCream(profile)) {
        continue;
      }
      checked++;
      const counts = new Map();
      for (let i = 0; i < rolls; i++) {
        const { colorName, shade } = calculatePhenotype(
          { ...sealBrown, Cr_Cream: 'Cr/n' },
          profile.shadeBias,
          () => (i + 0.5) / rolls,
        );
        const coat = `${colorName}/${shade}`;
        counts.set(coat, (counts.get(coat) ?? 0) + 1);
      }
      // Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract:
      // the Saddlebred's three shades had their own words. New contract: light, standard and dark in every breed.
      const wanted = three.map(word => `Seal Buckskin/${word}: 100`).join();
      const got = [...counts].map(([coat, count]) => `${coat}: ${count}`).sort();
      if (got.join() !== wanted) {
        off.push(`${name}: seal with one cream is ${got.join(', ')}`);
      }
    }
    expect(off).toEqual([]);
    expect(checked).toBeGreaterThan(100);
  });

  it('two cream carriers can have a cremello foal in every breed that carries cream and chestnut', () => {
    const parent = { ...chestnut, Cr_Cream: 'Cr/n' };
    const off = [...profiles]
      .filter(([, p]) => canBeChestnut(p) && hasCream(p) && !alwaysDun(p))
      .map(([name, p]) => {
        const foal = inheritColorGenotype(parent, parent, p, () => 0);
        return [name, calculatePhenotype(foal, p.shadeBias, () => 0.5).colorName];
      })
      .filter(([, color]) => color !== 'Cremello');
    // Equoria-ivxf3 (owner ruling 2026-12-30, chat-1230-cream-draft: American Cream Drafts come only in Gold
    // Champagne and Gold Cream Champagne, foals too; it authorises changing this test). Old contract: every
    // breed that carries cream and chestnut, this one included, can have a cremello foal. New contract: this
    // one breed cannot, and its foal of the same two carriers is Gold Cream Champagne. Every breed stays in
    // the list above, so any other breed without a cremello foal still fails here.
    expect(off).toEqual([['American Cream Draft', 'Gold Cream Champagne']]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
