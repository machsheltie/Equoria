/**
 * The horse page read names each worn piece of tack (Equoria-67wi8).
 *
 * The Tack tab showed each slot's stored id ("show-halter"); players never see
 * a code name (owner ruling 2026-10-23). GET /horses/:id now sends `tackNames`,
 * slot -> authored name, read from the one tack catalogue (legacy aliases
 * included) or, for a Leathersmith item, the recipe that made it. An id
 * neither knows is left out, so the page shows its own authored fallback
 * instead of the id.
 *
 * Real DB, real HTTP, real catalogue and recipes. Id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const prefix = 'TestFixture-67wi8-tackNames';
const origin = 'http://localhost:3000';
const run = randomBytes(5).toString('hex');

const cleanup = createCleanupTracker();
const horseIds = [];
let owner;
let horse;

const wornTack = {
  saddle: 'all-purpose-harness',
  bridle: 'figure-eight-bridle',
  halter: 'crafted-basic-halter',
  leadRope: 'show-lead-rope',
  saddlePad: 'memory-foam-pad',
  breastplate: 'retired-mystery-breastplate',
  decorations: ['show-ribbon'],
};

const token = () => generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
const get = path => request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token()}`);

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${run}`,
      email: `${prefix}-${run}@example.com`.toLowerCase(),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Tack',
      lastName: 'Names',
      money: 0,
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'owner');

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${run}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 8,
      userId: owner.id,
      tack: wornTack,
    }),
    select: { id: true },
  });
  horseIds.push(horse.id);
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('GET /horses/:id names worn tack (Equoria-67wi8)', () => {
  it('sends each known item by its authored name and leaves an unknown id out', async () => {
    const res = await get(`/api/v1/horses/${horse.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.tack).toEqual(wornTack);
    expect(res.body.data.tackNames).toEqual({
      saddle: 'All Purpose Harness',
      // A retired shared bridle reads as the one-discipline bridle it became.
      bridle: 'Show Jumping Bridle',
      halter: 'Handcrafted Halter',
      leadRope: 'Show Lead Rope',
      saddlePad: 'Memory Foam Saddle Pad',
    });
  });

  it('a horse wearing nothing has no names', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { tack: {} } });
    const res = await get(`/api/v1/horses/${horse.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.tackNames).toEqual({});
  });
});
