/**
 * The groom system answers only through its canonical routes (Equoria-car5d.5).
 *
 * Owner ruling 2026-12-03 #6 (.claude/rules/grooms.md §4, §6): every groom behavior
 * lives in backend/modules/grooms/; `/grooms/enhanced` and its controller and
 * interaction service are retired, and so is the `defaultGrooms` auto-assignment.
 * What stays, and is walked here end to end through the canonical routes a player's
 * screens call:
 *
 *   hiring pool        GET  /groom-marketplace/          POST /groom-marketplace/hire
 *   roster             GET  /grooms/user/:userId
 *   assignments        POST /groom-assignments           GET  /groom-assignments
 *   daily Groom Horse  POST /grooms/care/:horseId/groom  GET  /grooms/care/:horseId
 *   show handling      GET  /groom-assignments?horseId= (the horse's groom is its
 *                      conformation and parade handler; GET /groom-handlers/horse/:horseId
 *                      was retired as a duplicate: owner ruling q151, Equoria-s6cd0)
 *   payday             GET  /groom-salaries/pay-status   POST /groom-salaries/grooms/:groomId/pay
 *   retirement notice  the game's weekly pass, then GET /users/me/game-notifications
 *   legacy             GET  /grooms/:id/legacy/eligibility, GET /grooms/legacy/history
 *
 * No groom is ever handed to a player automatically (owner ruling 2026-10-20): the
 * roster is empty until the player hires from the pool.
 *
 * Real app, real DB, real auth and CSRF, no mocks; id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { processWeeklyCareerProgression } from '../index.mjs';
import { groomRetiredNotificationType } from '../services/groomRetirementService.mjs';
import { ensureRetirementSchedule } from '../services/groomRetirementScheduleService.mjs';

const ORIGIN = 'http://localhost:3000';
const runTag = `canon-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();

const userIds = [];
const horseIds = [];

async function makeUser(label) {
  const name = `${runTag}-${label}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${name}@test.com`,
      username: name,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Canonical',
      lastName: 'Groom',
      money: 5000,
      settings: {},
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return { user, token, csrf };
}

async function makeHorse(owner, label) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${runTag}-${label}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -6 * 7),
      age: 6,
      bondScore: 0,
      temperament: 'Calm',
      healthStatus: 'Excellent',
      userId: owner.user.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

const get = (owner, url) => request(app).get(url).set('Origin', ORIGIN).set('Authorization', `Bearer ${owner.token}`);

const post = (owner, url, body = {}) =>
  request(app)
    .post(url)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${owner.token}`)
    .set('X-CSRF-Token', owner.csrf.csrfToken)
    .set('Cookie', owner.csrf.cookieHeader)
    .send(body);

const groomIdsOf = () =>
  prisma.groom.findMany({ where: { userId: { in: userIds } }, select: { id: true } }).then(rows => rows.map(r => r.id));

let owner;
let horse;
let groom;

beforeAll(async () => {
  cleanup.add(async () => {
    const groomIds = await groomIdsOf();
    await prisma.groomLegacyLog.deleteMany({
      where: { OR: [{ retiredGroomId: { in: groomIds } }, { legacyGroomId: { in: groomIds } }] },
    });
    await prisma.groomSalaryPayment.deleteMany({ where: { userId: { in: userIds } } });
  }, 'legacy logs and salary payments');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomInteraction');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'foalActivity');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: horseIds } } }), 'groomHorseSynergy');
  cleanup.add(() => prisma.groomAssignmentLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'assignment logs');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomAssignment');
  cleanup.add(async () => {
    const groomIds = await groomIdsOf();
    await prisma.groomEngagement.deleteMany({ where: { groomId: { in: groomIds } } });
    await prisma.groomRetirementSchedule.deleteMany({ where: { groomId: { in: groomIds } } });
    await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  }, 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
  cleanup.add(
    () => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }),
    'staffMarketplaceState',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  owner = await makeUser('owner');
  horse = await makeHorse(owner, 'horse');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('the groom system through its canonical routes (Equoria-car5d.5)', () => {
  it('a new player has no groom until they hire one: nothing is auto-assigned', async () => {
    const roster = await get(owner, `/api/v1/grooms/user/${owner.user.id}`);
    expect(roster.status).toBe(200);
    expect(roster.body.grooms).toEqual([]);
    expect(await prisma.groomAssignment.count({ where: { foalId: horse.id } })).toBe(0);
  }, 60000);

  it('hiring pool: the player hires from the offers and the groom joins the roster', async () => {
    const pool = await get(owner, '/api/v1/groom-marketplace/');
    expect(pool.status).toBe(200);
    expect(pool.body.data.grooms.length).toBeGreaterThan(0);
    const [offer] = pool.body.data.grooms;

    const hired = await post(owner, '/api/v1/groom-marketplace/hire', { marketplaceId: offer.marketplaceId });
    expect(hired.status).toBe(201);
    expect(hired.body.data.cost).toBe(offer.weeklyFee);

    const roster = await get(owner, `/api/v1/grooms/user/${owner.user.id}`);
    expect(roster.status).toBe(200);
    expect(roster.body.grooms).toHaveLength(1);
    groom = roster.body.grooms[0];
    expect(groom.id).toBe(hired.body.data.groom.id);
    expect(['gentle', 'energetic', 'patient', 'strict']).toContain(groom.personality);
  }, 60000);

  it('assignments: the player assigns the groom to a horse and sees it listed', async () => {
    const created = await post(owner, '/api/v1/groom-assignments', { groomId: groom.id, horseId: horse.id });
    expect(created.status).toBe(201);
    expect(created.body.data.assignment).toMatchObject({ groomId: groom.id, foalId: horse.id, isActive: true });

    const listed = await get(owner, '/api/v1/groom-assignments');
    expect(listed.status).toBe(200);
    expect(listed.body.data.assignments.map(a => [a.groomId, a.foalId])).toEqual([[groom.id, horse.id]]);
  }, 60000);

  it('the retired /grooms/enhanced door is unmounted: its paths answer 404 and groom nothing', async () => {
    const reads = await Promise.all([
      get(owner, `/api/v1/grooms/enhanced/interactions/${groom.id}/${horse.id}`),
      get(owner, `/api/v1/grooms/enhanced/relationship/${groom.id}/${horse.id}`),
    ]);
    const write = await post(owner, '/api/v1/grooms/enhanced/interact', {
      horseId: horse.id,
      groomId: groom.id,
      interactionType: 'dailyCare',
    });
    expect([...reads.map(r => r.status), write.status]).toEqual([404, 404, 404]);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(0);
  }, 60000);

  it('daily Groom Horse: one press a day raises the bond; a second press the same day is refused', async () => {
    const before = await get(owner, `/api/v1/grooms/care/${horse.id}`);
    expect(before.status).toBe(200);
    expect(before.body.data).toMatchObject({ groomedToday: false, canGroomToday: true, bond: 0 });

    const groomed = await post(owner, `/api/v1/grooms/care/${horse.id}/groom`);
    expect(groomed.status).toBe(200);
    expect(groomed.body.data.groomedToday).toBe(true);
    expect(groomed.body.data.bond).toBeGreaterThan(0);
    const stored = await prisma.horse.findUnique({ where: { id: horse.id }, select: { bondScore: true } });
    expect(stored.bondScore).toBe(groomed.body.data.bond);

    const again = await post(owner, `/api/v1/grooms/care/${horse.id}/groom`);
    expect(again.status).toBe(409);
    expect(again.body.data.code).toBe('alreadyGroomedToday');
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1);
  }, 60000);

  // Old contract: read through GET /groom-handlers/horse/:horseId. Owner ruling q151
  // (Equoria-s6cd0) retired that duplicate; the horse's groom, its handler, is read
  // from the canonical GET /groom-assignments.
  it('show handling: the horse groom is its handler for conformation shows and parades', async () => {
    const res = await get(owner, `/api/v1/groom-assignments?horseId=${horse.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.assignments.map(a => [a.foalId, a.groomId])).toEqual([[horse.id, groom.id]]);
  }, 60000);

  it('payday: the hire fee paid this week, so Pay Groom has nothing more to take', async () => {
    const status = await get(owner, '/api/v1/groom-salaries/pay-status');
    expect(status.status).toBe(200);
    expect(status.body.data.grooms).toEqual([expect.objectContaining({ groomId: groom.id, paidThisWeek: true })]);

    const moneyBefore = Number((await prisma.user.findUnique({ where: { id: owner.user.id } })).money);
    const pay = await post(owner, `/api/v1/groom-salaries/grooms/${groom.id}/pay`);
    expect(pay.status).toBe(409);
    expect(pay.body.code).toBe('alreadyPaid');
    expect(Number((await prisma.user.findUnique({ where: { id: owner.user.id } })).money)).toBe(moneyBefore);
  }, 60000);

  it('payday: a groom not yet paid this week is paid with one press, once', async () => {
    const payer = await makeUser('payer');
    const unpaid = await prisma.groom.create({
      data: {
        name: `${runTag}-unpaid`,
        personality: 'gentle',
        starLevel: 'rookie',
        startAge: 20,
        userId: payer.user.id,
      },
    });
    // Hired a month ago, so this week's fee has not been taken yet.
    await prisma.groomEngagement.create({
      data: { groomId: unpaid.id, userId: payer.user.id, startedAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    });

    const before = await get(payer, '/api/v1/groom-salaries/pay-status');
    expect(before.status).toBe(200);
    expect(before.body.data.grooms).toEqual([
      expect.objectContaining({ groomId: unpaid.id, weeklyFee: 100, paidThisWeek: false, canAfford: true }),
    ]);

    // Equoria-6ylxn.2 (old contract: no amount sent): the press sends the amount its button shows.
    const paid = await post(payer, `/api/v1/groom-salaries/grooms/${unpaid.id}/pay`, { price: 100 });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid).toEqual({ groomId: unpaid.id, amount: 100 });
    expect(paid.body.data.grooms).toEqual([expect.objectContaining({ groomId: unpaid.id, paidThisWeek: true })]);
    expect(Number((await prisma.user.findUnique({ where: { id: payer.user.id } })).money)).toBe(4900);
    const rows = await prisma.groomSalaryPayment.findMany({ where: { userId: payer.user.id, status: 'paid' } });
    expect(rows.map(r => [r.groomId, r.amount])).toEqual([[unpaid.id, 100]]);

    const again = await post(payer, `/api/v1/groom-salaries/grooms/${unpaid.id}/pay`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('alreadyPaid');
    expect(Number((await prisma.user.findUnique({ where: { id: payer.user.id } })).money)).toBe(4900);
  }, 60000);

  it('legacy: a working groom is not yet eligible to mentor', async () => {
    const res = await get(owner, `/api/v1/grooms/${groom.id}/legacy/eligibility`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ eligible: false, reason: 'notRetired' });
  }, 60000);

  it('retirement: only the game retires a groom, and the player is told in the week it happens', async () => {
    const refused = await post(owner, `/api/v1/grooms/${groom.id}/retirement/process`);
    expect(refused.status).toBe(403);

    // One weekly pass short of the groom's hidden age: the next pass is the week it retires.
    const retirementAge = await ensureRetirementSchedule(prisma, groom.id);
    const { startAge } = await prisma.groom.findUnique({ where: { id: groom.id }, select: { startAge: true } });
    await prisma.groom.update({ where: { id: groom.id }, data: { careerWeeks: retirementAge - startAge - 1 } });

    const pass = await processWeeklyCareerProgression(owner.user.id);
    expect(pass.errors).toEqual([]);
    expect(pass.retirements).toEqual([expect.objectContaining({ groomId: groom.id })]);

    const inbox = await get(owner, '/api/v1/users/me/game-notifications');
    expect(inbox.status).toBe(200);
    const notices = inbox.body.data.notifications.filter(n => n.type === groomRetiredNotificationType);
    expect(notices).toHaveLength(1);
    expect(notices[0].isRead).toBe(false);
    expect(notices[0].payload).toMatchObject({ groomId: groom.id, horses: [{ id: horse.id, name: horse.name }] });
    expect(JSON.stringify(notices[0].payload)).not.toMatch(/retirementAge/i);

    const care = await get(owner, `/api/v1/grooms/care/${horse.id}`);
    expect(care.status).toBe(200);
    expect(care.body.data.groom).toBeNull();
  }, 60000);

  it('legacy: the player reads a real legacy row, and only their own', async () => {
    const mentorOwner = await makeUser('mentorOwner');
    const stranger = await makeUser('stranger');
    const mentor = await prisma.groom.create({
      data: {
        name: `${runTag}-mentor`,
        personality: 'gentle',
        starLevel: 'expert',
        startAge: 20,
        retired: true,
        isActive: false,
        userId: mentorOwner.user.id,
      },
    });
    const protege = await prisma.groom.create({
      data: {
        name: `${runTag}-protege`,
        personality: 'gentle',
        starLevel: 'rookie',
        startAge: 20,
        userId: mentorOwner.user.id,
      },
    });
    await prisma.groomLegacyLog.create({
      data: { retiredGroomId: mentor.id, legacyGroomId: protege.id, inheritedPerk: 'gentleHands' },
    });

    const res = await get(mentorOwner, '/api/v1/grooms/legacy/history');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      retiredGroomId: mentor.id,
      retiredGroomName: mentor.name,
      retiredGroomStarLevel: 'expert',
      protegeGroomId: protege.id,
      protegeGroomName: protege.name,
      protegeGroomStarLevel: 'rookie',
      inheritedPerk: 'gentleHands',
      inheritedPerkDetail: { id: 'gentleHands', name: 'Gentle Hands', description: expect.any(String) },
    });

    const others = await get(stranger, '/api/v1/grooms/legacy/history');
    expect(others.status).toBe(200);
    expect(others.body.data).toEqual([]);
  }, 60000);
});
