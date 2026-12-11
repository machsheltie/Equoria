/**
 * The player's own avatar rides in GET /auth/profile (Equoria-e31ko.1, design R-02).
 *
 * Real route, real equoria_test database. The profile carries her stored document
 * as-is (entry ids included, like GET /avatar), and null until she has saved one.
 * It adds nothing else and does not move any existing key.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const PREFIX = 'TestFixture-e31ko-profile';

// Written straight to the column: this route only reads the stored document back.
const storedLook = () => ({
  version: 1,
  base: 'tbase1',
  skinTone: 'tskin1',
  eyeColor: 'teye01',
  hairStyle: 'thair1',
  hairLength: 'tlen01',
  hairColor: 'thcol1',
  outfit: {
    shirt: { item: 'tshirt', color: 'tcol01', entry: null },
    legwear: null,
    boots: null,
    jacket: { item: 'tshow1', color: 'tcol02', entry: 'owned-entry-id' },
    gloves: null,
    headwear: null,
    eyewear: null,
  },
});

async function makePlayer(avatar) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `e31ko_${suffix}`,
      email: `${PREFIX}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Avatar',
      lastName: 'Profile',
      money: 1000,
      ...(avatar ? { avatar } : {}),
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

const getProfile = token => request(app).get('/api/v1/auth/profile').set('Authorization', `Bearer ${token}`);

describe('GET /auth/profile carries her own avatar (Equoria-e31ko.1)', () => {
  const cleanup = createCleanupTracker();
  afterEach(() => cleanup.run());

  it('returns null when she has not saved one', async () => {
    const { user, token } = await makePlayer();
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

    const res = await getProfile(token);
    expect(res.status).toBe(200);
    expect(res.body.data.user.avatar).toBeNull();
    expect(res.body.data.user.username).toBe(user.username);
  }, 60000);

  it('returns her stored document exactly, and only hers', async () => {
    const look = storedLook();
    const mine = await makePlayer(look);
    const other = await makePlayer();
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [mine.user.id, other.user.id] } } }), 'users');

    const res = await getProfile(mine.token);
    expect(res.status).toBe(200);
    expect(res.body.data.user.avatar).toEqual(look);

    const otherRes = await getProfile(other.token);
    expect(otherRes.body.data.user.avatar).toBeNull();
  }, 60000);
});
