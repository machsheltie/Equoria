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
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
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
const mares = [];
const coat = { id: true, name: true, phenotype: true, colorGenotype: true, imageUrl: true };
const stored = id => prisma.horse.findUnique({ where: { id }, select: coat });

/** A parent with two copies of the leopard gene and a pattern name from before the ruling. */
async function leopardParent(label, sex, colorName, breedId, extra = {}) {
  const { colorGenotype, phenotype } = fixtureColor();
  const data = await testHorseData(prisma, {
    name: `${prefix}-${label}`,
    sex,
    age: 5,
    dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
    breedId,
    userId: owner.id,
    healthStatus: 'Good',
    colorGenotype: {
      ...colorGenotype,
      G_Gray: 'g/g',
      W_DominantWhite: 'w/w',
      BR1_Brindle1: 'n/n',
      LP_LeopardComplex: 'LP/LP',
      PATN1_Pattern1: 'patn1/patn1',
    },
    phenotype: { ...phenotype, colorName, shade: 'standard', isGrey: false, isWhite: false, isAppaloosa: true },
    ...extra,
  });
  return prisma.horse.create({ data });
}

beforeAll(async () => {
  const breed = await prisma.breed.findUnique({ where: { name: 'Appaloosa' }, select: { id: true } });
  if (!breed) {
    throw new Error('Seeded breed "Appaloosa" is missing; seed the breeds first.');
  }
  owner = await prisma.user.create({
    data: {
      email: `leopard-${tag}@test.invalid`,
      username: `leopard${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Leopard',
      lastName: 'Fixture',
      emailVerified: true,
    },
  });
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  sire = await leopardParent('Sire', 'Stallion', 'Fewspot Leopard', breed.id);
  for (let i = 0; i < 3; i++) {
    mares.push(
      // A Leopard with two copies cannot be made any more; this mare has the name from before.
      await leopardParent(`Mare${i}`, 'Mare', 'Leopard', breed.id, {
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sire.id,
        pendingFoalName: `${prefix}-Foal${i}`,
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
});
