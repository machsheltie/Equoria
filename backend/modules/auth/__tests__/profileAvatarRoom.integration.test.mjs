/**
 * The profile answer says whether the dressing room is open (Equoria-gjkrh), so no
 * page asks for the whole avatar catalog only to learn that it is shut.
 *
 * Real routes, real equoria_test database.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const PREFIX = 'TestFixture-gjkrh-room';
const ORIGIN = 'http://localhost:3000';

async function makePlayer() {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `gjkrh_${suffix}`,
      email: `${PREFIX}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Dressing',
      lastName: 'Room',
      money: 1000,
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

describe('GET /auth/profile says whether the dressing room is open (Equoria-gjkrh)', () => {
  const cleanup = createCleanupTracker();
  afterEach(() => cleanup.run());

  it('gives the same yes or no as the catalog', async () => {
    const { user, token } = await makePlayer();
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    const signedIn = url => request(app).get(url).set('Authorization', `Bearer ${token}`);

    const profile = await signedIn('/api/v1/auth/profile');
    const catalog = await signedIn('/api/v1/avatar/catalog');

    expect(profile.status).toBe(200);
    expect(catalog.status).toBe(200);
    expect(typeof profile.body.data.user.avatarRoomOpen).toBe('boolean');
    expect(profile.body.data.user.avatarRoomOpen).toBe(catalog.body.data.ready);
  }, 60000);

  it('a wrong security token is refused and changes nothing', async () => {
    const { user, token } = await makePlayer();
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    const csrf = await fetchCsrf(app, { origin: ORIGIN });

    const res = await request(app)
      .put('/api/v1/auth/profile')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', `${csrf.csrfToken}wrong`)
      .send({ bio: 'written without the right token' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('invalidCsrfToken');
    const after = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
    expect(after.settings?.bio).toBeUndefined();
  }, 60000);

  it('signed in by cookie: the same change is refused with a wrong token and made with the right one', async () => {
    const { user, token } = await makePlayer();
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: `accessToken=${token}` });
    const save = csrfToken =>
      request(app)
        .put('/api/v1/auth/profile')
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrfToken)
        .send({ bio: 'written with the right token' });
    const savedBio = async () =>
      (await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } })).settings?.bio;

    const refused = await save(`${csrf.csrfToken}wrong`);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('invalidCsrfToken');
    expect(await savedBio()).toBeUndefined();

    const made = await save(csrf.csrfToken);
    expect(made.status).toBe(200);
    expect(await savedBio()).toBe('written with the right token');
  }, 60000);
});
