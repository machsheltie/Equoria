/**
 * The horse page's Prestige record: GET /api/v1/horses/:horseId/prestige
 * (Equoria-2eylq, owner ruling Q-DESK-850 A; Q-DESK-852 C: no breeder or
 * earlier-owner history). Overall total, a total per competition type and the
 * shows that earned it, read from the Prestige Event Ledger (Equoria-jyf8c).
 * Q-DESK-918 B (2026-12-18, Equoria-2pptw): any signed-in player reads it, like Show
 * Results; a horse that does not exist answers 404. Owner and breeder history stay out.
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
import { recordHorsePrestigeTx, getHorsePrestigeRecord } from '../services/horsePrestige.mjs';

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

  it("a visiting player reads another player's horse Prestige: totals, per-type totals and earning shows", async () => {
    const horse = await makeHorse(owner.id);
    await settle(horse, await makeShow('Dressage', `${prefix}-visited-a`), 1, 5, new Date('2026-12-20T12:00:00Z'));
    await settle(horse, await makeShow('Show Jumping', `${prefix}-visited-b`), 2, 5, new Date('2026-12-21T12:00:00Z'));
    const ownerRead = await get(horse.id, ownerToken);
    const res = await get(horse.id, strangerToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(ownerRead.body);
    expect(res.body.total).toBe(16);
    expect(res.body.byType.map(t => [t.discipline, t.prestige])).toEqual([
      ['Dressage', 10],
      ['Show Jumping', 6],
    ]);
    expect(res.body.shows.map(s => s.showName)).toEqual([`${prefix}-visited-b`, `${prefix}-visited-a`]);
    // Q-DESK-852 C: nothing about who owned or bred the horse, and no owner, breeder or ledger-row fields.
    expect(Object.keys(res.body).sort()).toEqual(['byType', 'horseId', 'shows', 'success', 'total']);
    expect(Object.keys(res.body.shows[0]).sort()).toEqual([
      'discipline',
      'placement',
      'prestigeAwarded',
      'settledAt',
      'showId',
      'showName',
      'showType',
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(
      /breeder|previousOwner|ownerId|userId|username|email|distinctOwnerCount/i,
    );
  });

  it('a horse that does not exist, or an invalid id, keeps the existing error answers', async () => {
    expect((await get(2147483000, strangerToken)).status).toBe(404);
    const bad = await get('abc', strangerToken);
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ success: false, message: 'Validation failed' });
    expect((await get(0, strangerToken)).status).toBe(400);
  });

  it('refuses a caller who is not signed in', async () => {
    const horse = await makeHorse(owner.id);
    const res = await request(app).get(`/api/v1/horses/${horse.id}/prestige`).set('Origin', 'http://localhost:3000');
    expect(res.status).toBe(401);
  });
});

describe('getHorsePrestigeRecord reads one snapshot (Equoria-2eylq, Codex qrkmj-r13)', () => {
  // The real Prisma client, with one hook: after a record's first ledger read has been
  // issued and before its second one runs, another connection commits one more Prestige
  // row, as a show settling would. Reads made through a transaction get the same hook on
  // the transaction's own client, so every read still runs on the real database.
  function clientWithWriteAfterFirstRead(onFirstRead) {
    let reads = 0;
    const hooked = db =>
      new Proxy(db, {
        get(target, prop) {
          if (prop !== '$queryRaw') {
            return Reflect.get(target, prop).bind?.(target) ?? Reflect.get(target, prop);
          }
          return async (...args) => {
            reads += 1;
            if (reads === 2) {
              await onFirstRead();
            }
            return target.$queryRaw(...args);
          };
        },
      });
    return new Proxy(prisma, {
      get(target, prop) {
        if (prop === '$transaction') {
          return (fn, options) => target.$transaction(tx => fn(hooked(tx)), options);
        }
        return hooked(target)[prop];
      },
    });
  }

  it('a Prestige row committed between the three reads is seen by none of them', async () => {
    const horse = await makeHorse(owner.id);
    await settle(horse, await makeShow('Dressage', `${prefix}-snap-a`), 1, 5, new Date('2026-12-20T12:00:00Z'));
    const lateShow = await makeShow('Show Jumping', `${prefix}-snap-late`);
    const client = clientWithWriteAfterFirstRead(() => settle(horse, lateShow, 1, 5, new Date('2026-12-21T12:00:00Z')));

    const record = await getHorsePrestigeRecord(horse.id, client);

    expect(record.total).toBe(10);
    expect(record.byType.reduce((sum, t) => sum + t.prestige, 0)).toBe(record.total);
    expect(record.shows.reduce((sum, s) => sum + s.prestigeAwarded, 0)).toBe(record.total);
    expect(record.shows.map(s => s.showName)).toEqual([`${prefix}-snap-a`]);
    // The late row is committed: the next read sees it, in all three parts.
    const next = await getHorsePrestigeRecord(horse.id);
    expect(next.total).toBeGreaterThan(record.total);
    expect(next.byType.reduce((sum, t) => sum + t.prestige, 0)).toBe(next.total);
    expect(next.shows).toHaveLength(2);
  });
});
