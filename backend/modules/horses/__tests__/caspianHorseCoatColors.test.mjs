/**
 * Caspian horse founder coats (Equoria-5i1ok, Dot's color audit, owner-requested).
 * Old contract: no Sabino 1 founders. New contract: Sabino 1 (SB1/n) joins at the rare default of
 * 1 in 100 starting horses per Q-DESK-752 (the CHBA purebred registration lists Sabino 1 as a Caspian
 * color; no frequency is published). Other loci roll independently, so the other families keep their
 * weights and shrink in proportion. Expected values below are hard-coded shares of the whole breed (%).
 *
 * Documented costs: Dominant White is also registry-listed but no identified variant or registered
 * example exists, so it is not added (Q-DESK-754); the shade and ordinary-marking weights have no
 * published prevalence and are unchanged. No Seal Brown Roan, Seal Buckskin or Seal Brown Dunskin
 * exists in this breed (no roan or cream), so Seal Dun is the one modifier on the seal brown base.
 * Tolerance 0.15 points on every rolled share; each roll uses its own fixed seeded stream.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';

const file = new URL('../../../data/breeds/Caspian horse.txt', import.meta.url);
const parsed = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Caspian horse.txt');
const { profile } = parsed;
const rolls = 100000;
const tolerance = 0.15;

const targets = {
  sabino: 1.0,
  grey: 17.82,
  'Bay Dun': 1.1046,
  'Red Dun': 0.7306,
  Grulla: 0.4261,
  'Seal Dun': 0.1739,
  'Golden Bay': 10.7155,
  'Standard Bay': 14.2873,
  'Mahogany Bay': 10.7155,
  'Light Chestnut': 7.087,
  'Red Chestnut': 9.4494,
  'Dark Chestnut': 7.087, // Dark and Liver Chestnut counted together
  'Fading Black': 6.8902,
  'Nonfading Black': 6.8902,
  'Standard Seal Brown': 0.8032,
  'Light Seal Brown': 0.8032,
  'Dark Seal Brown': 0.8032,
  'Black Seal Brown': 0.8032,
  'Mahogany Seal Brown': 0.8032,
  'Chocolate Seal Brown': 0.8032,
  Sealskin: 0.8032,
};

describe('Caspian horse founders (Equoria-5i1ok)', () => {
  it('parses the Caspian horse seed', () => {
    expect(parsed.name).toBe('Caspian horse');
  });

  it('admits Sabino 1 at the rare default, per Q-DESK-752, and keeps white out (Q-DESK-754)', () => {
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.99, 'SB1/n': 0.01 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.82, 'G/g': 0.15, 'G/G': 0.03 });
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBe(0.03);
  });

  it('rolls every family and shade within 0.15 points of its hard-coded share', () => {
    const genotypeRng = seededRng(20261211);
    const shadeRng = seededRng(20261361);
    const counts = {};
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      let key = phenotype.colorName;
      if (phenotype.hasSabino) {
        key = 'sabino';
      } else if (phenotype.isGrey) {
        key = 'grey';
      } else if (key === 'Liver Chestnut') {
        key = 'Dark Chestnut';
      }
      counts[key] = (counts[key] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(Object.keys(targets).sort());
    for (const [name, percent] of Object.entries(targets)) {
      expect([name, Math.abs((counts[name] / rolls) * 100 - percent) < tolerance]).toEqual([name, true]);
    }
    for (const name of Object.keys(counts)) {
      expect(name).not.toMatch(/Roan|Buckskin|Dunskin|Palomino|Pinto|Tobiano/);
    }
  });

  it.each([
    ['Bay Dun', { E_Extension: 'E/E', A_Agouti: 'A/A' }],
    ['Red Dun', { E_Extension: 'e/e', A_Agouti: 'A/A' }],
    ['Grulla', { E_Extension: 'E/E', A_Agouti: 'a/a' }],
    ['Seal Dun', { E_Extension: 'E/E', A_Agouti: 'At/a' }],
  ])('forced loci: a true dun on the %s base is named %s every time', (name, base) => {
    const genotypeRng = seededRng(20261401);
    const shadeRng = seededRng(20261402);
    for (let i = 0; i < 2000; i++) {
      const genotype = {
        ...generateGenotype(profile, genotypeRng),
        ...base,
        G_Gray: 'g/g',
        SB1_Sabino1: 'n/n',
        D_Dun: 'D/nd1',
      };
      expect(calculateBreedPhenotype(genotype, profile, shadeRng).colorName).toBe(name);
    }
  });

  it('forced loci: a Sabino 1 carrier on a bay base shows the sabino flag and stays Bay', () => {
    const genotype = {
      ...generateGenotype(profile, seededRng(5)),
      E_Extension: 'E/E',
      A_Agouti: 'A/A',
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      SB1_Sabino1: 'SB1/n',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(6));
    expect(phenotype.hasSabino).toBe(true);
    expect(phenotype.colorName).toMatch(/Bay$/);
  });
});
