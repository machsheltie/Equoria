/**
 * allocateStatTenStats.integration.test.mjs (Equoria-10u77.4)
 *
 * Owner ruling 2026-12-08 (CHAT-1208-TEN-STAT): a horse has ten stats; numeric Boldness and
 * Endurance are retired. A Horse Points allocation that names either gets an explicit 400
 * (never a silent remap to another stat), spends nothing, and leaves every stat alone. The
 * ten active stats still allocate exactly as before (one point, +1).
 *
 * Real DB, real route via supertest, scoped fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { allocateStatPoint } from '../services/horseXpModelService.mjs';

const ORIGIN = 'http://localhost:3000';
const tenStats = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];

const cleanup = createCleanupTracker();
let user;
let token;
let horse;

async function allocate(statName) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(`/api/v1/horses/${horse.id}/allocate-stat`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ statName });
}

// The numeric boldness stat is no longer a Horse field (Equoria-3z7ew), so the stored column is read
// with raw SQL: it proves an allocation never raises the retired stat.
const storedBoldness = async id => {
  const rows = await prisma.$queryRaw`SELECT "boldness" FROM "horses" WHERE "id" = ${id}`;
  return rows[0].boldness;
};

const snapshot = async () => ({
  ...(await prisma.horse.findUnique({
    where: { id: horse.id },
    select: { availableStatPoints: true, ...Object.fromEntries(tenStats.map(k => [k, true])) },
  })),
  boldness: await storedBoldness(horse.id),
});

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  const tag = randomBytes(6).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tenstat-alloc-${tag}@test.com`,
      username: `tenstatalloc${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Ten',
      lastName: 'Stat',
      money: 1000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-TenStatAlloc-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2020-01-01'),
      age: 5,
      userId: user.id,
      availableStatPoints: 30,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('allocate-stat names a retired stat (Equoria-10u77.4)', () => {
  for (const retired of ['boldness', 'endurance']) {
    it(`${retired}: explicit 400 naming the ten stats, nothing spent, nothing remapped`, async () => {
      const before = await snapshot();
      const res = await allocate(retired);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain(retired);
      expect(res.body.error).toMatch(/no longer/i);
      expect(res.body.error).not.toMatch(/boldness, flexibility/);

      expect(await snapshot()).toEqual(before);
    });

    it(`${retired}: the model refuses it too and spends nothing`, async () => {
      const before = await snapshot();
      const result = await allocateStatPoint(horse.id, retired);
      expect(result.success).toBe(false);
      expect(result.error).toContain(retired);
      expect(await snapshot()).toEqual(before);
    });
  }
});

describe('allocate-stat for the ten active stats is unchanged', () => {
  for (const stat of tenStats) {
    it(`${stat}: spends one point and adds one`, async () => {
      const before = await snapshot();
      const res = await allocate(stat);
      expect(res.status).toBe(200);
      const after = await snapshot();
      expect(after[stat]).toBe(before[stat] + 1);
      expect(after.availableStatPoints).toBe(before.availableStatPoints - 1);
      expect(after.boldness).toBe(before.boldness);
    });
  }
});
