/**
 * Stacey's finished breeds: every coat color the breed can have shows its own
 * painting (Equoria-fowzj). The American Saddlebred has its own file, coatImages.test.mjs.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coatImages } from '../data/coatImages.mjs';
import { coatImageVariants, rollCoatImageUrl } from '../services/coatImageService.mjs';
import { rollableCoatColors } from '../../../__tests__/helpers/rollableCoatColors.mjs';

const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));

/**
 * paintings: how many she delivered that match a color of the breed.
 * several: the colors with more than one. notRolledYet: colors in the breed's own
 * shade list that no horse of it comes out as today (Equoria-j6cg4, owner rulings 2026-12-17 and 2026-12-22,
 * which authorise this change to an existing test: every shade in every carrier, and Sealskin only with
 * cream, so the Abaga's Sealskin painting waits unused).
 */
const breeds = [
  {
    breed: 'Morgan',
    paintings: 91,
    several: {
      'Dapple Grey': 2,
      'Chocolate Palomino': 2,
      'Classic Palomino': 3,
      'Dark Palomino': 2,
      'Golden Palomino': 2,
      'Isabella Palomino': 2,
      'Light Palomino': 2,
      'Silver Bay Roan': 2,
      'Silver Blue Roan': 2,
    },
    notRolledYet: [],
  },
  { breed: 'Adaev', paintings: 67, several: {}, notRolledYet: [] },
  // Equoria-r8khw, owner 2026-12-23: "irl abyssinisns come in roan and dun. fix it". Old: 46 paintings, no dun
  // or roan. New: 67, her 21 dun and roan paintings added, and every one rolls.
  { breed: 'Abyssinian', paintings: 67, several: {}, notRolledYet: [] },
  // Equoria-vwqcr, owner 2026-12-22. Old: 20 paintings, Liver Chestnut never rolled. New: 25, and every one rolls.
  { breed: 'Abaco Barb', paintings: 25, several: {}, notRolledYet: [] },
  { breed: 'Abaga', paintings: 9, several: {}, notRolledYet: ['Sealskin'] },
];

describe.each(breeds)('$breed coat portraits', ({ breed, paintings, several, notRolledYet }) => {
  const entry = coatImages[breed];
  const variantsOf = colorName => coatImageVariants(breed, { colorName, shade: 'standard' });
  let rolled;

  beforeAll(() => {
    rolled = [...new Set([...rollableCoatColors(breed)].map(key => key.split('|')[0]))].sort();
  });

  it('uses every painting in its folder, web copies only, and names no other', () => {
    const named = Object.values(entry.images).flat().sort();
    expect(named).toHaveLength(paintings);
    expect(readdirSync(`${publicDir}${entry.folder}`).sort()).toEqual(named);
    expect(named.filter(file => !file.endsWith('.webp'))).toEqual([]);
  });

  it('has a painting for every color the breed can roll, and for no other color but the ones named as waiting', () => {
    expect(rolled.length).toBeGreaterThan(5);
    expect(Object.keys(entry.colors).sort()).toEqual([...rolled, ...notRolledYet].sort());
  });

  it('shows each color its own paintings, all of them', () => {
    for (const colorName of Object.keys(entry.colors)) {
      const name = colorName.toLowerCase().replaceAll(' ', '');
      const expected = Array.from(
        { length: several[colorName] ?? 1 },
        (_, i) => `${entry.folder}/${name}${i + 1}.webp`,
      );
      expect({ colorName, urls: variantsOf(colorName) }).toEqual({ colorName, urls: expected });
      const phenotype = { colorName, shade: 'standard' };
      expect(rollCoatImageUrl(breed, phenotype, () => 0)).toBe(expected[0]);
      expect(rollCoatImageUrl(breed, phenotype, () => 0.999)).toBe(expected.at(-1));
    }
  });

  it('gives a color without a painting none, as before', () => {
    expect(variantsOf('Compound Dominant White')).toEqual([]);
    expect(rollCoatImageUrl(breed, { colorName: 'Compound Dominant White' })).toBeNull();
  });
});
