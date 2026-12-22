/**
 * Angevin horse coat colors (Equoria-bbobt). The bead's targets, as shares of the whole
 * generated breed:
 *   Bay 95%    Standard 46.55, Golden 8.55, Blood 11.4, Copper 8.55, Mahogany 15.2, Honey 4.75, Wild 0
 *   Unknown 5% (no named colour)
 * The 5% unknown is spread over the only named base colour, so every starting horse is bay and each
 * shade is its target divided by 0.95 (49 / 9 / 12 / 9 / 16 / 5 of the bay family): a documented
 * game default (the same rule the open Anglo-Norman question Q-DESK-663 asks about, which does not authorize it here). The historical Angevin population has no period frequency table or
 * genotype evidence: these odds are an Equoria reconstruction (game estimates), never observations,
 * and are never shown to players.
 * Representation: E/E with A/a or A/A, no chestnut, black, cream, dun, gray, roan or pinto among
 * starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so
 * a foal of two A/a parents can be a/a (black); this test covers starting horses only. Wild Bay has no shade
 * weight: it comes from the A+ pairs, rarely.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Angevin horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12% of the researched bay share now rolls as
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
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;

describe('Angevin horse coat colors (Equoria-bbobt)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Angevin horse.txt'));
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

  it('rolls only bay coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(name => ![...bayNames, ...sealBrownNames].includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the headline family: all bay (95 plus the unknown 5 spread over it)', () => {
    near([...bayNames, ...sealBrownNames], 100, 0.01);
    near(sealBrownNames, 100 * (1 - bayKept), 0.3);
  });

  it('rolls each bay shade at its share of the whole breed (target / 0.95)', () => {
    near(['Standard Bay'], 49 * bayKept * plainBayKept, 0.5);
    near(['Golden Bay'], 9 * bayKept * plainBayKept, 0.3);
    near(['Blood Bay'], 12 * bayKept * plainBayKept, 0.3);
    near(['Copper Bay'], 9 * bayKept * plainBayKept, 0.3);
    near(['Mahogany Bay'], 16 * bayKept * plainBayKept, 0.4);
    near(['Honey Bay'], 5 * bayKept * plainBayKept, 0.3);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps the seed file to base color: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'A_Agouti') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/A',
      'A+/a',
      'A+/At',
    ]);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });
});
