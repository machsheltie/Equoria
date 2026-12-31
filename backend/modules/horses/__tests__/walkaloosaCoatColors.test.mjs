/**
 * Walkaloosa coat colours (Equoria-437zc). Q-DESK-680 (main studbook: full registration requires visible Appaloosa
 * colour) with Q-DESK-682 B (one 5-point step) lowers lp/lp; Q-DESK-760 (pure-breed evidence only) lowers rabicano.
 *
 * Old contract (seed before this bead): rabicano 0.06; LP_LeopardComplex lp/lp 0.10, LP/lp 0.55, LP/LP 0.35.
 * New contract: rabicano 0.01; lp/lp 0.05, LP/lp 0.60, LP/LP 0.35. Everything else unchanged.
 *
 * Drives the real allele sampler and colour engine with the real seed profile and fixed seeds. generateGenotype itself is
 * too slow for millions of rolls under Jest, so the streams draw each locus with its sampleWeightedAllele, in its locus
 * order; one test proves this gives the very same genotypes as generateGenotype from the same seed. Expected shares are
 * hard-coded (computed once by exact enumeration of the weighted genotypes and shade slots, in per cent).
 *
 * Coverage table (tolerance 0.15 points everywhere; sd multiple = 0.15 / sd of the largest share in the family):
 *   family                      seed share            stream                          rolls    sd multiple (min)
 *   every allele pair (25)      0.2 to 90 of founders   whole breed genotypes           2000000  4.3
 *   leopard names x shades (20) 1.1 to 10.3 founders  whole breed phenotypes          2000000  6.9
 *   non-leopard names (92)      5 of founders in all  forced lp/lp, within non-leopard 1600000 5.6
 *   seal brown names (19)       0.07 of founders      forced E/E At/At lp/lp          800000   4.0
 *   sooty / pangare / flaxen    15 / 6 / 10           generateBooleanModifiers        1000000  4.2
 *   rabicano                    1                     generateBooleanModifiers        1000000  15.0
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some shades and Wild
 * Bay never rolled, Sealskin was a plain seal brown, and 53 non-leopard and 11 seal brown names and shades rolled. New
 * contract: every shade of each color rolls, Wild Bay is rare and Sealskin needs cream: 92 and 19. Color totals are unchanged.
 * The deviations below were measured on the old contract.
 * Worst deviation over 6 seeds (the committed one and 5 others, scratch run): at most 0.083 (genotype pairs; leopard names 0.046, non-leopard 0.061, seal brown 0.082, modifiers 0.056) points.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Varnish Roan, Light and Dark Varnish Roan (Equoria-2x8b5; owner rulings Q-DESK-1080 and Q-DESK-1105 B; they authorise
 * changing the shade shares this test reads). Old contract: roan wash, faded and peppered. New contract: standard, light
 * and dark, each as common as the word it replaced.
 *
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, sampleWeightedAllele } from '../services/genotypeGenerationService.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { leopardGroup } from './leopardSpellings.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Walkaloosa.txt');
const tolerance = 0.15;
const rolls = { whole: 2000000, nonLeopard: 1600000, sealBrown: 800000, modifiers: 1000000 };
const seeds = { whole: 20261224, nonLeopard: 20261225, sealBrown: 20261226, modifiers: 20261227 };

const variedWeights = {
  E_Extension: { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 },
  // Equoria-j6cg4: 1% of A/A and of A/a carries Wild Bay (A+).
  A_Agouti: {
    'a/a': 0.3,
    'A/a': 0.3564,
    'A/A': 0.1584,
    'A/At': 0.08,
    'At/At': 0.01,
    'At/a': 0.09,
    'A+/A': 0.0016,
    'A+/a': 0.0036,
  },
  Cr_Cream: { 'n/n': 0.9, 'n/Cr': 0.0974, 'Cr/Cr': 0.0026 },
  D_Dun: { 'D/nd1': 0.05, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.7 },
  Rn_Roan: { 'rn/rn': 0.9, 'Rn/rn': 0.1 },
  LP_LeopardComplex: { 'lp/lp': 0.05, 'LP/lp': 0.6, 'LP/LP': 0.35 },
  PATN1_Pattern1: { 'patn1/patn1': 0.4, 'PATN1/patn1': 0.45, 'PATN1/PATN1': 0.15 },
};
const fixedPairs = {
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

/** Share of all founders, per cent, of each leopard-complex name and shade (lp/lp 0.05 leaves 95). */
const leopardShares = {
  // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 (D1; it authorises these numbers). Old contract: two
  // copies of LP without PATN1 gave 25, 70 and 5 in 100. New: 35, 60 and 5, so Snowcap gives to the scattered names.
  'Blanket|light blanket': 7.92,
  'Blanket|mottled blanket': 7.92,
  'Blanket|spotted blanket': 3.96,
  'Fewspot Leopard|frosted': 7,
  'Fewspot Leopard|porcelain': 10.5,
  'Heavy Frost Roan Varnish|heavy frost': 1.345833,
  'Heavy Snowflake Leopard|heavy snowflake': 1.345833,
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
  'Leopard|bold spotted': 4.2,
  'Leopard|freckled': 8.4,
  'Leopard|light spotted': 8.4,
  'Near Leopard|bold spotted': 1.5,
  'Near Leopard|freckled': 3,
  'Near Leopard|light spotted': 3,
  'Peacock Leopard|bold spotted': 0.3,
  'Peacock Leopard|freckled': 0.6,
  'Peacock Leopard|light spotted': 0.6,
  'Light Frost Roan Varnish|light frost': 1.345833,
  'Light Snowflake Leopard|light snowflake': 1.345833,
  'Moderate Frost Roan Varnish|moderate frost': 1.345833,
  'Moderate Snowflake Leopard|moderate snowflake': 1.345833,
  'Snowcap|cream': 4.62,
  'Snowcap|ivory': 2.31,
  'Snowcap|porcelain': 4.62,
  'Varnish Roan|dark': 3.23,
  'Varnish Roan|light': 1.615,
  'Varnish Roan|standard': 3.23,
};
/** Share of the non-leopard horses, per cent, of each name and shade. */
const nonLeopardShares = {
  'Bay Dun Roan|dark': 0.0567,
  'Bay Dun Roan|light': 0.0567,
  'Bay Dun Roan|standard': 0.0756,
  'Bay Dun|dark': 0.5103,
  'Bay Dun|light': 0.5103,
  'Bay Dun|standard': 0.6804,
  'Bay Roan|dark': 1.0834,
  'Bay Roan|light': 1.0834,
  'Bay Roan|standard': 1.4446,
  'Black Seal Brown|standard': 0.8978,
  'Blood Bay|standard': 3.8447,
  'Blue Roan|dark': 0.4,
  'Blue Roan|light': 0.8,
  'Blue Roan|standard': 0.8,
  'Buckskin Roan|dark': 0.1166,
  'Buckskin Roan|light': 0.1166,
  'Buckskin Roan|standard': 0.1555,
  'Buttermilk Buckskin|standard': 0.5895,
  'Chocolate Palomino|standard': 0.1999,
  'Chocolate Seal Brown|standard': 0.8978,
  'Classic Buckskin|standard': 1.5603,
  'Classic Palomino|standard': 0.8744,
  'Copper Bay|standard': 2.8835,
  'Copper Buckskin|standard': 0.3467,
  'Dark Chestnut|standard': 2.4239,
  'Dark Palomino|standard': 0.2998,
  'Dark Seal Brown|standard': 0.8978,
  'Dunalino|dark': 0.0394,
  'Dunalino|light': 0.0394,
  'Dunalino|standard': 0.0526,
  'Dunskin|dark': 0.0552,
  'Dunskin|light': 0.0552,
  'Dunskin|standard': 0.0736,
  'Fading Black|standard': 8.0797,
  'Golden Bay|standard': 2.8835,
  'Golden Buckskin|standard': 0.9709,
  'Golden Chestnut|standard': 1.616,
  'Golden Palomino|standard': 0.6245,
  'Grulla Roan|dark': 0.0284,
  'Grulla Roan|light': 0.0284,
  'Grulla Roan|standard': 0.0378,
  'Grulla|dark': 0.1701,
  'Grulla|light': 0.1701,
  'Grulla|mouse': 0.1701,
  'Grulla|slate': 0.1701,
  'Grulla|standard': 0.1701,
  'Honey Bay|standard': 1.6019,
  'Isabella Palomino|standard': 0.125,
  'Light Chestnut|standard': 2.5393,
  'Light Palomino|standard': 0.3747,
  'Light Seal Brown|standard': 0.8978,
  'Liver Chestnut|standard': 2.4239,
  'Mahogany Bay|standard': 5.1262,
  'Mahogany Seal Brown|standard': 0.8978,
  'Nonfading Black|standard': 8.0797,
  'Palomino Roan|dark': 0.0833,
  'Palomino Roan|light': 0.0833,
  'Palomino Roan|standard': 0.111,
  'Red Chestnut|standard': 7.3872,
  'Red Dun Roan|dark': 0.0405,
  'Red Dun Roan|light': 0.0405,
  'Red Dun Roan|standard': 0.054,
  'Red Dun|dark': 0.3645,
  'Red Dun|light': 0.486,
  'Red Dun|standard': 0.3645,
  'Red Roan|dark': 0.469,
  'Red Roan|light': 1.1725,
  'Red Roan|standard': 0.9381,
  'Seal Brown Dunskin|dark': 0.0093,
  'Seal Brown Dunskin|light': 0.0093,
  'Seal Brown Dunskin|standard': 0.0123,
  'Seal Brown Roan|dark': 0.2095,
  'Seal Brown Roan|light': 0.2095,
  'Seal Brown Roan|standard': 0.2793,
  'Seal Buckskin|dark': 0.1943,
  'Seal Buckskin|light': 0.1943,
  'Seal Buckskin|standard': 0.1943,
  'Seal Dun|dark': 0.0851,
  'Seal Dun|light': 0.0851,
  'Seal Dun|standard': 0.1134,
  'Smoky Black|standard': 1.7488,
  'Smoky Grulla|dark': 0.0277,
  'Smoky Grulla|light': 0.0277,
  'Smoky Grulla|standard': 0.0368,
  'Standard Bay|standard': 15.6991,
  'Standard Chestnut|standard': 6.6947,
  'Standard Seal Brown|standard': 0.8978,
  'Wild Bay|standard': 0.2801,
  'Wild Buckskin|dark': 0.0091,
  'Wild Buckskin|light': 0.0091,
  'Wild Buckskin|standard': 0.0121,
  // Two Creams (Equoria-dklvd.1).
  'Perlino|light': 0.027767,
  'Perlino|standard': 0.037023,
  'Perlino|dark': 0.027767,
  'Cremello|light': 0.02223,
  'Cremello|standard': 0.02964,
  'Cremello|dark': 0.02223,
  'Smoky Cream|standard': 0.025935,
  'Smoky Cream|dark': 0.025935,
  'Seal Perlino|light': 0.00546,
  'Seal Perlino|standard': 0.00728,
  'Seal Perlino|dark': 0.00546,
  'Perlino Roan|light': 0.003112,
  'Perlino Roan|standard': 0.00415,
  'Perlino Roan|dark': 0.003112,
  'Perlino Dun|light': 0.001638,
  'Perlino Dun|standard': 0.002184,
  'Perlino Dun|dark': 0.001638,
  'Cremello Dun|light': 0.00117,
  'Cremello Dun|standard': 0.00156,
  'Cremello Dun|dark': 0.00117,
  'Smoky Cream Dun|light': 0.000819,
  'Smoky Cream Dun|standard': 0.001092,
  'Smoky Cream Dun|dark': 0.000819,
  'Wild Perlino|light': 0.000243,
  'Wild Perlino|standard': 0.000324,
  'Wild Perlino|dark': 0.000243,
};
/** Share of the non-leopard seal browns, per cent, of each name and shade. */
const sealBrownShares = {
  'Black Seal Brown|standard': 12.825,
  'Chocolate Seal Brown|standard': 12.825,
  'Dark Seal Brown|standard': 12.825,
  'Light Seal Brown|standard': 12.825,
  'Mahogany Seal Brown|standard': 12.825,
  'Seal Brown Dunskin|dark': 0.1315,
  'Seal Brown Dunskin|light': 0.1315,
  'Seal Brown Dunskin|standard': 0.1753,
  'Seal Brown Roan|dark': 2.9922,
  'Seal Brown Roan|light': 2.9922,
  'Seal Brown Roan|standard': 3.9896,
  'Seal Buckskin|dark': 2.7759,
  'Seal Buckskin|light': 2.7759,
  'Seal Buckskin|standard': 2.7759,
  'Seal Dun|dark': 1.215,
  'Seal Dun|light': 1.215,
  'Seal Dun|standard': 1.62,
  'Standard Seal Brown|standard': 12.825,
  // Two Creams (Equoria-dklvd.1).
  'Seal Perlino|light': 0.078,
  'Seal Perlino|standard': 0.104,
  'Seal Perlino|dark': 0.078,
};
/** All shades together of each name with two Creams, as [stream, names, per cent of the stream, tolerance of 4 sd or more]. */
const twoCreamChecks = [
  ['nonLeopard', ['Cremello'], 0.0741, 0.009],
  ['nonLeopard', ['Perlino'], 0.0926, 0.01],
  ['nonLeopard', ['Smoky Cream'], 0.0519, 0.0075],
  ['nonLeopard', ['Seal Perlino'], 0.0182, 0.0045],
  ['nonLeopard', ['Perlino Roan'], 0.0104, 0.0033],
  ['nonLeopard', ['Perlino Dun'], 0.0055, 0.0025],
  ['sealBrown', ['Seal Perlino'], 0.26, 0.023],
];
const modifierShares = { sooty: 15, pangare: 6, flaxen: 10, rabicano: 1 };

const sdPoints = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const withPairs = (profile, forced) => ({
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    ...Object.fromEntries(Object.entries(forced).map(([locus, pair]) => [locus, { [pair]: 1 }])),
  },
});

/** generateGenotype's own draw for a profile with weights on every locus and nothing disallowed. */
const drawGenotype = (streamProfile, loci, rng) => {
  const genotype = {};
  for (const locus of loci) {
    genotype[locus] = sampleWeightedAllele(streamProfile.alleleWeights[locus], rng);
  }
  return genotype;
};
const streamForces = {
  whole: {},
  nonLeopard: { LP_LeopardComplex: 'lp/lp' },
  sealBrown: { LP_LeopardComplex: 'lp/lp', E_Extension: 'E/E', A_Agouti: 'At/At' },
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('Walkaloosa coat colours (Equoria-437zc)', () => {
  let breedName;
  let profile;
  const pairCounts = {};
  const counts = { whole: {}, nonLeopard: {}, sealBrown: {} };
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0, rabicano: 0 };

  let loci;

  function roll(stream, onGenotype) {
    const streamProfile = withPairs(profile, streamForces[stream]);
    const rng = seededRng(seeds[stream]);
    for (let i = 0; i < rolls[stream]; i++) {
      const genotype = drawGenotype(streamProfile, loci, rng);
      onGenotype?.(genotype);
      const phenotype = namedBreedPhenotype(genotype, streamProfile, rng);
      const key = `${phenotype.colorName}|${phenotype.shade}`;
      counts[stream][key] = (counts[stream][key] ?? 0) + 1;
    }
  }

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Walkaloosa.txt'));
    loci = Object.keys(generateGenotype(profile, () => 0));
    roll('whole', genotype => {
      for (const [locus, pair] of Object.entries(genotype)) {
        pairCounts[locus] ??= {};
        pairCounts[locus][pair] = (pairCounts[locus][pair] ?? 0) + 1;
      }
    });
    roll('nonLeopard');
    roll('sealBrown');
    const modifierRng = seededRng(seeds.modifiers);
    for (let i = 0; i < rolls.modifiers; i++) {
      const plain = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', modifierRng);
      const chestnut = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Red Chestnut', modifierRng);
      modifierCounts.sooty += plain.isSooty ? 1 : 0;
      modifierCounts.pangare += plain.hasPangare ? 1 : 0;
      modifierCounts.rabicano += plain.isRabicano ? 1 : 0;
      modifierCounts.flaxen += chestnut.isFlaxen ? 1 : 0;
    }
  }, 140000);

  const deviation = (stream, key, expected) => Math.abs(((counts[stream][key] ?? 0) / rolls[stream]) * 100 - expected);
  const outside = (stream, table) =>
    Object.entries(table)
      .filter(([key, expected]) => deviation(stream, key, expected) > tolerance)
      .map(([key]) => key);

  it('parses the Walkaloosa seed with the new rabicano rate and unchanged shading rates', () => {
    expect(breedName).toBe('Walkaloosa');
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0.01 });
  });

  it.each(Object.keys(streamForces))('draws the %s stream exactly as generateGenotype does', stream => {
    const streamProfile = withPairs(profile, streamForces[stream]);
    const drawn = seededRng(seeds[stream]);
    const generated = seededRng(seeds[stream]);
    for (let i = 0; i < 2000; i++) {
      expect(drawGenotype(streamProfile, loci, drawn)).toEqual(generateGenotype(streamProfile, generated));
    }
  });

  it('keeps every locus at exactly its allowed pairs and weights', () => {
    const weights = {
      ...variedWeights,
      ...Object.fromEntries(Object.entries(fixedPairs).map(([locus, pair]) => [locus, { [pair]: 1 }])),
    };
    expect(profile.alleleWeights).toEqual(weights);
    expect(Object.keys(profile.allowedAlleles).sort()).toEqual(Object.keys(weights).sort());
    // Two Wild Bay copies, or one beside At, are allowed for foals; no founder starts with them.
    const foalOnly = { A_Agouti: ['A+/A+', 'A+/At'] };
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      const listed = [...Object.keys(weights[locus]), ...(foalOnly[locus] ?? [])];
      expect([locus, [...pairs].sort()]).toEqual([locus, listed.sort()]);
    }
  });

  it('rolls every allele pair of the varied loci at its weight, and no other pair', () => {
    for (const [locus, weights] of Object.entries(variedWeights)) {
      expect(Object.keys(pairCounts[locus]).sort()).toEqual(Object.keys(weights).sort());
      for (const [pair, weight] of Object.entries(weights)) {
        const gap = Math.abs((pairCounts[locus][pair] / rolls.whole - weight) * 100);
        expect([locus, pair, gap <= tolerance]).toEqual([locus, pair, true]);
      }
    }
    for (const [locus, pair] of Object.entries(fixedPairs)) {
      expect(pairCounts[locus]).toEqual({ [pair]: rolls.whole });
    }
  });

  it('rolls every leopard-complex name and shade at its founder share', () => {
    const rolled = Object.keys(counts.whole).filter(key => Object.hasOwn(leopardShares, key));
    expect(rolled.sort()).toEqual(Object.keys(leopardShares).sort());
    expect(outside('whole', leopardShares)).toEqual([]);
    // Together they still have the whole share Leopard had (Q-DESK-1284 A).
    for (const [shade, percent] of [
      ['bold spotted', 6],
      ['freckled', 12],
      ['light spotted', 12],
    ]) {
      const together = leopardGroup.reduce((sum, name) => sum + (counts.whole[`${name}|${shade}`] ?? 0), 0);
      expect([shade, Math.abs((together / rolls.whole) * 100 - percent) <= tolerance]).toEqual([shade, true]);
    }
  });

  it('rolls every non-leopard name and shade at its share, and no name outside the list', () => {
    // Wild Perlino is too rare: a shade of it may be missing, and the list of two-Cream names below still holds the name.
    const isRarest = key => key.startsWith('Wild Perlino|');
    const rolled = Object.keys(counts.nonLeopard);
    expect(rolled.filter(key => !Object.hasOwn(nonLeopardShares, key))).toEqual([]);
    expect(Object.keys(nonLeopardShares).filter(key => !isRarest(key) && !rolled.includes(key))).toEqual([]);
    expect(outside('nonLeopard', nonLeopardShares)).toEqual([]);
  });

  it('rolls every seal brown shade and modifier name at its share', () => {
    expect(Object.keys(counts.sealBrown).sort()).toEqual(Object.keys(sealBrownShares).sort());
    expect(outside('sealBrown', sealBrownShares)).toEqual([]);
  });

  it.each(['Seal Buckskin', 'Seal Dun', 'Seal Brown Roan', 'Seal Brown Dunskin'])('rolls %s at its share', name => {
    const key = `${name}|standard`;
    expect(counts.sealBrown[key]).toBeGreaterThan(0);
    expect(deviation('sealBrown', key, sealBrownShares[key])).toBeLessThanOrEqual(tolerance);
  });

  it('rolls the names with two Creams at their own share, on a tolerance made for a rare name', () => {
    const percentOf = (stream, names) =>
      (Object.entries(counts[stream]).reduce(
        (sum, [key, count]) => sum + (names.includes(key.split('|')[0]) ? count : 0),
        0,
      ) /
        rolls[stream]) *
      100;
    for (const [stream, names, percent, allowed] of [...twoCreamChecks, ['nonLeopard', twoCreamNames, 0.26, 0.0165]]) {
      expect([stream, names, Math.abs(percentOf(stream, names) - percent) <= allowed]).toEqual([stream, names, true]);
      expect([names, allowed >= 4 * sdPoints(percent, rolls[stream]), allowed < percent / 2]).toEqual([
        names,
        true,
        true,
      ]);
    }
  });

  it.each(Object.entries(modifierShares))('rolls %s at %s per cent within 0.15 points', (name, expected) => {
    expect(Math.abs((modifierCounts[name] / rolls.modifiers) * 100 - expected)).toBeLessThanOrEqual(tolerance);
  });

  it('sizes every share check so that 0.15 points is at least 4 standard deviations', () => {
    const checks = [
      ...Object.values(variedWeights).flatMap(w => Object.values(w).map(p => [p * 100, rolls.whole])),
      ...Object.values(leopardShares).map(p => [p, rolls.whole]),
      ...Object.values(nonLeopardShares).map(p => [p, rolls.nonLeopard]),
      ...Object.values(sealBrownShares).map(p => [p, rolls.sealBrown]),
      ...Object.values(modifierShares).map(p => [p, rolls.modifiers]),
    ];
    expect(Object.keys(variedWeights)).toHaveLength(7);
    expect(Object.keys(leopardShares)).toHaveLength(26);
    expect(Object.keys(nonLeopardShares)).toHaveLength(117);
    expect(Object.keys(sealBrownShares)).toHaveLength(21);
    expect(Object.keys(modifierShares)).toHaveLength(4);
    expect(checks).toHaveLength(26 + 26 + 117 + 21 + 4);
    expect(checks.filter(([p, n]) => tolerance < 4 * sdPoints(p, n))).toEqual([]);
  });

  it('leaves the derived appearance tendency means as the rule computes them (no changed input feeds them)', () => {
    const means = profile.appearanceTendencyMeans;
    const expected = { bayBlackDistribution: 543, sooty: 396, pangare: 345, flaxen: 372 };
    expect({
      bayBlackDistribution: means.bayBlackDistribution.value,
      sooty: means.sooty.value,
      pangare: means.pangare.value,
      flaxen: means.flaxen.value,
    }).toEqual(expected);
    expect(ruleComputedMeans(profile)).toEqual(expected);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });
});
