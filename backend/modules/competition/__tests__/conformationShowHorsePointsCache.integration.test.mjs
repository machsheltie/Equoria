/**
 * Conformation Show Horse Points reach the owner at once (Equoria-k1p62.9,
 * Codex round-1208d). A player who read the cached Points status before the
 * nightly settlement must see the new 10 / 5 / 3 / 1 award on the next read,
 * not up to 60 seconds later: every settlement path drops the status cache
 * after the transaction commits (as the ridden-show executor does).
 *
 * Real settlement, real HTTP status route and cache, real database (equoria_test).
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { checkConformationEntryInTx, settleDueConformationShows } from '../services/conformationShowService.mjs';

const prefix = 'TestFixture-k1p629-hpcache';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
let seq = 0;
const groomIds = [];
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );

async function makeUser() {
  seq += 1;
  return createTestUser({
    username: `${prefix}-u${seq}-${tag}`,
    email: `${prefix}-u${seq}-${tag}@example.com`,
    money: 1000,
  });
}

async function makeEntrant(user, show, score) {
  seq += 1;
  const horse = await createTestHorse({
    name: `${prefix}-h${seq}-${tag}`,
    userId: user.id,
    conformationScores: regions(score),
    gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
    temperament: 'Calm',
    bondScore: 50,
    horseXp: 0,
    ...careForHealth('Good'),
  });
  const groom = await prisma.groom.create({
    data: { name: `${prefix}-g${seq}-${tag}`, personality: 'gentle', userId: user.id },
  });
  groomIds.push(groom.id);
  await prisma.groomAssignment.create({
    data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true, startDate: new Date() },
  });
  const decided = await prisma.$transaction(tx =>
    checkConformationEntryInTx(tx, { horseId: horse.id, groomId: groom.id, userId: user.id }),
  );
  await prisma.showEntry.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      userId: user.id,
      groomId: decided.groomId,
      groomSnapshot: decided.groomSnapshot,
    },
  });
  return horse;
}

async function dueShow(host) {
  seq += 1;
  return createTestShow({
    name: `${prefix}-s${seq}-${tag}`,
    discipline: 'Conformation',
    showType: 'conformation',
    status: 'open',
    entryFee: 0,
    prize: 0,
    levelMin: 1,
    levelMax: 10,
    openDate: noonOf(today - 8),
    closeDate: noonOf(today - 1),
    runDate: noonOf(today - 1),
    hostUserId: host.id,
    createdByUserId: host.id,
  });
}

/** The player's Points status through the real route (and its 60-second cache). */
async function pointsShown(user, horse) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const res = await request(app)
    .get(`/api/v1/horses/${horse.id}/xp`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data.currentXP;
}

afterAll(async () => {
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await cleanupTestData();
}, 60000);

describe('Conformation Horse Points are visible at once after settlement (Equoria-k1p62.9)', () => {
  it('a Points status cached before the run shows the 10 / 5 award straight after it', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const first = await makeEntrant(user, show, 80);
    const second = await makeEntrant(user, show, 60);

    expect(await pointsShown(user, first)).toBe(0);
    expect(await pointsShown(user, second)).toBe(0);

    expect(await settleDueConformationShows({ now: new Date(), showIds: [show.id], rng: () => 0.5 })).toBe(1);

    expect(await pointsShown(user, first)).toBe(10);
    expect(await pointsShown(user, second)).toBe(5);
  }, 120000);

  it('a class held one night and published later also shows its award at once', async () => {
    const { user: host } = await makeUser();
    const { user } = await makeUser();
    const show = await dueShow(host);
    const whole = await makeEntrant(user, show, 70);
    const broken = await makeEntrant(user, show, 60);
    await prisma.horse.update({ where: { id: broken.id }, data: { conformationScores: { head: 60 } } });

    const runNight = new Date();
    expect(await settleDueConformationShows({ now: runNight, showIds: [show.id], rng: () => 0.5 })).toBe(0);
    expect(await pointsShown(user, whole)).toBe(0);

    await prisma.horse.update({ where: { id: broken.id }, data: { conformationScores: regions(60) } });
    const later = new Date(runNight.getTime() + 2 * dayMs);
    expect(await settleDueConformationShows({ now: later, showIds: [show.id], rng: () => 0.5 })).toBe(1);

    expect(await pointsShown(user, whole)).toBe(10);
    expect(await pointsShown(user, broken)).toBe(5);
  }, 120000);
});
