/**
 * W20 keeps a horse its own color (owner ruling 2026-12-07, Q-DESK-534,
 * Equoria-a5x2w). Real horses: W20 (KIT p.Arg682His) has "a very subtle
 * white-increasing effect" (Hauswirth et al. 2013, Anim Genet 44:763); W20/W20
 * horses live and are not white; W20 with W5 or W22 is white or nearly white
 * (Hauswirth 2013; McFadden et al. 2024, Animals 14:451). The live engine keeps
 * a W20 horse's own color name and names W20 with another W allele by that
 * allele; the dark molecular naming names the same. Pure functions; no DB.
 * W20's added white is covered in w20WhiteEnhancer.test.mjs.
 */
import { describe, it, expect } from '@jest/globals';
import { calculatePhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { coatColorNames } from '../services/coatColorNames.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { auditMolecularPhenotypeNaming } from '../services/appearancePhenotypeNamingAudit.mjs';

const wildType = {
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

const backgrounds = {
  bay: { E_Extension: 'E/e', A_Agouti: 'A/a' },
  chestnut: { E_Extension: 'e/e', A_Agouti: 'A/a' },
  black: { E_Extension: 'E/E', A_Agouti: 'a/a' },
  palomino: { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/n' },
};

describe('W20 keeps the horse its own color (Equoria-a5x2w)', () => {
  it.each(Object.entries(backgrounds))(
    '%s with one or two W20 copies is named as without W20, not white',
    (_label, background) => {
      const plain = calculatePhenotype({ ...wildType, ...background });
      for (const pair of ['W20/w', 'W20/W20']) {
        const phenotype = calculatePhenotype({ ...wildType, ...background, W_DominantWhite: pair });
        expect([pair, phenotype.colorName]).toEqual([pair, plain.colorName]);
        expect(phenotype.colorName).not.toMatch(/dominant white/i);
        expect(phenotype.isWhite).toBe(false);
        // No W20 flag: the phenotype goes to the player, W20 only through the vet (q72, q164).
        expect(phenotype).not.toHaveProperty('hasWhiteEnhancer');
        expect(Object.keys(phenotype).sort()).toEqual(Object.keys(plain).sort());
      }
    },
  );

  it('a grey with W20 is still a grey, not white (the grey name is a genotype-hash pick, q311)', () => {
    for (const pair of ['W20/w', 'W20/W20']) {
      const phenotype = calculatePhenotype({ ...wildType, G_Gray: 'G/g', W_DominantWhite: pair });
      expect(greyColorNames).toContain(phenotype.colorName);
      expect([phenotype.isGrey, phenotype.isWhite]).toEqual([true, false]);
      expect(phenotype).not.toHaveProperty('hasWhiteEnhancer');
    }
  });

  it('W20 with another W allele is named by that allele alone', () => {
    const cases = [
      ['W5/W20', 'Dominant White Sabino'],
      ['W22/W20', 'Dominant White Sabino'],
      ['W10/W20', 'Dominant White Sabino'],
      ['W3/W20', 'Dominant White'],
      ['W4/W20', 'Dominant White'],
    ];
    for (const [pair, name] of cases) {
      const phenotype = calculatePhenotype({ ...wildType, W_DominantWhite: pair });
      expect([pair, phenotype.colorName, phenotype.isWhite]).toEqual([pair, name, true]);
      expect(phenotype).not.toHaveProperty('hasWhiteEnhancer');
    }
  });

  // Q-DESK-1231 A (Equoria-lvdh1): W35 no longer names a color, so W32/W35 left this list and W31/W32 took its place.
  it('two W alleles other than W20 are still compound dominant white', () => {
    for (const pair of ['W5/W10', 'W10/W22', 'W31/W32']) {
      expect(calculatePhenotype({ ...wildType, W_DominantWhite: pair }).colorName).toBe('Compound Dominant White');
    }
  });

  it('the color list still holds every white name', () => {
    for (const name of ['Dominant White', 'Dominant White Sabino', 'Compound Dominant White']) {
      expect(coatColorNames).toContain(name);
    }
  });

  it('the dark molecular naming names W20 horses as the live engine does', () => {
    for (const pair of ['W20/w', 'W20/W20', 'W5/W20', 'W22/W20', 'W3/W20']) {
      const colorGenotype = { ...wildType, W_DominantWhite: pair };
      const result = auditMolecularPhenotypeNaming({
        storedGenome: buildAppearanceGenomeRecord(colorGenotype, 'Mare'),
        colorGenotype,
      });
      expect([pair, result.outcome]).toEqual([pair, 'match']);
    }
  });
});
