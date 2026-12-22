/**
 * Old English Black coat colors (Equoria-0cvv9). The bead's targets, as shares of the whole
 * generated breed:
 *   Black 80%  Nonfading 61.6, Fading 18.4
 *   Bay 20%    Standard 9.8, Golden 1.8, Blood 2.4, Copper 1.8, Mahogany 3.2, Honey 1, Wild 0
 * The Old English Black is a historical population (the old black draft stock behind the Shire)
 * with no period frequency table or genotype evidence. These odds are an Equoria
 * reconstruction (game estimates), not observations, and are never shown to players.
 * Representation: base color only. Starting horses are E/E with A_Agouti solved to a/a 80%
 * (A/a and A/A split the bay share); no chestnut, cream, dun, gray, roan or pinto is rolled.
 * Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Old English Black.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At; At/a (0.02) and At/At (0.004) horses are seal brown, the brown end of
// the bay 20, so the bay coats keep 0.88 of each bay target (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.88;

describe('Old English Black coat colors (Equoria-0cvv9)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Old English Black.txt'));
    const rng = seededRng(20261214);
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

  it('rolls the headline families at the targets: black 80, bay 20', () => {
    near(blackNames, 80, 0.5);
    near([...bayNames, ...sealBrownNames], 20, 0.4);
    near(sealBrownNames, 20 * (1 - bayKept), 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 9.8 * bayKept, 0.35);
    near(['Golden Bay'], 1.8 * bayKept, 0.2);
    near(['Blood Bay'], 2.4 * bayKept, 0.2);
    near(['Copper Bay'], 1.8 * bayKept, 0.2);
    near(['Mahogany Bay'], 3.2 * bayKept, 0.25);
    near(['Honey Bay'], 1 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 61.6, fading 18.4', () => {
    near(['Nonfading Black'], 61.6, 0.6);
    near(['Fading Black'], 18.4, 0.5);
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
