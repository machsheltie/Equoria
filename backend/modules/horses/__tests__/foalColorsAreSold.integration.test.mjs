/**
 * The colors that only foals could have come from the store too, through the real ways in (Equoria-dklvd.1, Equoria-dklvd.3).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in those
 * colors as born foals", because all foundation stock comes from the store. The Ardennais and the Henson horse by her answers
 * Q-DESK-1311 and Q-DESK-1307. Each landing adds its breeds. everyFoalColorIsSold.test.mjs proves the same for every breed
 * from the breed files; here the horses are really made. soldColorsSuite.mjs says how.
 *
 * The creation service makes every color of every breed. The Horse Trader and the starter step use the same generator with
 * the breed's own profile, so one breed for each gene is enough there.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { colorsNotSold, doubleCreamGenes, drawsBeforeGenes, waysIn } from './soldColorsSuite.mjs';

const always = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino'];
const five = [...always, 'Smoky Cream'];
const duns = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const colorsByBreeds = [
  [
    five,
    [
      'Anglo-Arabian',
      'British Warmblood',
      'Canadian horse',
      'Hungarian Warmblood',
      'Karabakh (Azer At)',
      'Kisber Felver',
    ],
  ],
  [
    [...five, 'Perlino Roan'],
    [
      'Ardennais',
      'Azerbaijan',
      'Bhirum Pony',
      'Cumberland Island',
      'Dosanko',
      'Dutch Harness',
      'Irish Sport (Hunter)',
      'Karabair',
    ],
  ],
  [
    [...five, ...duns],
    ['Belarusian Harness Horse', 'Henson horse', 'Kathiawari horse', 'Kiso horse'],
  ],
  [
    [...five, ...duns, 'Perlino Roan'],
    [
      'Banker horse',
      'Barb horse',
      'Canadian Sport Horse',
      'Carolina Marsh Tacky',
      'Chinese Mongolian',
      'Florida Cracker Horse',
      'Galiceno',
      'Jeju horse',
    ],
  ],
  // Without the black Agouti gene there is no Smoky Cream.
  [[...always, 'Cremello Dun', 'Perlino Dun', 'Perlino Roan'], ['Bidet horse']],
  [[...five, ...duns, 'Perlino Roan', 'Silver Perlino', 'Silver Smoky Cream'], ['Estonian Native']],
];
const doubleCreams = colorsByBreeds.flatMap(([names, breeds]) =>
  breeds.map(breed => [breed, names.map(name => [name, doubleCreamGenes[name]])]),
);
// A coat with two splash genes has the name of its color.
const twoSplashGenes = ['Standard Bay', { SW_SplashWhite: 'SW1/SW1' }];

const { ways, setUp, cleanUp } = waysIn('foal');
const breeds = new Map();

beforeAll(async () => {
  const names = doubleCreams.map(([breed]) => breed);
  const rows = await prisma.breed.findMany({ where: { name: { in: names } } });
  rows.forEach(row => breeds.set(row.name, row));
  await setUp(breeds.get('Banker horse'));
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(cleanUp, 60000);

describe('the colors only foals could have are sold (Equoria-dklvd)', () => {
  it('has 28 breeds, and the database row of each is its seed file', () => {
    expect(doubleCreams).toHaveLength(28);
    for (const [breed] of doubleCreams) {
      expect([breed, breeds.get(breed)?.breedGeneticProfile]).toEqual([breed, readBreed(breed).profile]);
    }
  });

  it('the creation service sells every double cream color of every breed', async () => {
    const way = ways['the creation service'];
    // The genes of every breed are drawn at the same place: a horse with other genes than the ones drawn is reported.
    const before = await drawsBeforeGenes(way, breeds.get('Banker horse'));
    const missing = [];
    for (const [breed, colors] of doubleCreams) {
      const notSold = await colorsNotSold(way, breeds.get(breed), before, colors);
      missing.push(...notSold.map(row => [breed, ...row]));
    }
    expect(missing).toEqual([]);
  }, 400000);

  it.each(Object.keys(ways))(
    '%s sells a Banker horse in every double cream color, and one with two splash genes',
    async wayName => {
      const banker = breeds.get('Banker horse');
      const before = await drawsBeforeGenes(ways[wayName], banker);
      const [, creams] = doubleCreams.find(([breed]) => breed === 'Banker horse');
      expect(await colorsNotSold(ways[wayName], banker, before, [...creams, twoSplashGenes])).toEqual([]);
    },
    240000,
  );
});
