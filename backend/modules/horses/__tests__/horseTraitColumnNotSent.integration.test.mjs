/**
 * The retired single `Horse.trait` column is never read out (Equoria-bi5p9).
 *
 * Nothing in the game writes `Horse.trait` any more and no screen shows it
 * (Equoria-icfnx). Older rows can still carry a migration-rewritten stored id
 * such as 'brave'; players never see a raw code name (owner ruling 2026-10-23)
 * and a trait is shown only once revealed, through `epigeneticModifiers`
 * (owner ruling 2026-10-19). So no response sends the column: not the horse
 * list, the horse page read, the overview, nor the lineage a foal's birth reads.
 *
 * The column itself stays (dropping it is a schema decision for a later bead):
 * the fixture writes 'brave' into it and the raw row still holds it.
 *
 * Real DB, real HTTP, real gatherLineage. Id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gatherLineage } from '../services/foalLineage.mjs';

const prefix = 'TestFixture-bi5p9-traitColumn';
const origin = 'http://localhost:3000';
const run = randomBytes(5).toString('hex');

const cleanup = createCleanupTracker();
const horseIds = [];
let owner;
let sire;
let dam;

async function makeHorse(label, sex) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${label}-${run}`,
      sex,
      dateOfBirth: new Date('2018-01-01'),
      age: 8,
      userId: owner.id,
      trait: 'brave',
    }),
    select: { id: true },
  });
  horseIds.push(horse.id);
  return horse;
}

const token = () => generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
const get = path => request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token()}`);

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${run}`,
      email: `${prefix}-${run}@example.com`.toLowerCase(),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Trait',
      lastName: 'Column',
      money: 0,
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'owner');

  sire = await makeHorse('sire', 'Stallion');
  dam = await makeHorse('dam', 'Mare');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Horse.trait is not sent (Equoria-bi5p9)', () => {
  it('the fixture really holds the legacy value in the column', async () => {
    const rows = await prisma.$queryRaw`SELECT id, "trait" FROM horses WHERE id = ANY(${horseIds}::int[]) ORDER BY id`;
    expect(rows.map(r => r.trait)).toEqual(['brave', 'brave']);
  });

  it('GET /horses (the list) sends no trait key', async () => {
    const res = await get('/api/v1/horses?limit=200');
    expect(res.status).toBe(200);
    const item = res.body.data.find(h => h.id === sire.id);
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty('trait');
  });

  it('GET /horses/:id (the horse page read) sends no trait key', async () => {
    const res = await get(`/api/v1/horses/${sire.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(sire.id);
    expect(res.body.data).not.toHaveProperty('trait');
  });

  it('GET /horses/:id/overview sends no trait key', async () => {
    const res = await get(`/api/v1/horses/${dam.id}/overview`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(dam.id);
    expect(res.body.data).not.toHaveProperty('trait');
  });

  it('the lineage a foal birth reads carries no trait key', async () => {
    const lineage = await gatherLineage(sire.id, dam.id, 1);
    expect(lineage.map(l => l.id)).toEqual([sire.id, dam.id]);
    for (const ancestor of lineage) {
      expect(ancestor).not.toHaveProperty('trait');
    }
  });
});
