/**
 * The colors that only foals could have come from the store too, through the real ways in (Equoria-dklvd.1, .2 and .3).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in those
 * colors as born foals", because all foundation stock comes from the store. By her answers: the Henson horse, the Marwari horse
 * and the Waler (Q-DESK-1307), the North Swedish Horse (Q-DESK-1308), the Ardennais, the New Forest pony, the Nooitgedachter and
 * the Pónei da Terceira (Q-DESK-1311), chestnut and black in four breeds (Q-DESK-1309), the colored Camarillo White Horse
 * (Q-DESK-1310), two splash genes in four breeds that had one (Q-DESK-1286), and the four two-Cream colors of the Fjord horse
 * (Q-DESK-1308), which is always dun. Each landing adds its breeds. everyFoalColorIsSold.test.mjs proves the same for every breed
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
import { isInBreedRegistry } from '../services/breedRegistryService.mjs';
import { coreLoci } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import {
  colorsNotSold,
  doubleCreamGenes,
  drawsBeforeGenes,
  genesNotOfThisBreed,
  plainColorGenes,
  waysIn,
} from './soldColorsSuite.mjs';

const always = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino'];
const five = [...always, 'Smoky Cream'];
const duns = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const silvers = ['Silver Perlino', 'Silver Smoky Cream'];
const blacks = ['Nonfading Black', 'Fading Black'];
const chestnuts = ['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(shade => `${shade} Chestnut`);
// A coat with two splash genes has the name of its color.
const twoSplashGenes = ['Standard Bay', { SW_SplashWhite: 'SW1/SW1' }];
// A Seal Perlino with Dun has no name of its own, and a Fjord horse always has Dun.
const dunSealPerlino = ['Seal Perlino', { ...doubleCreamGenes['Seal Perlino'], D_Dun: ['D/nd2', 'D/nd1'] }];
/** For each landing the new colors (a name, or a name with its genes), and the breeds that sell them. */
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
  'rare base colors': [
    [blacks, ['Angevin horse']],
    [chestnuts, ['Nonius']],
    [[...chestnuts, 'Red Dun', 'Red Roan', 'Red Dun Roan'], ['Orlov-Rostopchin']],
    [[...blacks, 'Grulla'], ['Skyros Pony']],
    [Object.keys(plainColorGenes).filter(name => !/Grulla|Red Dun|Red Roan/.test(name)), ['Camarillo White Horse']],
    [[twoSplashGenes], ['Aegidienberger', 'Falabella', 'Icelandic horse', 'Trakehner']],
  ],
  // The Heck horse and the Camargue horse of this landing sell no new color: only their foals changed.
  'foals keep dun and grey': [[[...duns, dunSealPerlino], ['Fjord horse']]],
};
const colorGenes = { ...doubleCreamGenes, ...plainColorGenes };
const withGenes = color => (Array.isArray(color) ? color : [color, colorGenes[color]]);
const colorsOf = landing =>
  colorsByLanding[landing].flatMap(([colors, breeds]) => breeds.map(breed => [breed, colors.map(withGenes)]));
const soldColors = Object.keys(colorsByLanding).flatMap(colorsOf);

/** Makes every color, says what did not come, and checks who is in the breed's registry: every horse but a colored Camarillo. */
async function notSoldOrRegistered(way, breed, before, colors) {
  const registered = [];
  const missing = await colorsNotSold(way, breed, before, colors, (name, horse) =>
    registered.push([name, isInBreedRegistry(horse)]),
  );
  const isRegistered = name => breed.name !== 'Camarillo White Horse' || name === 'Dominant White';
  expect([breed.name, registered]).toEqual([breed.name, colors.map(([name]) => [name, isRegistered(name)])]);
  return missing;
}

const { ways, setUp, cleanUp } = waysIn('foal');
const breeds = new Map();
// The profiles of all breeds of the game as the database gives them, which is what every way in reads, and the draws worked
// out from them for the breeds of the list.
let profiles;
let tellingDraws;

beforeAll(async () => {
  const names = soldColors.map(([breed]) => breed);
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
  it('has 28, 28, 9 and 1 breeds in its landings, and the database row of each is its seed file', () => {
    expect(Object.keys(colorsByLanding).map(landing => colorsOf(landing).length)).toEqual([28, 28, 9, 1]);
    expect(new Set(soldColors.map(([breed]) => breed)).size).toBe(66);
    // Every color has its genes: a name without them would ask for a plain bay.
    expect(soldColors.flatMap(([, colors]) => colors).filter(([, genes]) => !genes)).toEqual([]);
    for (const [breed] of soldColors) {
      expect([breed, breeds.get(breed)?.breedGeneticProfile]).toEqual([breed, readBreed(breed).profile]);
    }
  });

  // The other two breeds with two splash genes have a coat test of their own.
  it.each([
    ['Aegidienberger', { 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 }],
    ['Falabella', { 'n/n': 0.98, 'SW1/n': 0.019, 'SW1/SW1': 0.001 }],
  ])('sells the %s with two splash genes at its share', (breed, weights) => {
    const { allowedAlleles, alleleWeights } = breeds.get(breed).breedGeneticProfile;
    expect(allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(alleleWeights.SW_SplashWhite).toEqual(weights);
  });

  // The Fjord horse has no coat test of its own. Every horse its weights can give, through the real namer; the shares are
  // worked out by hand from the weights of Extension, Agouti and Cream.
  it('sells the Fjord horse in twelve dun colors, each at its share', () => {
    const { alleleWeights } = breeds.get('Fjord horse').breedGeneticProfile;
    const everyHorse = coreLoci.reduce(
      (horses, locus) =>
        horses.flatMap(([genes, share]) =>
          Object.entries(alleleWeights[locus])
            .filter(([, weight]) => weight > 0)
            .map(([pair, weight]) => [{ ...genes, [locus]: pair }, share * weight]),
        ),
      [[{}, 100]],
    );
    expect(everyHorse).toHaveLength(3 * 8 * 3 * 3);
    const shares = {};
    for (const [genes, share] of everyHorse) {
      const names = [0, 0.25, 0.5, 0.75, 0.999].map(
        draw => calculateBreedPhenotype(genes, breeds.get('Fjord horse').breedGeneticProfile, () => draw).colorName,
      );
      expect(new Set(names).size).toBe(1);
      shares[names[0]] = (shares[names[0]] ?? 0) + share;
    }
    const expected = {
      'Bay Dun': 73.416,
      'Seal Dun': 9.614,
      'Red Dun': 4.6,
      Grulla: 4.37,
      Dunskin: 6.24834,
      'Seal Brown Dunskin': 0.818235,
      Dunalino: 0.3915,
      'Smoky Grulla': 0.371925,
      'Perlino Dun': 0.13566,
      'Seal Perlino': 0.017765,
      'Cremello Dun': 0.0085,
      'Smoky Cream Dun': 0.008075,
    };
    expect(Object.keys(shares).sort()).toEqual(Object.keys(expected).sort());
    for (const [name, share] of Object.entries(expected)) {
      expect([name, shares[name].toFixed(8)]).toEqual([name, share.toFixed(8)]);
    }
  });

  it('has draws for each breed that no other breed of the game answers with the same genes', () => {
    const roster = Object.keys(profiles);
    expect(roster).toHaveLength(breedRosterCount);
    const answers = (breed, asked) => tellingDraws[asked].map(draws => genesFrom(profiles[breed], draws).join(' '));
    const pairs = Object.keys(tellingDraws).flatMap(asked =>
      roster.filter(other => other !== asked).map(other => [asked, other]),
    );
    expect(pairs).toHaveLength(66 * (breedRosterCount - 1));
    expect(pairs.filter(([asked, other]) => `${answers(asked, asked)}` === `${answers(other, asked)}`)).toEqual([]);
  });

  it.each(Object.keys(colorsByLanding))(
    'the creation service sells every new color of every breed of %s, with the genes of that breed',
    async landing => {
      const way = ways['the creation service'];
      const missing = [];
      for (const [breed, colors] of colorsOf(landing)) {
        // Found for each breed: every special gait of a gaited breed takes two more draws before the genes.
        const before = await drawsBeforeGenes(way, breeds.get(breed));
        const notSold = await notSoldOrRegistered(way, breeds.get(breed), before, colors);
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
    [wayName, 'Camarillo White Horse', 'white, and in every plain color', []],
    [wayName, 'Skyros Pony', 'black and Grulla', []],
    [wayName, 'Orlov-Rostopchin', 'every chestnut, and with Dun and Roan', []],
    [wayName, 'Trakehner', 'bay with two splash genes', []],
    [wayName, 'Fjord horse', 'every double cream color, always with Dun', []],
  ]);
  it.each(waysAndBreeds)(
    '%s sells a %s in %s',
    async (wayName, breedName, _colors, others) => {
      const breed = breeds.get(breedName);
      const before = await drawsBeforeGenes(ways[wayName], breed);
      const [, colors] = soldColors.find(([name]) => name === breedName);
      expect(await notSoldOrRegistered(ways[wayName], breed, before, [...colors, ...others])).toEqual([]);
      expect(await genesNotOfThisBreed(ways[wayName], breed, before, tellingDraws[breedName])).toEqual([]);
    },
    240000,
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
