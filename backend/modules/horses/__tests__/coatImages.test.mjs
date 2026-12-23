/**
 * American Saddlebred coat pictures (Equoria-de7ts): the picture follows the
 * color the genes give. The checks every painted breed shares (files on disk, one
 * picture per color) are in coatPortraitBreeds.test.mjs.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: "we are just going to have
 * 1 variety of each horses named color instead of 2". Old contract: the greys had two to six pictures,
 * Dominant White two, and a horse rolled one. New: one picture per color.
 */
import { describe, it, expect } from '@jest/globals';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';

const breed = 'American Saddlebred';
const folder = '/images/breeds/american_saddlebred';

describe('American Saddlebred coat pictures (Equoria-de7ts)', () => {
  it.each([
    ['Rose Grey', 'rosegrey'],
    ['Steel Grey', 'steelgrey'],
    ['Dominant White', 'dominantwhite'],
    ['Dominant White Sabino', 'dominantwhite'], // the owner's name for it since q315
    ['Amber Champagne', 'amberchampagne'], // q276, Equoria-fowzj
    ['Sable Champagne', 'sablechampagne'],
    ['Dark Chestnut', 'darkchestnut'], // Equoria-7woyj
    ['Liver Chestnut', 'liverchestnut'],
  ])('%s has one picture', (colorName, imageName) => {
    expect(coatImageUrl(breed, { colorName, shade: 'standard' })).toBe(`${folder}/${imageName}.webp`);
  });

  it.each([
    ['Amber Cream Champagne', 'rich', 'ambercreamchampagne'],
    ['Classic Cream Champagne', 'silver', 'classiccreamchampagne'],
    ['Gold Cream Champagne', 'pale', 'goldcreamchampagne'],
    ['Classic Palomino', 'pale', 'classicpalomino'], // q320
    ['Ivory Champagne', undefined, 'ivorychampagne'],
  ])('%s keeps its picture whatever the shade (%s)', (colorName, shade, imageName) => {
    expect(coatImageUrl(breed, { colorName, shade })).toBe(`${folder}/${imageName}.webp`);
  });

  it.each([
    ['Seal Buckskin', 'sealbuckskin', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }],
    [
      'Sable Cream Champagne',
      'sablecreamchampagne',
      { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    ],
    [
      'Compound Dominant White',
      'compounddominantwhite',
      // Equoria-a5x2w: W20 only adds white, so the compound is two other W alleles.
      { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'W5/W22' },
    ],
  ])('chooses the %s picture from the genotype', (colorName, imageName, genotype) => {
    const phenotype = calculateBreedPhenotype(genotype, null, () => 0.5);
    expect(phenotype.colorName).toBe(colorName);
    expect(coatImageUrl(breed, phenotype)).toBe(`${folder}/${imageName}.webp`);
    expect(coatImageUrl('Arabian', phenotype)).toBeNull();
  });
});
