/**
 * Equoria-5zfaw: the exact fields each club answer lists.
 *
 * The key lists are compared whole, so a new Club column reaches a player only
 * when someone adds it to the controller's list on purpose. Real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const ORIGIN = 'http://localhost:3000';

const clubKeys = ['category', 'createdAt', 'description', 'id', 'leaderId', 'name', 'type'];
const listKeys = [...clubKeys, 'leader', 'memberCount'].sort();
const detailKeys = [...clubKeys, 'leader', 'members'].sort();
const myClubKeys = [...clubKeys, '_count', 'leader'].sort();

const keysOf = object => Object.keys(object).sort();

const players = {};
let club;
const createdClubIds = [];
const cleanup = createCleanupTracker();

async function createPlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `clubfields-${label}-${suffix}@test.com`,
      username: `clubfields${label}${suffix}`,
      password: 'irrelevant-hash',
      firstName: 'Club',
      lastName: 'Fields',
    },
  });
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

const get = (path, player) =>
  request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${player.token}`);

async function post(path, player, body = {}) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${player.token}`] });
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${player.token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

beforeAll(async () => {
  // FK order: memberships, then clubs, then users.
  const userIds = () => Object.values(players).map(p => p.id);
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: createdClubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: createdClubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'user');

  for (const label of ['president', 'officer', 'member', 'outsider', 'joiner']) {
    players[label] = await createPlayer(label);
  }

  club = await prisma.club.create({
    data: {
      name: `TestFixture-ClubFields-${randomBytes(6).toString('hex')}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'Field list test club',
      leaderId: players.president.id,
    },
  });
  createdClubIds.push(club.id);
  await prisma.clubMembership.createMany({
    data: ['president', 'officer', 'member'].map(role => ({
      clubId: club.id,
      userId: players[role].id,
      role,
    })),
  });
}, 60000);

afterAll(() => cleanup.run(), 30000);

describe('club answers list only the fields a screen uses', () => {
  it.each(['president', 'officer', 'member', 'outsider'])('GET /api/v1/clubs, asked by the %s', async role => {
    const res = await get('/api/v1/clubs?limit=100', players[role]);

    expect(res.status).toBe(200);
    const listed = res.body.data.clubs.find(c => c.id === club.id);
    expect(keysOf(listed)).toEqual(listKeys);
    expect(listed.memberCount).toBe(3);
    for (const other of res.body.data.clubs) {
      expect(keysOf(other)).toEqual(listKeys);
    }
  });

  it.each(['president', 'officer', 'member', 'outsider'])('GET /api/v1/clubs/:id, asked by the %s', async role => {
    const res = await get(`/api/v1/clubs/${club.id}`, players[role]);

    expect(res.status).toBe(200);
    expect(keysOf(res.body.data.club)).toEqual(detailKeys);
    expect(res.body.data.club.members).toHaveLength(3);
    expect(res.body.data.club.leader).toEqual({
      id: players.president.id,
      username: players.president.username,
    });
  });

  it.each(['president', 'officer', 'member'])('GET /api/v1/clubs/mine, asked by the %s', async role => {
    const res = await get('/api/v1/clubs/mine', players[role]);

    expect(res.status).toBe(200);
    expect(res.body.data.memberships).toHaveLength(1);
    const [membership] = res.body.data.memberships;
    expect(membership.role).toBe(role);
    expect(keysOf(membership.club)).toEqual(myClubKeys);
    expect(membership.club._count).toEqual({ members: 3 });
  });

  it('POST /api/v1/clubs', async () => {
    const res = await post('/api/v1/clubs', players.outsider, {
      name: `TestFixture-ClubFields-${randomBytes(6).toString('hex')}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'Created by the field list test',
    });
    if (res.body?.data?.club?.id) {
      createdClubIds.push(res.body.data.club.id);
    }

    expect(res.status).toBe(201);
    expect(keysOf(res.body.data.club)).toEqual(clubKeys);
  });

  it('POST /api/v1/clubs/:id/join answers the membership alone', async () => {
    const res = await post(`/api/v1/clubs/${club.id}/join`, players.joiner);

    expect(res.status).toBe(201);
    expect(keysOf(res.body.data)).toEqual(['membership']);
    expect(keysOf(res.body.data.membership)).toEqual(['clubId', 'id', 'joinedAt', 'role', 'userId']);
  });
});
