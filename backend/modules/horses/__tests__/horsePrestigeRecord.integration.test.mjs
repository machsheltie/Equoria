/**
 * The horse page's Prestige record: GET /api/v1/horses/:horseId/prestige
 * (Equoria-2eylq, owner ruling Q-DESK-850 A; Q-DESK-852 C: no breeder or
 * earlier-owner history). Overall total, a total per competition type and the
 * shows that earned it, read from the Prestige Event Ledger (Equoria-jyf8c).
 * Owner only: nothing settles Prestige for visitors, so another player's horse
 * answers 404 exactly like a horse that does not exist.
 *
 * Real DB: the ledger rows are written by the real settlement writer.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { recordHorsePrestigeTx } from '../services/horsePrestige.mjs';

const prefix = 'TestFixture-2eylq';
const tag = () => randomBytes(4).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();
let owner;
let stranger;
let ownerToken;
let strangerToken;

async function makeUser(label) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${label}-${tag()}`,
      email: `${prefix}-${label}-${tag()}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Prestige',
      lastName: label,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeHorse(userId) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 7,
      userId,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

async function makeShow(discipline, showName) {
  const show = await prisma.show.create({
    data: {
      name: showName,
      discipline,
      entryFee: 0,
      levelMin: 1,
      levelMax: 1,
      prize: 0,
      runDate: new Date(),
      status: 'completed',
    },
  });
  showIds.push(show.id);
  return show;
}

function fieldOf(horseId, placement, size) {
  const field = [{ horseId, ownerId: 'ownerA', placement }];
  for (let i = 1; i < size; i++) {
    field.push({ horseId: -i, ownerId: `owner${i}`, placement: i < placement ? i : i + 1 });
  }
  return field;
}

/** Settle one result for the horse; `hoursAgo` places the row in time. */
async function settle(horse, show, placement, size, settledAt) {
  return prisma.$transaction(tx =>
    recordHorsePrestigeTx(tx, { show, field: fieldOf(horse.id, placement, size), horseId: horse.id, settledAt }),
  );
}

const get = (horseId, token) =>
  request(app)
    .get(`/api/v1/horses/${horseId}/prestige`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  owner = await makeUser('owner');
  stranger = await makeUser('stranger');
  ownerToken = jwt.sign({ id: owner.id, role: owner.role }, config.jwtSecret, { expiresIn: '1h' });
  strangerToken = jwt.sign({ id: stranger.id, role: stranger.role }, config.jwtSecret, { expiresIn: '1h' });
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('GET /horses/:horseId/prestige (real DB)', () => {
  it('reports the total, the total per competition type and the earning shows, newest first', async () => {
    const horse = await makeHorse(owner.id);
    const older = await makeShow('Dressage', `${prefix}-older-dressage`);
    const middle = await makeShow('Show Jumping', `${prefix}-middle-jumping`);
    const newer = await makeShow('Dressage', `${prefix}-newer-dressage`);
    const unplaced = await makeShow('Dressage', `${prefix}-unplaced`);
    const invalid = await makeShow('Racing', `${prefix}-invalid-field`);
    // Settled out of creation order so "newest first" is the settlement time, not the id.
    expect(await settle(horse, newer, 2, 5, new Date('2026-12-22T12:00:00Z'))).toBe(6);
    expect(await settle(horse, older, 1, 5, new Date('2026-12-20T12:00:00Z'))).toBe(10);
    expect(await settle(horse, middle, 3, 5, new Date('2026-12-21T12:00:00Z'))).toBe(4);
    // A valid field the horse did not place in, and an invalid field: both rows award 0.
    expect(await settle(horse, unplaced, 4, 5, new Date('2026-12-23T12:00:00Z'))).toBe(0);
    expect(await settle(horse, invalid, 1, 3, new Date('2026-12-24T12:00:00Z'))).toBe(0);

    const res = await get(horse.id, ownerToken);
    expect(res.status).toBe(200);
    expect(res.body.horseId).toBe(horse.id);
    expect(res.body.total).toBe(20);
    expect(res.body.byType).toEqual([
      { showType: expect.any(String), discipline: 'Dressage', prestige: 16 },
      { showType: expect.any(String), discipline: 'Show Jumping', prestige: 4 },
    ]);
    // Only the shows that earned Prestige, newest first.
    expect(res.body.shows.map(s => [s.showName, s.prestigeAwarded, s.placement])).toEqual([
      [`${prefix}-newer-dressage`, 6, 2],
      [`${prefix}-middle-jumping`, 4, 3],
      [`${prefix}-older-dressage`, 10, 1],
    ]);
    expect(res.body.shows[0]).toMatchObject({
      showId: newer.id,
      discipline: 'Dressage',
      settledAt: '2026-12-22T12:00:00.000Z',
    });
    expect(res.body.byType.reduce((sum, t) => sum + t.prestige, 0)).toBe(res.body.total);
    expect(res.body.shows.reduce((sum, s) => sum + s.prestigeAwarded, 0)).toBe(res.body.total);
    // No rank (ranks do not exist yet, Equoria-jyf8c.1) and no ownership story (Q-DESK-852 C).
    expect(res.body).not.toHaveProperty('rank');
    expect(JSON.stringify(res.body)).not.toMatch(/breeder|previousOwner|ownerId/i);
  });

  it('a horse with no ledger rows reports zero and empty lists', async () => {
    const horse = await makeHorse(owner.id);
    const res = await get(horse.id, ownerToken);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ horseId: horse.id, total: 0, byType: [], shows: [] });
  });

  it("another player's horse answers 404, like a horse that does not exist", async () => {
    const horse = await makeHorse(owner.id);
    await settle(horse, await makeShow('Dressage', `${prefix}-private`), 1, 5, new Date('2026-12-20T12:00:00Z'));
    const res = await get(horse.id, strangerToken);
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain(`${prefix}-private`);
    expect((await get(2147483000, ownerToken)).status).toBe(404);
  });

  it('refuses a caller who is not signed in', async () => {
    const horse = await makeHorse(owner.id);
    const res = await request(app).get(`/api/v1/horses/${horse.id}/prestige`).set('Origin', 'http://localhost:3000');
    expect(res.status).toBe(401);
  });
});
