/**
 * PUT /api/v1/grooms/:id/bonus-traits remains closed (Equoria-bvddn.3).
 * Q-3A retires the persisted map (Equoria-car5d.2). Assert the authenticated
 * 410 and anonymous 401 contracts and verify attempts leave the groom untouched.
 */

import { randomBytes } from 'crypto';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

describe('🔒 REGRESSION: PUT /api/v1/grooms/:id/bonus-traits is closed (Equoria-bvddn.3)', () => {
  let __csrf__;
  let testUser;
  let testGroom;
  let authToken;

  const uid = () => randomBytes(8).toString('hex');

  beforeEach(async () => {
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `bvddn3_${uid()}`,
        firstName: 'Test',
        lastName: 'User',
        email: `bvddn3_${uid()}@example.com`,
        password: 'hashedpassword',
        money: 10000,
        xp: 100,
        level: 2,
      },
    });

    testGroom = await prisma.groom.create({
      data: {
        name: `BvddnGroom_${uid()}`,
        speciality: 'foalCare',
        experience: 10,
        skillLevel: 'expert',
        personality: 'gentle',
        sessionRate: 25.0,
        userId: testUser.id,
      },
    });

    const tokenPayload = { id: testUser.id, username: testUser.username, email: testUser.email };
    const token = jwt.sign(tokenPayload, process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing-only-32chars', {
      expiresIn: '1h',
    });
    authToken = `Bearer ${token}`;

    __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  });

  afterEach(async () => {
    if (testGroom) {
      await prisma.groom.deleteMany({ where: { id: testGroom.id } });
    }
    if (testUser) {
      await prisma.user.deleteMany({ where: { id: testUser.id } });
    }
  });

  it('refuses an owner PUT with 410 and leaves the groom unchanged, even for 3 rare traits', async () => {
    // Three invented ultra-rare trait names at the max per-trait bonus — the
    // exact shape that used to unlock the rare-trait booster perk for free.
    const exploitBonusTraits = {
      phoenixTouch: 0.3,
      whisperer: 0.3,
      onceInGeneration: 0.3,
    };

    const response = await request(app)
      .put(`/api/v1/grooms/${testGroom.id}/bonus-traits`)
      .set('Authorization', authToken)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ bonusTraits: exploitBonusTraits });

    expect(response.status).toBe(410);
    expect(response.body.success).toBe(false);

    const persisted = await prisma.groom.findUnique({ where: { id: testGroom.id } });
    expect(persisted).toEqual(testGroom);
  });

  // Folded from groomBonusTraits.test.mjs (Equoria-k1vly B): a body the old
  // validator would have refused (0.35 > the 0.3 per-trait cap) still gets 410,
  // so the route closes before validation runs.
  it('refuses an owner PUT with 410 even for a constraint-violating body', async () => {
    const response = await request(app)
      .put(`/api/v1/grooms/${testGroom.id}/bonus-traits`)
      .set('Authorization', authToken)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ bonusTraits: { trait1: 0.35 } });

    expect(response.status).toBe(410);
    expect(response.body.success).toBe(false);
  });

  // Folded from groomBonusTraits.test.mjs (Equoria-k1vly B): with no session and
  // no CSRF token at all, the answer is still 401.
  it('returns 401 for an anonymous PUT that carries no CSRF token', async () => {
    const response = await request(app)
      .put(`/api/v1/grooms/${testGroom.id}/bonus-traits`)
      .set('Origin', 'http://localhost:3000');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('returns 401 for an anonymous PUT (no DB change)', async () => {
    const anonCsrf = await fetchCsrf(app);

    const response = await request(app)
      .put(`/api/v1/grooms/${testGroom.id}/bonus-traits`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', anonCsrf.cookieHeader)
      .set('X-CSRF-Token', anonCsrf.csrfToken)
      .send({ bonusTraits: { confident: 0.25 } });

    expect(response.status).toBe(401);

    const persisted = await prisma.groom.findUnique({ where: { id: testGroom.id } });
    expect(persisted).toEqual(testGroom);
  });
});
