/**
 * Stacey's 25 Abaco Barb paintings (Equoria-vwqcr, owner 2026-12-22: "Ensure in game Abaco Barbs do
 * come in all colors in the folder"). New horses are rolled at the breed's own odds by the real
 * generator and named by the real color engine; each of the 25 colors must come up, show her painting
 * and be on disk. Colors and file names are hard-coded.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { coatImages } from '../data/coatImages.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const breedPictures = fileURLToPath(new URL('../../../../frontend/public/images/breeds', import.meta.url));
// The rarest color, Wild Bay, is about 5 in 1,000 horses (Liver Chestnut is half of the dark shade since Equoria-j6cg4).
const rolls = 200000;

/** Painting in her folder -> the color it shows. */
const paintedColors = {
  bloodbay: 'Blood Bay',
  copperbay: 'Copper Bay',
  goldenbay: 'Golden Bay',
  honeybay: 'Honey Bay',
  mahoganybay: 'Mahogany Bay',
  standardbay: 'Standard Bay',
  wildbay: 'Wild Bay',
  fadingblack: 'Fading Black',
  nonfadingblack: 'Nonfading Black',
  darkchestnut: 'Dark Chestnut',
  goldenchestnut: 'Golden Chestnut',
  lightchestnut: 'Light Chestnut',
  liverchestnut: 'Liver Chestnut',
  redchestnut: 'Red Chestnut',
  standardchestnut: 'Standard Chestnut',
  bayroan: 'Bay Roan',
  blueroan: 'Blue Roan',
  redroan: 'Red Roan',
  sealbrownroan: 'Seal Brown Roan',
  blacksealbrown: 'Black Seal Brown',
  chocolatesealbrown: 'Chocolate Seal Brown',
  darksealbrown: 'Dark Seal Brown',
  lightsealbrown: 'Light Seal Brown',
  mahoganysealbrown: 'Mahogany Seal Brown',
  standardsealbrown: 'Standard Seal Brown',
};

describe('the 25 Abaco Barb paintings (Equoria-vwqcr)', () => {
  let breedName;
  const rolled = new Map();

  beforeAll(() => {
    const file = new URL('../../../data/breeds/Abaco Barb.txt', import.meta.url);
    const parsed = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Abaco Barb.txt');
    breedName = parsed.name;
    const rng = seededRng(20261611);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(parsed.profile, rng);
      const { colorName } = calculateBreedPhenotype(genotype, parsed.profile, rng);
      rolled.set(colorName, (rolled.get(colorName) ?? 0) + 1);
    }
  }, 60000);

  it.each(Object.entries(paintedColors))('%s: a new horse can be %s, and shows it', (file, color) => {
    expect(rolled.get(color) ?? 0).toBeGreaterThan(0);
    // Owner ruling 2026-12-23 (Equoria-6877c; authorises this change). Old: bloodbay1.webp on white, and a cut-out
    // beside it. New: one transparent bloodbay.webp.
    expect(coatImageUrl(breedName, { colorName: color, shade: 'standard' })).toBe(
      `/images/breeds/abacoBarb/${file}.webp`,
    );
    expect(existsSync(`${breedPictures}/abacoBarb/${file}.webp`)).toBe(true);
  });

  it('comes in those 25 colors and no other', () => {
    const colors = Object.values(paintedColors).sort();
    expect(colors).toHaveLength(25);
    expect([...rolled.keys()].sort()).toEqual(colors);
    expect(Object.keys(coatImages[breedName].colors).sort()).toEqual(colors);
  });
});
