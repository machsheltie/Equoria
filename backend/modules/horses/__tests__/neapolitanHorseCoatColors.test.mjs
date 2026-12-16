/**
 * Neapolitan horse coat colors (Equoria-azbku, corrected by Equoria-yygpm, Q-DESK-682 B). Old contract: Bay 40, Black 30,
 * Chestnut 20, Gray 10 (e/e 0.2222, a/a 0.4286). New contract: Bay 45, Black 30, Chestnut 15, Gray 10 (e/e 0.1667, a/a 0.4):
 * one 5-point step from Chestnut to Bay, in the direction the Equinbio field sample (18 animals, all Bay) and ConSDABI
 * (deep/burnt Chestnut) show, never a quoted number. Shares of the whole generated breed (game estimates, never shown to players):
 *   Bay 45%       Standard 22.05, Golden 4.05, Blood 5.4, Copper 4.05, Mahogany 7.2, Honey 2.25, Wild 0 (before seal brown)
 *   Black 30%     Nonfading 23.1, Fading 6.9
 *   Chestnut 15%  Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.1 + Liver 1.05
 *   Gray 10%
 * Representation, solved in order: gray G/g 0.10 (gray hides the base coat), then e/e = 15/90 gives
 * the chestnut share of the other 90, then a/a = 30/75 of the non-chestnut remainder gives black.
 * No roan, dun, cream or pinto. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together (3.15).
 * The seal brown ruling (Q-DESK-672) puts At in the A allele split (At/At and At/a name seal
 * brown). Seal brown is counted inside bay, as the bead's bay target includes it; the plain bay
 * shades are therefore the bead's shares times the share of the bay family that stays plain bay
 * (bayKept, 0.836 of the bay family from the seed weights, checked below).
 *
 * Phenotype rolls use a seeded stream of their own, never the genotype stream, so every run checks
 * the same sample. Drives the real generator and color engine with the breed's real seed file profile.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Neapolitan horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
// Seal brown share of the bay family (At/At + At/a over every bay-capable genotype) and what stays plain bay.
const bayKept = 0.836;
const bayTarget = 45;
const blackTarget = 30;
const chestnutTarget = 15;

// [label, coat names, percent of the whole breed, family, shade key, tolerance in points]
const shadeRows = [
  ['Standard Bay', ['Standard Bay'], 22.05 * bayKept, 'Bay', 'standard', 0.25],
  ['Golden Bay', ['Golden Bay'], 4.05 * bayKept, 'Bay', 'light', 0.12],
  ['Blood Bay', ['Blood Bay'], 5.4 * bayKept, 'Bay', 'blood', 0.12],
  ['Copper Bay', ['Copper Bay'], 4.05 * bayKept, 'Bay', 'copper', 0.12],
  ['Mahogany Bay', ['Mahogany Bay'], 7.2 * bayKept, 'Bay', 'dark', 0.15],
  ['Honey Bay', ['Honey Bay'], 2.25 * bayKept, 'Bay', 'honey', 0.1],
  ['Nonfading Black', ['Nonfading Black'], 23.1, 'Black', 'standard', 0.25],
  ['Fading Black', ['Fading Black'], 6.9, 'Black', 'faded', 0.2],
  ['Standard Chestnut', ['Standard Chestnut'], 4.35, 'Chestnut', 'standard', 0.15],
  ['Red Chestnut', ['Red Chestnut'], 4.8, 'Chestnut', 'medium', 0.15],
  ['Light Chestnut', ['Light Chestnut'], 1.65, 'Chestnut', 'light', 0.1],
  ['Golden Chestnut', ['Golden Chestnut'], 1.05, 'Chestnut', 'golden', 0.08],
  ['Dark and Liver Chestnut', ['Dark Chestnut', 'Liver Chestnut'], 3.15, 'Chestnut', 'dark', 0.12],
];

describe('Neapolitan horse coat colors (Equoria-azbku)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Neapolitan horse.txt'));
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only bay, seal brown, black, chestnut and gray coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 45 (seal brown inside), black 30, chestnut 15, gray 10', () => {
    near([...bayNames, ...sealBrownNames], bayTarget, 0.3);
    near(blackNames, blackTarget, 0.3);
    near(chestnutNames, chestnutTarget, 0.25);
    near(grayNames(), 10, 0.2);
    expect(grayNames().length).toBeGreaterThan(0);
  });

  it('computes bayKept from the seed weights and rolls seal brown at its share of the bay family, in all seven shades', () => {
    const weights = profile.alleleWeights.A_Agouti;
    const sum = pairs => pairs.reduce((total, [, weight]) => total + weight, 0);
    const entries = Object.entries(weights);
    const bayCapable = sum(entries.filter(([pair]) => pair !== 'a/a'));
    // A hides At, so only the pairs without A (At/At, At/a) name seal brown.
    const plainBay = sum(entries.filter(([pair]) => pair.split('/').includes('A')));
    expect(Math.abs(plainBay / bayCapable - bayKept) < 0.0002).toBe(true);
    near(sealBrownNames, bayTarget * (1 - bayKept), 0.2);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it.each(shadeRows)('rolls %s at its share of the whole breed', (label, names, percent, _family, _key, tolerance) => {
    near(names, percent, tolerance);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed x weight / total, before and after +/-0.05 on that weight alone
    for (const [label, , percent, family, key, tolerance] of shadeRows) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      const familyPercent = family === 'Bay' ? bayTarget * bayKept : family === 'Black' ? blackTarget : chestnutTarget;
      const own = weights[key];
      const at = delta => (familyPercent * (own + delta)) / (total + delta);
      const shift = Math.min(Math.abs(at(0.05) - at(0)), Math.abs(at(-0.05) - at(0)));
      expect([label, tolerance < shift]).toEqual([label, true]);
      expect(percent).toBeGreaterThan(0);
    }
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
