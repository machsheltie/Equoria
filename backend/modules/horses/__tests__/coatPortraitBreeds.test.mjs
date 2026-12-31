/**
 * Stacey's finished breeds: every coat color the breed can have shows its own
 * painting (Equoria-fowzj). The American Saddlebred has more checks in coatImages.test.mjs.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: "we are just going to have
 * 1 variety of each horses named color instead of 2". Old contract: a color had one to six numbered
 * pictures (bloodbay1.webp) and a horse rolled one; five breeds. New: one picture per color (bloodbay.webp),
 * and ten breeds. Same day, second ruling: Sealskin is Seal Buckskin ("use seal buckskin. Eliminate sealskin").
 * Old: Sealskin had its own picture. New: a horse still named Sealskin shows Seal Buckskin. Equoria-jrqpy (same
 * rulings, with Q-DESK-1084) then took the name off every horse. New: no breed's list holds it.
 *
 * Stacey 2026-12-28 (Equoria-gfhcu): ten more breeds are painted and the Alter Real gains White Grey.
 * Old contract: ten breeds, the Alter Real's White Grey unpainted. New: twenty. Unpainted on purpose
 * for now: the leopard-spotting colors, Brindle, and Dominant White Sabino.
 *
 * Equoria-2kyao (owner ruling Q-DESK-1284 A, 2026-12-30; it authorises this change). Old contract: eleven leopard
 * names. New: thirteen, Near Leopard and Peacock Leopard too; both show the breed's picture, as every leopard does.
 *
 * Leopard patterns follow the genes (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises this change).
 * Old contract: a new American Miniature Horse could be a Snowcap or a Fewspot Leopard. New: those need two
 * copies of the leopard gene, which only a foal of the breed can have.
 *
 * Owner ruling 2026-12-30 (chat-1230-cream-draft, Equoria-ivxf3), which authorises this change: the American Cream Draft
 * comes only in the two colors she painted, foals too. Old contract: its foals could have fourteen unpainted colors.
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors, Equoria-qjrqr), which authorises this change: no breed has colors
 * only foals can have, because all foundation stock comes from the store. Old contract: fifteen colors with two Creams, the
 * Fewspot Leopard and the Snowcap came only in foals of the American Miniature Horse (Equoria-2shnm, above). New: new
 * horses of the breed come in them too, so no breed here has an unpainted color of foals alone.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coatImages } from '../data/coatImages.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { foalCoatColors, rollableCoatColors } from '../../../__tests__/helpers/rollableCoatColors.mjs';

const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));

const leopardSpotting = [
  'Blanket',
  'Fewspot Leopard',
  'Heavy Frost Roan Varnish',
  'Heavy Snowflake Leopard',
  'Leopard',
  'Light Frost Roan Varnish',
  'Light Snowflake Leopard',
  'Moderate Frost Roan Varnish',
  'Moderate Snowflake Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Snowcap',
  'Varnish Roan',
];
/** Two Creams, one with Champagne; the American Miniature Horse has them (Equoria-qjrqr). */
const doubleCreams = [
  'Cremello',
  'Cremello Dun',
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Perlino',
  'Silver Smoky Cream',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];
const brindleAndSabino = ['Brindle', 'Dominant White Sabino'];

/**
 * folder: hard-coded, because stored horses point at it. pictures: one per color she painted.
 * borrowed: colors that show another color's picture.
 * unpainted: colors the breed can have that she has not painted. waiting: painted colors no new horse
 * of the breed comes in today. comesIn: every color, for a breed of too few to check by number.
 */
const breeds = [
  { breed: 'Abaco Barb', folder: '/images/breeds/abacoBarb', pictures: 25 },
  { breed: 'Abaga', folder: '/images/breeds/abaga', pictures: 8 },
  { breed: 'Abyssinian', folder: '/images/breeds/abyssinian', pictures: 66 },
  { breed: 'Adaev', folder: '/images/breeds/adaev', pictures: 66 },
  { breed: 'Aegidienberger', folder: '/images/breeds/aegidienberger', pictures: 80 },
  { breed: 'Akhal-Teke', folder: '/images/breeds/akhal-teke', pictures: 45 },
  { breed: 'Albanian', folder: '/images/breeds/albanian', pictures: 27 },
  { breed: 'Altai', folder: '/images/breeds/altai', pictures: 38, unpainted: leopardSpotting },
  { breed: 'Alter Real', folder: '/images/breeds/alterReal', pictures: 27 },
  { breed: 'Altwürttemberger', folder: '/images/breeds/altwurttemberger', pictures: 27 },
  {
    breed: 'American Bashkir Curly',
    folder: '/images/breeds/americanBashkirCurly',
    pictures: 115,
    unpainted: leopardSpotting,
  },
  { breed: 'American Belgian Draft', folder: '/images/breeds/americanBelgianDraft', pictures: 25 },
  {
    breed: 'American Cream Draft',
    folder: '/images/breeds/americanCreamDraft',
    pictures: 2,
    comesIn: ['Gold Champagne', 'Gold Cream Champagne'],
  },
  {
    breed: 'American Indian Horse',
    folder: '/images/breeds/americanIndianHorse',
    pictures: 115,
    unpainted: leopardSpotting,
  },
  {
    breed: 'American Miniature Horse',
    folder: '/images/breeds/americanMiniatureHorse',
    pictures: 100,
    unpainted: [...leopardSpotting, ...doubleCreams, 'Dominant White Sabino'].sort(),
  },
  {
    breed: 'American Paint Horse',
    folder: '/images/breeds/americanPaintHorse',
    pictures: 148,
    unpainted: brindleAndSabino,
  },
  {
    breed: 'American Quarter Horse',
    folder: '/images/breeds/americanQuarterHorse',
    pictures: 148,
    unpainted: brindleAndSabino,
  },
  {
    breed: 'American Saddlebred',
    folder: '/images/breeds/american_saddlebred',
    pictures: 72,
    borrowed: { 'Dominant White Sabino': 'dominantwhite' },
    // Only a foal of a W22 carrier is Dominant White (Equoria-3kb0q); the compound needs two W alleles
    // besides W20, which the breed does not carry (Equoria-a5x2w).
    waiting: ['Compound Dominant White', 'Dominant White', 'Dominant White Sabino'],
  },
  { breed: 'Hackney Pony', folder: '/images/breeds/hackneyPony', pictures: 21 },
  { breed: 'Morgan', folder: '/images/breeds/morgan', pictures: 80 },
];

it('covers every breed with coat pictures', () => {
  expect(Object.keys(coatImages).sort()).toEqual(breeds.map(({ breed }) => breed).sort());
});

describe.each(breeds)(
  '$breed coat pictures',
  ({ breed, folder, pictures, borrowed = {}, unpainted = [], waiting = [], comesIn }) => {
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
      if (comesIn) {
        expect(rolled).toEqual(comesIn);
      } else {
        expect(rolled.length).toBeGreaterThan(5);
      }
      expect(rolled.filter(colorName => pictureOf(colorName) === null)).toEqual(unpainted);
      expect(colorNames.filter(colorName => !rolled.includes(colorName)).sort()).toEqual(waiting);
    });

    it('has a picture for every color a foal can have, but the ones named as unpainted', () => {
      const missing = [...foalCoatColors(breed)].filter(colorName => pictureOf(colorName) === null);
      // The test above proved that new horses come in every one of the unpainted colors.
      expect(missing.filter(colorName => !unpainted.includes(colorName))).toEqual([]);
    });

    it('borrows a picture only where named', () => {
      for (const [colorName, imageName] of Object.entries(borrowed)) {
        expect(pictureOf(colorName)).toBe(`${folder}/${imageName}.webp`);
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
// Named for one wide run, never to land (Equoria-dklvd.3).
