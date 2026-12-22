/**
 * Charentais coat colors (Equoria-0e27w). The bead's targets, as shares of the whole
 * generated breed:
 *   Bay 70%    Standard 34.3, Golden 6.3, Blood 8.4, Copper 6.3, Mahogany 11.2, Honey 3.5, Wild 0
 *   Black 30%  Nonfading 23.1, Fading 6.9
 * The historical Charentais population has no period frequency table or genotype evidence.
 * These odds are an Equoria reconstruction (game estimates), not observations, and are never
 * shown to players.
 * Representation: base color only (E/E, A_Agouti solved to a/a 30%), no chestnut, cream, dun,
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Charentais.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.14% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8686;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Charentais coat colors (Equoria-0e27w)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Charentais.txt'));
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

  it('rolls the headline families at the targets: bay 70, black 30', () => {
    near([...bayNames, ...sealBrownNames], 70, 0.5);
    near(sealBrownNames, 70 * (1 - bayKept), 0.5);
    near(blackNames, 30, 0.5);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 34.3 * bayKept, 0.5);
    near(['Golden Bay'], 6.3 * bayKept, 0.3);
    near(['Blood Bay'], 8.4 * bayKept, 0.3);
    near(['Copper Bay'], 6.3 * bayKept, 0.3);
    near(['Mahogany Bay'], 11.2 * bayKept, 0.4);
    near(['Honey Bay'], 3.5 * bayKept, 0.3);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 23.1, fading 6.9', () => {
    near(['Nonfading Black'], 23.1, 0.4);
    near(['Fading Black'], 6.9, 0.3);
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
