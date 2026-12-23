/**
 * Stacey's finished breeds: every coat color the breed can have shows its own
 * painting (Equoria-fowzj). The American Saddlebred has more checks in coatImages.test.mjs.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: "we are just going to have
 * 1 variety of each horses named color instead of 2". Old contract: a color had one to six numbered
 * pictures (bloodbay1.webp) and a horse rolled one; five breeds. New: one picture per color (bloodbay.webp),
 * and ten breeds. Same day, second ruling: Sealskin is Seal Buckskin ("use seal buckskin. Eliminate sealskin").
 * Old: Sealskin had its own picture. New: a horse still named Sealskin shows Seal Buckskin.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coatImages } from '../data/coatImages.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { rollableCoatColors } from '../../../__tests__/helpers/rollableCoatColors.mjs';

const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));

/** Colors that show another color's picture. */
const sealskin = { Sealskin: 'sealbuckskin' };

/**
 * folder: hard-coded, because stored horses point at it. pictures: one per color she painted.
 * unpainted: colors the breed can have that she has not painted. waiting: painted colors no new horse
 * of the breed comes in today.
 */
const breeds = [
  { breed: 'Abaco Barb', folder: '/images/breeds/abacoBarb', pictures: 25 },
  // No Abaga carries cream, so none is a Seal Buckskin: an old Sealskin one is a seal brown.
  {
    breed: 'Abaga',
    folder: '/images/breeds/abaga',
    pictures: 8,
    borrowed: { Sealskin: 'standardsealbrown' },
    waiting: ['Sealskin'],
  },
  { breed: 'Abyssinian', folder: '/images/breeds/abyssinian', pictures: 66, borrowed: sealskin },
  { breed: 'Adaev', folder: '/images/breeds/adaev', pictures: 66, borrowed: sealskin },
  { breed: 'Aegidienberger', folder: '/images/breeds/aegidienberger', pictures: 80, borrowed: sealskin },
  { breed: 'Akhal-Teke', folder: '/images/breeds/akhal-teke', pictures: 45, borrowed: sealskin },
  { breed: 'Alter Real', folder: '/images/breeds/alterReal', pictures: 26, unpainted: ['White Grey'] },
  {
    breed: 'American Saddlebred',
    folder: '/images/breeds/american_saddlebred',
    pictures: 72,
    borrowed: { ...sealskin, 'Dominant White Sabino': 'dominantwhite' },
    // Only a foal of a W22 carrier is Dominant White (Equoria-3kb0q); the compound needs two W alleles
    // besides W20, which the breed does not carry (Equoria-a5x2w).
    waiting: ['Compound Dominant White', 'Dominant White', 'Dominant White Sabino'],
  },
  { breed: 'Hackney Pony', folder: '/images/breeds/hackneyPony', pictures: 21 },
  { breed: 'Morgan', folder: '/images/breeds/morgan', pictures: 80, borrowed: sealskin },
];

it('covers every breed with coat pictures', () => {
  expect(Object.keys(coatImages).sort()).toEqual(breeds.map(({ breed }) => breed).sort());
});

describe.each(breeds)(
  '$breed coat pictures',
  ({ breed, folder, pictures, borrowed = {}, unpainted = [], waiting = [] }) => {
    const colorNames = Object.keys(coatImages[breed].colors);
    const pictureOf = colorName => coatImageUrl(breed, { colorName, shade: 'standard' });
    let rolled;

    beforeAll(() => {
      rolled = [...new Set([...rollableCoatColors(breed)].map(key => key.split('|')[0]))].sort();
    });

    it('has one picture per color, named after the color, and only those files', () => {
      const painted = colorNames.filter(colorName => !Object.hasOwn(borrowed, colorName));
      const files = painted.map(colorName => `${colorName.toLowerCase().replaceAll(' ', '')}.webp`);
      expect(new Set(files).size).toBe(pictures);
      expect(painted.map(pictureOf)).toEqual(files.map(file => `${folder}/${file}`));
      // A second picture of a color (bloodbay2.webp, bloodbay.png) is a file no color names.
      expect(readdirSync(`${publicDir}${folder}`).sort()).toEqual(files.sort());
    });

    it('has a picture for every color the breed can have, but the ones named as unpainted', () => {
      expect(rolled.length).toBeGreaterThan(5);
      expect(rolled.filter(colorName => pictureOf(colorName) === null)).toEqual(unpainted);
      expect(colorNames.filter(colorName => !rolled.includes(colorName)).sort()).toEqual(waiting);
    });

    it('borrows a picture only where named', () => {
      for (const [colorName, imageName] of Object.entries(borrowed)) {
        expect(pictureOf(colorName)).toBe(`/images/breeds/${folder}/${imageName}.webp`);
      }
    });

    it('gives a color without a picture none', () => {
      for (const colorName of ['Bay', 'No Such Color', 'constructor', ...unpainted]) {
        expect(pictureOf(colorName)).toBeNull();
      }
      expect(coatImageUrl(breed, null)).toBeNull();
    });
  },
);

it('gives a breed without coat pictures none', () => {
  for (const breed of ['Arabian', 'constructor', '', null, undefined]) {
    expect(coatImageUrl(breed, { colorName: 'Blood Bay', shade: 'standard' })).toBeNull();
  }
});
