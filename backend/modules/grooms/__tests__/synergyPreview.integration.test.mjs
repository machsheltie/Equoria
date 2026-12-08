/**
 * Integration test: GET /api/grooms/:groomId/horses/:horseId/synergy
 *
 * 31D-4 (Equoria-ictn): preview endpoint surfaces the temperament-groom synergy
 * for the UI BEFORE the player assigns the groom or starts an interaction.
 *
 * Real DB, real auth — no mocks, no bypass headers.
 *
 * Owner ruling Q-DESK-505 (2026-12-07, Equoria-tj2j9) with q164 (words, not
 * numbers): the preview names the pairing's fit as a word — positive, neutral or
 * negative — and never the bond modifier behind it, nor anything about the
 * groom's hidden likes and dislikes (those are revealed only as the groom's
 * stars rise). Old contract: data.synergyModifier (0.25 / -0.15) and a message
 * such as '+25% bonding (Nervous x patient)'.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud scoped cleanup. A cleanup delete that fails must
// fail the suite (not be swallowed by a silent no-op catch arm) so a leaked
// fixture surfaces at the source instead of tripping a canonical sentinel later.
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const TAG = `ictn-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}`;

describe('31D-4 (Equoria-ictn): GET /api/grooms/:groomId/horses/:horseId/synergy', () => {
  let user;
  let token;
  let nervousHorse;
  let patientGroom;
  let strictGroom;
  let hiddenLikesGroom;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    // Equoria-1ohys: fail-loud scoped cleanup. FK order — horse + grooms
    // (children of user; Horse.userId is Restrict) before the user. Groom*
    // child rows (interaction/synergy/assignmentLog) cascade-delete with the
    // groom/horse, so no separate child delete is needed for this read-only
    // preview suite. Scoped by id / userId; never a bare deleteMany.
    cleanup.add(() => prisma.horse.delete({ where: { id: nervousHorse?.id } }), 'horse');
    cleanup.add(() => (user ? prisma.groom.deleteMany({ where: { userId: user.id } }) : undefined), 'grooms');
    cleanup.add(() => prisma.user.delete({ where: { id: user?.id } }), 'user');

    user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `${TAG}@test.com`,
        username: TAG,
        password: 'irrelevant',
        firstName: 'Synergy',
        lastName: 'Preview',
        money: 1000,
      },
    });
    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

    const dob = new Date();
    dob.setFullYear(dob.getFullYear() - 1);
    nervousHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${TAG}-Nervous`,
        sex: 'mare',
        dateOfBirth: dob,
        age: 21,
        temperament: 'Nervous',
        userId: user.id,
      }),
    });

    patientGroom = await prisma.groom.create({
      data: {
        name: `${TAG}-Patient`,
        personality: 'patient',
        experience: 5,
        sessionRate: 20,
        userId: user.id,
        isActive: true,
      },
    });

    strictGroom = await prisma.groom.create({
      data: {
        name: `${TAG}-Strict`,
        personality: 'strict',
        experience: 5,
        sessionRate: 20,
        userId: user.id,
        isActive: true,
      },
    });

    hiddenLikesGroom = await prisma.groom.create({
      data: {
        name: `${TAG}-Energetic`,
        personality: 'energetic',
        experience: 5,
        sessionRate: 20,
        userId: user.id,
        isActive: true,
      },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('names a suiting pair positive, with no number (Nervous + patient)', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/${patientGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ fit: 'positive', temperament: 'Nervous', personality: 'patient' });
    expect(JSON.stringify(res.body.data)).not.toMatch(/\d|%/);
  }, 15000);

  it('names a clashing pair negative, with no number (Nervous + strict)', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/${strictGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ fit: 'negative', temperament: 'Nervous', personality: 'strict' });
    expect(JSON.stringify(res.body.data)).not.toMatch(/\d|%/);
  }, 15000);

  it("keeps the groom's hidden likes and dislikes out: a neutral pair stays neutral and nothing else is sent", async () => {
    // An energetic groom is neutral for a Nervous horse. This groom's hidden items
    // include a liking for Nervous horses and a dislike of a horse trait, none
    // revealed (a Rookie): the preview must neither name them nor let them move the fit.
    await prisma.groomGrowthProfile.create({
      data: {
        groomId: hiddenLikesGroom.id,
        items: [
          { kind: 'temperament', value: 'Nervous', sign: 'positive', revealed: false },
          { kind: 'trait', value: 'affectionate', sign: 'negative', revealed: false },
        ],
      },
    });

    const res = await request(app)
      .get(`/api/v1/grooms/${hiddenLikesGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ fit: 'neutral', temperament: 'Nervous', personality: 'energetic' });
    expect(JSON.stringify(res.body)).not.toMatch(/affectionate|growth|items|revealed|\d|%/i);
  }, 15000);

  it('returns 404 when groom does not exist', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/999999999/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  }, 15000);

  it('returns 401 without auth token', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/${patientGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  }, 15000);
});
