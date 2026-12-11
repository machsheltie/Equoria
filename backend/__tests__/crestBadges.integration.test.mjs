/**
 * Equoria-e31ko.2: the crest badge read behind leaderboard names (owner ruling Q-DESK-566;
 * design draft CR-14). Real database, real auth and CSRF, real route. The statement count
 * uses a real Prisma client with query-event logging (no mocks).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes, randomUUID } from 'node:crypto';
import { URLSearchParams } from 'node:url';
import request from 'supertest';

import app from '../app.mjs';
import prisma, { PrismaClient } from '../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from './helpers/queryEventRecorder.mjs';
import { getPublicCrests } from '../modules/users/index.mjs';
import { testCrest } from '../modules/users/__tests__/fixtures/crestTestCatalog.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
let viewer;
let withCrest;
let withoutCrest;
let observed;
let recorder;

async function makePlayer(label, stableCrest) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-crestbadge-${label}-${suffix}@test.com`,
      username: `TestFixture-crestbadge-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Badge',
      lastName: label,
      emailVerified: true,
      ...(stableCrest ? { stableCrest } : {}),
    },
  });
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), `fixture user ${label}`);
  return user;
}

const get = (query, token = viewer.token) => {
  const pending = request(app).get(`/api/v1/crest-badges/players${query}`);
  return pending
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', viewer.csrf.cookieHeader)
    .set('X-CSRF-Token', viewer.csrf.csrfToken);
};

const uuids = count => Array.from({ length: count }, () => randomUUID());

beforeAll(async () => {
  const user = await makePlayer('viewer', null);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  viewer = { user, token, csrf };
  withCrest = await makePlayer('with', {
    ...testCrest(),
    grantRef: 'secret-ref',
    userId: 'secret-id',
  });
  withoutCrest = await makePlayer('without', null);
  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);
}, 30_000);

afterAll(async () => {
  await observed.$disconnect();
  await cleanup.run();
}, 30_000);

describe('GET /crest-badges/players', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get(`/api/v1/crest-badges/players?userIds=${withCrest.id}`).set('Origin', ORIGIN);
    expect([401, 403]).toContain(res.status);
  });

  it('answers every unique requested id: the projection, or null for no crest or no such player', async () => {
    const stranger = randomUUID();
    const res = await get(`?userIds=${[withCrest.id, withoutCrest.id, stranger, withCrest.id].join(',')}`);
    expect(res.status).toBe(200);
    const { crests } = res.body.data;
    expect(Object.keys(crests).sort()).toEqual([withCrest.id, withoutCrest.id, stranger].sort());
    expect(crests[withCrest.id]).toMatchObject({ version: 1, shape: 'tshap1', emblem: 'temb01' });
    expect(crests[withoutCrest.id]).toBeNull();
    expect(crests[stranger]).toBeNull();
    // Only the allow-list leaves: nothing else stored in the document, and no id inside a crest.
    expect(JSON.stringify(crests[withCrest.id])).not.toMatch(/secret-ref|secret-id|grantRef/);
  });

  it('accepts one hundred ids with every comma encoded as %2C', async () => {
    const ids = uuids(100);
    const query = `?${new URLSearchParams({ userIds: ids.join(',') }).toString()}`;
    expect(query).toContain('%2C');
    const res = await get(query);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data.crests)).toHaveLength(100);
  });

  it.each([
    ['one hundred and one ids', () => `?userIds=${uuids(101).join(',')}`, 'badgeTooManyIds'],
    ['a raw query over 8,192 characters', () => `?userIds=${'a'.repeat(8200)}`, 'badgeQueryTooLong'],
    ['a repeated key', () => `?userIds=${randomUUID()}&userIds=${randomUUID()}`, 'badgeQueryShape'],
    ['an array key', () => `?userIds[]=${randomUUID()}`, 'badgeQueryShape'],
    ['an object key', () => `?userIds[x]=${randomUUID()}`, 'badgeQueryShape'],
    ['a second key', () => `?userIds=${randomUUID()}&extra=1`, 'badgeQueryShape'],
    ['no key', () => '', 'badgeQueryShape'],
    ['capital letters', () => `?userIds=${randomUUID().toUpperCase()}`, 'badgeIdInvalid'],
    ['braces', () => `?userIds={${randomUUID()}}`, 'badgeIdInvalid'],
    ['an empty entry', () => `?userIds=${randomUUID()},,${randomUUID()}`, 'badgeIdInvalid'],
    ['a trailing comma', () => `?userIds=${randomUUID()},`, 'badgeIdInvalid'],
    ['an empty value', () => '?userIds=', 'badgeIdInvalid'],
  ])('refuses %s with 400 and %s', async (_label, build, code) => {
    const res = await get(build());
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(code);
    expect(res.body.data).toBeUndefined();
  });
});

describe('getPublicCrests: one crest statement per call (CR-14)', () => {
  const crestStatements = async ids => {
    const { statements } = await recorder.measure(() => getPublicCrests(ids, { client: observed }));
    return statements.filter(sql => /"User"/.test(sql));
  };

  it('is one statement for 1 id, for 100 distinct ids and for 100 entries naming 10 players', async () => {
    expect(await crestStatements([withCrest.id])).toHaveLength(1);
    expect(await crestStatements(uuids(100))).toHaveLength(1);
    const ten = uuids(10);
    const hundred = Array.from({ length: 100 }, (_, index) => ten[index % 10]);
    const { result, statements } = await recorder.measure(() => getPublicCrests(hundred, { client: observed }));
    expect(statements.filter(sql => /"User"/.test(sql))).toHaveLength(1);
    expect(Object.keys(result)).toHaveLength(10);
  });
});
