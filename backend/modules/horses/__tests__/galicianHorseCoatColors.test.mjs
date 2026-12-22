/**
 * Galician horse coat colors (Equoria-pahw6). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 79%      Standard 38.71, Golden 7.11, Blood 9.48, Copper 7.11, Mahogany 12.64, Honey 3.95, Wild 0
 *   Black 21%    Nonfading 16.17, Fading 4.83
 * The two add to 100, so there is no unknown share and no chestnut. Only the A locus varies
 * (E is E/E only; a/a = 0.21); every other locus has one allowed pair, so no overlay or pattern
 * flag ever appears. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE the Bay 79 (At/a 0.07 and At/At 0.0176, with E/E). The plain bay shades keep
 * bayKept of each bay target, which is 0.7024 / 0.79 (the A-carrying genotypes over the non-a/a
 * genotypes). No roan, dun, cream or other modifier is allowed, so there is no Seal Brown Roan or
 * Seal Dun.
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's
 * weights. Every shade tolerance is at most 0.15 points, so the shade sample is its own seeded
 * stream of one million rolls; the last tests prove every shade tolerance is smaller than the shift
 * a 0.05 change in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Galician horse.txt');
// Own seeded stream for the shade checks (tolerance 0.15 needs this many rolls).
const rolls = 1000000;
const tolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// A-carrying (bay coat) genotypes 0.28 + 0.2816 + 0.1408 over the non-a/a 0.79 (At/a and At/At are seal).
const bayKept = (0.28 + 0.2816 + 0.1408) / 0.79;
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 79 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 38.4005 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 7.0532 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 9.4042 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 7.0532 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 12.5389 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 3.9184 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Nonfading Black'], percent: 16.17, family: 'Black', key: 'standard', familyPercent: 21 },
  { names: ['Fading Black'], percent: 4.83, family: 'Black', key: 'faded', familyPercent: 21 },
];

describe('Galician horse coat colors (Equoria-pahw6)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Galician horse.txt'));
    const rng = seededRng(20261214);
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
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown and black coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay 79 (seal brown inside it) and black 21 at the targets', () => {
    near([...bayNames, ...sealBrownNames], 79);
    near(sealBrownNames, 79 * (1 - bayKept));
    near(blackNames, 21);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls nonfading black 16.17 and fading black 4.83', () => {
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

  it('keeps the seed file to base color: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
  });
});
