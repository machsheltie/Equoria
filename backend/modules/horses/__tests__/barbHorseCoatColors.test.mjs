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
 * Brown E_ with At/At or At/a 0.0726, Black E_ with a/a 0.2016. Per-shade tolerance is 0.15 points of the whole breed
 * on a 600000-roll stream: 4.1 sd for Standard Bay (the widest share), 4.7 sd for Golden and Mahogany Bay, 5.1 sd for
 * Red Chestnut, 5.9 sd for Light and Dark Chestnut, 5.4 sd for Fading and Nonfading Black and 5.2 sd for
 * each Seal Brown shade. Cream colors are 0.5 per cent of the plain coats, so their share tolerance is 0.02 to 0.03
 * points (at least 5 sd). Palomino, Buckskin and Smoky Black shades are checked within the family on streams that
 * force the family's loci through the real generator and namer, each 2000000 rolls with a 0.15 point tolerance on
 * the shade share: 5.7 sd (Palomino, a sixth), 4.9 sd (Buckskin, a quarter) and 4.2 sd (Smoky Black, a half). Each
 * stream is fixed by its seed (20261219, 20261220, 20261221) and passes on five other seeds (checked by a scratch
 * script, not committed).
 * Drives the real generator and color engine with the real seed profile and fixed seeds.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Barb horse.txt');
const rolls = 600000;

// Forced-loci stream size: the 0.15 point shade tolerance is 5.7 sd (Palomino), 4.9 sd (Buckskin) and 4.2 sd
// (Smoky Black) of the sampling error at 2000000 rolls.
const familyRolls = 2000000;
const genotypePool = 5000;
const plainModifiers = { G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2' };

// Rolls the real generator and namer with the given loci fixed (every other locus rolls as the seed says).
const rollForced = (profile, forced, seed, key = 'colorName') => {
  const allowedAlleles = { ...profile.allowedAlleles };
  const alleleWeights = { ...profile.alleleWeights };
  for (const [locus, pair] of Object.entries({ ...plainModifiers, ...forced })) {
    expect(profile.allowedAlleles[locus]).toContain(pair);
    allowedAlleles[locus] = [pair];
    alleleWeights[locus] = { [pair]: 1 };
  }
  const forcedProfile = { ...profile, allowedAlleles, alleleWeights };
  const rng = seededRng(seed);
  // Real genotypes from the real generator (every other locus rolls as the seed says), then many real namer rolls on
  // them: the namer rolls each shade by the seed's shade weights, and generating a genotype costs ten times more.
  const pool = Array.from({ length: genotypePool }, () => generateGenotype(forcedProfile, rng));
  const forcedNames = new Map();
  for (let i = 0; i < familyRolls; i++) {
    const phenotype = calculateBreedPhenotype(pool[i % genotypePool], forcedProfile, rng);
    const label = key === 'shade' ? `${phenotype.colorName}|${phenotype.shade}` : phenotype.colorName;
    forcedNames.set(label, (forcedNames.get(label) ?? 0) + 1);
  }
  return forcedNames;
};

describe('Barb horse rare Palomino (Equoria-1ipcy)', () => {
  let profile;
  let parsedName;
  const counts = new Map();
  const names = new Map();
  let familyStreams;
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
      if (/Palomino|Buckskin|Smoky/.test(phenotype.colorName)) {
        creamNames++;
        if (genotype.Cr_Cream !== 'n/Cr') {
          notCreamCarrier++;
        }
      }
    }
    familyStreams = {
      palomino: rollForced(profile, { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }, 20261219),
      buckskin: rollForced(profile, { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' }, 20261220),
      smoky: rollForced(profile, { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }, 20261221, 'shade'),
    };
  }, 150000);

  const share = count => (count / rolls) * 100;
  const nameShare = name => share(names.get(name) ?? 0);
  const near = (label, observed, expected, tolerance) =>
    expect([label, Math.abs(observed - expected) < tolerance]).toEqual([label, true]);

  it('is the Barb horse seed', () => {
    expect(parsedName).toBe('Barb horse');
  });

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
  });

  it('rolls only genotypes the seed lists, never a double Cream copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('cream:Cr/Cr') ?? 0).toBe(0);
  });

  it('rolls one-copy Cream on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('can be born Palomino (was impossible)', () => {
    expect(counts.get('palomino') ?? 0).toBeGreaterThan(0);
    // 0.28 chestnut x 0.005 Cream x 0.4858 plain (not Grey, Roan or Dun) = 0.068 per cent of founders (sd 0.004).
    near('Palomino', share(counts.get('palomino') ?? 0), 0.068, 0.02);
  });

  it('rolls Buckskin (Seal Buckskin included) and Smoky Black at their one-copy Cream shares', () => {
    // Bay base 0.4458 + Seal Brown base 0.0726 = 0.5184; Black base 0.2016; each x 0.005 x 0.4858.
    const buckskin = [...names].filter(([name]) => /Buckskin/.test(name)).reduce((sum, [, n]) => sum + n, 0);
    near('Buckskin', share(buckskin), 0.126, 0.03);
    near('Smoky Black', nameShare('Smoky Black'), 0.049, 0.02);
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

  it('rolls the plain Chestnut, Bay, Black and Seal Brown shades within 0.15 points of the whole breed', () => {
    // Plain coat 0.4833 x base share x shade weight (hard-coded; see the header).
    const chestnut = 0.28 * 0.4833 * 100; // 13.53
    const bay = 0.4458 * 0.4833 * 100; // 21.55
    const black = 0.2016 * 0.4833 * 100; // 9.74
    const seal = (0.0726 * 0.4833 * 100) / 7; // 0.5012 each
    const expected = {
      'Light Chestnut': chestnut * 0.3,
      'Red Chestnut': chestnut * 0.4,
      'Golden Bay': bay * 0.3,
      'Standard Bay': bay * 0.4,
      'Mahogany Bay': bay * 0.3,
      'Nonfading Black': black * 0.5,
      'Fading Black': black * 0.5,
      'Standard Seal Brown': seal,
      'Dark Seal Brown': seal,
      'Light Seal Brown': seal,
      Sealskin: seal,
      'Black Seal Brown': seal,
      'Mahogany Seal Brown': seal,
      'Chocolate Seal Brown': seal,
    };
    for (const [name, percent] of Object.entries(expected)) {
      near(name, nameShare(name), percent, 0.15);
    }
    // The engine names the dark chestnut shade Dark or Liver by genotype: one 0.3 weight, so they are counted together.
    near('Dark or Liver Chestnut', nameShare('Dark Chestnut') + nameShare('Liver Chestnut'), chestnut * 0.3, 0.15);
  });

  it('rolls every Palomino shade within 0.15 points of its sixth of the Palomino family', () => {
    const palomino = familyStreams.palomino;
    const total = [...palomino.values()].reduce((sum, n) => sum + n, 0);
    const shades = [
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ];
    expect([...palomino.keys()].sort()).toEqual([...shades].sort());
    for (const name of shades) {
      near(name, ((palomino.get(name) ?? 0) / total) * 100, 16.667, 0.15);
    }
  });

  it('rolls every Buckskin shade within 0.15 points of its quarter of the Buckskin family', () => {
    const buckskin = familyStreams.buckskin;
    const total = [...buckskin.values()].reduce((sum, n) => sum + n, 0);
    const shades = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
    expect([...buckskin.keys()].sort()).toEqual([...shades].sort());
    for (const name of shades) {
      near(name, ((buckskin.get(name) ?? 0) / total) * 100, 25, 0.15);
    }
  });

  it('rolls both Smoky Black shades within 0.15 points of half of the Smoky Black family', () => {
    const smoky = familyStreams.smoky;
    const total = [...smoky.values()].reduce((sum, n) => sum + n, 0);
    const shades = ['Smoky Black|faded', 'Smoky Black|rich chocolate'];
    expect([...smoky.keys()].sort()).toEqual([...shades].sort());
    for (const name of shades) {
      near(name, ((smoky.get(name) ?? 0) / total) * 100, 50, 0.15);
    }
  });

  it('names Smoky Black on its own and rolls Dun, Roan and Grey modifiers by their own names', () => {
    expect(nameShare('Smoky Black')).toBeGreaterThan(0);
    for (const name of ['Red Dun', 'Bay Dun', 'Grulla', 'Seal Dun', 'Red Roan', 'Bay Roan', 'Blue Roan']) {
      expect([name, names.has(name)]).toEqual([name, true]);
    }
    expect(names.has('Seal Brown Roan')).toBe(true);
  });

  it('gives Palomino, Buckskin and Smoky Black their own shade sets', () => {
    for (const color of ['Palomino', 'Buckskin', 'Smoky Black']) {
      expect(Object.keys(profile.shadeBias[color]).length).toBeGreaterThan(1);
    }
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
