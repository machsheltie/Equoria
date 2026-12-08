/**
 * GET /api/v1/grooms/:groomId/horses/:horseId/synergy refuses a groom or a
 * horse that is not the caller's (Equoria-qkm70).
 *
 * The preview answers the hidden match between a horse's temperament and a
 * groom's personality. It only required a login, so any player could read that
 * match for any groom and any horse in the game. Like every other groom route
 * (requireOwnership on GET /grooms/:id/profile and /:id/assignment-logs, the
 * groom-assignment 404s of Equoria-g750f.1), a groom or horse that is missing
 * or another player's is one and the same 404, so the answer cannot tell them
 * apart.
 *
 * Each refusal is paired with the two players' own previews succeeding (200),
 * so the only thing wrong with a refused request is whose groom or horse it
 * names.
 *
 * Real app (supertest), real test database, id-scoped fail-loud cleanup; no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const runTag = `qkm70-${randomBytes(4).toString('hex')}`;
const tag = () => randomBytes(4).toString('hex');

const userIds = [];
const groomIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();

let owner;
let rival;

async function makePlayer(label) {
  const name = `${runTag}-${label}-${tag()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: name.slice(0, 30),
      email: `${name}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Synergy',
      lastName: 'Ownership',
      money: 1000,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

async function makeGroom(player, label, personality) {
  const groom = await prisma.groom.create({
    data: {
      name: `${runTag}-${label}-${tag()}`,
      personality,
      starLevel: 'rookie',
      startAge: 22,
      userId: player.user.id,
      isActive: true,
    },
  });
  groomIds.push(groom.id);
  return groom;
}

function makeHorse(player, label, temperament) {
  return createTestHorse(
    prisma,
    { name: `${runTag}-${label}-${tag()}`, sex: 'Mare', age: 6, temperament, userId: player.user.id },
    horseIds,
  );
}

function synergy(actor, groomId, horseId) {
  return request(app)
    .get(`/api/v1/grooms/${groomId}/horses/${horseId}/synergy`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${actor.token}`);
}

/** A refusal: 404, no preview data, and neither hidden value anywhere in the answer. */
function expectRefused(res, message, hiddenValues) {
  expect(res.status).toBe(404);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toBe(message);
  expect(res.body).not.toHaveProperty('data');
  for (const value of hiddenValues) {
    expect(res.text).not.toContain(value);
  }
}

beforeAll(async () => {
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  owner = await makePlayer('owner');
  rival = await makePlayer('rival');
  // Nervous x patient and Nervous x strict are both non-zero matches, so a leak
  // would carry a real, non-trivial value.
  owner.groom = await makeGroom(owner, 'owner-groom', 'patient');
  owner.horse = await makeHorse(owner, 'owner-horse', 'Nervous');
  rival.groom = await makeGroom(rival, 'rival-groom', 'strict');
  rival.horse = await makeHorse(rival, 'rival-horse', 'Nervous');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe("synergy preview refuses another player's groom or horse (Equoria-qkm70)", () => {
  it("the rival's own groom with the owner's horse is 404 'Horse not found'", async () => {
    const res = await synergy(rival, rival.groom.id, owner.horse.id);
    expectRefused(res, 'Horse not found', ['Nervous', 'strict']);
  }, 15000);

  it("the owner's groom with the rival's own horse is 404 'Groom not found'", async () => {
    const res = await synergy(rival, owner.groom.id, rival.horse.id);
    expectRefused(res, 'Groom not found', ['Nervous', 'patient']);
  }, 15000);

  it("the owner's groom with the owner's horse is 404 'Groom not found'", async () => {
    const res = await synergy(rival, owner.groom.id, owner.horse.id);
    expectRefused(res, 'Groom not found', ['Nervous', 'patient']);
  }, 15000);

  it("a missing groom and another player's groom get byte-identical 404s", async () => {
    const gone = await prisma.groom.create({
      data: { name: `${runTag}-gone-${tag()}`, personality: 'patient', starLevel: 'rookie', startAge: 22 },
    });
    await prisma.groom.delete({ where: { id: gone.id } });

    const foreign = await synergy(rival, owner.groom.id, rival.horse.id);
    const missing = await synergy(rival, gone.id, rival.horse.id);

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(missing.text).toBe(foreign.text);
  }, 15000);

  it("a missing horse and another player's horse get byte-identical 404s", async () => {
    const gone = await makeHorse(rival, 'gone-horse', 'Nervous');
    await prisma.horse.delete({ where: { id: gone.id } });

    const foreign = await synergy(rival, rival.groom.id, owner.horse.id);
    const missing = await synergy(rival, rival.groom.id, gone.id);

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(missing.text).toBe(foreign.text);
  }, 15000);

  // Q-DESK-517 B (2026-12-08, Equoria-t8i6m): a Rookie with nothing revealed has
  // no known likes or dislikes to send, and the personality fit is never sent.
  // Old contract: the 200 carried { temperament, personality } (and the fit word).
  it('each player still reads the preview for their own groom and horse (200)', async () => {
    const ownerRes = await synergy(owner, owner.groom.id, owner.horse.id);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.data).toEqual({ known: [] });

    const rivalRes = await synergy(rival, rival.groom.id, rival.horse.id);
    expect(rivalRes.status).toBe(200);
    expect(rivalRes.body.data).toEqual({ known: [] });
  }, 15000);
});
