/**
 * Barb horse: rare Palomino (Equoria-1ipcy, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract: Cream locked to n/n, so the breed could never be born Palomino although the French Barbe stud book
 * lists a pure Barbe Palomino stallion (Ridwan du Verseau) and the SIRE color tally lists rare isabelle and creme.
 * New contract (Q-DESK-681 A, one or a few registered horses with a known gene = about 1 in 200 founders): one Cream
 * copy (n/Cr) on 1 in 200 founders, never a double copy. Palomino follows on a chestnut base; the same single copy
 * turns a bay founder Buckskin and a black founder Smoky Black, which is an open point for the owner. Every other
 * locus and the plain coat weights are unchanged. Dun, Roan, Sabino and the other rare claims in Dot's audit need
 * more evidence and are not touched.
 *
 * Seal Brown base: the profile carries At (At/At 1.08 per cent, At/a 9 per cent of the Agouti weight), so the same
 * single Cream copy turns a Seal Brown founder Seal Buckskin, and with one Dun copy Seal Brown Dunskin; Seal Dun and
 * Seal Brown Roan are named on their own too. Each has its own named check below.
 *
 * Expected shares are hard-coded constants for this bead (never read from the seed), as percent of all horses: the
 * plain coat of a non-Grey, non-Roan, non-Dun, non-Cream horse is 0.55 x 0.96 x 0.92 x 0.995 = 0.4833 of founders
 * (0.4858 before the Cream copy), times the base share: Chestnut e/e 0.28, Bay E_ with A/A, A/a or A/At 0.4458, Seal
 * Brown E_ with At/At or At/a 0.0726, Black E_ with a/a 0.2016.
 *
 * SHADE COVERAGE: every colour family with a shadeBias entry in the seed has its own check on every stored shade, at
 * 0.15 points. A family of 5 per cent of founders or more (W) is checked on the 600000-roll whole-breed stream, as a
 * share of all horses. A smaller family (F) is checked within the family on a stream that forces the family's loci
 * through the real generator and namer, as a share of the family. Founder shares, rolls and sd multiples below were
 * measured by a scratch script (not committed); sd multiple is 0.15 points over the sampling sd of the widest shade.
 *
 *   family       founder  stream  file           rolls    tol   sd multiple (widest shade)
 *   Bay          21.55 %  W       Coat           600000   0.15  4.14 (Standard Bay; Golden and Mahogany 4.73)
 *   Chestnut     13.53 %  W       Coat           600000   0.15  5.13 (Red Chestnut; Light and Dark 5.89)
 *   Black        9.74 %   W       Coat           600000   0.15  5.40 (each of 2 shades)
 *   Seal Brown   3.51 %   F       ShadeFamilies  900000   0.15  4.07 (each of 6 shades, a sixth)
 *   Bay Dun      1.87 %   F       ShadeFamilies  1720000  0.15  4.02 (Standard, 40 per cent of the family)
 *   Red Dun      1.18 %   F       ShadeFamilies  1720000  0.15  4.02 (Light, 40 per cent)
 *   Grulla       0.85 %   F       ShadeFamilies  1720000  0.15  4.02 (each of 5 shades, a fifth)
 *   Red Roan     0.56 %   F       ShadeFamilies  1420000  0.15  4.01 (Light, 5 of 11 slots, 45.45 per cent)
 *   Blue Roan    0.41 %   F       ShadeFamilies  1720000  0.15  4.02 (Light and Standard, 40 per cent)
 *   Buckskin     0.11 %   F       Coat           1340000  0.15  4.01 (each of 4 shades, a quarter)
 *   Palomino     0.07 %   F       Coat           1000000  0.15  4.02 (each of 6 shades, a sixth)
 *   Smoky Black  0.05 %   F       Coat           1780000  0.15  4.00 (one shade, Standard, all of the family)
 *
 * Stream W: whole-breed, tolerance in points of all horses. Stream F: forced loci, tolerance in points of the family.
 * "Coat" is this file; "ShadeFamilies" is barbHorseShadeFamilies.test.mjs, split off to keep each file within about 90 s.
 *
 * The six Seal Brown shades are also read on the whole-breed stream as a cross-check only (0.5 per cent of all
 * horses each, 16.5 sd at 0.15 points, so that check alone is loose; the coverage is the Seal Brown forced stream).
 * Seal Brown modifiers the profile can produce, each named below: Seal Brown Roan, Seal Dun (one Dun copy, D/nd1 or
 * D/nd2), Seal Buckskin (one Cream copy) and Seal Brown Dunskin (Cream and Dun). Seal Dun (0.305 per cent of founders,
 * 4.2 sd at 0.03 points), Seal Brown Roan (0.160 per cent, 4.9 sd at 0.025 points) and Seal Buckskin (0.0176 per cent,
 * 4.1 sd at 0.007 points) are also read as shares on the whole-breed stream; Seal Brown Dunskin is 1 founder in 62500,
 * too rare to read at 600000 rolls, so it is checked by name only.
 * Red Roan note: the engine turns shade weights that are multiples of 0.05 into 10 slots with rounding
 * (coatShade.mjs, the same rule for every breed), so the stored 0.45, 0.35, 0.2 (Equoria-rm07z) roll as 5, 4, 2
 * of 11 slots (45.45, 36.36, 18.18 per cent). The test pins the rolled shares and the stored
 * weights as separate constants; no owner question, the Red Roan shade odds are unchanged by this bead.
 * Cream colors are 0.5 per cent of the plain coats, so their share tolerance is 0.02 to 0.03 points (at least 5 sd).
 * Each forced stream is fixed by its seed (20261219 to 20261221 here, 20261222 to 20261227 in ShadeFamilies; the whole-breed stream 20261218), asserts its exact
 * set of colour names so a wrong base fails, and passes on five other seeds (checked by a scratch script, not
 * committed).
 * Drives the real generator and color engine with the real seed profile and fixed seeds.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Barb horse.txt');
const rolls = 600000;

const genotypePool = 5000;
const plainModifiers = { G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2', Cr_Cream: 'n/n' };
const tolerance = 0.15;
const TIMEOUT = 20000;
const even = (names, percent) => Object.fromEntries(names.map(name => [`${name}|standard`, percent]));

// Forced-loci streams (see the coverage table in the header). A forced locus is one pair, or a list of pairs that
// keep the seed's own relative weights. Shares are percent of the family, hard-coded for this bead.
const familyStreams = [
  {
    key: 'palomino',
    forced: { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    seed: 20261219,
    rolls: 1000000,
    shares: even(
      [
        'Classic Palomino',
        'Golden Palomino',
        'Light Palomino',
        'Dark Palomino',
        'Chocolate Palomino',
        'Isabella Palomino',
      ],
      16.667,
    ),
  },
  {
    key: 'buckskin',
    forced: { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    seed: 20261220,
    rolls: 1340000,
    shares: even(['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'], 25),
  },
  {
    key: 'smoky',
    forced: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    seed: 20261221,
    rolls: 1780000,
    shares: { 'Smoky Black|standard': 100 },
  },
];

// The shade weights the shares above were measured against (hard-coded; the migration test ties them to the DB).
const storedShadeWeights = {
  Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
  Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
  'Seal Brown': {
    standard: 0.167,
    dark: 0.167,
    light: 0.167,
    black: 0.167,
    mahogany: 0.167,
    chocolate: 0.167,
  },
  Black: { standard: 0.5, faded: 0.5 },
  Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
  'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
  'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
  'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
  Palomino: { classic: 0.167, golden: 0.167, light: 0.167, dark: 0.167, chocolate: 0.167, isabella: 0.167 },
  Buckskin: { standard: 0.25, golden: 0.25, cream: 0.25, copper: 0.25 },
  'Smoky Black': { standard: 1 },
  // Every combined coat the breed's colors can make (Equoria-j6cg4) takes 30 / 40 / 30.
  'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  Dunalino: { light: 0.3, standard: 0.4, dark: 0.3 },
  'Palomino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Cremello Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
  Cremello: { light: 0.3, standard: 0.4, dark: 0.3 },
  'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Smoky Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Smoky Cream Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  Dunskin: { light: 0.3, standard: 0.4, dark: 0.3 },
  'Buckskin Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Perlino Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
  Perlino: { light: 0.3, standard: 0.4, dark: 0.3 },
  'Perlino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Seal Brown Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Seal Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Wild Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Wild Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
  'Smoky Cream': { standard: 0.5, dark: 0.5 },
};

// Rolls the real generator and namer with the given loci fixed (every other locus rolls as the seed says).
const rollForced = (profile, { forced, seed, rolls: streamRolls }) => {
  const allowedAlleles = { ...profile.allowedAlleles };
  const alleleWeights = { ...profile.alleleWeights };
  for (const [locus, value] of Object.entries({ ...plainModifiers, ...forced })) {
    const pairs = Array.isArray(value) ? value : [value];
    for (const pair of pairs) {
      expect(profile.allowedAlleles[locus]).toContain(pair);
    }
    allowedAlleles[locus] = pairs;
    alleleWeights[locus] = Object.fromEntries(pairs.map(pair => [pair, profile.alleleWeights[locus][pair]]));
  }
  const forcedProfile = { ...profile, allowedAlleles, alleleWeights };
  const rng = seededRng(seed);
  // Real genotypes from the real generator (every other locus rolls as the seed says), then many real namer rolls on
  // them: the namer rolls each shade by the seed's shade weights, and generating a genotype costs ten times more.
  const pool = Array.from({ length: genotypePool }, () => generateGenotype(forcedProfile, rng));
  const forcedNames = new Map();
  for (let i = 0; i < streamRolls; i++) {
    const phenotype = calculateBreedPhenotype(pool[i % genotypePool], forcedProfile, rng);
    const label = `${phenotype.colorName}|${phenotype.shade}`;
    forcedNames.set(label, (forcedNames.get(label) ?? 0) + 1);
  }
  return forcedNames;
};

describe('Barb horse rare Palomino (Equoria-1ipcy)', () => {
  let profile;
  let parsedName;
  const counts = new Map();
  const names = new Map();
  let creamNames = 0;
  let notCreamCarrier = 0;
  let offList = 0;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Barb horse.txt');
    ({ profile } = parsed);
    parsedName = parsed.name;
    const rng = seededRng(20261218);
    const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`cream:${genotype.Cr_Cream}`);
      names.set(phenotype.colorName, (names.get(phenotype.colorName) ?? 0) + 1);
      if (/Palomino/.test(phenotype.colorName)) {
        bump('palomino');
      }
      if (/Palomino|Buckskin|Smoky(?! Cream)/.test(phenotype.colorName)) {
        creamNames++;
        if (genotype.Cr_Cream !== 'n/Cr') {
          notCreamCarrier++;
        }
      }
    }
  }, 75000);

  const share = count => (count / rolls) * 100;
  const nameShare = name => share(names.get(name) ?? 0);
  const near = (label, observed, expected, tolerance) =>
    expect([label, Math.abs(observed - expected) < tolerance]).toEqual([label, true]);

  it('is the Barb horse seed', () => {
    expect(parsedName).toBe('Barb horse');
  });

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
  });

  it('rolls only genotypes the seed lists', () => {
    expect(offList).toBe(0);
  });

  it('rolls one-copy Cream on 4 in 1,000 horses and two copies on 1 in 1,000 (was 5 in 1,000 with one)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.4)).toBeLessThan(0.06);
    expect(Math.abs(share(counts.get('cream:Cr/Cr') ?? 0) - 0.1)).toBeLessThan(sampledWithin(0.1, rolls));
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('can be born Palomino (was impossible)', () => {
    expect(counts.get('palomino') ?? 0).toBeGreaterThan(0);
    // 0.28 chestnut x 0.004 one Cream x 0.4858 plain (not Grey, Roan or Dun) = 0.0544 per cent of founders (sd 0.004).
    near('Palomino', share(counts.get('palomino') ?? 0), 0.0544, 0.02);
  });

  it('rolls Buckskin (Seal Buckskin included) and Smoky Black at their one-copy Cream shares', () => {
    // Bay base 0.4458 + Seal Brown base 0.0726 = 0.5184; Black base 0.2016; each x 0.004 x 0.4858.
    const buckskin = [...names].filter(([name]) => /Buckskin/.test(name)).reduce((sum, [, n]) => sum + n, 0);
    near('Buckskin', share(buckskin), 0.1007, 0.03);
    near('Smoky Black', nameShare('Smoky Black'), 0.0392, 0.02);
  });

  it('shows a Cream color (palomino, buckskin, smoky) only on a one-copy carrier', () => {
    expect(creamNames).toBeGreaterThan(0);
    expect(notCreamCarrier).toBe(0);
  });

  it.each([
    ['Palomino', { E_Extension: 'e/e', A_Agouti: 'a/a' }],
    ['Buckskin', { E_Extension: 'E/e', A_Agouti: 'A/a' }],
    ['Smoky Black', { E_Extension: 'E/E', A_Agouti: 'a/a' }],
  ])('names a one-copy Cream horse %s on the matching base', (name, loci) => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      ...loci,
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Cr_Cream: 'n/Cr',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toMatch(new RegExp(name));
  });

  it('names every modifier on the Seal Brown base by its own name', () => {
    const seal = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Cr_Cream: 'n/n',
    };
    const nameOf = changes => calculateBreedPhenotype({ ...seal, ...changes }, profile, seededRng(1)).colorName;
    expect(nameOf({ Rn_Roan: 'Rn/rn' })).toBe('Seal Brown Roan');
    expect(nameOf({ D_Dun: 'D/nd1' })).toBe('Seal Dun');
    expect(nameOf({ D_Dun: 'D/nd2' })).toBe('Seal Dun');
    expect(nameOf({ Cr_Cream: 'n/Cr' })).toBe('Seal Buckskin');
    expect(nameOf({ Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' })).toBe('Seal Brown Dunskin');
    expect(nameOf({ Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' })).toBe('Seal Brown Dunskin');
    expect(nameOf({ A_Agouti: 'At/At', Cr_Cream: 'n/Cr' })).toBe('Seal Buckskin');
    for (const name of names.keys()) {
      expect(name).not.toBe('Bay Seal');
    }
  });

  it('rolls the plain Chestnut, Bay and Black shades within 0.15 points of the whole breed (Seal Brown as a cross-check)', () => {
    // Plain coat 0.4833 x base share x shade weight (hard-coded; see the header).
    const chestnut = 0.28 * 0.4833 * 100; // 13.53
    const bay = 0.4458 * 0.4833 * 100; // 21.55
    const plainBay = bay * (1 - 0.0053 / 0.6192); // the A+ weight over the weight of every bay pair
    const black = 0.2016 * 0.4833 * 100; // 9.74
    const seal = (0.0726 * 0.4833 * 100) / 6; // 0.5848 each
    const expected = {
      'Standard Chestnut': chestnut * 0.29,
      'Red Chestnut': chestnut * 0.32,
      'Light Chestnut': chestnut * 0.11,
      'Golden Chestnut': chestnut * 0.07,
      'Standard Bay': plainBay * 0.49,
      'Golden Bay': plainBay * 0.09,
      'Blood Bay': plainBay * 0.12,
      'Copper Bay': plainBay * 0.09,
      'Mahogany Bay': plainBay * 0.16,
      'Honey Bay': plainBay * 0.05,
      'Wild Bay': bay - plainBay,
      'Nonfading Black': black * 0.5,
      'Fading Black': black * 0.5,
      'Standard Seal Brown': seal,
      'Dark Seal Brown': seal,
      'Light Seal Brown': seal,
      'Black Seal Brown': seal,
      'Mahogany Seal Brown': seal,
      'Chocolate Seal Brown': seal,
    };
    for (const [name, percent] of Object.entries(expected)) {
      near(name, nameShare(name), percent, 0.15);
    }
    // Dark and Liver Chestnut split one 0.21 weight, so they are counted together.
    near('Dark or Liver Chestnut', nameShare('Dark Chestnut') + nameShare('Liver Chestnut'), chestnut * 0.21, 0.15);
  });

  it('stores the shade weights the shares were measured against', () => {
    expect(Object.keys(profile.shadeBias).sort()).toEqual(Object.keys(storedShadeWeights).sort());
    expect(profile.shadeBias).toEqual(storedShadeWeights);
  });

  it.each(familyStreams.map(spec => [spec.key, spec]))(
    'rolls every %s shade within 0.15 points of its share of the family (forced-loci stream)',
    (key, spec) => {
      const counts = rollForced(profile, spec);
      const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
      expect(total).toBe(spec.rolls);
      // The exact set of names, so a wrong base (or a missing or extra shade) fails.
      expect([...counts.keys()].sort()).toEqual(Object.keys(spec.shares).sort());
      for (const [label, percent] of Object.entries(spec.shares)) {
        near(`${key} ${label}`, ((counts.get(label) ?? 0) / total) * 100, percent, tolerance);
      }
    },
    TIMEOUT,
  );

  it('rolls Seal Dun, Seal Brown Roan and Seal Buckskin at their founder shares', () => {
    // Seal base 0.0726 x one Dun copy 0.08 x plain (0.55 x 0.96 x 0.995) -> 0.305; Roan 0.0726 x 0.04 x 0.55 x
    // 0.995 -> 0.1596 (with or without Dun); one Cream 0.0726 x 0.004 x 0.4858 -> 0.0141.
    near('Seal Dun', nameShare('Seal Dun'), 0.305, 0.03);
    near('Seal Brown Roan', nameShare('Seal Brown Roan'), 0.1596, 0.025);
    near('Seal Buckskin', nameShare('Seal Buckskin'), 0.0141, 0.007);
  });

  it('names Smoky Black on its own and rolls Dun, Roan and Grey modifiers by their own names', () => {
    expect(nameShare('Smoky Black')).toBeGreaterThan(0);
    for (const name of ['Red Dun', 'Bay Dun', 'Grulla', 'Seal Dun', 'Red Roan', 'Bay Roan', 'Blue Roan']) {
      expect([name, names.has(name)]).toEqual([name, true]);
    }
    expect(names.has('Seal Brown Roan')).toBe(true);
  });

  it('gives Palomino and Buckskin their own shade sets and Smoky Black its one Standard shade (owner Q-DESK-808 A)', () => {
    for (const color of ['Palomino', 'Buckskin']) {
      expect(Object.keys(profile.shadeBias[color]).length).toBeGreaterThan(1);
    }
    expect(profile.shadeBias['Smoky Black']).toEqual({ standard: 1 });
  });

  it('adds no other white, dilution or dun change and leaves the plain coat weights alone', () => {
    for (const locus of [
      'Z_Silver',
      'Ch_Champagne',
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'W_DominantWhite',
    ]) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.55, 'G/g': 0.35, 'G/G': 0.1 });
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBe(0.04);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
  });
});
