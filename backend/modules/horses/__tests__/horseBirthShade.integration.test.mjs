/**
 * The shade a horse was born with, kept when it wears a bought one
 * (Equoria-li9s4.3, Q-DESK-1213): what the birth card shows, and what the
 * database itself holds.
 *
 * Real Express app, real database, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';

const rows = schemaRows('TestFixture-li9s43');
afterAll(() => rows.cleanUp(), 60000);

const markings = {
  faceMarking: 'star',
  legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
};

/** A new foal of `breedName`, born in one shade. */
async function foalBorn(breedName, colorName) {
  const owner = await rows.player();
  const breed = await prisma.breed.findUnique({ where: { name: breedName } });
  if (!breed) {
    throw new Error(`Seeded breed "${breedName}" is missing; run npm run seed:breeds.`);
  }
  const phenotype = { colorName, shade: 'standard', ...markings };
  const picture = coatImageUrl(breedName, phenotype);
  const foal = await rows.horse({
    userId: owner.id,
    breedId: breed.id,
    age: 0,
    dateOfBirth: gameCalendarDate(new Date(), 0),
    phenotype,
    ...(picture && { imageUrl: picture }),
  });
  return { owner, foal };
}

/** What a purchase leaves behind. */
async function wearBought(foal, colorName, imageUrl) {
  const { colorName: bornName, shade } = foal.phenotype;
  await prisma.horseBirthShade.create({ data: { horseId: foal.id, colorName: bornName, shade } });
  await prisma.horse.update({
    where: { id: foal.id },
    data: { phenotype: { ...foal.phenotype, colorName, shade: 'standard' }, imageUrl },
  });
}

async function cardOf({ owner, foal }) {
  const token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  const answer = await request(app)
    .get(`/api/v1/horses/${foal.id}/birth-card`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', 'http://localhost:3000');
  expect(answer.status).toBe(200);
  return answer.body.data.card;
}

describe('the birth card of a foal with a bought shade', () => {
  it('shows the shade and the picture of its birth, and otherwise the same card', async () => {
    const breedName = 'American Saddlebred';
    const [born, bought] = ['Golden Bay', 'Copper Bay'].map(colorName => ({
      colorName,
      imageUrl: coatImageUrl(breedName, { colorName }),
    }));
    expect(born.imageUrl).toEqual(expect.any(String));
    expect(bought.imageUrl).toEqual(expect.any(String));
    expect(bought.imageUrl).not.toBe(born.imageUrl);

    const family = await foalBorn(breedName, born.colorName);
    const before = await cardOf(family);
    expect(before).toMatchObject({ ...born, markings });

    await wearBought(family.foal, bought.colorName, bought.imageUrl);
    expect(await cardOf(family)).toEqual(before);
  });

  it('never shows the bought picture under the birth shade when that shade has no picture', async () => {
    const family = await foalBorn('Thoroughbred', 'Golden Bay');
    expect(coatImageUrl('Thoroughbred', { colorName: 'Golden Bay' })).toBeNull();
    await wearBought(family.foal, 'Copper Bay', '/images/bought.webp');
    // No picture of its own: the page then shows the breed's.
    expect(await cardOf(family)).toMatchObject({ colorName: 'Golden Bay', imageUrl: null });
  });
});

describe('the kept birth shade', () => {
  const keep = (horseId, colorName, shade = 'standard') =>
    prisma.horseBirthShade.create({ data: { horseId, colorName, shade } });

  it('is one to a horse, a real horse, and goes with it', async () => {
    const horse = await rows.horse();
    const kept = await keep(horse.id, 'Golden Bay');
    expect(kept).toEqual({ horseId: horse.id, colorName: 'Golden Bay', shade: 'standard' });
    expect(await prismaRejectionOf(keep(horse.id, 'Copper Bay'))).toMatch(/^(P2002|23505)/);
    expect(await prisma.horseBirthShade.findUnique({ where: { horseId: horse.id } })).toEqual(kept);
    expect(await prismaRejectionOf(keep(2147483647, 'Golden Bay'))).toMatch(/^(P2003|23503)/);

    await prisma.horse.delete({ where: { id: horse.id } });
    expect(await prisma.horseBirthShade.count({ where: { horseId: horse.id } })).toBe(0);
  });

  it('never travels with a horse row that did not ask for it', async () => {
    const horse = await rows.horse();
    await keep(horse.id, 'Golden Bay');
    expect(await prisma.horse.findUnique({ where: { id: horse.id } })).not.toHaveProperty('birthShade');
  });
});
