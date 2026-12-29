/**
 * A leopard foal's pattern through the real foaling and horse-page routes (Equoria-2shnm, owner
 * ruling Q-DESK-1252): it fits what the parents passed on, it is stored once and read back the
 * same, the parents keep their coats, and no answer tells a player of the family's lean.
 *
 * Real database, real app, real auth. Fixtures are this file's own, removed by id.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createLeopardOwner, createLeopardParent, readyToFoal } from './leopardFamilyFixtures.mjs';

const tag = randomBytes(5).toString('hex');
const prefix = `TestFixture-leopard2shnm-${tag}`;
const twoCopyNames = [
  'Snowcap',
  'Fewspot Leopard',
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
const cleanup = createCleanupTracker();
let owner;
let token;
let sire;
let breedId;
const mares = [];
const coat = { id: true, name: true, phenotype: true, colorGenotype: true, imageUrl: true };
const stored = id => prisma.horse.findUnique({ where: { id }, select: coat });

beforeAll(async () => {
  const breed = await prisma.breed.findUnique({ where: { name: 'Appaloosa' }, select: { id: true } });
  if (!breed) {
    throw new Error('Seeded breed "Appaloosa" is missing; seed the breeds first.');
  }
  owner = await createLeopardOwner(tag);
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  breedId = breed.id;
  const family = { breedId, userId: owner.id };
  sire = await createLeopardParent({
    ...family,
    name: `${prefix}-Sire`,
    sex: 'Stallion',
    colorName: 'Fewspot Leopard',
  });
  for (let i = 0; i < 3; i++) {
    mares.push(
      // A Leopard with two copies cannot be made any more; this mare has the name from before.
      await createLeopardParent({
        ...family,
        name: `${prefix}-Mare${i}`,
        sex: 'Mare',
        colorName: 'Leopard',
        extra: readyToFoal(sire.id, `${prefix}-Foal${i}`),
      }),
    );
  }
}, 60000);

afterAll(async () => {
  if (owner) {
    const mine = { userId: owner.id };
    cleanup.add(() => prisma.notification.deleteMany({ where: mine }), 'notifications');
    cleanup.add(() => prisma.horse.deleteMany({ where: { ...mine, age: 0 } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany({ where: mine }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }
  await cleanup.run();
}, 60000);

describe('a leopard foal through the real routes', () => {
  it('is born with a fitting pattern, keeps it, and leaves its parents as they were', async () => {
    const parentIds = [sire.id, ...mares.map(mare => mare.id)];
    const parentsBefore = await Promise.all(parentIds.map(stored));
    for (const mare of mares) {
      const { foal } = await createFoalFromPregnancy({ damId: mare.id, options: {} });
      const born = await stored(foal.id);
      expect(born.colorGenotype.LP_LeopardComplex).toBe('LP/LP');
      expect(twoCopyNames).toContain(born.phenotype.colorName);
      // Both parents show much white beyond their genes, and the foal keeps that for its own foals.
      expect(born.phenotype.familyWhite).toBe(1);

      for (let look = 0; look < 2; look++) {
        const res = await request(app)
          .get(`/api/v1/horses/${foal.id}`)
          .set('Authorization', `Bearer ${token}`)
          .set('Origin', 'http://localhost:3000');
        expect(res.status).toBe(200);
        expect(res.body.data.phenotype.colorName).toBe(born.phenotype.colorName);
        expect(res.body.data.phenotype.shade).toBe(born.phenotype.shade);
        const sent = JSON.stringify(res.body);
        for (const hidden of ['familyWhite', 'LP_LeopardComplex', 'PATN1', 'appearanceTendencies']) {
          expect(sent).not.toContain(hidden);
        }
      }
      expect(await stored(foal.id)).toEqual(born);
    }
    expect(await Promise.all(parentIds.map(stored))).toEqual(parentsBefore);
  }, 60000);
  it('made by the horse-creation service gets its family’s lean as well', async () => {
    const { status } = await createHorseFromRequest(
      { breedId, name: `${prefix}-Made`, sex: 'Mare', age: 0, sireId: sire.id, damId: mares[0].id },
      owner.id,
    );
    expect(status).toBe(201);
    const made = await prisma.horse.findFirst({
      where: { userId: owner.id, name: `${prefix}-Made` },
      select: coat,
    });
    expect(made.colorGenotype.LP_LeopardComplex).toBe('LP/LP');
    expect(twoCopyNames).toContain(made.phenotype.colorName);
    expect(made.phenotype.familyWhite).toBe(1);
  }, 60000);
});
