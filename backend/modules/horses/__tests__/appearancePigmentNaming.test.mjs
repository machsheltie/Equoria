/**
 * Equoria-8xxnf.9: dark molecular naming reads the stored, inherited pigment
 * axes. A horse's permanent individual seed only breaks ties (gray and
 * appaloosa name picks); it no longer invents pigment axes. Sun fade changes
 * black quality, never black distribution. Pure, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { buildBreedSeedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { pigmentScorePerLatent, pigmentTraits } from '../services/appearancePigmentModel.mjs';
import { realizedPigmentScoresOf } from '../services/appearancePigmentRecord.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';

const means = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 100, status: 'derived' },
  pangare: { value: 100, status: 'derived' },
  flaxen: { value: 100, status: 'derived' },
};
const base = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

/** A current tendency record whose pigment realizes exactly the given 0-1000 scores. */
function recordWithScores(scores) {
  const record = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng: () => 0.5 });
  // The inverse of the linear q439 naming scale (appearancePigmentModel pigmentScore).
  const latent = (score, trait) => Math.round(((score - 500) / pigmentScorePerLatent(trait)) * 10000) / 10000;
  const target = { ...Object.fromEntries(pigmentTraits.map(trait => [trait, 500])), ...scores };
  record.pigment.breedingValues = Object.fromEntries(pigmentTraits.map(trait => [trait, 0]));
  record.pigment.residuals = Object.fromEntries(pigmentTraits.map(trait => [trait, latent(target[trait], trait)]));
  expect(realizedPigmentScoresOf(record.pigment)).toEqual(target);
  return record;
}

const name = (genotype, tendencies, options = {}) =>
  resolveMolecularPhenotypeName(
    buildAppearanceGenomeRecord(genotype, 'Mare'),
    { colorGenotype: genotype, sex: 'Mare' },
    tendencies,
    options,
  );

describe('naming consumes the stored pigment axes', () => {
  it('a chestnut is named from its stored red-pigment depth, whatever its individual seed', () => {
    const chestnut = { ...base, E_Extension: 'e/e' };
    for (const [depth, expected] of [
      [120, 'Light Yellow Chestnut'],
      [500, 'Standard Chestnut'],
      [950, 'Liver Chestnut'],
    ]) {
      const tendencies = recordWithScores({ pheomelaninDepth: depth });
      for (const individualSeed of ['alpha', 'beta', 7]) {
        const res = name(chestnut, tendencies, { individualSeed });
        expect(res.status).toBe('resolved');
        expect(res.phenotype.underlyingColorName).toBe(expected);
        expect(res.phenotype.pigmentAxesSource).toBe('storedPigment');
        expect(res.phenotype.continuousAxes.pheomelaninDepth).toBe(depth);
      }
    }
  });

  it('bay body tone and saturation come from the stored axes, black distribution from the tendency', () => {
    const tendencies = recordWithScores({ pheomelaninDepth: 520, pigmentSaturation: 820 });
    tendencies.values.bayBlackDistribution = 500;
    const res = name(base, tendencies);
    expect(res.phenotype.underlyingColorName).toBe('Blood Bay');
    expect(res.phenotype.bayAppearanceProfile).toMatchObject({ bodyTone: 'red', blackDistribution: 'standardPoints' });
  });

  it('without a pigment block the axes are neutral, not invented from the seed', () => {
    const v1 = recordWithScores({});
    delete v1.pigment;
    const chestnut = { ...base, E_Extension: 'e/e' };
    const names = ['one', 'two', 'three', 4, 5].map(individualSeed => name(chestnut, v1, { individualSeed }).phenotype);
    for (const phenotype of names) {
      expect(phenotype.pigmentAxesSource).toBe('neutralFallback');
      expect(phenotype.continuousAxes).toEqual({ pheomelaninDepth: 500, saturation: 500, eumelaninDepth: 500 });
      expect(phenotype.underlyingColorName).toBe('Standard Chestnut');
      expect(phenotype.pigmentObservations).toBeNull();
    }
  });

  it('explicit shade axes still override the stored ones (previews and tests)', () => {
    const tendencies = recordWithScores({ pheomelaninDepth: 950 });
    const res = name({ ...base, E_Extension: 'e/e' }, tendencies, { shadeAxes: { pheomelaninDepth: 100 } });
    expect(res.phenotype.underlyingColorName).toBe('Light Yellow Chestnut');
  });
});

describe('sun fade changes black quality only (spec §6.2.1, §19)', () => {
  it('an expressed sun-fade liability names a black Fading Black; a low one Nonfading Black', () => {
    const black = { ...base, A_Agouti: 'a/a' };
    expect(
      name(black, recordWithScores({ sunFadeLiability: 700, eumelaninDepth: 900 })).phenotype.underlyingColorName,
    ).toBe('Fading Black');
    expect(
      name(black, recordWithScores({ sunFadeLiability: 200, eumelaninDepth: 900 })).phenotype.underlyingColorName,
    ).toBe('Nonfading Black');
  });

  it('a sun-faded bay keeps its black distribution class and its name, with black quality faded', () => {
    const faded = recordWithScores({ sunFadeLiability: 800, eumelaninDepth: 900, pheomelaninDepth: 700 });
    const dense = recordWithScores({ sunFadeLiability: 100, eumelaninDepth: 900, pheomelaninDepth: 700 });
    faded.values.bayBlackDistribution = 780;
    dense.values.bayBlackDistribution = 780;
    const fadedProfile = name(base, faded).phenotype.bayAppearanceProfile;
    const denseProfile = name(base, dense).phenotype.bayAppearanceProfile;
    expect(fadedProfile.blackDistribution).toBe('extendedShading');
    expect(denseProfile.blackDistribution).toBe('extendedShading');
    expect(fadedProfile.compositeName).toBe(denseProfile.compositeName);
    expect(fadedProfile.blackQuality).toBe('faded');
    expect(fadedProfile.modifiers).toContain('sunFaded');
    expect(denseProfile.blackQuality).toBe('dense');
    expect(denseProfile.modifiers).not.toContain('sunFaded');
  });
});

describe('pigment observations are reported, never named', () => {
  it('rabicano shows on a bay and is masked on a gray; names do not change', () => {
    const tendencies = recordWithScores({ rabicanoLiability: 800, sunFadeLiability: 200 });
    const bay = name(base, tendencies).phenotype;
    expect(bay.pigmentObservations).toEqual({ sunFaded: false, rabicano: true, gulastraPlume: null });
    expect(bay.displayColorName).not.toMatch(/rabicano/i);
    const grey = name({ ...base, G_Gray: 'G/g' }, tendencies).phenotype;
    expect(grey.pigmentObservations.rabicano).toBe(false);
  });
});
