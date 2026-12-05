/**
 * A stallion stands at stud only within the 3-20 breeding age window
 * (owner rulings, Stacey 2026-10-23, Equoria-e7tgc.2, Equoria-e7tgc.4, Equoria-0norx.2).
 *
 *   - POST /horses/:id/stud-listing refuses stallions under 3 (`stallionTooYoungForStud`)
 *     and retired stallions aged 21+ (`stallionRetiredFromStud`) with 400, for public,
 *     private, and fee/mode changes alike, leaving listing state and pending requests untouched.
 *   - Ages 3 and 20 list cleanly in both public and private modes.
 *   - DELETE /horses/:id/stud-listing still allows unlisting a preexisting retired stallion
 *     (and declines its pending requests).
 *   - GET /marketplace/search (at stud) offers ages 3-20 and excludes both <3 and 21+.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  ORIGIN,
  sharedBreed,
  makePlayer,
  makeHorse,
  disconnectLockClient,
  registerCleanup,
} from './helpers/studBookingFixtures.mjs';

const PREFIX = 'TestFixture-e7tgc2-studage';

async function listAtStud(token, horseId, body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(`/api/v1/horses/${horseId}/stud-listing`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function unlistAtStud(token, horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .delete(`/api/v1/horses/${horseId}/stud-listing`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
}

describe('a stallion stands at stud only within ages 3-20 (Equoria-e7tgc.2 / Equoria-0norx.2)', () => {
  const cleanup = createCleanupTracker();
  let breed;
  let owner;
  const userIds = [];
  const horseIds = [];

  async function stallion(ageYears, extra = {}) {
    const h = await makeHorse(PREFIX, {
      ownerId: owner.user.id,
      sex: 'Stallion',
      breedId: breed.id,
      dateOfBirth: birthDateForAge(ageYears),
      age: ageYears,
      ...extra,
    });
    horseIds.push(h.id);
    return h;
  }

  async function listingOf(horseId) {
    return prisma.horse.findUnique({ where: { id: horseId }, select: { studStatus: true, studFee: true } });
  }

  beforeEach(async () => {
    registerCleanup(cleanup, { userIds, horseIds });
    userIds.length = 0;
    horseIds.length = 0;
    breed = await sharedBreed();
    owner = await makePlayer(PREFIX, 'owner', 1000);
    userIds.push(owner.user.id);
  });

  afterEach(async () => {
    await cleanup.run();
  });

  afterAll(async () => {
    await disconnectLockClient();
  });

  it.each([
    ['a first public listing', {}, { studFee: 500, mode: 'public' }],
    ['a first private listing', {}, { studFee: 500, mode: 'private' }],
    [
      'a fee change on a listing made before the guard',
      { studStatus: 'At Public Stud', studFee: 100 },
      { studFee: 900 },
    ],
  ])('refuses %s for a 2-year-old and changes nothing', async (_label, existing, body) => {
    const colt = await stallion(2, existing);
    const before = await listingOf(colt.id);

    const res = await listAtStud(owner.token, colt.id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      code: 'stallionTooYoungForStud',
      message: `${colt.name} cannot stand at stud until he is 3 years old.`,
    });
    expect(await listingOf(colt.id)).toEqual(before);
  });

  it.each([
    ['public', 'At Public Stud'],
    ['private', 'At Private Stud'],
  ])('lists a 3-year-old stallion in %s mode', async (mode, expectedStatus) => {
    const young = await stallion(3);

    const res = await listAtStud(owner.token, young.id, { studFee: 500, mode });

    expect(res.status).toBe(200);
    expect(await listingOf(young.id)).toEqual({ studStatus: expectedStatus, studFee: 500 });
  });

  it.each([
    ['public', 'At Public Stud'],
    ['private', 'At Private Stud'],
  ])('lists a 20-year-old stallion in %s mode', async (mode, expectedStatus) => {
    const prime = await stallion(20);

    const res = await listAtStud(owner.token, prime.id, { studFee: 750, mode });

    expect(res.status).toBe(200);
    expect(await listingOf(prime.id)).toEqual({ studStatus: expectedStatus, studFee: 750 });
  });

  it.each([
    ['a first public listing', {}, { studFee: 500, mode: 'public' }],
    ['a first private listing', {}, { studFee: 500, mode: 'private' }],
    ['a fee change on a preexisting listing', { studStatus: 'At Public Stud', studFee: 100 }, { studFee: 900 }],
    [
      'a mode change from private to public on a preexisting listing',
      { studStatus: 'At Private Stud', studFee: 400 },
      { studFee: 400, mode: 'public' },
    ],
  ])(
    'refuses %s for a retired 21-year-old and leaves listing and pending requests untouched',
    async (_label, existing, body) => {
      const retired = await stallion(21, existing);
      const requester = await makePlayer(PREFIX, 'requester', 2000);
      userIds.push(requester.user.id);
      const mare = await makeHorse(PREFIX, {
        ownerId: requester.user.id,
        sex: 'Mare',
        breedId: breed.id,
        dateOfBirth: birthDateForAge(5),
        age: 5,
      });
      horseIds.push(mare.id);
      const pendingReq = await prisma.breedingRecord.create({
        data: {
          kind: 'privateStud',
          status: 'PENDING',
          fee: existing.studFee ?? 400,
          sireId: retired.id,
          damId: mare.id,
          mareOwnerId: requester.user.id,
          stallionOwnerId: owner.user.id,
          sireName: retired.name,
          damName: mare.name,
          mareOwnerName: requester.user.username,
          stallionOwnerName: owner.user.username,
        },
      });
      const before = await listingOf(retired.id);

      const res = await listAtStud(owner.token, retired.id, body);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        code: 'stallionRetiredFromStud',
        message: `${retired.name} is retired and cannot stand at stud (21 game-years; horses breed until 20).`,
      });
      expect(await listingOf(retired.id)).toEqual(before);
      const reqAfter = await prisma.breedingRecord.findUnique({
        where: { id: pendingReq.id },
        select: { status: true },
      });
      expect(reqAfter?.status).toBe('PENDING');
    },
  );

  it('still allows unlisting a preexisting retired 21-year-old stallion and declines pending requests', async () => {
    const retired = await stallion(21, { studStatus: 'At Private Stud', studFee: 500 });
    const requester = await makePlayer(PREFIX, 'unlist-req', 2000);
    userIds.push(requester.user.id);
    const mare = await makeHorse(PREFIX, {
      ownerId: requester.user.id,
      sex: 'Mare',
      breedId: breed.id,
      dateOfBirth: birthDateForAge(5),
      age: 5,
    });
    horseIds.push(mare.id);
    const pendingReq = await prisma.breedingRecord.create({
      data: {
        kind: 'privateStud',
        status: 'PENDING',
        fee: 500,
        sireId: retired.id,
        damId: mare.id,
        mareOwnerId: requester.user.id,
        stallionOwnerId: owner.user.id,
        sireName: retired.name,
        damName: mare.name,
        mareOwnerName: requester.user.username,
        stallionOwnerName: owner.user.username,
      },
    });

    const res = await unlistAtStud(owner.token, retired.id);

    expect(res.status).toBe(200);
    expect(await listingOf(retired.id)).toEqual({ studStatus: 'Not at Stud', studFee: 0 });
    const reqAfter = await prisma.breedingRecord.findUnique({
      where: { id: pendingReq.id },
      select: { status: true },
    });
    expect(reqAfter?.status).toBe('DECLINED');
  });

  it('the stud search offers ages 3-20 and excludes stallions under 3 or 21+, even if pre-listed', async () => {
    const viewer = await makePlayer(PREFIX, 'viewer', 1000);
    userIds.push(viewer.user.id);
    const tooYoung = await stallion(2, { studStatus: 'At Public Stud', studFee: 100 });
    const minAge = await stallion(3, { studStatus: 'At Private Stud', studFee: 100 });
    const maxAge = await stallion(20, { studStatus: 'At Public Stud', studFee: 100 });
    const retired = await stallion(21, { studStatus: 'At Public Stud', studFee: 100 });

    const res = await request(app)
      .get(`/api/v1/marketplace/search?atStud=true&name=${encodeURIComponent(PREFIX)}&limit=100`)
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(res.status).toBe(200);
    const ids = res.body.data.horses.map(horse => horse.id);
    expect(ids).toContain(minAge.id);
    expect(ids).toContain(maxAge.id);
    expect(ids).not.toContain(tooYoung.id);
    expect(ids).not.toContain(retired.id);
  });
});
