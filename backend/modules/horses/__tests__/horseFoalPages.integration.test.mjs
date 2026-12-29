/**
 * A horse's foals, 24 names at a time (Equoria-vdsgk.2, carries Equoria-v3vz6):
 * GET /api/v1/horses/:id/offspring (owner, first page), GET /api/v1/horses/:id/visit (first page
 * for a visitor) and GET /api/v1/horses/:id/visit/offspring?cursor= (later pages, for both).
 *
 * Old contract (Equoria-oey96.55): both first reads sent every foal in one unlimited list. New:
 * 24 foals, oldest first then id, with the true total and a cursor for the rest.
 *
 * Real DB, real Express app, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { encodeCursor } from '../../../utils/paginationHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const PREFIX = 'TestFixture-vdsgk2';
const createdUserIds = [];
const parentIds = [];
const foalIds = [];
const cleanup = createCleanupTracker();

let owner;
let visitor;
let ownerToken;
let visitorToken;
let sire;
let dam;
let barren;
/** The sire's 25 foals, in the order the list must show them. */
let sireFoals;

async function makeUser(suffix) {
  const tag = randomBytes(4).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${suffix}-${tag}`,
      email: `${PREFIX}-${suffix}-${tag}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Foal',
      lastName: suffix,
      money: 0,
    },
  });
  createdUserIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function makeHorse(userId, label, extra = {}) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-${label}-${randomBytes(3).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-04-01'),
      age: 8,
      userId,
      healthStatus: 'healthy',
      ...extra,
    }),
  });
}

async function makeParent(label, sex) {
  const horse = await makeHorse(owner.id, label, { sex });
  parentIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  // Foals reference their parents (onDelete: Restrict), so they go first.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: foalIds } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: parentIds } } }), 'parent horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'users');

  ({ user: owner, token: ownerToken } = await makeUser('owner'));
  ({ user: visitor, token: visitorToken } = await makeUser('visitor'));

  sire = await makeParent('sire', 'Stallion');
  dam = await makeParent('dam', 'Mare');
  barren = await makeParent('barren', 'Mare');

  // Made youngest-name first so that neither id nor creation order is the birth order. The last
  // four share one birth date, so the end of the first page falls inside a tie.
  const born = index => (index >= 21 ? new Date('2025-06-30') : new Date(Date.UTC(2024, 0, 1 + index)));
  const made = [];
  for (let index = 24; index >= 0; index -= 1) {
    const foal = await makeHorse(index % 2 === 0 ? owner.id : visitor.id, `foal-${index}`, {
      sireId: sire.id,
      // 24 of the 25 are the dam's too: the whole page and no more.
      damId: index === 0 ? null : dam.id,
      dateOfBirth: born(index),
      age: 1,
      epigeneticModifiers: { positive: [], negative: [], hidden: ['secretTrait'] },
    });
    foalIds.push(foal.id);
    made.push(foal);
  }
  sireFoals = made
    .toSorted((a, b) => a.dateOfBirth - b.dateOfBirth || a.id - b.id)
    .map(({ id, name }) => ({ id, name }));
}, 120000);

afterAll(() => cleanup.run(), 60000);

const get = (path, token) => {
  const req = request(app).get(`/api/v1/horses/${path}`).set('Origin', 'http://localhost:3000');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

const later = (horseId, cursor, token) => get(`${horseId}/visit/offspring?cursor=${encodeURIComponent(cursor)}`, token);

describe('a horse’s foals, 24 names at a time (Equoria-vdsgk.2)', () => {
  it('gives the owner the oldest 24 and the true total of 25', async () => {
    const res = await get(`${sire.id}/offspring`, ownerToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(sireFoals.slice(0, 24));
    expect(res.body.total).toBe(25);
    expect(res.body.pageInfo).toEqual({ hasMore: true, nextCursor: expect.any(String) });
  });

  it('gives the last one next, with no repeat and no gap, across equal birth dates', async () => {
    const first = await get(`${sire.id}/offspring`, ownerToken);
    const res = await later(sire.id, first.body.pageInfo.nextCursor, ownerToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(sireFoals.slice(24));
    expect(res.body.total).toBe(25);
    expect(res.body.pageInfo).toEqual({ hasMore: false, nextCursor: null });
    expect([...first.body.data, ...res.body.data]).toEqual(sireFoals);
  });

  it('gives a visitor the same names, on the visit and on the later page', async () => {
    const visit = await get(`${sire.id}/visit`, visitorToken);

    expect(visit.status).toBe(200);
    expect(visit.body.data.offspring).toEqual(sireFoals.slice(0, 24));
    expect(visit.body.data.offspringTotal).toBe(25);
    const cursor = visit.body.data.offspringNextCursor;
    expect(cursor).toEqual(expect.any(String));

    const forVisitor = await later(sire.id, cursor, visitorToken);
    const forOwner = await later(sire.id, cursor, ownerToken);
    expect(forVisitor.status).toBe(200);
    expect(forVisitor.body.data).toEqual(sireFoals.slice(24));
    expect(forOwner.body.data).toEqual(forVisitor.body.data);
  });

  it('sends only the id and name of each foal', async () => {
    const visit = await get(`${sire.id}/visit`, visitorToken);
    const res = await later(sire.id, visit.body.data.offspringNextCursor, visitorToken);

    for (const row of [...visit.body.data.offspring, ...res.body.data]) {
      expect(Object.keys(row).sort()).toEqual(['id', 'name']);
    }
    expect(JSON.stringify(res.body)).not.toContain('secretTrait');
  });

  it('gives no next page for exactly 24 foals', async () => {
    const own = await get(`${dam.id}/offspring`, ownerToken);
    expect(own.body.data).toHaveLength(24);
    expect(own.body.total).toBe(24);
    expect(own.body.pageInfo).toEqual({ hasMore: false, nextCursor: null });

    const visit = await get(`${dam.id}/visit`, visitorToken);
    expect(visit.body.data.offspring).toHaveLength(24);
    expect(visit.body.data.offspringTotal).toBe(24);
    expect(visit.body.data.offspringNextCursor).toBeNull();
  });

  it('answers an empty list and a total of none for a horse with no foals', async () => {
    const res = await get(`${barren.id}/visit/offspring`, visitorToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.total).toBe(0);
    expect(res.body.pageInfo).toEqual({ hasMore: false, nextCursor: null });
  });

  it.each([
    ['not a cursor', 'abc'],
    ['not readable', 'c1:%%%%'],
    ['values of the wrong kind', encodeCursor(['x', 'y'])],
    ['too few values', encodeCursor([1])],
    ['an id no horse could have', encodeCursor([new Date('2024-01-01'), 9_999_999_999])],
    ['a date out of range', encodeCursor(['+200000-01-01T00:00:00.000Z', 1])],
  ])('refuses a bad cursor with 400: %s', async (_label, cursor) => {
    const res = await later(sire.id, cursor, visitorToken);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body).not.toHaveProperty('data');
  });

  it('answers 404 for a horse that does not exist', async () => {
    const res = await get('2147483646/visit/offspring', visitorToken);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Horse not found');
  });

  it('refuses an anonymous caller', async () => {
    const res = await get(`${sire.id}/visit/offspring`);

    expect(res.status).toBe(401);
  });

  it('reads another horse’s cursor as a position only, never as its foals', async () => {
    const first = await get(`${sire.id}/offspring`, ownerToken);
    const cursor = first.body.pageInfo.nextCursor;

    const childless = await later(barren.id, cursor, visitorToken);
    expect(childless.status).toBe(200);
    expect(childless.body.data).toEqual([]);
    expect(childless.body.total).toBe(0);

    // The dam has every foal but the sire's oldest, so only the last one is past this position.
    const other = await later(dam.id, cursor, visitorToken);
    expect(other.body.data).toEqual(sireFoals.slice(24));
    expect(other.body.total).toBe(24);
  });

  it('puts a foal born between two pages on the later one', async () => {
    const first = await get(`${sire.id}/offspring`, ownerToken);
    const born = await makeHorse(owner.id, 'foal-late', {
      sireId: sire.id,
      dateOfBirth: new Date('2026-02-01'),
      age: 0,
    });
    foalIds.push(born.id);

    try {
      const res = await later(sire.id, first.body.pageInfo.nextCursor, ownerToken);
      expect(res.body.data).toEqual([...sireFoals.slice(24), { id: born.id, name: born.name }]);
      expect(res.body.total).toBe(26);
    } finally {
      await prisma.horse.delete({ where: { id: born.id } });
    }
  });
});
