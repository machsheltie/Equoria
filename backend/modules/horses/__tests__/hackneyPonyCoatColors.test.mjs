/**
 * Hackney Pony coat colors (Equoria-kur12). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 65%        Standard 31.85, Golden 5.85, Blood 7.8, Copper 5.85, Mahogany 10.4, Honey 3.25
 *   Chestnut 11%   Standard 3.19, Red 3.52, Light 1.21, Golden 0.77, Dark 1.65 + Liver 0.66
 *   Black 24%      Nonfading 18.48, Fading 5.52
 * The three add to 100, so there is no unknown share. Only the E and A loci vary (e/e 0.11,
 * a/a = 24 / 89 = 0.2697 of the E/- horses); every other locus has one allowed pair, so no overlay or
 * pattern flag ever appears. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE the Bay 65 (At/a and At/At with E/-). The plain bay shades keep bayKept of each
 * bay target, which is 0.6399 / 0.7303 (the A-carrying genotypes over the non-a/a genotypes). No
 * roan, dun, cream or other modifier is allowed, so there is no Seal Brown Roan or Seal Dun.
 *
 * Wild Bay (owner ruling 2026-12-22, Equoria-j6cg4; authorises this change to an existing test):
 * every bay breed can be wild bay, rarely. Old contract: Wild Bay never rolls. New contract: it is
 * the A+ allele, taken out of A/A and A/a and counted INSIDE the Bay 65 (A+/A 0.0024, A+/a 0.0028).
 * Seal brown, chestnut and black keep their shares.
 *
 * Sealskin (owner ruling 2026-12-22, chat-2026-12-22-sealskin-needs-cream): only a breed with cream has
 * it. Old contract: seven seal brown shades. New contract: six here, and the seal brown total is unchanged.
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's
 * weights. Every shade tolerance is at most 0.15 points, so the shade sample is its own seeded
 * stream of one million rolls (about 35 seconds measured, so the timeout is 120 s); the last test
 * proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own weight
 * would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sabino (owner ruling 2026-12-22, chat-2026-12-22-hackney-pony-sabino-rabicano, Equoria-25hex; authorises this
 * change to an existing test): the breed has rabicano and sabino, never true roan. Old contract: no pattern flag, and one
 * allowed pair at every locus but E and A. New contract: about 1 pony in 200 carries one copy of Sabino 1 (a provisional
 * game estimate), and SB1 is the one other locus with two pairs. No color share moves; roan stays out.
 * Sabino 0.5 percent of the 1,000,000 rolls, tolerance 0.0296 points (4.2 sampling deviations); worst of five
 * other seeds 0.0164 points.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hackney Pony.txt');
// Own seeded stream for the shade checks (tolerance 0.15 needs this many rolls).
const rolls = 1000000;
const tolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Plain bay genotypes 0.2772 + 0.241 + 0.1217 over the non-a/a 0.7303 (At/a and At/At are seal, A+ is wild bay).
const bayKept = (0.2772 + 0.241 + 0.1217) / 0.7303;
const wildBayPercent = (65 * (0.0024 + 0.0028)) / 0.7303;
const sealBrownPercent = (65 * (0.07 + 0.0152)) / 0.7303;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 65 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 31.85 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 5.85 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 7.8 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 5.85 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 10.4 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 3.25 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Standard Chestnut'], percent: 3.19, family: 'Chestnut', key: 'standard', familyPercent: 11 },
  { names: ['Red Chestnut'], percent: 3.52, family: 'Chestnut', key: 'medium', familyPercent: 11 },
  { names: ['Light Chestnut'], percent: 1.21, family: 'Chestnut', key: 'light', familyPercent: 11 },
  { names: ['Golden Chestnut'], percent: 0.77, family: 'Chestnut', key: 'golden', familyPercent: 11 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 2.31, family: 'Chestnut', key: 'dark', familyPercent: 11 },
  { names: ['Nonfading Black'], percent: 18.48, family: 'Black', key: 'standard', familyPercent: 24 },
  { names: ['Fading Black'], percent: 5.52, family: 'Black', key: 'faded', familyPercent: 24 },
];

describe('Hackney Pony coat colors (Equoria-kur12)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let sabinos = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hackney Pony.txt'));
    const rng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasSabino) {
        sabinos++;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown, chestnut and black coats, with sabino the only pattern flag', () => {
    const known = new Set([...bayNames, 'Wild Bay', ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual(['hasSabino']);
  });

  it('is sabino on about 1 pony in 200 (owner 2026-12-22)', () => {
    expect(Math.abs((sabinos / rolls) * 100 - 0.5)).toBeLessThan(0.0296);
  });

  it('rolls bay 65 (seal brown inside it), chestnut 11 and black 24 at the targets', () => {
    near([...bayNames, 'Wild Bay', ...sealBrownNames], 65);
    near(sealBrownNames, sealBrownPercent);
    near(chestnutNames, 11);
    near(blackNames, 24);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay rarely, from the A+ allele and not from a shade weight', () => {
    near(['Wild Bay'], wildBayPercent);
    expect(share(['Wild Bay'])).toBeGreaterThan(0);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('rolls nonfading black 18.48 and fading black 5.52', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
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

  it('keeps the seed file to base color and sabino: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'SB1_Sabino1'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
