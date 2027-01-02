/**
 * Vlaamperd founder colors and white markings (Equoria-eypd9, Dot's color audit, Q-DESK-682 B, Q-DESK-783 A). Targets are game
 * estimates, never shown to players.
 *
 * Old contract (master def85f30c): E_Extension e/e 0.02, E/e 0.20, E/E 0.78; A_Agouti a/a 0.85, A/a 0.104, A/A 0.0128, A/At 0.0064,
 * At/At 0.0008, At/a 0.026. Whole-breed visible shares: Chestnut 2, Black 0.98 x 0.85 = 83.3, Bay family 14.7. Face none 0.55,
 * star 0.22, strip 0.12, blaze 0.04, snip 0.07 (face white 45%); per-leg chance 0.20; leg types coronet 0.40, pastern 0.30,
 * sock 0.18, stocking 0.12.
 * Research direction (never copied as a target): the 2023 South African breeders' standard asks for jet-black unmarked
 * stallions and allows mares only a small forehead mark and hind-foot white, and names no Chestnut. So visible Chestnut is too
 * common and ordinary white too wide in the game; the hidden carriers stay (no sex-specific rule is modeled) and e/e stays an
 * allowed genotype, so carrier pairings can still produce Chestnut.
 * New contract: Chestnut 2 -> 0 (e/e 0 given to E/E 0.80, E/e stays 0.20; within the 5-point cap of Q-DESK-682 B). White, one
 * step each (Q-DESK-783 A): face white 45 -> 40 (star 0.20, strip 0.10, blaze 0.03 to none 0.60; snip stays 0.07); legs by the
 * type mix only, the per-leg chance stays 0.20: stocking 0.12 -> 0.07 given to coronet 0.40 -> 0.45.
 * New whole-breed founder shares (hard-coded from the weights): Black 85 (Nonfading 42.5, Fading 42.5); Bay 12.32 (Golden 3.696,
 * Standard 4.928, Mahogany 3.696); Seal Brown 2.68 (At/At 0.08 + At/a 2.6; six shades 0.446667 each); Chestnut 0.
 *
 * Coverage table (every family with a shadeBias entry in the seed, by script; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                                  tolerance
 *   Black               85%            whole-breed shade, 2 shades (1.8M)               0.15 (shades), 0.3 (family)
 *   Bay                 12.32%         whole-breed shade, 3 shades (1.8M)               0.15
 *   Seal Brown          2.68%          forced-loci within-family, 7 names (1M)          0.15 of the family's own share
 *   Chestnut            0%             no shadeBias entry; checked absent
 * Seal Brown gets a forced-loci stream (E/e and E/E at 0.2:0.8, At/a and At/At at 0.026:0.0008) checked within the family; every
 * seal brown modifier the namer can name is checked by its own name, and none rolls (no Dun, Cream, Pearl, Champagne, Silver or
 * Roan gene). White: the real face and leg generators on 500,000 horses (2,000,000 legs).
 * Seeds: whole-breed 20264601, markings 20264602, forced seal brown 20264603 (arbitrary, fixed before any run).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: e/e 0, so no new horse is
 * Chestnut, only the foal of two carriers. New contract: no color comes in foals only, so e/e takes 0.005 from E/e. Shares
 * of the breed: Black 84.575, Bay 12.2584, Seal Brown 2.6666, Chestnut 0.5. The shares in the older text above are
 * from before this ruling.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Vlaamperd.txt');
const wholeRolls = 1800000;
const sealRolls = 1000000;
const markingRolls = 500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const wholeSeed = 20264601;
const markingSeed = 20264602;
const sealSeed = 20264603;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Nonfading Black'], percent: 42.2875 },
  { names: ['Fading Black'], percent: 42.2875 },
  { names: ['Golden Bay'], percent: 1.0934 },
  { names: ['Standard Bay'], percent: 5.953 },
  { names: ['Mahogany Bay'], percent: 1.9438 },
  { names: ['Blood Bay'], percent: 1.4579 },
  { names: ['Copper Bay'], percent: 1.0934 },
  { names: ['Honey Bay'], percent: 0.6075 },
  { names: ['Wild Bay'], percent: 0.1095 },
  ...sealNames.map(name => ({ names: [name], percent: 0.4444 })),
  { names: ['Standard Chestnut'], percent: 0.145 },
  { names: ['Red Chestnut'], percent: 0.16 },
  { names: ['Light Chestnut'], percent: 0.055 },
  { names: ['Golden Chestnut'], percent: 0.035 },
  { names: ['Dark Chestnut'], percent: 0.0525 },
  { names: ['Liver Chestnut'], percent: 0.0525 },
];
const familyShareTargets = [
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 84.575 },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 12.2584,
  },
  { label: 'Seal Brown', names: sealNames, percent: 2.6666 },
  {
    label: 'Chestnut',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 0.5,
  },
];
const genotypeShareTargets = [
  { label: 'Chestnut carrier E/e', percent: 19.5 },
  { label: 'No Chestnut gene E/E', percent: 80 },
];
const faceTargets = [
  { key: 'none', percent: 60 },
  { key: 'star', percent: 20 },
  { key: 'strip', percent: 10 },
  { key: 'blaze', percent: 3 },
  { key: 'snip', percent: 7 },
];
// Per leg: 0.80 unmarked, plus 0.20 x the leg-specific weights (coronet .45, pastern .30, sock .18, stocking .07).
const legTargets = [
  { key: 'none', percent: 80 },
  { key: 'coronet', percent: 9 },
  { key: 'pastern', percent: 6 },
  { key: 'sock', percent: 3.6 },
  { key: 'stocking', percent: 1.4 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no gene
// for any of them (its Dun alleles are nd1 and nd2 only), so none rolls. The namer test keeps this list complete.
const absentSealModifierNames = [
  'Seal Dun',
  'Seal Brown Roan',
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set(shadeTargets.flatMap(target => target.names));
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Vlaamperd coat colors (Equoria-eypd9)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Vlaamperd.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      if (genotype.D_Dun.includes('D')) {
        genotypeCounts.dun++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: only the horses that are Seal Brown (At/a or At/At with an E-positive pair), at the seed's own relative
    // weights; checked within the family because Seal Brown is under 5% of founders.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/e': 0.2, 'E/E': 0.8 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.026, 'At/At': 0.0008 };
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const genotype = generateGenotype(forced, sealRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, sealRng);
      sealCounts.set(phenotype.colorName, (sealCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const markRng = seededRng(markingSeed);
    for (let i = 0; i < markingRolls; i++) {
      const face = generateFaceMarking(profile.markingBias, markRng, 0);
      faceCounts.set(face, (faceCounts.get(face) ?? 0) + 1);
      for (const leg of Object.values(generateLegMarkings(profile.markingBias, markRng, 0))) {
        legCounts.set(leg, (legCounts.get(leg) ?? 0) + 1);
      }
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Vlaamperd, and only listed genotypes roll', () => {
    expect(breedName).toBe('Vlaamperd');
    expect(offList).toBe(0);
  });

  it('rolls no Dun, no Roan, no Grey and no pattern (nd1 and nd2 are not Dun)', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Dun') || name.includes('Roan'))).toEqual([]);
    expect(genotypeCounts.dun + genotypeCounts.roan + genotypeCounts.grey).toBe(0);
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
  });

  it('takes visible Chestnut 2 -> 0.5, keeps carriers and e/e allowed, and rolls e/e at its rare share', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.195, 'E/E': 0.8 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    const share = (genotypeCounts['e/e'] / wholeRolls) * 100;
    expect(Math.abs(share - 0.5)).toBeLessThan(shareTolerance(0.5, wholeRolls, familyCap));
    // Old e/e 0.02: a 1.5-point move, inside the 5-point cap.
    expect(0.02 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.015, 12);
  });

  it('keeps the agouti weights, Grey, shade tables and derived mean as the seed states them', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.85,
      'A/a': 0.103,
      'A/A': 0.0127,
      'A/At': 0.0064,
      'At/At': 0.0008,
      'At/a': 0.026,
      'A+/A': 0.0001,
      'A+/a': 0.001,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 556, status: 'derived' });
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family under 5% of founders)', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      const within = 100 / 6;
      expect([name, Math.abs(share - within) < shareTolerance(within, sealRolls, shadeCap)]).toEqual([name, true]);
    }
    expect(deviationsInTolerance(100 / 6, sealRolls, shadeCap)).toBeGreaterThanOrEqual(4);
  });

  it('rolls the Extension genotypes at their seeded shares (E/e 19.5%, E/E 80%)', () => {
    const counts = { 'Chestnut carrier E/e': genotypeCounts['E/e'], 'No Chestnut gene E/E': genotypeCounts['E/E'] };
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs((counts[label] / wholeRolls) * 100 - percent) < familyCap]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Black, Bay, Seal Brown, Chestnut)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the stepped white: face 40% (none 0.60) and legs by the type mix, per-leg chance 0.20 kept', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.2, strip: 0.1, blaze: 0.03, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.45,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.07,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    for (const { key, percent } of faceTargets) {
      const share = ((faceCounts.get(key) ?? 0) / markingRolls) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls, familyCap)]).toEqual([key, true]);
    }
    for (const { key, percent } of legTargets) {
      const share = ((legCounts.get(key) ?? 0) / (markingRolls * 4)) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls * 4, familyCap)]).toEqual([
        key,
        true,
      ]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...faceTargets.map(({ key, percent }) => [
        `face ${key}`,
        deviationsInTolerance(percent, markingRolls, familyCap),
      ]),
      ...legTargets.map(({ key, percent }) => [
        `leg ${key}`,
        deviationsInTolerance(percent, markingRolls * 4, familyCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
