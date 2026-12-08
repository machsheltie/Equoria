/**
 * foalHalterAgeLimit.integration.test.mjs (Equoria-szhht)
 *
 * The Foal Halter is "sized for young horses": the shop item states
 * `ageRestriction: 2` and the shop card shows it as "≤ 2 yrs". No owner ruling
 * sets another number, so the stated limit is the rule: the equip path refuses
 * it on a horse older than 2 (game years, the live age that the other age gates
 * read), inside the equip transaction, and nothing changes. Other halters have
 * no age limit.
 *
 * Real DB, real routes via supertest, scoped fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../../utils/horseAge.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const horseIds = [];

let user;
let token;
let twoYearOld;
let threeYearOld;
let birthdayPending;

const halterRecord = (id, itemId, name) => ({
  id,
  itemId,
  category: 'halter',
  name,
  bonus: '+2 presentation in Conformation Shows',
  quantity: 1,
  origin: 'shop',
  equippedToHorseId: null,
  equippedToHorseName: null,
});

async function post(path, body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const readInventory = async () =>
  (await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } })).settings.inventory;
const readTack = async horseId =>
  (await prisma.horse.findUnique({ where: { id: horseId }, select: { tack: true } })).tack;

async function makeHorse(tag, label, age, dateOfBirth) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-szhht-${label}-${tag}`,
      sex: 'Filly',
      dateOfBirth,
      age,
      userId: user.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `foalhalter-${tag}@test.com`,
      username: `foalhalter${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Foal',
      lastName: 'Halter',
      money: 0,
      settings: {
        inventory: [
          halterRecord('foal-halter-a', 'foal-halter', 'Foal Halter'),
          halterRecord('foal-halter-b', 'foal-halter', 'Foal Halter'),
          halterRecord('leather-halter-a', 'leather-halter', 'Leather Halter'),
        ],
      },
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  twoYearOld = await makeHorse(tag, 'two', 2, birthDateForAge(2));
  threeYearOld = await makeHorse(tag, 'three', 3, birthDateForAge(3));
  // Turned 3 today; the nightly birthday job has not written the new age yet.
  birthdayPending = await makeHorse(tag, 'birthday', 2, birthDateForAge(3));
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('the Foal Halter fits horses aged 2 or under (Equoria-szhht)', () => {
  it('is refused on a 3-year-old, and nothing changes', async () => {
    const before = await readInventory();
    const res = await post('/api/v1/inventory/equip', {
      inventoryItemId: 'foal-halter-a',
      horseId: threeYearOld.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('The Foal Halter only fits horses aged 2 or under.');
    expect(await readInventory()).toEqual(before);
    expect(await readTack(threeYearOld.id)).toEqual(threeYearOld.tack);
  });

  it('is refused on a horse whose third birthday is today, before the nightly job writes it', async () => {
    const res = await post('/api/v1/inventory/equip', {
      inventoryItemId: 'foal-halter-a',
      horseId: birthdayPending.id,
    });
    expect(res.status).toBe(400);
    expect((await readTack(birthdayPending.id))?.halter).toBeUndefined();
  });

  it('goes on a 2-year-old', async () => {
    const res = await post('/api/v1/inventory/equip', {
      inventoryItemId: 'foal-halter-b',
      horseId: twoYearOld.id,
    });
    expect(res.status).toBe(200);
    expect((await readTack(twoYearOld.id)).halter).toBe('foal-halter');
    const record = (await readInventory()).find(r => r.id === 'foal-halter-b');
    expect(record.equippedToHorseId).toBe(twoYearOld.id);
  });

  it('a Leather Halter has no age limit', async () => {
    const res = await post('/api/v1/inventory/equip', {
      inventoryItemId: 'leather-halter-a',
      horseId: threeYearOld.id,
    });
    expect(res.status).toBe(200);
    expect((await readTack(threeYearOld.id)).halter).toBe('leather-halter');
  });
});
