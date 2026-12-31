/**
 * The colors that only foals could have come from the store too, through the real ways in (Equoria-dklvd.1, Equoria-dklvd.3).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in those
 * colors as born foals", because all foundation stock comes from the store. By her answers: the Henson horse, the Marwari horse
 * and the Waler (Q-DESK-1307), the North Swedish Horse (Q-DESK-1308), the Ardennais, the New Forest pony, the Nooitgedachter and
 * the Pónei da Terceira (Q-DESK-1311). Each landing adds its breeds. everyFoalColorIsSold.test.mjs proves the same for every breed
 * from the breed files; here the horses are really made. soldColorsSuite.mjs says how.
 *
 * The creation service makes every color of every breed. The Horse Trader and the starter step use the same generator with
 * the breed's own profile, so one breed for each gene is enough there.
 *
 * Two breeds can give the same horse for every color asked here (the Hungarian Warmblood and the Kisber Felver do). So each
 * breed is also asked for a horse whose genes no other breed of the game gives (breedsToldApart.mjs). The draws for it come from
 * the database rows, never from the seed files: the database keeps the keys of a profile in an order of its own, a gene is
 * picked in that order, and so the same draw can pick another gene from a row than from its seed file.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { drawsThatTellApart, genesFrom } from './breedsToldApart.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { colorsNotSold, doubleCreamGenes, drawsBeforeGenes, genesNotOfThisBreed, waysIn } from './soldColorsSuite.mjs';

const always = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino'];
const five = [...always, 'Smoky Cream'];
const duns = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const silvers = ['Silver Perlino', 'Silver Smoky Cream'];
/** For each landing the double cream colors, and the breeds that sell exactly those. */
const colorsByLanding = {
  'part one': [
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
    [[...five, ...duns, 'Perlino Roan', ...silvers], ['Estonian Native']],
  ],
  'part two': [
    [
      five,
      [
        'Kurdish horse',
        'Mecklenburger',
        'Orlov Trotter',
        'Sindhi horse',
        'Spanish Sport Horse',
        'Swiss Warmblood',
        'Westphalian horse',
        'Wielkopolski',
        'Zangersheide',
        'Zweibrücker',
      ],
    ],
    [
      [...five, 'Perlino Roan'],
      ['New Forest pony', 'Pónei da Terceira'],
    ],
    [
      [...five, ...duns],
      [
        'Marwari horse',
        'Morab',
        'Nooitgedachter',
        'North Swedish Horse',
        'Pintabian',
        'Timor Pony',
        'Tuva horse',
        'Venezuelan Criollo horse',
        'Yushu Horse',
      ],
    ],
    [
      [...five, ...duns, 'Perlino Roan'],
      ['Mezen horse', 'Nokota horse', 'Novokirghiz', 'Pryor Mountain Mustang', 'Qatgani'],
    ],
    [[...five, ...silvers], ['Swedish Warmblood']],
    [[...five, ...duns, 'Perlino Roan', ...silvers], ['Waler']],
  ],
};
const creamsOf = landing =>
  colorsByLanding[landing].flatMap(([names, breeds]) =>
    breeds.map(breed => [breed, names.map(name => [name, doubleCreamGenes[name]])]),
  );
const doubleCreams = Object.keys(colorsByLanding).flatMap(creamsOf);
// A coat with two splash genes has the name of its color.
const twoSplashGenes = ['Standard Bay', { SW_SplashWhite: 'SW1/SW1' }];

const { ways, setUp, cleanUp } = waysIn('foal');
const breeds = new Map();
// The profiles of all breeds of the game as the database gives them, which is what every way in reads, and the draws worked
// out from them for the breeds of the list.
let profiles;
let tellingDraws;

beforeAll(async () => {
  const names = doubleCreams.map(([breed]) => breed);
  const roster = [...(await loadBreedSourceRows()).keys()];
  const rows = await prisma.breed.findMany({ where: { name: { in: roster } } });
  rows.forEach(row => breeds.set(row.name, row));
  profiles = Object.fromEntries(rows.map(row => [row.name, row.breedGeneticProfile]));
  tellingDraws = drawsThatTellApart(profiles, names);
  await setUp(breeds.get('Banker horse'));
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(cleanUp, 60000);

describe('the colors only foals could have are sold (Equoria-dklvd)', () => {
  it('has 28 breeds in each landing, and the database row of each is its seed file', () => {
    expect(Object.keys(colorsByLanding).map(landing => creamsOf(landing).length)).toEqual([28, 28]);
    expect(new Set(doubleCreams.map(([breed]) => breed)).size).toBe(56);
    for (const [breed] of doubleCreams) {
      expect([breed, breeds.get(breed)?.breedGeneticProfile]).toEqual([breed, readBreed(breed).profile]);
    }
  });

  it('has draws for each breed that no other breed of the game answers with the same genes', () => {
    const roster = Object.keys(profiles);
    expect(roster).toHaveLength(breedRosterCount);
    const answers = (breed, asked) => tellingDraws[asked].map(draws => genesFrom(profiles[breed], draws).join(' '));
    const pairs = Object.keys(tellingDraws).flatMap(asked =>
      roster.filter(other => other !== asked).map(other => [asked, other]),
    );
    expect(pairs).toHaveLength(56 * (breedRosterCount - 1));
    expect(pairs.filter(([asked, other]) => `${answers(asked, asked)}` === `${answers(other, asked)}`)).toEqual([]);
  });

  it.each(Object.keys(colorsByLanding))(
    'the creation service sells every double cream color of every breed of %s, with the genes of that breed',
    async landing => {
      const way = ways['the creation service'];
      const missing = [];
      for (const [breed, colors] of creamsOf(landing)) {
        // Found for each breed: every special gait of a gaited breed takes two more draws before the genes.
        const before = await drawsBeforeGenes(way, breeds.get(breed));
        const notSold = await colorsNotSold(way, breeds.get(breed), before, colors);
        const wrongGenes = await genesNotOfThisBreed(way, breeds.get(breed), before, tellingDraws[breed]);
        missing.push(...[...notSold, ...wrongGenes].map(row => [breed, ...row]));
      }
      expect(missing).toEqual([]);
    },
    400000,
  );

  const waysAndBreeds = Object.keys(ways).flatMap(wayName => [
    [wayName, 'Banker horse', 'every double cream color, and one with two splash genes', [twoSplashGenes]],
    [wayName, 'Waler', 'every double cream color', []],
  ]);
  it.each(waysAndBreeds)(
    '%s sells a %s in %s',
    async (wayName, breedName, _colors, others) => {
      const breed = breeds.get(breedName);
      const before = await drawsBeforeGenes(ways[wayName], breed);
      const [, creams] = doubleCreams.find(([name]) => name === breedName);
      expect(await colorsNotSold(ways[wayName], breed, before, [...creams, ...others])).toEqual([]);
      expect(await genesNotOfThisBreed(ways[wayName], breed, before, tellingDraws[breedName])).toEqual([]);
    },
    240000,
  );
});
