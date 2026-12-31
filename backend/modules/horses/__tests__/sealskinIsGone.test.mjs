/**
 * Sealskin is gone from the game (Equoria-jrqpy).
 *
 * Owner rulings 2026-12-23: chat-1223-no-sealskin ("use seal buckskin. Eliminate sealskin") and Q-DESK-1084 ("sealskin
 * goes away. All are seal buckskin"). No breed can roll it, no list a player sees names it, an old search still finds
 * the horses, and the naming that is not live yet can never bring it back. How often each breed is Seal Buckskin is
 * checked in everyCarrierRollsEveryShade.test.mjs and in the breed coat tests; stored horses in
 * sealskinIsGone.integration.test.mjs.
 *
 * Real seed files and the real color engine, no mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { coatImages } from '../data/coatImages.mjs';
import { canonicalCoatColorName, coatColorNames } from '../services/coatColorNames.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import { appearanceTendencyRecordVersion } from '../services/appearanceTendencyRecord.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';

const sealBrownNames = [
  'Black Seal Brown',
  'Chocolate Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Mahogany Seal Brown',
  'Standard Seal Brown',
];

describe('Sealskin is gone (Equoria-jrqpy)', () => {
  it('is in no shade table of any breed', async () => {
    const profiles = await loadBreedSourceProfiles();
    expect(profiles.size).toBeGreaterThan(400);
    const holding = [];
    for (const [breed, { shadeBias }] of profiles) {
      for (const [color, shades] of Object.entries(shadeBias ?? {})) {
        if (/sealskin/i.test(color) || Object.keys(shades).some(shade => /sealskin/i.test(shade))) {
          holding.push(`${breed}: ${color}`);
        }
      }
    }
    expect(holding).toEqual([]);
  });

  it('is no coat color of the game and in no breed picture list', () => {
    expect(coatColorNames.filter(name => /sealskin/i.test(name))).toEqual([]);
    expect(coatColorNames).toContain('Seal Buckskin');
    const pictured = Object.entries(coatImages).filter(([, { colors }]) => Object.hasOwn(colors, 'Sealskin'));
    expect(pictured.map(([breed]) => breed)).toEqual([]);
  });

  it('is read as Seal Buckskin in an old search', () => {
    expect(canonicalCoatColorName('sealskin')).toBe('Seal Buckskin');
    expect(canonicalCoatColorName(' Sealskin ')).toBe('Seal Buckskin');
  });

  it('can not come back through the naming that is not live yet: the darkest seal horses take the six Seal Brown names, or Seal Buckskin with one cream', () => {
    const genotype = {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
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
    const namesWith = Cr_Cream => {
      const colorGenotype = { ...genotype, Cr_Cream };
      const storedGenome = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
      const names = new Set();
      for (const bayBlackDistribution of [851, 900, 950, 1000]) {
        const tendencies = {
          recordVersion: appearanceTendencyRecordVersion,
          modelVersion: appearanceTendencyModelVersion,
          status: 'current',
          values: { bayBlackDistribution, sooty: 200, pangare: 200, flaxen: 200 },
          provenance: { kind: 'breedSeed' },
          problems: [],
        };
        for (const pheomelaninDepth of [0, 300, 500, 700, 900, 1000]) {
          for (const saturation of [0, 299, 500, 700, 1000]) {
            for (const eumelaninDepth of [0, 300, 699, 700, 1000]) {
              const result = resolveMolecularPhenotypeName(storedGenome, { colorGenotype, sex: 'Mare' }, tendencies, {
                shadeAxes: { pheomelaninDepth, saturation, eumelaninDepth },
              });
              expect(result.status).toBe('resolved');
              expect(result.phenotype.bayAppearanceProfile.blackDistribution).toBe('nearBodyWide');
              names.add(result.phenotype.baseColorName);
            }
          }
        }
      }
      return [...names].sort();
    };
    expect(namesWith('n/n')).toEqual(sealBrownNames);
    expect(namesWith('Cr/n')).toEqual(['Seal Buckskin']);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
