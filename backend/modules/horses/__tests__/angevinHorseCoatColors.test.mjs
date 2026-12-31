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
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1309 B; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: every new horse was bay or seal brown, and only a foal could be black. New contract: a/a is .5 percent of new
 * horses, taken from every other pair in proportion, so black is sold as a rare color.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Angevin horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Angevin horse coat colors (Equoria-bbobt)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const wrongNames = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Angevin horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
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

  it('rolls only bay, seal brown and black coats, and no pattern or overlay flags', () => {
    const known = [...bayNames, ...sealBrownNames, ...blackNames];
    expect([...counts.keys()].filter(name => !known.includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('gives every horse a name that fits its own genes', () => {
    expect([...wrongNames]).toEqual([]);
  });

  it('rolls the headline families: bay with seal brown 99.5, and rare black', () => {
    near([...bayNames, ...sealBrownNames], 99.5, 0.09);
    near(sealBrownNames, 11.94, 0.3);
    near(blackNames, 0.5, 0.09);
    near(['Nonfading Black'], 0.25, 0.065);
    near(['Fading Black'], 0.25, 0.065);
  });

  // Plain bay is .8684 of new horses; each shade is its weight (49, 9, 12, 9, 16 or 5 of 100) of that.
  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 42.5516, 0.5);
    near(['Golden Bay'], 7.8156, 0.3);
    near(['Blood Bay'], 10.4208, 0.3);
    near(['Copper Bay'], 7.8156, 0.3);
    near(['Mahogany Bay'], 13.8944, 0.4);
    near(['Honey Bay'], 4.342, 0.3);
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
      'a/a',
    ]);
    expect(profile.alleleWeights.A_Agouti['a/a']).toBe(0.005);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
