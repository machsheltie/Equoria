/**
 * Anglo-Arabian color corrections from Dot's audit (Equoria-bjt1q). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Tobiano to/to only, Cream n/n only, Grey 38% (g/g 0.62, G/g 0.30, G/G 0.08).
 * Evidence (registered Anglo-Arabian horses, Q-DESK-786 B counts a registered cross): a tested one-copy Tobiano main-book
 * horse (ANAA 2026 directory) and Tobiano and single-Cream offspring in a registered family (Gossett et al. 2025). Both
 * are occurrences of a known gene, not frequencies.
 * New contract:
 *   - Tobiano TO/to is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A.
 *   - Single Cream n/Cr is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A. The evidence is red-base
 *     (Palomino) offspring; the engine gives the gene to any base, so Buckskin, Smoky Black and Seal Buckskin also roll.
 *   - Grey moves ONE 5-point step down per Q-DESK-682 B (38% -> 33%: G/g 0.30 -> 0.26, G/G 0.08 -> 0.07, g/g 0.62 -> 0.67),
 *     in the direction of IFCE-record counts (Equisearch, roughly 10% Grey), never to a quoted number.
 * Not changed here: Roan (waits on Dot color research, Q-DESK-752/684), white markings (Q-DESK-683), Sabino 1, Dun,
 * Frame, Champagne, Silver, dominant white (the linked W35/W37 route already lives in the founder-provenance rule),
 * agouti, extension, shades. There is no Roan, no true Dun and no double Cream in this breed, so the only seal brown
 * modifier coat that may roll is Seal Buckskin, the one Cream coat on the Seal Brown base (named check); every other seal
 * brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check. No double-Cream coat rolls.
 *
 * Coverage (fix round 2). Families with a shadeBias entry in the seed, with founder share (non-Grey, non-Cream horses, per
 * cent of all founders): Chestnut 23.333, Bay 26.831, Black 12.133, Seal Brown 4.368. Only Seal Brown is under 5 per cent,
 * so only Seal Brown gets a within-family forced-loci stream. Every number below was measured by script. Tolerances are in
 * percentage points; "sd x" is tolerance divided by the sampling sd of that check; "worst" is the largest deviation across
 * this test's seeds and five other seed sets (six runs, none failed).
 *
 *   check                               share      stream                           rolls    tol   sd x  worst
 *   Grey g/g, G/g, G/G, Grey coat       67/26/7/33 whole breed (loci G Cr TO E A D)  720k    0.3   5.4/5.8/10.0/5.4  0.086
 *   Tobiano TO/to, genotype and coat    0.5        whole breed                       720k    0.05  6.0   0.013
 *   single Cream n/Cr, genotype         0.5        whole breed                       720k    0.05  6.0   0.011
 *   single Cream coats, non-Grey        0.335      whole breed                       720k    0.04  5.9   0.010
 *   Chestnut family                     23.333     whole breed                       720k    0.3   6.0   0.079
 *   Bay family                          26.831     whole breed                       720k    0.3   5.7   0.062
 *   Black family                        12.133     whole breed                       720k    0.3   7.8   0.091
 *   Seal Brown family                   4.368      whole breed                       720k    0.15  6.2   0.068
 *   Chestnut Light / Red / Dark+Liver   7.000 / 9.333 / 7.000   whole breed          720k    0.15  5.0 / 4.4 / 5.0   0.045
 *   Bay Golden / Standard / Mahogany    8.049 / 10.732 / 8.049  whole breed          720k    0.15  4.7 / 4.1 / 4.7   0.073
 *   Black Fading / Nonfading            6.067 each whole breed                       720k    0.15  5.3   0.065
 *   Seal Brown, each of 6 shades        16.6667 in family   forced Seal Brown loci   900k    0.15  4.1   0.079
 *   Cream split Palomino/Smoky/Buckskin/Seal Buckskin  35/18.2/40.248/6.552  Extension+Agouti  1.75M  0.15  4.2/5.1/4.0/8.0  0.075
 *
 * Halving or doubling the Tobiano or the Cream weight moves its share by at least 0.25 points (at least 0.17 for the Cream
 * coats), many times its tolerance (0.05 and 0.04). Halving At/At moves the Seal Brown family by 0.23, outside its 0.15.
 * Grey moves every family, so on the old 38 per cent seed the Chestnut family is 21.6, not 23.333, and the family and
 * shade checks fail.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, sampledWithin } from './doubleCreamsSold.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Anglo-Arabian.txt');
const wholeRolls = 720000;
const sealRolls = 1000000;
const creamSplitRolls = 1750000;
const smallRolls = 20000;
const nameRolls = 2000;

const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Fading Black', 'Nonfading Black'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const creamNames = [...palominoNames, ...buckskinNames, 'Smoky Black', 'Wild Buckskin', 'Seal Buckskin'];
// Two Creams: rare, so they may appear in the stream and are proven from the genes.
const doubleCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
// Seal Brown modifiers this profile cannot roll: Roan is rn/rn only, Dun is nd1/nd2 only.
const sealModifiersThatCannotRoll = ['Seal Brown Roan', 'Seal Dun', 'Seal Brown Dunskin'];

// The loci that change a coat name, rolled through the real generator and namer. Every other locus of this breed has a
// single allowed value and never changes the name.
const nameLoci = ['G_Gray', 'Cr_Cream', 'TO_Tobiano', 'E_Extension', 'A_Agouti', 'D_Dun'];
const onlyLoci = (profile, loci) => ({
  ...profile,
  allowedAlleles: Object.fromEntries(loci.map(locus => [locus, profile.allowedAlleles[locus]])),
  alleleWeights: Object.fromEntries(loci.map(locus => [locus, profile.alleleWeights[locus]])),
});

// Forced-loci profile: fixes the given loci to one allele list, equal weights inside it. Equal weights are used on
// purpose; the shade share inside a family does not depend on them.
const forceLoci = (profile, fixed) => {
  const forcedProfile = JSON.parse(JSON.stringify(profile));
  for (const [locus, alleles] of Object.entries(fixed)) {
    forcedProfile.allowedAlleles[locus] = alleles;
    forcedProfile.alleleWeights[locus] = Object.fromEntries(alleles.map(a => [a, 1 / alleles.length]));
  }
  return forcedProfile;
};
const noGreyNoCreamNoTobiano = { G_Gray: ['g/g'], Cr_Cream: ['n/n'], TO_Tobiano: ['to/to'] };
const families = {
  chestnut: { E_Extension: ['e/e'] },
  bay: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['A/a', 'A/A', 'A/At'] },
  black: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['a/a'] },
  seal: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['At/At', 'At/a'] },
};

// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Perlino'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Anglo-Arabian Tobiano, single Cream and Grey step (Equoria-bjt1q)', () => {
  let profile;
  let parsedName;
  let offList = 0;
  let forcedTobianoAll = true;
  const grey = new Map();
  const tobiano = new Map();
  const cream = new Map();
  const wholeNames = new Map();
  let wholeGrey = 0;
  let wholeTobiano = 0;
  let wholeCreamCoats = 0;
  const unexpectedNames = new Set();
  let sealNamesRolled;
  const creamSplit = { chestnut: 0, black: 0, bay: 0, seal: 0 };
  const creamClassNames = new Map();
  const greyNameChecks = [];

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Anglo-Arabian.txt');
    profile = parsed.profile;
    parsedName = parsed.name;
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    const rollNames = (forcedProfile, seed, rolls) => {
      const names = new Map();
      const familyRng = seededRng(seed);
      for (let i = 0; i < rolls; i++) {
        bump(
          names,
          calculateBreedPhenotype(generateGenotype(forcedProfile, familyRng), forcedProfile, familyRng).colorName,
        );
      }
      return names;
    };

    // Every roll of the full profile lists only allowed genotypes, and a forced TO/to horse always shows Tobiano.
    let rng = seededRng(20261811);
    for (let i = 0; i < smallRolls; i++) {
      for (const [locus, pair] of Object.entries(generateGenotype(profile, rng))) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
    }
    rng = seededRng(20261812);
    for (let i = 0; i < smallRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), TO_Tobiano: 'TO/to', G_Gray: 'g/g' };
      if (!calculateBreedPhenotype(genotype, profile, rng).hasTobiano) {
        forcedTobianoAll = false;
      }
    }

    // Whole-breed stream: Grey, Cream, Tobiano, Extension, Agouti and Dun rolled together through the real generator
    // and namer. Carries the Grey, Tobiano, single Cream, base-family and Chestnut, Bay and Black shade checks.
    const wholeProfile = onlyLoci(profile, nameLoci);
    const known = new Set([
      ...chestnutNames,
      ...bayNames,
      ...blackNames,
      ...sealNames,
      ...creamNames,
      ...doubleCreamNames,
    ]);
    rng = seededRng(20261813);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(wholeProfile, rng);
      bump(grey, genotype.G_Gray);
      bump(tobiano, genotype.TO_Tobiano);
      bump(cream, genotype.Cr_Cream);
      const phenotype = calculateBreedPhenotype(genotype, wholeProfile, rng);
      if (phenotype.hasTobiano) {
        wholeTobiano++;
      }
      if (phenotype.isGrey) {
        wholeGrey++;
        if (!phenotype.colorName.endsWith('Grey')) {
          unexpectedNames.add(phenotype.colorName);
        }
      } else if (known.has(phenotype.colorName)) {
        bump(wholeNames, phenotype.colorName);
        if (creamNames.includes(phenotype.colorName)) {
          wholeCreamCoats++;
        }
      } else {
        unexpectedNames.add(phenotype.colorName);
      }
    }

    // Seal Brown is under 5 per cent of founders: its shades come from a forced-loci stream (no Grey, no Cream, no
    // Tobiano, Extension and Agouti fixed to the Seal Brown base) and are checked inside the family.
    const sealProfile = onlyLoci(forceLoci(profile, { ...noGreyNoCreamNoTobiano, ...families.seal }), nameLoci);
    sealNamesRolled = rollNames(sealProfile, 20261814, sealRolls);

    // Single Cream by base family: each base maps to one named coat. Grey: every Grey genotype shows a Grey coat on
    // every base.
    for (const [family, fixed] of Object.entries(families)) {
      const creamProfile = forceLoci(profile, { ...noGreyNoCreamNoTobiano, ...fixed, Cr_Cream: ['n/Cr'] });
      creamClassNames.set(family, rollNames(onlyLoci(creamProfile, nameLoci), 20261815, nameRolls));
      for (const greyGenotype of ['G/g', 'G/G']) {
        const greyProfile = forceLoci(profile, { ...noGreyNoCreamNoTobiano, ...fixed, G_Gray: [greyGenotype] });
        greyNameChecks.push(...rollNames(onlyLoci(greyProfile, nameLoci), 20261816, nameRolls).keys());
      }
    }
    // The base split inside the Cream family: the Cream gene sits on top of whichever base the horse has, so the split is
    // rolled from Extension and Agouti alone.
    const splitProfile = onlyLoci(profile, ['E_Extension', 'A_Agouti']);
    rng = seededRng(20261817);
    for (let i = 0; i < creamSplitRolls; i++) {
      const { E_Extension: e, A_Agouti: a } = generateGenotype(splitProfile, rng);
      if (e === 'e/e') {
        creamSplit.chestnut++;
      } else if (a === 'a/a') {
        creamSplit.black++;
      } else if (['At/At', 'At/a'].includes(a)) {
        creamSplit.seal++;
      } else {
        creamSplit.bay++;
      }
    }
  }, 180000);

  const pct = (count, total) => (count / total) * 100;
  const genotypeShare = (map, key, total) => pct(map.get(key) ?? 0, total);
  const wholeShare = names =>
    pct(
      names.reduce((sum, name) => sum + (wholeNames.get(name) ?? 0), 0),
      wholeRolls,
    );
  const sealShare = name => pct(sealNamesRolled.get(name) ?? 0, sealRolls);
  const within = (actual, expected, tolerance) => expect(Math.abs(actual - expected)).toBeLessThan(tolerance);

  it('parses the Anglo-Arabian seed and rolls only genotypes it lists', () => {
    expect(parsedName).toBe('Anglo-Arabian');
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(offList).toBe(0);
    expect(unexpectedNames.size).toBe(0);
  });

  it('stores the corrected weights exactly', () => {
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.67, 'G/g': 0.26, 'G/G': 0.07 });
  });

  it('rolls Grey one 5-point step down: 33 per cent, each genotype at its weight, on genotype and on coat', () => {
    within(genotypeShare(grey, 'g/g', wholeRolls), 67, 0.3);
    within(genotypeShare(grey, 'G/g', wholeRolls), 26, 0.3);
    within(genotypeShare(grey, 'G/G', wholeRolls), 7, 0.3);
    within(genotypeShare(grey, 'G/g', wholeRolls) + genotypeShare(grey, 'G/G', wholeRolls), 33, 0.3);
    within(pct(wholeGrey, wholeRolls), 33, 0.3);
  });

  it('rolls Tobiano TO/to about 1 in 200 and shows it, never a double copy; halving or doubling it fails', () => {
    within(genotypeShare(tobiano, 'TO/to', wholeRolls), 0.5, 0.05);
    within(pct(wholeTobiano, wholeRolls), 0.5, 0.05);
    expect(tobiano.get('TO/to')).toBeGreaterThan(0);
    expect(tobiano.has('TO/TO')).toBe(false);
    expect(forcedTobianoAll).toBe(true);
  });

  it('rolls one Cream n/Cr about 4 in 1,000 and two about 1 in 1,000; halving or doubling either fails', () => {
    within(genotypeShare(cream, 'n/Cr', wholeRolls), 0.4, 0.05);
    within(genotypeShare(cream, 'Cr/Cr', wholeRolls), 0.1, sampledWithin(0.1, wholeRolls));
    // One-copy Cream coats on non-Grey horses: 0.004 x 0.67 = 0.268 per cent of founders.
    within(pct(wholeCreamCoats, wholeRolls), 0.268, 0.04);
    expect(cream.get('n/Cr')).toBeGreaterThan(0);
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('whole-breed base families move with the Grey step: Chestnut 23.333, Bay 26.831, Black 12.133, Seal Brown 4.368', () => {
    within(wholeShare(chestnutNames), 23.333, 0.3);
    within(wholeShare(bayNames), 26.831, 0.3);
    within(wholeShare(blackNames), 12.133, 0.3);
    within(wholeShare(sealNames), 4.368, 0.15);
  });

  it('Chestnut shades at 0.15 points of the whole breed: every shade of the 23.333', () => {
    within(wholeShare(['Standard Chestnut']), 6.7666, 0.15);
    within(wholeShare(['Red Chestnut']), 7.4666, 0.15);
    within(wholeShare(['Light Chestnut']), 2.5666, 0.15);
    within(wholeShare(['Golden Chestnut']), 1.6333, 0.15);
    within(wholeShare(['Dark Chestnut', 'Liver Chestnut']), 4.8999, 0.15);
  });

  it('Bay shades at 0.15 points of the whole breed: every shade of the 26.83, Wild Bay included', () => {
    within(wholeShare(['Standard Bay']), 13.0342, 0.15);
    within(wholeShare(['Golden Bay']), 2.394, 0.15);
    within(wholeShare(['Blood Bay']), 3.192, 0.15);
    within(wholeShare(['Copper Bay']), 2.394, 0.15);
    within(wholeShare(['Mahogany Bay']), 4.2561, 0.15);
    within(wholeShare(['Honey Bay']), 1.33, 0.15);
    within(wholeShare(['Wild Bay']), 0.2296, 0.03);
  });

  it('Black shades at 0.15 points of the whole breed: Fading 6.067, Nonfading 6.067', () => {
    within(wholeShare(['Fading Black']), 6.067, 0.15);
    within(wholeShare(['Nonfading Black']), 6.067, 0.15);
  });

  it('rolls every Seal Brown shade by its own name at one sixth of the family, within 0.15 points of the family', () => {
    expect([...sealNamesRolled.keys()].sort()).toEqual([...sealNames].sort());
    for (const shade of sealNames) {
      within(sealShare(shade), 16.6667, 0.15);
    }
  });

  it('no Seal Brown Roan, Seal Dun or Seal Brown Dunskin rolls; Seal Buckskin is the coat of one Cream on Seal Brown', () => {
    for (const name of sealModifiersThatCannotRoll) {
      expect(sealNamesRolled.has(name)).toBe(false);
      expect(wholeNames.has(name)).toBe(false);
    }
    expect([...creamClassNames.get('seal').keys()].sort()).toEqual(['Seal Buckskin']);
  });

  it('every Grey genotype shows a Grey coat on every base, and single Cream gives each base its own named coats', () => {
    expect(greyNameChecks.length).toBeGreaterThan(0);
    expect(greyNameChecks.every(name => name.endsWith('Grey'))).toBe(true);
    expect([...creamClassNames.get('chestnut').keys()].sort()).toEqual([...palominoNames].sort());
    expect([...creamClassNames.get('black').keys()]).toEqual(['Smoky Black']);
    expect([...creamClassNames.get('bay').keys()].sort()).toEqual([...buckskinNames].sort());
  });

  it('single Cream by base family at 0.15 points: Palomino 35, Smoky Black 18.2, Buckskin 40.248, Seal Buckskin 6.552', () => {
    const share = key => pct(creamSplit[key], creamSplitRolls);
    within(share('chestnut'), 35, 0.15);
    within(share('black'), 18.2, 0.15);
    within(share('bay'), 40.248, 0.15);
    within(share('seal'), 6.552, 0.15);
  });

  it('documented cost: Roan, white markings, Sabino 1, Dun and the other genes are unchanged (Q-DESK-752, 683, 684)', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 });
    expect(profile.markingBias.face).toEqual({ none: 0.25, star: 0.28, strip: 0.18, blaze: 0.17, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, sealNamesRolled.has(name) || wholeNames.has(name)]).toEqual([name, false]);
  });
});
