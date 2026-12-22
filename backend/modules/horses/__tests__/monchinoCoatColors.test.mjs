/**
 * Monchino coat colors (Equoria-cujwf). The bead's targets, as shares of the whole
 * generated breed:
 *   Bay 65%    Standard 31.85, Golden 5.85, Blood 7.8, Copper 5.85, Mahogany 10.4, Honey 3.25, Wild 0
 *   Black 35%  Nonfading 26.95, Fading 8.05
 * The 2000 breed standard permits black and brown or bay coats but gives no frequency split, so
 * these odds are game estimates, not observations, and are never shown to players.
 * Representation: base color only (E/E, A_Agouti solved to a/a 35%), no chestnut, cream, dun,
 * gray, roan or pinto. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Monchino.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12% of the bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.88;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Monchino coat colors (Equoria-cujwf)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Monchino.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only bay and black coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(name => ![...bayNames, ...sealBrownNames, ...blackNames].includes(name))).toEqual(
      [],
    );
    expect([...flags]).toEqual([]);
  });

  it('rolls the headline families at the targets: bay 65, black 35', () => {
    near([...bayNames, ...sealBrownNames], 65, 0.5);
    near(sealBrownNames, 65 * (1 - bayKept), 0.5);
    near(blackNames, 35, 0.5);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 31.85 * bayKept, 0.5);
    near(['Golden Bay'], 5.85 * bayKept, 0.3);
    near(['Blood Bay'], 7.8 * bayKept, 0.3);
    near(['Copper Bay'], 5.85 * bayKept, 0.3);
    near(['Mahogany Bay'], 10.4 * bayKept, 0.4);
    near(['Honey Bay'], 3.25 * bayKept, 0.3);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 26.95, fading 8.05', () => {
    near(['Nonfading Black'], 26.95, 0.25);
    near(['Fading Black'], 8.05, 0.15);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const bayPercent = 65 * bayKept;
    const checks = [
      ['Bay', 'standard', 0.5, bayPercent],
      ['Bay', 'light', 0.3, bayPercent],
      ['Bay', 'blood', 0.3, bayPercent],
      ['Bay', 'copper', 0.3, bayPercent],
      ['Bay', 'dark', 0.4, bayPercent],
      ['Bay', 'honey', 0.3, bayPercent],
      ['Black', 'standard', 0.25, 35],
      ['Black', 'faded', 0.15, 35],
    ];
    for (const [family, key, tolerance, familyPercent] of checks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([family, key, tolerance < Math.min(...shifts)]).toEqual([family, key, true]);
    }
  });

  it('keeps the seed file to base color: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'A_Agouti') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });
});
