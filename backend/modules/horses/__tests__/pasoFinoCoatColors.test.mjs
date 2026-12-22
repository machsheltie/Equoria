/**
 * Paso Fino founder color step to the Puerto Rican Paso Fino research (Equoria-hnino, Q-DESK-673 A, Q-DESK-682 B).
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead), whole breed, before cream, dun and the other overlays: Gray 10 (G/g 0.10);
 * chestnut base 27.0 (e/e 0.30); black base 15.75 (a/a 0.25); bay base, Seal Brown included, 47.25; roan 2.7
 * (Rn/rn 0.03 of the non-gray horses). A weights a/a 0.25, A/a 0.36, A/A 0.192, A/At 0.096, At/At 0.012, At/a 0.09.
 * Research direction (never copied as a target): the Puerto Rican federation and Livestock Conservancy profile in
 * bead Equoria-05d4i name more gray, a little more black and chestnut, less bay and almost no roan; that bead states
 * no measured coat frequencies, only game estimates.
 * New contract: one step in that direction in which no family moves more than 5 points of the starting horses. Gray
 * 10 -> 13 (G/g 0.13); chestnut base 27.0 -> 27.84 (e/e 0.32, E/e 0.41, E/E 0.27); black base 15.75 -> 16.5648
 * (a/a 0.28); bay base 47.25 -> 42.5952 (A weights rescaled, the Seal Brown 20 per cent split of Q-DESK-672 kept exact:
 * A/a 0.8q, At/a 0.2q, A/A 0.64p, A/At 0.32p, At/At 0.04p with q 0.432, p 0.288); roan 2.7 -> 1.74 (Rn/rn 0.02).
 * Derived bay-black tendency mean 543 -> 544. White-marking and pinto gene rates are untouched (Q-DESK-683).
 *
 * Documented cost (Q-DESK-755 cream, Q-DESK-757 stat steps): palomino and buckskin share the single cream locus
 * (n/Cr 0.10, untouched), so they cannot be moved apart. Owner ruling Q-DESK-756 C (Equoria-lzmqh) removed the
 * duns: the true-dun gene (D/nd1, was 0.04) is gone from the seed, so no Paso Fino founder rolls Bay Dun, Red Dun
 * or Grulla. Breeding keeps any non-lethal genotype whose alleles belong to the breed.
 *
 * Each tolerance is at least 4 standard deviations of the sampling error of its own seeded stream. Streams roll
 * the real generator over the real seed's weights for the loci under test.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Paso Fino.txt');

// The old contract's constants (the seed before Equoria-hnino).
const old = { gray: 0.1, ee: 0.3, aa: 0.25, roan: 0.03 };

describe('Paso Fino coat colors (Equoria-hnino)', () => {
  let profile;
  let parsedName;
  let subProfile;
  const grayStream = { rolls: 250000, seed: 20261215, gray: 0 };
  const baseStream = {
    rolls: 500000,
    seed: 20261216,
    chestnut: 0,
    black: 0,
    bay: 0,
    a: new Map(),
    e: new Map(),
  };
  const roanStream = { rolls: 100000, seed: 20261217, roan: 0 };

  const only = loci => ({
    ...profile,
    allowedAlleles: Object.fromEntries(loci.map(locus => [locus, profile.allowedAlleles[locus]])),
    alleleWeights: Object.fromEntries(loci.map(locus => [locus, profile.alleleWeights[locus]])),
  });
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Paso Fino.txt');
    profile = parsed.profile;
    parsedName = parsed.name;
    subProfile = only(['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']);

    const grayProfile = only(['G_Gray']);
    let rng = seededRng(grayStream.seed);
    for (let i = 0; i < grayStream.rolls; i++) {
      if (generateGenotype(grayProfile, rng).G_Gray !== 'g/g') {
        grayStream.gray++;
      }
    }

    rng = seededRng(baseStream.seed);
    const baseProfile = only(['E_Extension', 'A_Agouti']);
    for (let i = 0; i < baseStream.rolls; i++) {
      const genotype = generateGenotype(baseProfile, rng);
      bump(baseStream.a, genotype.A_Agouti);
      bump(baseStream.e, genotype.E_Extension);
      if (genotype.E_Extension === 'e/e') {
        baseStream.chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        baseStream.black++;
      } else {
        baseStream.bay++;
      }
    }

    rng = seededRng(roanStream.seed);
    const roanProfile = only(['G_Gray', 'Rn_Roan']);
    for (let i = 0; i < roanStream.rolls; i++) {
      const genotype = generateGenotype(roanProfile, rng);
      if (genotype.G_Gray === 'g/g' && genotype.Rn_Roan === 'Rn/rn') {
        roanStream.roan++;
      }
    }
  }, 60000);

  const share = (count, rolls) => (count / rolls) * 100;

  it('parses the Paso Fino seed file', () => {
    expect(parsedName).toBe('Paso Fino');
    expect(subProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
  });

  it('stores the new weights exactly and keeps every list as it was', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.13 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.41, 'E/E': 0.27 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3421,
      'A/A': 0.18252,
      'A/At': 0.09216,
      'At/At': 0.01152,
      'At/a': 0.0864,
      'A+/A': 0.0018,
      'A+/a': 0.0035,
    });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.98, 'Rn/rn': 0.02 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.895, 'n/Cr': 0.1, 'Cr/Cr': 0.005 }); // Q-DESK-681 A (Equoria-egmvc); was 0.9 / 0.1
    // Q-DESK-756 C (Equoria-lzmqh): the true-dun D/nd1 (was 0.04) is gone; the other three keep their proportions.
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1042, 'nd1/nd2': 0.1563, 'nd2/nd2': 0.7395 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
  });

  it('keeps the Seal Brown 20 per cent split exact (Q-DESK-672)', () => {
    const a = profile.alleleWeights.A_Agouti;
    const q = 0.432;
    const p = 0.288;
    // A Wild Bay pair (A+) counts with the plain pair it came from.
    expect(a['A/a'] + a['A+/a']).toBeCloseTo(0.8 * q, 12);
    expect(a['At/a']).toBeCloseTo(0.2 * q, 12);
    expect(a['A/A'] + a['A+/A']).toBeCloseTo(0.64 * p, 12);
    expect(a['A/At']).toBeCloseTo(0.32 * p, 12);
    expect(a['At/At']).toBeCloseTo(0.04 * p, 12);
    expect(Object.values(a).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 12);
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
  });

  it('rolls gray on 13 of 100 horses (was 10)', () => {
    expect(Math.abs(share(grayStream.gray, grayStream.rolls) - 13)).toBeLessThan(0.27);
  });

  it('rolls chestnut base 27.84, black base 16.5648 and bay base 42.5952 of all horses', () => {
    // Whole-breed shares: non-gray 0.87 times e/e 0.32, times E_ 0.68 times a/a 0.28 or times 0.72.
    // The family streams roll E and A only, so the non-gray factor 0.87 is applied to the rolled share.
    const n = baseStream.rolls;
    expect(Math.abs(share(baseStream.chestnut, n) * 0.87 - 27.84)).toBeLessThan(0.26);
    expect(Math.abs(share(baseStream.black, n) * 0.87 - 16.5648)).toBeLessThan(0.22);
    expect(Math.abs(share(baseStream.bay, n) * 0.87 - 42.5952)).toBeLessThan(0.28);
  });

  it('rolls each A and E genotype at its stored weight', () => {
    const n = baseStream.rolls;
    const check = (map, key, expected, tolerance) =>
      expect([key, Math.abs(share(map.get(key) ?? 0, n) - expected) < tolerance]).toEqual([key, true]);
    check(baseStream.a, 'a/a', 28, 0.26);
    check(baseStream.a, 'A/a', 34.21, 0.27);
    check(baseStream.a, 'A+/a', 0.35, 0.05);
    check(baseStream.a, 'A/A', 18.252, 0.22);
    check(baseStream.a, 'A+/A', 0.18, 0.04);
    check(baseStream.a, 'A/At', 9.216, 0.16);
    check(baseStream.a, 'At/At', 1.152, 0.06);
    check(baseStream.a, 'At/a', 8.64, 0.16);
    check(baseStream.e, 'e/e', 32, 0.3);
    check(baseStream.e, 'E/e', 41, 0.28);
    check(baseStream.e, 'E/E', 27, 0.28);
  });

  it('rolls roan on 1.74 of 100 horses (was 2.7)', () => {
    expect(Math.abs(share(roanStream.roan, roanStream.rolls) - 1.74)).toBeLessThan(0.17);
  });

  it('pins the Seal Brown modifier coats that exist by name', () => {
    const rng = () => 0.5;
    const seal = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Prl_Pearl: 'n/n',
    };
    const nameOf = changes => calculateBreedPhenotype({ ...seal, ...changes }, profile, rng).colorName;
    expect(nameOf({ Rn_Roan: 'Rn/rn' })).toBe('Seal Brown Roan');
    expect(nameOf({ D_Dun: 'D/nd1' })).toBe('Seal Dun');
    expect(nameOf({ Cr_Cream: 'n/Cr' })).toBe('Seal Buckskin');
    expect(nameOf({ Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' })).toBe('Seal Brown Dunskin');
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const g = profile.alleleWeights.G_Gray['g/g'];
    const e = profile.alleleWeights.E_Extension['e/e'];
    const aa = profile.alleleWeights.A_Agouti['a/a'];
    const roan = profile.alleleWeights.Rn_Roan['Rn/rn'];
    const families = {
      gray: [old.gray, 1 - g],
      chestnut: [(1 - old.gray) * old.ee, g * e],
      black: [(1 - old.gray) * (1 - old.ee) * old.aa, g * (1 - e) * aa],
      bay: [(1 - old.gray) * (1 - old.ee) * (1 - old.aa), g * (1 - e) * (1 - aa)],
      roan: [(1 - old.gray) * old.roan, g * roan],
    };
    for (const [family, [before, after]] of Object.entries(families)) {
      expect([family, Math.abs(after - before) <= cap]).toEqual([family, true]);
    }
    // Gray, black and chestnut rise toward the research; bay and roan fall; none reaches a quoted number.
    expect(families.gray[1]).toBeGreaterThan(families.gray[0]);
    expect(families.gray[1]).toBeLessThan(0.15);
    expect(families.black[1]).toBeGreaterThan(families.black[0]);
    expect(families.black[1]).toBeLessThan(0.17);
    expect(families.chestnut[1]).toBeGreaterThan(families.chestnut[0]);
    expect(families.bay[1]).toBeLessThan(families.bay[0]);
    expect(families.bay[1]).toBeGreaterThan(0.38);
    expect(families.roan[1]).toBeLessThan(families.roan[0]);
    expect(families.roan[1]).toBeGreaterThan(0.01);
    // Every genotype weight moves at most 5 points.
    const oldA = {
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.1901,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.0019,
      'A+/a': 0.0036,
    };
    for (const [genotype, before] of Object.entries(oldA)) {
      expect(Math.abs(profile.alleleWeights.A_Agouti[genotype] - before)).toBeLessThanOrEqual(cap);
    }
  });

  it('documented cost: cream (Q-DESK-755) is untouched; true dun was removed by Q-DESK-756 C', () => {
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBe(0.1);
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBeUndefined();
  });

  it('leaves the white-marking and pinto gene rates alone (Q-DESK-683)', () => {
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.93, 'TO/to': 0.07 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.96, 'O/n': 0.04 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
    expect(profile.markingBias.face).toEqual({ none: 0.22, star: 0.22, strip: 0.16, blaze: 0.22, snip: 0.18 });
  });

  it('stores the research conformation means, gait means and temperament weights', () => {
    const { conformation, gaits } = profile.ratingProfiles;
    expect(Object.fromEntries(Object.entries(conformation).map(([region, { mean }]) => [region, mean]))).toEqual({
      head: 80,
      neck: 81,
      shoulders: 79,
      back: 78,
      hindquarters: 80,
      legs: 81,
      hooves: 80,
      topline: 81,
    });
    expect(Object.fromEntries(Object.entries(gaits).map(([gait, { mean }]) => [gait, mean]))).toEqual({
      walk: 82,
      trot: 64,
      canter: 71,
      gallop: 71,
      gaiting: 93,
    });
    expect(profile.temperamentWeights).toEqual({
      Spirited: 19,
      Nervous: 5,
      Calm: 8,
      Bold: 13,
      Steady: 13,
      Willing: 18,
      Independent: 7,
      Reactive: 6,
      Stubborn: 4,
      Driven: 6,
      Lazy: 0,
      Aggressive: 1,
    });
    expect(Object.values(profile.temperamentWeights).reduce((sum, weight) => sum + weight, 0)).toBe(100);
  });
});
