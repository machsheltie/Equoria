/**
 * New American Miniature Horses can come in every color a foal of the breed can have (Equoria-qjrqr).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in
 * those colors as born foals", because all foundation stock comes from the store. The fifteen colors she named need two
 * Creams. Fewspot Leopard and Snowcap need two copies of the leopard gene and fall under the same rule.
 *
 * Each color is made through the three real ways a new horse comes into the game: soldColorsSuite.mjs says how.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { colorsNotSold, doubleCreamGenes, drawsBeforeGenes, waysIn } from './soldColorsSuite.mjs';

const breedName = 'American Miniature Horse';
const twoCreams = { Cr_Cream: 'Cr/Cr' };
const dun = { D_Dun: 'D/nd2' };
const silver = { Z_Silver: 'Z/n' };
const champagne = { Ch_Champagne: 'Ch/n' };
const twoLeopards = { LP_LeopardComplex: 'LP/LP' };

/** Every color, with the genes that make it: the eleven double creams without Champagne first. */
const colors = [
  ...Object.entries(doubleCreamGenes),
  ['Ivory Champagne', { ...twoCreams, ...champagne }],
  ['Ivory Dun Champagne', { ...twoCreams, ...champagne, ...dun }],
  ['Silver Ivory Champagne', { ...twoCreams, ...champagne, ...silver }],
  ['Silver Ivory Dun Champagne', { ...twoCreams, ...champagne, ...silver, ...dun }],
  ['Fewspot Leopard', { ...twoLeopards, PATN1_Pattern1: 'PATN1/patn1' }],
  ['Snowcap', twoLeopards],
];

const { ways, setUp, cleanUp } = waysIn('mini');
let breed;

beforeAll(async () => {
  breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
  await setUp(breed);
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(cleanUp, 60000);

describe('every color of the American Miniature Horse is sold (Equoria-qjrqr)', () => {
  it('the database row is the seed file', () => {
    expect(breed.breedGeneticProfile).toEqual(readBreed(breedName).profile);
  });

  it('asks for fifteen double cream colors and two leopards', () => {
    expect(colors).toHaveLength(17);
  });

  it.each(Object.keys(ways))(
    '%s gives a horse in each of the fifteen colors, a Fewspot Leopard and a Snowcap',
    async wayName => {
      const before = await drawsBeforeGenes(ways[wayName], breed);
      expect(await colorsNotSold(ways[wayName], breed, before, colors)).toEqual([]);
    },
    240000,
  );
});
// Named for one wide run, never to land (Equoria-dklvd.3).
