/**
 * GET /premium-shop/horses/:id/shades (Equoria-li9s4.4; Q-DESK-1206, Q-DESK-1210, Q-DESK-1221):
 * the shades a player is offered for a horse of a real breed, and all that the answer holds.
 *
 * Real Express app, real database, seeded breeds, no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';

const rows = schemaRows('TestFixture-li9s44');
let owner;
beforeAll(async () => {
  owner = await rows.player();
}, 60000);
afterAll(() => rows.cleanUp(), 60000);

async function horseOf(breedName, colorName) {
  const breed = await prisma.breed.findUnique({ where: { name: breedName } });
  if (!breed) {
    throw new Error(`Seeded breed "${breedName}" is missing; run npm run seed:breeds.`);
  }
  return rows.horse({
    userId: owner.id,
    breedId: breed.id,
    phenotype: { colorName, shade: 'standard' },
  });
}

function ask(horseId, player = owner) {
  const call = request(app).get(`/api/v1/premium-shop/horses/${horseId}/shades`).set('Origin', 'http://localhost:3000');
  if (!player) {
    return call;
  }
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  return call.set('Authorization', `Bearer ${token}`);
}

async function offeredNames(breedName, colorName) {
  const answer = await ask((await horseOf(breedName, colorName)).id);
  expect(answer.status).toBe(200);
  return answer.body.data.shades.map(shade => shade.colorName);
}

describe('the shades offered for a horse', () => {
  it('are the other shades of its color, each as name and picture and nothing else', async () => {
    const answer = await ask((await horseOf('Morgan', 'Golden Bay')).id);
    expect(answer.status).toBe(200);
    // The whole answer: a weight, a gene or a shade key anywhere in it fails here.
    expect(answer.body).toEqual({
      success: true,
      data: {
        shades: [
          { colorName: 'Standard Bay', imageUrl: '/images/breeds/morgan/standardbay.webp' },
          { colorName: 'Mahogany Bay', imageUrl: '/images/breeds/morgan/mahoganybay.webp' },
          { colorName: 'Blood Bay', imageUrl: '/images/breeds/morgan/bloodbay.webp' },
          { colorName: 'Copper Bay', imageUrl: '/images/breeds/morgan/copperbay.webp' },
          { colorName: 'Honey Bay', imageUrl: '/images/breeds/morgan/honeybay.webp' },
        ],
      },
    });
  });

  it.each([
    ['Liver Chestnut', ['Standard Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Light Chestnut', 'Golden Chestnut']],
    ['Fading Black', ['Nonfading Black']],
    [
      'Golden Palomino',
      ['Classic Palomino', 'Light Palomino', 'Dark Palomino', 'Chocolate Palomino', 'Isabella Palomino'],
    ],
    ['Copper Buckskin', ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin']],
    [
      'Dark Seal Brown',
      ['Standard Seal Brown', 'Light Seal Brown', 'Black Seal Brown', 'Mahogany Seal Brown', 'Chocolate Seal Brown'],
    ],
    ['Dapple Grey', ['Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey']],
  ])('a %s Morgan stays within its color', async (colorName, offered) => {
    expect(await offeredNames('Morgan', colorName)).toEqual(offered);
  });

  it.each([
    ['Wild Bay', 'Morgan'],
    ['Seal Buckskin', 'Morgan'],
    ['Wild Buckskin', 'Morgan'],
    ['Bay Roan', 'Morgan'],
    ['Bay Dun', 'Morgan'],
    ['Silver Bay', 'Morgan'],
    ['Cremello', 'Morgan'],
    ['Gold Champagne', 'American Saddlebred'],
    ['Dominant White', 'American Saddlebred'],
    ['Golden Bay', 'Thoroughbred'], // a breed without shade pictures
  ])('a %s %s is offered nothing', async (colorName, breedName) => {
    expect(await offeredNames(breedName, colorName)).toEqual([]);
  });

  it('are only read: the horse stays as it was', async () => {
    const horse = await horseOf('Morgan', 'Steel Grey');
    const stored = () => prisma.horse.findUnique({ where: { id: horse.id } });
    const before = await stored();
    expect((await ask(horse.id)).body.data.shades).toHaveLength(5);
    expect(await stored()).toEqual(before);
  });
});

describe('who may ask', () => {
  it("answers the same for another player's horse as for one that does not exist", async () => {
    const horse = await horseOf('Morgan', 'Golden Bay');
    const other = await ask(horse.id, await rows.player());
    const missing = await ask(2147483647);
    expect(other.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(missing.status).toBe(404);
  });

  it('needs a signed-in player and a real horse number', async () => {
    const horse = await horseOf('Morgan', 'Golden Bay');
    expect((await ask(horse.id, null)).status).toBe(401);
    expect((await ask('copper')).status).toBe(400);
  });
});
