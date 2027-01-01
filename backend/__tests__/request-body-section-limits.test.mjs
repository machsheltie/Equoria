/**
 * The smaller request-body limits of some /api/v1 sections (Equoria-g8g7t): every address that
 * reaches a section's router meets its limit, and uploads and other routes keep their own.
 * Real HTTP through the real app. A size limit is checked ahead of sign-in, so a request within
 * its limit answers "sign in" (401) and one over it answers 413.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import clubRoutes from '../modules/community/routes/clubRoutes.mjs';
import forumRoutes from '../modules/community/routes/forumRoutes.mjs';
import messageRoutes from '../modules/community/routes/messageRoutes.mjs';
import { snapshotEnv, restoreEnv } from '../tests/helpers/envSnapshot.mjs';
import { createTestUser } from '../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../tests/helpers/staffDeviceFixture.mjs';
import { startS3BucketStub } from '../modules/news/__tests__/helpers/s3BucketStub.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
afterAll(() => cleanup.run(), 60_000);
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

/** A JSON body of just over `bytes`. */
const bodyOver = bytes => ({ words: 'x'.repeat(bytes) });
const sendJson = (method, address, body) => request(app)[method](address).set('Origin', origin).send(body);

/** The ways the same section can be written that its router still answers. */
const addressForms = [
  ['as written', (section, rest) => `/api/v1/${section}${rest}`],
  ['with a doubled slash before the section', (section, rest) => `/api/v1//${section}${rest}`],
  ['in capitals, with the doubled slash', (section, rest) => `/API/V1//${section.toUpperCase()}${rest}`],
];

/** Every writing route of a community router, so a new one is covered when it is added. */
const writingRoutes = (section, router) =>
  router.stack
    .filter(layer => layer.route)
    .flatMap(({ route }) =>
      Object.keys(route.methods)
        .filter(method => method !== 'get')
        .map(method => [section, method, route.path === '/' ? '' : route.path.replace(/:\w+/g, '1')]),
    );

const communityRoutes = [
  ...writingRoutes('forum', forumRoutes),
  ...writingRoutes('messages', messageRoutes),
  ...writingRoutes('clubs', clubRoutes),
];

/** The routes that take a long text (Equoria-55eo6), in KB. Every other community route takes 64. */
const longTextLimits = {
  'post forum/threads': 512,
  'post forum/threads/1/posts': 512,
  'post messages': 256,
};
const limitOf = route => longTextLimits[route] ?? 64;

describe('a community request over the limit of its route', () => {
  it('has routes to check', () => {
    expect(communityRoutes.length).toBeGreaterThanOrEqual(10);
  });

  it.each(addressForms)('answers 413 on every community route, %s', async (_form, address) => {
    const answers = {};
    for (const [section, method, rest] of communityRoutes) {
      const route = `${method} ${section}${rest}`;
      const res = await sendJson(method, address(section, rest), bodyOver(limitOf(route) * 1024));
      answers[route] = res.status;
    }
    expect(answers).toEqual(Object.fromEntries(Object.keys(answers).map(route => [route, 413])));
    expect(Object.keys(answers)).toHaveLength(communityRoutes.length);
    expect(Object.keys(answers)).toEqual(expect.arrayContaining(Object.keys(longTextLimits)));
  });

  it.each(addressForms)('takes a long text just under its limit, %s', async (_form, address) => {
    for (const [section, method, rest] of communityRoutes) {
      const limit = longTextLimits[`${method} ${section}${rest}`];
      if (limit) {
        const res = await sendJson(method, address(section, rest), bodyOver((limit - 1) * 1024));
        expect([section, rest, res.status]).toEqual([section, rest, 401]);
      }
    }
  });

  it.each(addressForms)('takes one of 60 KB, %s', async (_form, address) => {
    const res = await sendJson('post', address('messages', ''), bodyOver(60 * 1024));
    expect(res.status).toBe(401);
  });
});

describe('the avatar and crest limit of 2 KB', () => {
  it.each(['avatar', 'crest'])('holds for %s in every address form', async section => {
    for (const [form, address] of addressForms) {
      const over = await sendJson('put', address(section, ''), bodyOver(3 * 1024));
      const under = await sendJson('put', address(section, ''), bodyOver(1024));
      expect([form, over.status]).toEqual([form, 413]);
      expect([form, under.status === 413]).toEqual([form, false]);
    }
  });
});

describe('other routes keep their own limits', () => {
  it.each([
    ['/api/v1/help'],
    ['/api/v1//help'],
    ['/api/v1/staff/forum/posts/1/edit'],
    ['/api/v1//hall-of-fame/vote'],
    ['/api/v1/player-blocks'],
    ['/api/v1/news'],
  ])('%s still takes a body over 64 KB', async address => {
    const res = await sendJson('post', address, bodyOver(70 * 1024));
    expect(res.status).not.toBe(413);
    expect(res.status).not.toBe(415);
  });

  it('a news picture of 200 KB is still uploaded', async () => {
    const creds = {
      bucket: 'limit-route',
      region: 'auto',
      accessKeyId: 'limitKeyId',
      secretAccessKey: 'limitSecretKey',
    };
    const env = snapshotEnv();
    const stub = await startS3BucketStub(creds);
    try {
      process.env.NEWS_BUCKET_ENDPOINT = stub.endpoint;
      process.env.NEWS_BUCKET_NAME = creds.bucket;
      process.env.NEWS_BUCKET_REGION = creds.region;
      process.env.NEWS_BUCKET_ACCESS_KEY_ID = creds.accessKeyId;
      process.env.NEWS_BUCKET_SECRET_ACCESS_KEY = creds.secretAccessKey;
      const name = `TestFixture-g8g7t-upload-${Date.now()}`;
      const { user, token } = await createTestUser({
        username: name.slice(0, 40),
        email: `${name}@example.com`.toLowerCase(),
        role: 'admin',
      });
      cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
      cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: user.id } }), 'tokens');
      cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: user.id } }), 'devices');
      const cookies = [`accessToken=${token}`, await checkedInDeviceCookie(user.id)];
      const csrf = await fetchCsrf(app, { extraCookies: cookies });
      const picture = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(200 * 1024, 1),
      ]);

      const res = await request(app)
        .post('/api/v1/admin/news/images?filename=tack.png')
        .set('Origin', origin)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .set('Content-Type', 'image/png')
        .send(picture);

      expect(res.status).toBe(201);
    } finally {
      await stub.close();
      restoreEnv(env);
    }
  });
});
