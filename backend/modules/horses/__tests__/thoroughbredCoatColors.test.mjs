/**
 * Thoroughbred (Equoria-6k2jc). Haase et al. 2007, DOI 10.1371/journal.pgen.0030195,
 * places W3 in an Arabian family. Only existing carriers can pass it on here.
 * The unchanged base and shade targets below describe the game distribution.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: three
 * bay and three chestnut shades, no Wild Bay, and seven even plain seal browns with Sealskin. New contract: every bay and
 * chestnut shade, a rare Wild Bay counted inside bay, and six even plain seal browns, because Sealskin needs cream.
 *
 * W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test). Old contract: founders draw w/w only.
 * New contract: W20/w on 1 in 200 founders (w/w 0.995), in both founder paths. W20 only adds white to the markings, so no
 * founder is a white horse and no coat share moves.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { buildGenomeNativeRecord } from '../services/appearanceGenomeRecord.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
import { getApprovedFounderCarrierRate } from '../services/appearanceFounderCarrierRates.mjs';

const file = new URL('../../../data/breeds/Thoroughbred.txt', import.meta.url);
const { name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Thoroughbred.txt');

// Of the non-grey 95%, 72% carry E. Their A locus splits into 70.72% Bay,
// 11.28% Seal Brown and 18% Black. Dark and Liver Chestnut share one roll.
const bay = 95 * 0.72 * 0.7072;
const sealShade = (95 * 0.72 * 0.1128) / 6;
const shadeTolerance = 0.25;
// Wild Bay (the A+ pairs) is counted inside bay and has no shade weight, so the six weighted shades share the rest.
const wildBay = 95 * 0.72 * 0.006;
const shadedBay = bay - wildBay;
const coatTargets = {
  Grey: 5,
  'Standard Bay': shadedBay * 0.49,
  'Golden Bay': shadedBay * 0.09,
  'Blood Bay': shadedBay * 0.12,
  'Copper Bay': shadedBay * 0.09,
  'Mahogany Bay': shadedBay * 0.16,
  'Honey Bay': shadedBay * 0.05,
  'Wild Bay': wildBay,
  'Standard Chestnut': 26.6 * 0.29,
  'Red Chestnut': 26.6 * 0.32,
  'Light Chestnut': 26.6 * 0.11,
  'Golden Chestnut': 26.6 * 0.07,
  'Dark Chestnut': 26.6 * 0.21,
  'Nonfading Black': 12.312 / 2,
  'Fading Black': 12.312 / 2,
  'Standard Seal Brown': sealShade,
  'Dark Seal Brown': sealShade,
  'Light Seal Brown': sealShade,
  'Black Seal Brown': sealShade,
  'Mahogany Seal Brown': sealShade,
  'Chocolate Seal Brown': sealShade,
};

describe('Thoroughbred founder and inherited white (Equoria-6k2jc)', () => {
  it('keeps W3 out of the founder weights, allowed for foals only, and gives W20 to 1 founder in 200', () => {
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.005 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W3/w', 'W20/w']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
  });

  it('checks the shade weights even where rounding can hide a change of 0.05', () => {
    expect(profile.shadeBias).toMatchObject({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      Black: { standard: 0.5, faded: 0.5 },
    });
    for (const [family, percent] of Object.entries({
      Bay: shadedBay,
      Chestnut: 26.6,
      Black: 12.312,
      'Seal Brown': 6 * sealShade,
    })) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        for (const delta of [-0.05, 0.05]) {
          const shift = percent * Math.abs((weight + delta) / (total + delta) - weight / total);
          expect(shift).toBeGreaterThan(shadeTolerance);
        }
      }
    }
  });

  it.each([
    [0, 'w/w'],
    [0.99499, 'w/w'],
    [0.99999, 'W20/w'],
  ])('draws no white horse in either founder path at roll %s, only %s', (roll, whitePair) => {
    const rng = () => roll;
    const genotype = generateGenotype(profile, rng);
    expect(genotype.W_DominantWhite).toBe(whitePair);
    expect(calculateBreedPhenotype(genotype, profile, rng).isWhite).toBe(false);
    const founder = generateFounderAppearanceGenome({
      breedName: name,
      breedGeneticProfile: profile,
      sex: 'Mare',
      rng,
    });
    expect(founder.status).toBe('generated');
    expect(founder.provenanceAdjustments).toEqual([]);
    expect(buildGenomeNativeRecord(founder.genome)).toMatchObject({
      status: 'built',
      colorGenotype: { W_DominantWhite: whitePair },
    });
  });

  it('distinguishes documented lines from approved founder rates', () => {
    expect(evaluateBreedProvenance('KIT_W3', name).eligible).toBe(false);
    for (const unit of ['KIT_W2', 'KIT_W5', 'KIT_W20_W22', 'MITF_SW8']) {
      expect(evaluateBreedProvenance(unit, name)).toMatchObject({ eligible: true, evidenceBasis: 'documented' });
      expect(getApprovedFounderCarrierRate(unit, name)).toBeNull();
    }
  });

  it('rolls the same base colors and shades with no white horse or roan founders', () => {
    const genotypeRng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    // Equoria-j6cg4: 500,000 rolls, not 100,000. The tolerance is unchanged and now holds four sampling deviations.
    const rolls = 500000;
    const counts = {};
    const whitePairs = new Set();
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      whitePairs.add(genotype.W_DominantWhite);
      const { colorName, isGrey } = calculateBreedPhenotype(genotype, profile, shadeRng);
      const coat = isGrey ? 'Grey' : colorName.replace('Liver Chestnut', 'Dark Chestnut');
      counts[coat] = (counts[coat] ?? 0) + 1;
    }
    expect(whitePairs).toEqual(new Set(['w/w', 'W20/w']));
    expect(Object.keys(counts).sort()).toEqual(Object.keys(coatTargets).sort());
    for (const [coat, percent] of Object.entries(coatTargets)) {
      expect(Math.abs((100 * counts[coat]) / rolls - percent)).toBeLessThan(shadeTolerance);
    }
  }, 120000);

  it('keeps a viable copy from a legacy parent and allows two Grey copies in a foal', () => {
    const sire = { W_DominantWhite: 'W3/w', G_Gray: 'G/g' };
    const dam = { W_DominantWhite: 'w/w', G_Gray: 'G/g' };
    const foal = inheritColorGenotype(sire, dam, profile, () => 0);
    expect(foal).toMatchObject({ W_DominantWhite: 'W3/w', G_Gray: 'G/G' });
    expect(calculateBreedPhenotype(foal, profile).isWhite).toBe(true);
    expect(calculateBreedPhenotype({ ...foal, W_DominantWhite: 'w/w' }, profile).isGrey).toBe(true);
  });
});
