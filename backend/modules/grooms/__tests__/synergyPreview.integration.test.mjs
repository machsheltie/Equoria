/**
 * Integration test: GET /api/grooms/:groomId/horses/:horseId/synergy
 *
 * 31D-4 (Equoria-ictn): preview endpoint surfaces the temperament-groom synergy
 * for the UI BEFORE the player assigns the groom or starts an interaction.
 *
 * Real DB, real auth — no mocks, no bypass headers.
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-517 B (2026-12-08,
 * Equoria-t8i6m): nothing about fit, the groom's personality included, is shown
 * until the groom's stars reveal it. The preview therefore sends only `known`:
 * the groom's REVEALED likes and dislikes that bear on this horse, in the same
 * authored words as the groom's profile, and never a number (q164). Hidden items
 * never appear, and a like or dislike for a horse trait is named only for a trait
 * the horse shows, so the answer cannot leak a hidden horse trait either.
 * Old contracts: data.synergyModifier (0.25 / -0.15) with a '+25% bonding
 * (Nervous x patient)' message (until Equoria-tj2j9), then data.fit ('positive' |
 * 'neutral' | 'negative') with the horse's temperament and the groom's personality
 * (Equoria-tj2j9, before Q-DESK-517 B).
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

  // Nothing about the personality fit, the groom's personality or the horse's
  // temperament, in any form.
  const fitWords =
    /fit|positive|neutral|negative|suit|clash|personalit|temperament|patient|strict|energetic|nervous|\d|%/i;

  it('sends nothing about a suiting pair before the stars reveal it (Nervous + patient)', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/${patientGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ known: [] });
    expect(JSON.stringify(res.body)).not.toMatch(fitWords);
  }, 15000);

  it('sends nothing about a clashing pair before the stars reveal it (Nervous + strict)', async () => {
    const res = await request(app)
      .get(`/api/v1/grooms/${strictGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ known: [] });
    expect(JSON.stringify(res.body)).not.toMatch(fitWords);
  }, 15000);

  it("names only the groom's revealed likes and dislikes that bear on this horse, in words", async () => {
    // The horse shows Brave and Curious; Affectionate is still hidden on it.
    await prisma.horse.update({
      where: { id: nervousHorse.id },
      data: {
        epigeneticModifiers: { positive: ['brave', 'curious'], negative: [], hidden: ['affectionate'] },
      },
    });
    const breed = await prisma.breed.findUnique({
      where: { id: nervousHorse.breedId },
      select: { name: true },
    });
    const revealedGroom = await prisma.groom.create({
      data: {
        name: `${TAG}-Revealed`,
        personality: 'patient',
        starLevel: 'novice',
        experience: 5,
        sessionRate: 20,
        userId: user.id,
        isActive: true,
      },
    });
    await prisma.groomGrowthProfile.create({
      data: {
        groomId: revealedGroom.id,
        items: [
          // Shown: revealed, and each bears on this horse.
          { kind: 'trait', value: 'brave', sign: 'negative', revealed: true },
          { kind: 'temperament', value: 'Nervous', sign: 'positive', revealed: true },
          { kind: 'breed', value: nervousHorse.breedId, sign: 'positive', revealed: true },
          // Not shown: a like for a trait still hidden on the horse.
          { kind: 'trait', value: 'affectionate', sign: 'positive', revealed: true },
          // Not shown: a like for a trait the horse shows, but not yet revealed on the groom.
          { kind: 'trait', value: 'curious', sign: 'positive', revealed: false },
          // Not shown: revealed, but nothing to do with this horse.
          { kind: 'trait', value: 'fearful', sign: 'negative', revealed: true },
          { kind: 'temperament', value: 'Calm', sign: 'negative', revealed: true },
          { kind: 'discipline', value: 'Dressage', sign: 'positive', revealed: true },
        ],
      },
    });

    const res = await request(app)
      .get(`/api/v1/grooms/${revealedGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      known: [
        { heading: 'Horse traits', label: 'Brave', note: 'Weakness' },
        { heading: 'Temperaments', label: 'Nervous', note: 'Strength' },
        { heading: 'Favorite breeds', label: breed.name, note: 'Favorite' },
      ],
    });
    // The personality fit stays unsaid even for a groom past Rookie, and no number
    // or stored code name goes out.
    expect(JSON.stringify(res.body)).not.toMatch(
      /affectionate|curious|fearful|calm|dressage|fit|suit|clash|personalit|patient|\d|%/i,
    );
  }, 15000);

  it("keeps the groom's hidden likes and dislikes out: nothing is sent while none is revealed", async () => {
    // This groom's hidden items include a liking for Nervous horses and a dislike
    // of a horse trait, none revealed (a Rookie): the preview must not name them.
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
    expect(res.body.data).toEqual({ known: [] });
    expect(JSON.stringify(res.body)).not.toMatch(/affectionate|growth|items|revealed|\d|%/i);
    expect(JSON.stringify(res.body)).not.toMatch(fitWords);
  }, 15000);

  it('names a horse trait only while it is active: a listed trait that is also hidden or dormant is not matched (Equoria-suky9)', async () => {
    // A malformed row: Heart is listed and dormant, Affectionate listed and hidden.
    // Only Brave is active, the same set the show scorer reads (activeTraitKeys).
    await prisma.horse.update({
      where: { id: nervousHorse.id },
      data: {
        epigeneticModifiers: {
          positive: ['brave', 'heart', 'affectionate'],
          negative: [],
          hidden: ['affectionate'],
          dormant: ['heart'],
        },
      },
    });
    const activeOnlyGroom = await prisma.groom.create({
      data: {
        name: `${TAG}-ActiveOnly`,
        personality: 'patient',
        starLevel: 'novice',
        experience: 5,
        sessionRate: 20,
        userId: user.id,
        isActive: true,
      },
    });
    await prisma.groomGrowthProfile.create({
      data: {
        groomId: activeOnlyGroom.id,
        items: [
          { kind: 'trait', value: 'brave', sign: 'positive', revealed: true },
          { kind: 'trait', value: 'heart', sign: 'positive', revealed: true },
          { kind: 'trait', value: 'affectionate', sign: 'negative', revealed: true },
        ],
      },
    });

    const res = await request(app)
      .get(`/api/v1/grooms/${activeOnlyGroom.id}/horses/${nervousHorse.id}/synergy`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      known: [{ heading: 'Horse traits', label: 'Brave', note: 'Strength' }],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/heart|affectionate/i);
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
