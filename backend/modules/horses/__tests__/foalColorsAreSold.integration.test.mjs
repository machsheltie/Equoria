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
 *
 * Two breeds can give the same horse for every color asked here (the Hungarian Warmblood and the Kisber Felver do). So each
 * breed is also asked for a horse whose genes no other breed of the list gives (breedsToldApart.mjs). The draws for it come from
 * the database rows, never from the seed files: the database keeps the keys of a profile in an order of its own, a gene is
 * picked in that order, and so the same draw can pick another gene from a row than from its seed file.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { drawsThatTellApart, genesFrom } from './breedsToldApart.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { colorsNotSold, doubleCreamGenes, drawsBeforeGenes, genesNotOfThisBreed, waysIn } from './soldColorsSuite.mjs';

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
// The profiles as the database gives them, which is what every way in reads, and the draws worked out from them.
let profiles;
let tellingDraws;

beforeAll(async () => {
  const names = doubleCreams.map(([breed]) => breed);
  const rows = await prisma.breed.findMany({ where: { name: { in: names } } });
  rows.forEach(row => breeds.set(row.name, row));
  profiles = Object.fromEntries(rows.map(row => [row.name, row.breedGeneticProfile]));
  tellingDraws = drawsThatTellApart(profiles);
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

  it('has draws for each breed that no other of the 28 answers with the same genes', () => {
    const names = Object.keys(profiles);
    const answers = (breed, asked) => tellingDraws[asked].map(draws => genesFrom(profiles[breed], draws).join(' '));
    const pairs = names.flatMap(asked => names.filter(other => other !== asked).map(other => [asked, other]));
    expect(pairs).toHaveLength(28 * 27);
    expect(pairs.filter(([asked, other]) => `${answers(asked, asked)}` === `${answers(other, asked)}`)).toEqual([]);
  });

  it('the creation service sells every double cream color of every breed, with the genes of that breed', async () => {
    const way = ways['the creation service'];
    const missing = [];
    for (const [breed, colors] of doubleCreams) {
      // Found for each breed: every special gait of a gaited breed takes two more draws before the genes.
      const before = await drawsBeforeGenes(way, breeds.get(breed));
      const notSold = await colorsNotSold(way, breeds.get(breed), before, colors);
      const wrongGenes = await genesNotOfThisBreed(way, breeds.get(breed), before, tellingDraws[breed]);
      missing.push(...[...notSold, ...wrongGenes].map(row => [breed, ...row]));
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
      expect(await genesNotOfThisBreed(ways[wayName], banker, before, tellingDraws['Banker horse'])).toEqual([]);
    },
    240000,
  );
});
