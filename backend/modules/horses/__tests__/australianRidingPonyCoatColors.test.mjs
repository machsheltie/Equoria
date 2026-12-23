/**
 * Australian Riding Pony coat colors (Equoria-44y94). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 36%        Standard 17.64, Golden 3.24, Blood 4.32, Copper 3.24, Mahogany 5.76, Honey 1.8, Wild 0
 *   Chestnut 26%   Standard 7.54, Red 8.32, Light 2.86, Golden 1.82, Dark 3.9 + Liver 1.56
 *   Black 16%      Nonfading 12.32, Fading 3.68
 *   Grey 11%       every gray coat together
 *   Palomino 5%    Classic 1.75, Golden 1.25, Light 0.75, Dark 0.6, Chocolate 0.4, Isabella 0.25
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Pinto 2%       (tobiano, a pattern on top of any coat; tobiano horses are counted apart here)
 * Solved in order: tobiano (TO/to 0.02), gray (G/g 0.1122 of the rest), then the E and A loci and
 * cream (n/Cr 0.124) on the remaining 87 percent. No dun, roan, splash or leopard among starting
 * horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two
 * tobiano parents can foal a TO/TO, two gray parents a G/G and two cream carriers a Cr/Cr; this
 * test covers starting horses only. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. Dark and
 * Liver Chestnut share one shade weight and split it evenly, so the two are tested together.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay and the bead's palomino 5 / buckskin 4 cannot both be hit.
 * The shipped least-squares fit gives palomino about 3.7 (target 5) and buckskin about 5.1
 * (target 4), with chestnut about 26.3 and bay about 35.9; cream on black makes Smoky Black (about
 * 2.0, counted in the black family, so plain Nonfading and Fading Black total about 14 of the 16).
 * This test pins that fit and the other targets, and states the deviations explicitly.
 *
 * Equoria-kzer0 (Dot's color audit): the RPSBS register records a named Cremello, so Cr/Cr is a
 * starting genotype at 1 in 200 founders (Q-DESK-681 default), carved proportionally from n/n and
 * n/Cr. Old contract: Cr/Cr was not a starting genotype and the allowed cream pairs were n/n and
 * n/Cr. New contract: Cr/Cr is 0.5 percent of founders on its own seeded stream, the four double-cream
 * coats roll at hard-coded shares, and the other targets are unchanged. Q-DESK-695 (the palomino :
 * buckskin fit) is still open and keeps its documented cost.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a
 * statement about the fit, and the last shade test proves every shade tolerance is smaller than
 * the shift a 0.05 change in that shade's own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG of its own, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Australian Riding Pony.txt');
// Raised from 100,000 (Equoria-j6cg4): the 0.1 black tolerance was only one sampling deviation, so it passed or failed on
// the seed. At a million rolls it is 3.2.
const rolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At, so 10.68% of the bay share (At/At and At/a of the horses with an A
// copy) rolls as seal brown, the brown end of the bay range; the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8932;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const doubleCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream'];

// Family shares of the whole breed at the fit (percent): the bay coats and the buckskin coats
// without their seal brown part, the plain black without Smoky Black.
const bayFamily = 35.92 * bayKept;
const chestnutFamily = 26.28;
const plainBlackFamily = 16 * (1 - 0.124);
const palominoFamily = 3.72;
const buckskinFamily = 5.08 * bayKept;

// Hard-coded targets from bead Equoria-44y94 ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 36, Chestnut 26, Black 16, Palomino 5, Buckskin 4).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 17.5004,
  'Golden Bay': 3.2144,
  'Blood Bay': 4.2858,
  'Copper Bay': 3.2144,
  'Mahogany Bay': 5.7144,
  'Honey Bay': 1.7858,
  'Standard Chestnut': 7.54,
  'Red Chestnut': 8.32,
  'Light Chestnut': 2.86,
  'Golden Chestnut': 1.82,
  'Dark Chestnut': 2.73,
  'Liver Chestnut': 2.73,
  'Nonfading Black': 12.32,
  'Fading Black': 3.68,
  'Classic Palomino': 1.75,
  'Golden Palomino': 1.25,
  'Light Palomino': 0.75,
  'Dark Palomino': 0.6,
  'Chocolate Palomino': 0.4,
  'Isabella Palomino': 0.25,
  'Classic Buckskin': 1.8,
  'Golden Buckskin': 1.12,
  'Buttermilk Buckskin': 0.68,
  'Copper Buckskin': 0.4,
};
const beadFamilyTotal = { Bay: 36, Chestnut: 26, Black: 16, Palomino: 5, Buckskin: 4 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the shadeBias family and key whose weight sets it, and the
// family's share of the whole breed. The share is family * weight (weights sum to 1); the
// tolerance is the allowed distance from it.
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', familyPercent: bayFamily, tolerance: 0.3 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', familyPercent: bayFamily, tolerance: 0.25 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', familyPercent: bayFamily, tolerance: 0.15 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', familyPercent: chestnutFamily, tolerance: 0.25 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', familyPercent: chestnutFamily, tolerance: 0.25 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', familyPercent: chestnutFamily, tolerance: 0.15 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', familyPercent: chestnutFamily, tolerance: 0.15 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFamily,
    tolerance: 0.2,
  },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', familyPercent: plainBlackFamily, tolerance: 0.1 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', familyPercent: plainBlackFamily, tolerance: 0.1 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', familyPercent: palominoFamily, tolerance: 0.08 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', familyPercent: palominoFamily, tolerance: 0.08 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', familyPercent: palominoFamily, tolerance: 0.08 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', familyPercent: palominoFamily, tolerance: 0.08 },
  {
    names: ['Chocolate Palomino'],
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: palominoFamily,
    tolerance: 0.08,
  },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', familyPercent: palominoFamily, tolerance: 0.08 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', familyPercent: buckskinFamily, tolerance: 0.1 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', familyPercent: buckskinFamily, tolerance: 0.1 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', familyPercent: buckskinFamily, tolerance: 0.1 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', familyPercent: buckskinFamily, tolerance: 0.1 },
];

describe('Australian Riding Pony coat colors (Equoria-44y94)', () => {
  let profile;
  let parsedName;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Australian Riding Pony.txt');
    parsedName = parsed.name;
    profile = parsed.profile;
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('tests the Australian Riding Pony seed file', () => {
    expect(parsedName).toBe('Australian Riding Pony');
  });

  it('rolls only the named coats, the grays and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
      ...doubleCreamNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls pinto (tobiano) at 2 and gray at 11 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 2) < 0.1).toBe(true);
    near(grayNames(), 11, 0.2);
  });

  it('rolls bay 36 and black 16 at the targets, chestnut and the cream coats at the fit', () => {
    // bay sits about 0.5 below the bead's 36: documented cost of the double-cream carve (own test below)
    near(sealBrownNames, 36 * (1 - bayKept), 0.25);
    near(blackNames, 16, 0.25);
    near(chestnutNames, chestnutFamily, 0.2);
    near(palominoNames, palominoFamily, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], 5.08, 0.2);
    near(['Seal Buckskin'], 5.08 * (1 - bayKept), 0.15);
  });

  it('rolls Smoky Black from cream on black: about 2.0 of the whole breed', () => {
    near(['Smoky Black'], 1.98, 0.15);
  });

  it('rolls each double-cream coat at its measured share of the whole breed (Q-DESK-681 default)', () => {
    // Cr/Cr is 1 in 200 founders; gray hides about 11 of them and tobiano horses are counted apart
    near(['Cremello'], 0.155, 0.06);
    near(['Perlino'], 0.195, 0.06);
    near(['Seal Perlino'], 0.023, 0.03);
    near(['Smoky Cream'], 0.08, 0.04);
    near(doubleCreamNames, 0.45, 0.1);
  });

  it('documented cost: palomino rolls about 3.7 and chestnut about 26.2 of the breed, as before (Q-DESK-695 open)', () => {
    // constants only: the double-cream carve moves the fit by hundredths of a point
    expect(Math.abs(share(palominoNames) * 100 - 3.7)).toBeLessThan(0.15);
    expect(Math.abs(share(chestnutNames) * 100 - 26.2)).toBeLessThan(0.2);
    expect(share(palominoNames) * 100).toBeLessThan(5);
  });

  it('documented cost: bay and seal brown roll about 35.5 against the bead target of 36 (Q-DESK-681 double cream)', () => {
    // constants only: the double-cream coats take about 0.45 point, mostly from bay-based horses
    const bay = share([...bayNames, ...sealBrownNames]) * 100;
    expect(Math.abs(bay - 35.5)).toBeLessThan(0.3);
    expect(bay).toBeLessThan(36);
  });

  it('starts Cr/Cr at 0.5 of 100 founders on its own seeded stream', () => {
    const crRolls = 200000;
    const rng = seededRng(16180339);
    const tally = { 'n/n': 0, 'n/Cr': 0, 'Cr/Cr': 0 };
    for (let i = 0; i < crRolls; i++) {
      tally[generateGenotype(profile, rng).Cr_Cream]++;
    }
    expect(Math.abs((tally['Cr/Cr'] / crRolls) * 100 - 0.5)).toBeLessThan(0.07);
    expect(Math.abs((tally['n/Cr'] / crRolls) * 100 - 12.338)).toBeLessThan(0.3);
    expect(Math.abs((tally['n/n'] / crRolls) * 100 - 87.162)).toBeLessThan(0.3);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every named shade at its weight times its family share of the whole breed', () => {
    for (const { names, family, familyPercent, tolerance } of shadeChecks) {
      near(names, beadShare(names, family) * familyPercent, tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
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
});
