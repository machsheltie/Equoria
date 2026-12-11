/**
 * The player's own crest rides in GET /auth/profile (Equoria-e31ko.2 slice 5, design CR-02).
 *
 * Real route, real equoria_test database. The profile carries the same public rendering
 * projection as GET /crest (never the raw column; the seven opaque option ids only), null until she has
 * a crest, and only her own. It leaves the avatar and stable name where they are.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const PREFIX = 'TestFixture-e31ko2-profile';

// Written straight to the column: this route only reads the stored document back.
const storedCrest = () => ({
  version: 1,
  shape: 'tshap1',
  fieldPattern: 'tplan1',
  emblem: 'temb01',
  crestColor: 'tnavy1',
  borderColor: 'tgold1',
  textColor: 'tivor1',
  bannerCut: 'tcut01',
});

async function makePlayer(stableCrest) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `e31ko2_${suffix}`,
      email: `${PREFIX}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Crest',
      lastName: 'Profile',
      money: 1000,
      ...(stableCrest ? { stableCrest } : {}),
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

const getProfile = token => request(app).get('/api/v1/auth/profile').set('Authorization', `Bearer ${token}`);

describe('GET /auth/profile carries her own crest (Equoria-e31ko.2, CR-02)', () => {
  const cleanup = createCleanupTracker();
  afterEach(() => cleanup.run());

  it('returns null when she has no crest yet, and leaves avatar and stableName in place', async () => {
    const { user, token } = await makePlayer();
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

    const res = await getProfile(token);
    expect(res.status).toBe(200);
    expect(res.body.data.user.crest).toBeNull();
    expect(res.body.data.user).toHaveProperty('avatar');
    expect(res.body.data.user).toHaveProperty('stableName');
  }, 60000);

  it('returns the public projection of her stored crest, and only hers', async () => {
    const mine = await makePlayer(storedCrest());
    const other = await makePlayer();
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [mine.user.id, other.user.id] } } }), 'users');

    const res = await getProfile(mine.token);
    expect(res.status).toBe(200);
    expect(res.body.data.user.crest).toEqual(storedCrest());
    expect(res.body.data.user).not.toHaveProperty('stableCrest');

    const otherRes = await getProfile(other.token);
    expect(otherRes.body.data.user.crest).toBeNull();
  }, 60000);

  it('never copies a key the projection does not name (a stray stored key stays private)', async () => {
    const stored = { ...storedCrest(), grantId: 'secret-grant-ref', userId: 'someone-else' };
    const mine = await makePlayer(stored);
    cleanup.add(() => prisma.user.delete({ where: { id: mine.user.id } }), 'user');

    const res = await getProfile(mine.token);
    expect(res.body.data.user.crest).toEqual(storedCrest());
    expect(JSON.stringify(res.body)).not.toContain('secret-grant-ref');
  }, 60000);

  it('shows a stored version the server does not know as no crest', async () => {
    const mine = await makePlayer({ ...storedCrest(), version: 2 });
    cleanup.add(() => prisma.user.delete({ where: { id: mine.user.id } }), 'user');

    const res = await getProfile(mine.token);
    expect(res.body.data.user.crest).toBeNull();
  }, 60000);

  it('matches GET /crest for the same player', async () => {
    const mine = await makePlayer(storedCrest());
    cleanup.add(() => prisma.user.delete({ where: { id: mine.user.id } }), 'user');

    const profile = await getProfile(mine.token);
    const own = await request(app).get('/api/v1/crest').set('Authorization', `Bearer ${mine.token}`);
    expect(own.status).toBe(200);
    expect(profile.body.data.user.crest).toEqual(own.body.data.crest);
  }, 60000);
});
