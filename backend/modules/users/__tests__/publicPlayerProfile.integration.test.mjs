/**
 * Integration test — GET /api/v1/users/public/:username (Equoria-h3b6u, BF-02).
 *
 * Verifies real-DB lookup of public player profiles from Community -> Player Search:
 *   - Returns username, stableName, bio, level, joinedAt, horseCount, and safe public horse list
 *   - Exact username lookup, with an unambiguous case-insensitive fallback
 *   - Strictly excludes PII (email, firstName, lastName, money, password, dateOfBirth, settings)
 *     and hidden horse traits
 *   - 404 for unknown player, 401 when unauthenticated
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();
const caseVariants = [`TwinStable${tag}`, `twinstable${tag}`];
const underscoreLookalike = `StarStableX${tag}`;
const lookupFixtures = [...caseVariants, underscoreLookalike];

let viewer;
let viewerToken;
let target;
let targetHorse;
let nullAgeHorse;

beforeAll(async () => {
  cleanup.add(
    () =>
      prisma.horse.deleteMany({
        where: { id: { in: [targetHorse?.id, nullAgeHorse?.id].filter(Boolean) } },
      }),
    'horses',
  );
  cleanup.add(
    () => prisma.user.deleteMany({ where: { id: { in: [viewer?.id, target?.id].filter(Boolean) } } }),
    'users',
  );
  cleanup.add(
    () => prisma.user.deleteMany({ where: { username: { in: lookupFixtures } } }),
    'username lookup fixtures',
  );

  viewer = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `pubprof-viewer-${tag}@test.com`,
      username: `PubViewer${tag}`,
      password: 'irrelevant-hash',
      firstName: 'ViewerFirst',
      lastName: 'ViewerLast',
      money: 1000,
    },
  });
  target = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `pubprof-target-${tag}@test.com`,
      username: `StarStable_${tag}`,
      password: 'secret-password-hash',
      firstName: 'PrivateFirstName',
      lastName: 'PrivateLastName',
      dateOfBirth: new Date('1994-06-15'),
      money: 98765,
      level: 7,
      settings: {
        stableName: 'Moonlit Meadows',
        bio: 'Breeding champion Dressage horses.',
        inventory: [{ id: 'feed-elite', quantity: 50 }],
      },
    },
  });
  viewerToken = generateTestToken({ id: viewer.id, email: viewer.email, role: 'user' });
  await prisma.user.createMany({
    data: lookupFixtures.map((username, index) => ({
      username,
      email: `pubprof-lookup-${tag}-${index}@test.com`,
      password: 'irrelevant-hash',
      firstName: 'LookupFirst',
      lastName: 'LookupLast',
    })),
  });

  const breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Public profile test breed' },
  });
  targetHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-PubHorse-${tag}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(4),
      age: 4,
      breedId: breed.id,
      userId: target.id,
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: ['secretHiddenTrait'] },
    }),
  });
  nullAgeHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-NullAgeHorse-${tag}`,
      sex: 'Stallion',
      dateOfBirth: birthDateForAge(6),
      age: null,
      breedId: breed.id,
      userId: target.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/users/public/:username (Equoria-h3b6u)', () => {
  it('returns safe public profile & horses with zero PII or hidden traits', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${encodeURIComponent(target.username.toLowerCase())}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const player = res.body.data.player;
    expect(player.username).toBe(target.username);
    expect(player.stableName).toBe('Moonlit Meadows');
    expect(player.bio).toBe('Breeding champion Dressage horses.');
    expect(player.level).toBe(7);
    expect(player.horseCount).toBe(2);
    expect(player.horses).toHaveLength(2);
    const pubHorse = player.horses.find(h => h.id === targetHorse.id);
    expect(pubHorse).toMatchObject({
      id: targetHorse.id,
      name: targetHorse.name,
      breed: 'Thoroughbred',
      age: 4,
      sex: 'Mare',
    });
    const computedAgeHorse = player.horses.find(h => h.id === nullAgeHorse.id);
    expect(computedAgeHorse).toMatchObject({
      id: nullAgeHorse.id,
      name: nullAgeHorse.name,
      age: 6,
      sex: 'Stallion',
    });

    // Strict CWE-200/359 PII & secret exclusion (no account UUID id/userId or dateOfBirth)
    const serialized = JSON.stringify(res.body);
    expect(player).not.toHaveProperty('id');
    expect(player).not.toHaveProperty('userId');
    expect(player).not.toHaveProperty('dateOfBirth');
    expect(player).not.toHaveProperty('email');
    expect(player).not.toHaveProperty('firstName');
    expect(player).not.toHaveProperty('lastName');
    expect(player).not.toHaveProperty('money');
    expect(player).not.toHaveProperty('password');
    expect(player).not.toHaveProperty('settings');
    expect(serialized).not.toContain(target.id);
    expect(serialized).not.toContain('1994-06-15');
    expect(serialized).not.toContain('PrivateFirstName');
    expect(serialized).not.toContain('PrivateLastName');
    expect(serialized).not.toContain('secretHiddenTrait');
    expect(serialized).not.toContain('98765');
  });

  it.each(caseVariants)('opens the exact profile for %s when names differ only in case', async username => {
    const res = await request(app)
      .get(`/api/v1/users/public/${encodeURIComponent(username)}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.player.username).toBe(username);
  });

  it('returns 404 for an ambiguous capitalization with no exact match', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${caseVariants[0].toUpperCase()}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(404);
  });

  it('opens the exact underscore name when a one-character lookalike exists', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${encodeURIComponent(target.username)}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.player.username).toBe(target.username);
  });

  it('returns 404 for a percent sign instead of matching every username', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${encodeURIComponent('%')}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(404);
  });

  it('returns 400 when username exceeds 100 characters', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${'a'.repeat(101)}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(400);
  });

  it('returns 404 when no player matches the username', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/NoSuchPlayer_${tag}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(404);
  });

  it('returns 401 when unauthenticated', async () => {
    const res = await request(app)
      .get(`/api/v1/users/public/${encodeURIComponent(target.username)}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(401);
  });
});
