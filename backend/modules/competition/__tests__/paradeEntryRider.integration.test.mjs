/**
 * paradeEntryRider.integration.test.mjs (Equoria-lwzmt)
 *
 * Presentation design P-27c (LOCKED, Q-DESK-549): each Parade horse needs its
 * rider to enter. A Parade entry goes through the same door and the same
 * in-transaction entry rules as any ridden show (POST /api/v1/competition/enter
 * -> enterShowDeferredTx -> checkEntryEligibility), so a Parade entry with no
 * assigned rider is refused there, with a plain message that carries no
 * internal name. Real HTTP (supertest) and the real DB; the show is free so
 * nothing touches the shared escrow account.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const ORIGIN = 'http://localhost:3000';
const uid = () => randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
let entrant;
let token;

beforeAll(async () => {
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: entrant?.id ?? 'none' } }), 'users');
  entrant = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `lwzmt-${uid()}@test.local`,
      username: `lwzmt${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Entrant',
      money: 1000,
    },
  });
  token = generateTestToken({ id: entrant.id, email: entrant.email, role: 'user' });
}, 60000);

afterAll(() => cleanup.run(), 60000);

async function makeParade() {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-lwzmt-${uid()}`,
      discipline: 'Dressage',
      showType: 'parade',
      entryFee: 0,
      prize: 0,
      levelMin: 0,
      levelMax: 999,
      runDate: future,
      closeDate: future,
      openDate: new Date(Date.now() - 60 * 1000),
      status: 'open',
      createdByUserId: entrant.id,
    },
  });
  showIds.push(show.id);
  return show;
}

async function makeHorse({ withRider = true, assignment = {} } = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-lwzmt-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(7),
      age: 7,
      userId: entrant.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
    },
    horseIds,
  );
  if (withRider) {
    await giveEligibleRider(prisma, { horseId: horse.id, userId: entrant.id, assignment }, riderIds);
  }
  return horse;
}

async function enter(showId, horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/competition/enter')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId, showId });
}

describe('a Parade entry needs an assigned rider (P-27c)', () => {
  async function expectRefusedNoRider(horse) {
    const show = await makeParade();
    const before = await prisma.user.findUnique({ where: { id: entrant.id }, select: { money: true } });
    const res = await enter(show.id, horse.id);
    expect({ status: res.status, success: res.body.success, code: res.body.code, message: res.body.message }).toEqual({
      status: 400,
      success: false,
      code: 'riderRequired',
      message: 'An assigned rider is required to compete',
    });
    expect(res.body.message).not.toMatch(/P-\d|Parade design|Q-DESK/i);
    const after = await prisma.user.findUnique({ where: { id: entrant.id }, select: { money: true } });
    expect(after.money).toBe(before.money);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(0);
  }

  it('refuses a horse with no rider assigned', async () => {
    await expectRefusedNoRider(await makeHorse({ withRider: false }));
  });

  it('refuses a horse whose only rider assignment has ended', async () => {
    await expectRefusedNoRider(await makeHorse({ assignment: { isActive: false } }));
  });

  it('accepts a horse with an assigned rider and groom', async () => {
    const show = await makeParade();
    const horse = await makeHorse();
    await giveEligibleGroom(prisma, { horseId: horse.id, userId: entrant.id }, groomIds);
    const res = await enter(show.id, horse.id);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(1);
  });
});
