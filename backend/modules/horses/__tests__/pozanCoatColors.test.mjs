/**
 * Pozan coat colors (Equoria-bmg4i). The bead's targets, as shares of the whole
 * generated breed (game estimates for a historical reconstruction, never observations,
 * never shown to players):
 *   Bay 55%       Standard 26.95, Golden 4.95, Blood 6.6, Copper 4.95, Mahogany 8.8, Honey 2.75, Wild 0
 *   Chestnut 25%  Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75 + Liver 1.5
 *   Black 15%     Nonfading 11.55, Fading 3.45
 *   Gray 5%
 * Representation, solved in order: gray G/g 0.05 (gray hides the base coat), then e/e = 25/95 gives
 * the chestnut share of the other 95, and a/a (0.2144 with the seal brown split) gives black. No roan,
 * dun, cream or pinto. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by
 * genotype, so the two are tested together (5.25).
 * The seal brown ruling (Q-DESK-672) moves the At/At and At/a share of the bay family to seal brown
 * (bay kept 0.8786). The bead's bay target includes it.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG (its own stream for the phenotype rolls), so every run checks the same sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Pozan.txt');
// Equoria-j6cg4: 1,400,000 rolls, not 100,000. The tolerances are unchanged and now all hold four sampling deviations.
const rolls = 1400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8786;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Pozan coat colors (Equoria-bmg4i)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Pozan.txt'));
    const rng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, phenotypeRng);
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
  }, 300000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only bay, seal brown, chestnut, black and gray coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 55 (seal brown inside), chestnut 25, black 15, gray 5', () => {
    near([...bayNames, ...sealBrownNames], 55, 0.25);
    near(chestnutNames, 25, 0.2);
    near(blackNames, 15, 0.2);
    near(grayNames(), 5, 0.15);
    expect(grayNames().length).toBeGreaterThan(0);
  });

  it('rolls seal brown at the share the ruled At split gives the bay family, in all six shades', () => {
    near(sealBrownNames, 55 * (1 - bayKept), 0.2);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 26.95 * bayKept * plainBayKept, 0.2);
    near(['Golden Bay'], 4.95 * bayKept * plainBayKept, 0.12);
    near(['Blood Bay'], 6.6 * bayKept * plainBayKept, 0.12);
    near(['Copper Bay'], 4.95 * bayKept * plainBayKept, 0.12);
    near(['Mahogany Bay'], 8.8 * bayKept * plainBayKept, 0.15);
    near(['Honey Bay'], 2.75 * bayKept * plainBayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.25)', () => {
    near(['Standard Chestnut'], 7.25, 0.12);
    near(['Red Chestnut'], 8, 0.12);
    near(['Light Chestnut'], 2.75, 0.1);
    near(['Golden Chestnut'], 1.75, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.25, 0.12);
  });

  it('rolls the black shades at their share of the whole breed', () => {
    near(['Nonfading Black'], 11.55, 0.11);
    near(['Fading Black'], 3.45, 0.11);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // Moving one shade weight by 0.05 (the others unchanged, then renormalized) shifts that shade's
    // share of the breed by family share x |(w +/- 0.05) / (T +/- 0.05) - w / T|.
    const shift = (familyPercent, family, key) => {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      const w = weights[key];
      const up = Math.abs((w + 0.05) / (total + 0.05) - w / total);
      const down = Math.abs(Math.max(0, w - 0.05) / (total - Math.min(w, 0.05)) - w / total);
      return familyPercent * Math.min(up, down);
    };
    expect(0.2).toBeLessThan(shift(55 * bayKept, 'Bay', 'standard'));
    expect(0.12).toBeLessThan(shift(55 * bayKept, 'Bay', 'dark'));
    expect(0.12).toBeLessThan(shift(25, 'Chestnut', 'standard'));
    expect(0.11).toBeLessThan(shift(15, 'Black', 'standard'));
    expect(0.11).toBeLessThan(shift(15, 'Black', 'faded'));
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
