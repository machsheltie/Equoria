/**
 * Andravida coat colors (Equoria-sf6xb, from Dot's color audit). Game estimates, never
 * observations, never shown to players. The audit found Red Roan documented as a principal
 * appearance (Amalthia) with no way to roll. Roan is now an allowed pair (Rn/rn 0.0625); gray
 * (20 percent) is solved first and hides roan, so roan shows on 0.0625 * 0.80 = 5 percent of the
 * whole breed. Old contract: no roan could roll (Rn_Roan allowed only rn/rn). New contract: Bay,
 * Red and Blue Roan roll at about 5 percent. The base mix and shades are unchanged, so each of
 * them is now a share of the 75 percent that is neither gray nor roan:
 *   Bay family 54.6 * 0.75 = 40.95 (seal brown counted inside)   Standard 16.38, Golden 12.285, Mahogany 12.285
 *   Chestnut 22 * 0.75 = 16.5    Red 6.6 (the "medium" shade), Light 4.95, Dark + Liver 4.95
 *   Black 23.4 * 0.75 = 17.55    Nonfading 8.775, Fading 8.775
 *   Gray 20       Roan 5
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two roan
 * parents can foal an Rn/Rn roan; this test covers starting horses only. No pinto, dun, cream,
 * silver, leopard or other overlay flag rolls. Dark Chestnut never rolls on its own: the engine
 * names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Andravida.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. Of the
// researched bay share, 14.3% (the At/At and At/a horses: 0.10 of the 0.70 with an A copy) now
// rolls as seal brown and the bay coats keep the rest (bayKept 0.857).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.857;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Andravida coat colors (Equoria-sf6xb)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Andravida.txt'));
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
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const roanNames = () => [...counts.keys()].filter(name => name.endsWith('Roan'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls Red Roan (and Bay and Blue Roan on the other bases) as well as the grays and ordinary coats', () => {
    expect(roanNames().sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
    expect(share(['Red Roan'])).toBeGreaterThan(0);
    expect(grayNames().length).toBeGreaterThan(0);
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(
      [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan')),
    ).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 40.95, chestnut 16.5, black 17.55, gray 20, roan 5', () => {
    near([...bayNames, ...sealBrownNames], 40.95, 0.3);
    near(chestnutNames, 16.5, 0.25);
    near(blackNames, 17.55, 0.4);
    near(grayNames(), 20, 0.25);
    near(roanNames(), 5, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 16.38 * bayKept, 0.25);
    near(['Golden Bay'], 12.285 * bayKept, 0.25);
    near(['Mahogany Bay'], 12.285 * bayKept, 0.25);
  });

  it('rolls seal brown at its 14.3 percent share of the bay family', () => {
    near(sealBrownNames, 40.95 * (1 - bayKept), 0.25);
  });

  it('rolls the black and chestnut shades at their share of the whole breed', () => {
    near(['Nonfading Black'], 8.775, 0.3);
    near(['Fading Black'], 8.775, 0.3);
    near(['Red Chestnut'], 6.6, 0.15);
    near(['Light Chestnut'], 4.95, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.95, 0.15);
  });

  it('keeps the seed file to base color, gray, roan and the primitive-mark dun pairs', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
  });
});
