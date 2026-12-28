/**
 * Admin trait-revelation analytics endpoint — real-DB integration (Equoria-yznve).
 *
 * GET /api/v1/admin/traits/analytics aggregates TraitHistoryLog into operator
 * revelation stats: counts by traitName, by definitional category
 * (positive/negative/unknown), by UTC calendar day, plus a grand total.
 *
 * This suite proves (no mocks — real Express app, real DB, real JWT):
 * Old contract: the categories came from the legacy trait table (intelligent and bold positive,
 * nervous negative, legendaryBloodline rare). Owner ruling 2026-10-27 (q117) replaced the roster
 * with twenty traits (Equoria-qw4kp): category is the roster polarity, and a trait with no ruled
 * polarity yet, or off the roster, is "unknown". Owner ruling 2026-10-27 (q134-q139) then gave
 * the polarity: fearful, insecure, aloof, fragile, skittish, excitable negative, all others
 * positive. The planted traits: confident, resilient and brave (positive), fearful (negative),
 * and intelligent, a retired trait off the roster (unknown).
 *
 *   (a) the aggregate reflects PLANTED TraitHistoryLog rows exactly
 *       (per-trait, per-category, per-day, total) — sentinel-positive;
 *   (b) the endpoint is ADMIN-ONLY (non-admin → 403) — auth-scoping sentinel;
 *   (c) date-range filtering narrows the result to the in-window rows;
 *   (d) the empty case (a window with no rows) returns zeroed aggregates.
 *
 * Data is planted directly into TraitHistoryLog for horses owned by TWO
 * different users; the admin report is GLOBAL (cross-horse, cross-user) per the
 * issue AC — so seeing both users' rows is correct behavior, while a non-admin
 * is rejected outright. Cleanup is SCOPED to collected horse/user ids; deleting
 * a horse cascade-deletes its TraitHistoryLog rows (onDelete: Cascade), so the
 * planted history is removed with the horses.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ROUTE = '/api/v1/admin/traits/analytics';

// A sourceType unique to this suite so the date-window assertions can scope to
// ONLY this suite's planted rows and never see unrelated real-DB drift.
const suiteSource = `TestFixture-yznve-${randomBytes(8).toString('hex')}`;

// Fixed UTC days so the byDate buckets are deterministic.
const dayOne = '2024-01-10';
const dayTwo = '2024-01-12';

const createdHorseIds = [];
const createdUserIds = [];

async function makeUser(label) {
  const uid = `${label}_${randomBytes(8).toString('hex')}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `TestFixture-yznve-${uid}`,
      email: `testfixture_yznve_${uid}@example.com`,
      password: 'x'.repeat(60), // not used (token is signed directly)
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makeHorse(userId, name) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-yznve-${name}-${randomBytes(6).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: new Date('2023-01-01T00:00:00.000Z'),
      user: { connect: { id: userId } },
    }),
  });
  createdHorseIds.push(horse.id);
  return horse;
}

async function plantTrait(horseId, traitName, dayKey) {
  await prisma.traitHistoryLog.create({
    data: {
      horseId,
      traitName,
      sourceType: suiteSource,
      isEpigenetic: true,
      ageInDays: 5,
      timestamp: new Date(`${dayKey}T12:00:00.000Z`),
    },
  });
}

describe('Admin trait-revelation analytics (Equoria-yznve)', () => {
  let adminToken;
  let adminDevice;
  let nonAdminToken;

  beforeAll(async () => {
    const adminUser = await makeUser('admin');
    // Old contract: the reader was an admin. Owner ruling Q-DESK-509 A
    // (2026-12-07, Equoria-p7g0n): the trait-reveal totals are the Owner's alone,
    // so the reader is the owner; ownerTraitToolsAuthz pins the admin's 403.
    // Equoria-n256i (owner ruling q289): admin tools need the emailed staff check-in.
    await prisma.user.update({ where: { id: adminUser.id }, data: { role: 'owner' } });
    adminDevice = await checkedInDeviceCookie(adminUser.id);
    adminToken = generateTestToken({ id: adminUser.id, role: 'owner' });

    const plainUser = await makeUser('user');
    nonAdminToken = generateTestToken({ id: plainUser.id, role: 'user' });

    // Two owners → proves the admin report aggregates across users (global).
    const ownerA = await makeUser('ownerA');
    const ownerB = await makeUser('ownerB');
    const horseA = await makeHorse(ownerA.id, 'horseA');
    const horseB = await makeHorse(ownerB.id, 'horseB');

    // Plant a known distribution, scoped by suiteSource:
    //   confident (positive) × 2  → dayOne, dayTwo
    //   resilient (positive) × 1  → dayOne
    //   fearful   (negative) × 2  → dayOne (ownerA), dayTwo (ownerB)
    //   brave     (positive) × 1  → dayTwo
    //   intelligent (off the roster → unknown) × 1 → dayTwo
    // Totals: 7 rows; positive 4, negative 2, unknown 1.
    //   dayOne: confident, resilient, fearful            → 3
    //   dayTwo: confident, fearful, brave, intelligent   → 4
    await plantTrait(horseA.id, 'confident', dayOne);
    await plantTrait(horseA.id, 'confident', dayTwo);
    await plantTrait(horseA.id, 'resilient', dayOne);
    await plantTrait(horseA.id, 'fearful', dayOne);
    await plantTrait(horseB.id, 'fearful', dayTwo);
    await plantTrait(horseB.id, 'brave', dayTwo);
    await plantTrait(horseB.id, 'intelligent', dayTwo);
  }, 120000);

  afterAll(async () => {
    // Scoped cleanup — never a bare deleteMany. Deleting horses cascade-deletes
    // their TraitHistoryLog rows; users are deleted by collected id.
    if (createdHorseIds.length > 0) {
      await prisma.horse.deleteMany({ where: { id: { in: createdHorseIds } } });
    }
    if (createdUserIds.length > 0) {
      await deleteUsersInLockOrder(createdUserIds);
    }
  }, 60000);

  it('rejects a non-admin user with 403 (auth-scoping sentinel)', async () => {
    const res = await request(app).get(ROUTE).set('Authorization', `Bearer ${nonAdminToken}`);
    expect(res.status).toBe(403);
  });

  // Owner ruling 2026-10-19 (Equoria-6dace fix round 1): only the admin role
  // may see hidden traits; moderators may not. This report counts trait names
  // from history, hidden ones included, so a moderator must be refused.
  it('rejects a moderator with 403 (admin only)', async () => {
    const modUser = await makeUser('moderator');
    await prisma.user.update({ where: { id: modUser.id }, data: { role: 'moderator' } });
    const modToken = generateTestToken({ id: modUser.id, role: 'moderator' });
    const res = await request(app).get(ROUTE).set('Authorization', `Bearer ${modToken}`);
    expect(res.status).toBe(403);
  });

  it('rejects an unauthenticated request with 401', async () => {
    const res = await request(app).get(ROUTE);
    expect(res.status).toBe(401);
  });

  it('aggregates planted rows exactly (sentinel-positive), scoped by sourceType', async () => {
    const res = await request(app)
      .get(ROUTE)
      .query({ sourceType: suiteSource })
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', adminDevice);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { data } = res.body;

    // Total reflects exactly the 7 planted rows for this suite's sourceType.
    expect(data.total).toBe(7);

    // By traitName
    expect(data.byTraitName.confident).toBe(2);
    expect(data.byTraitName.resilient).toBe(1);
    expect(data.byTraitName.fearful).toBe(2);
    expect(data.byTraitName.brave).toBe(1);
    expect(data.byTraitName.intelligent).toBe(1);

    // By definitional category. Owner ruling 2026-10-27 (q134-q139): negative =
    // fearful, insecure, aloof, fragile, skittish, excitable; all others positive,
    // so brave is positive now (it was unknown before she ruled its polarity).
    // confident+resilient+brave=positive, fearful=negative, intelligent (off the
    // roster)=unknown. Hidden runtime flag is not
    // persisted — category is by trait definition (documented data-reality limitation).
    expect(data.byCategory.positive).toBe(4);
    expect(data.byCategory.negative).toBe(2);
    expect(data.byCategory).not.toHaveProperty('rare');
    expect(data.byCategory.unknown).toBe(1);

    // Category counts reconcile to the total.
    const catSum = data.byCategory.positive + data.byCategory.negative + data.byCategory.unknown;
    expect(catSum).toBe(data.total);

    // Over-time buckets (UTC calendar day) — the data DOES support time-series.
    expect(data.byDate[dayOne]).toBe(3);
    expect(data.byDate[dayTwo]).toBe(4);

    // sourceType echoed back.
    expect(data.sourceType).toBe(suiteSource);
  });

  it('date-range filter narrows to in-window rows', async () => {
    // Window covering only dayOne.
    const res = await request(app)
      .get(ROUTE)
      .query({
        sourceType: suiteSource,
        startDate: '2024-01-10T00:00:00.000Z',
        endDate: '2024-01-10T23:59:59.999Z',
      })
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', adminDevice);

    expect(res.status).toBe(200);
    const { data } = res.body;
    expect(data.total).toBe(3); // dayOne only: confident, resilient, fearful
    expect(data.byTraitName.confident).toBe(1);
    expect(data.byTraitName.resilient).toBe(1);
    expect(data.byTraitName.fearful).toBe(1);
    expect(data.byTraitName.brave).toBeUndefined();
    expect(data.byDate[dayOne]).toBe(3);
    expect(data.byDate[dayTwo]).toBeUndefined();
  });

  it('empty window returns zeroed aggregates (empty case)', async () => {
    const res = await request(app)
      .get(ROUTE)
      .query({
        sourceType: suiteSource,
        startDate: '2000-01-01T00:00:00.000Z',
        endDate: '2000-01-02T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', adminDevice);

    expect(res.status).toBe(200);
    const { data } = res.body;
    expect(data.total).toBe(0);
    expect(data.byTraitName).toEqual({});
    expect(data.byCategory).toEqual({ positive: 0, negative: 0, unknown: 0 });
    expect(data.byDate).toEqual({});
  });

  it('rejects an unparseable startDate with 400', async () => {
    const res = await request(app)
      .get(ROUTE)
      .query({ startDate: 'not-a-date' })
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', adminDevice);
    expect(res.status).toBe(400);
  });
});
