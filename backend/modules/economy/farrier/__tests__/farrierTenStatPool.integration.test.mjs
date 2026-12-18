/**
 * farrierTenStatPool.integration.test.mjs (Equoria-10u77.4)
 *
 * Owner ruling 2026-12-08 (CHAT-1208-TEN-STAT): a horse has ten stats. The weekly "Shoe horse"
 * (+1 to one random stat, Equoria-zmqzf) draws only from those ten: a retired boldness is
 * never raised, however the random draw falls. Weekly limit, fee and +1 size are unchanged.
 *
 * Real DB, real route via supertest; only the random source is steered.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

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
const select = Object.fromEntries(tenStats.map(k => [k, true]));
// The numeric boldness stat is no longer a Horse field (Equoria-3z7ew), so the stored column is read
// with raw SQL: it proves a shoeing never raises the retired stat.
const storedBoldness = async id => {
  const rows = await prisma.$queryRaw`SELECT "boldness" FROM "horses" WHERE "id" = ${id}`;
  return rows[0].boldness;
};

const cleanup = createCleanupTracker();
let user;
let token;

afterEach(() => jest.restoreAllMocks());
// Horses are queued as they are made; the user goes last (Horse.userId is onDelete Restrict).
afterAll(() => {
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  return cleanup.run();
}, 60000);

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tenstat-farrier-${tag}@test.com`,
      username: `tenstatfarrier${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Ten',
      lastName: 'Farrier',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
}, 30000);

async function makeHorse(i) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-TenStatFarrier-${i}-${randomBytes(3).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-01-01'),
      age: 6,
      userId: user.id,
    }),
  });
  // Horses go before the user (Horse.userId is onDelete Restrict): queue ahead of the user step.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), `horse ${i}`);
  return horse;
}

describe('farrier shoeing draws from the ten stats only', () => {
  it('no random draw raises boldness; exactly one of the ten stats gains 1', async () => {
    const draws = [];
    for (let r = 0; r < 1; r += 0.05) {
      draws.push(r);
    }
    draws.push(0.999);
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });

    for (const [i, draw] of draws.entries()) {
      const horse = await makeHorse(i);
      const before = await prisma.horse.findUnique({ where: { id: horse.id }, select });
      const boldnessBefore = await storedBoldness(horse.id);
      const spy = jest.spyOn(Math, 'random').mockReturnValue(draw);
      let res;
      try {
        res = await request(app)
          .post('/api/v1/farrier/shoe-horse')
          .set('Origin', ORIGIN)
          .set('Authorization', `Bearer ${token}`)
          .set('Cookie', csrf.cookieHeader)
          .set('X-CSRF-Token', csrf.csrfToken)
          .send({ horseId: horse.id });
      } finally {
        spy.mockRestore();
      }
      expect(res.status).toBe(200);
      const after = await prisma.horse.findUnique({ where: { id: horse.id }, select });
      expect(await storedBoldness(horse.id)).toBe(boldnessBefore);
      const raised = tenStats.filter(k => after[k] === before[k] + 1);
      expect(raised).toHaveLength(1);
      expect(tenStats.filter(k => after[k] !== before[k])).toEqual(raised);
    }
  }, 120000);
});
