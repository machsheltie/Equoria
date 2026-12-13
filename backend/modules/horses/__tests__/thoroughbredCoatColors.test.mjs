/**
 * Thoroughbred (Equoria-6k2jc). Haase et al. 2007, DOI 10.1371/journal.pgen.0030195,
 * places W3 in an Arabian family. Only existing carriers can pass it on here.
 * The unchanged base and shade targets below describe the game distribution.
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
import { evaluateBreedProvenance, getApprovedFounderCarrierRate } from '../services/appearanceBreedProvenance.mjs';

const file = new URL('../../../data/breeds/Thoroughbred.txt', import.meta.url);
const { name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Thoroughbred.txt');

// Of the non-grey 95%, 72% carry E. Their A locus splits into 70.72% Bay,
// 11.28% Seal Brown and 18% Black. Dark and Liver Chestnut share one roll.
const bay = 95 * 0.72 * 0.7072;
const sealShade = (95 * 0.72 * 0.1128) / 7;
const shadeTolerance = 0.25;
const coatTargets = {
  Grey: 5,
  'Golden Bay': bay * 0.3,
  'Standard Bay': bay * 0.4,
  'Mahogany Bay': bay * 0.3,
  'Light Chestnut': 26.6 * 0.3,
  'Red Chestnut': 26.6 * 0.4,
  'Dark Chestnut': 26.6 * 0.3,
  'Nonfading Black': 12.312 / 2,
  'Fading Black': 12.312 / 2,
  'Standard Seal Brown': sealShade,
  'Dark Seal Brown': sealShade,
  'Light Seal Brown': sealShade,
  Sealskin: sealShade,
  'Black Seal Brown': sealShade,
  'Mahogany Seal Brown': sealShade,
  'Chocolate Seal Brown': sealShade,
};

describe('Thoroughbred founder and inherited white (Equoria-6k2jc)', () => {
  it('keeps W3 out of the founder weights without reallocating it to another variant', () => {
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.allowedAlleles.W_DominantWhite).toContain('W3/w');
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
  });

  it('checks the shade weights even where rounding can hide a change of 0.05', () => {
    expect(profile.shadeBias).toMatchObject({
      Chestnut: { light: 0.3, medium: 0.4, dark: 0.3 },
      Bay: { light: 0.3, standard: 0.4, dark: 0.3 },
      Black: { standard: 0.5, faded: 0.5 },
    });
    for (const [family, percent] of Object.entries({
      Bay: bay,
      Chestnut: 26.6,
      Black: 12.312,
      'Seal Brown': 7 * sealShade,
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

  it.each([0, 0.99999])('draws no KIT white in either founder path at roll %s', roll => {
    const rng = () => roll;
    expect(generateGenotype(profile, rng).W_DominantWhite).toBe('w/w');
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
      colorGenotype: { W_DominantWhite: 'w/w' },
    });
  });

  it('distinguishes documented lines from approved founder rates', () => {
    expect(evaluateBreedProvenance('KIT_W3', name).eligible).toBe(false);
    for (const unit of ['KIT_W2', 'KIT_W5', 'KIT_W20_W22', 'MITF_SW8']) {
      expect(evaluateBreedProvenance(unit, name)).toMatchObject({ eligible: true, evidenceBasis: 'documented' });
      expect(getApprovedFounderCarrierRate(unit, name)).toBeNull();
    }
  });

  it('rolls the same base colors and shades with no dominant white or roan founders', () => {
    const genotypeRng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    const rolls = 100000;
    const counts = {};
    const whitePairs = new Set();
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      whitePairs.add(genotype.W_DominantWhite);
      const { colorName, isGrey } = calculateBreedPhenotype(genotype, profile, shadeRng);
      const coat = isGrey ? 'Grey' : colorName.replace('Liver Chestnut', 'Dark Chestnut');
      counts[coat] = (counts[coat] ?? 0) + 1;
    }
    expect(whitePairs).toEqual(new Set(['w/w']));
    expect(Object.keys(counts).sort()).toEqual(Object.keys(coatTargets).sort());
    for (const [coat, percent] of Object.entries(coatTargets)) {
      expect(Math.abs((100 * counts[coat]) / rolls - percent)).toBeLessThan(shadeTolerance);
    }
  });

  it('keeps a viable copy from a legacy parent and allows two Grey copies in a foal', () => {
    const sire = { W_DominantWhite: 'W3/w', G_Gray: 'G/g' };
    const dam = { W_DominantWhite: 'w/w', G_Gray: 'G/g' };
    const foal = inheritColorGenotype(sire, dam, profile, () => 0);
    expect(foal).toMatchObject({ W_DominantWhite: 'W3/w', G_Gray: 'G/G' });
    expect(calculateBreedPhenotype(foal, profile).isWhite).toBe(true);
    expect(calculateBreedPhenotype({ ...foal, W_DominantWhite: 'w/w' }, profile).isGrey).toBe(true);
  });
});
