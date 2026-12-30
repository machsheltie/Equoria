/**
 * Players, horses, trainers and shows for the Training Grounds tests (Equoria-dcpyc.10), and
 * their cleanup. Import it only after the test has set its Prisma client: everything here goes
 * through the app and the client it finds.
 */
import { expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import prisma from '../../../packages/database/prismaClient.mjs';
import app from '../../app.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { gameCalendarDate } from '../../utils/gameTime.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';
import { testHorseData } from './createTestHorse.mjs';

export const origin = 'http://localhost:3000';
export const base = '/api/v1/training-grounds';
export const hourMs = 60 * 60 * 1000;
export const dayMs = 24 * hourMs;
export const tag = () => randomBytes(5).toString('hex');

export const cleanup = createCleanupTracker();
const userIds = [];
export const horseIds = [];
const trainerIds = [];
export const riderIds = [];
const showIds = [];
export const breedIds = [];

// Registered in order: results go with their shows; horses restrict their owner.
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
cleanup.add(
  () => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }),
  'training logs',
);
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xp events');
cleanup.add(
  () => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }),
  'transactions',
);
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

// ── Fixtures ────────────────────────────────────────────────────────────────────────────────

/** Ten stats of 22, so the standing in any discipline is 22 + training + tack. */
export const evenStats = Object.fromEntries(
  [
    'speed',
    'stamina',
    'agility',
    'balance',
    'precision',
    'intelligence',
    'strength',
    'flexibility',
    'obedience',
    'focus',
  ].map(stat => [stat, 22]),
);

/** A player with signed-in reads and a `press` of the Train button. */
export async function makePlayer() {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      email: `testfixture-grounds-${suffix}@test.com`,
      username: `TestFixture-grounds-${suffix}`,
      password: 'not-a-login',
      firstName: 'Training',
      lastName: 'Grounds',
      emailVerified: true,
      money: 5000,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const signed = call =>
    call
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const get = path => signed(request(app).get(path));
  return {
    id: user.id,
    get,
    list: async (query = {}) => {
      const res = await get(base).query(query);
      expect(res.status).toBe(200);
      return res.body.data;
    },
    sheet: async horseId => {
      const res = await get(`${base}/${horseId}`);
      expect(res.status).toBe(200);
      return res.body.data;
    },
    press: (horseId, discipline, price) =>
      signed(request(app).post('/api/v1/training/train')).send({ horseId, discipline, price }),
    feeFor: async horseId => {
      const res = await get('/api/v1/trainers/assignments');
      return res.body.data.find(row => row.isActive && row.horseId === horseId).trainerSessionRate;
    },
    money: async () =>
      (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money,
  };
}

export function horseData(player, name, extra = {}) {
  const age = extra.age ?? 8;
  return testHorseData(prisma, {
    ...evenStats,
    name,
    sex: 'Mare',
    age,
    dateOfBirth: birthDateForAge(age),
    healthStatus: 'Excellent',
    lastFedDate: new Date(),
    lastVettedDate: gameCalendarDate(),
    userId: player.id,
    ...extra,
  });
}

/** A fed, vetted mare of 8 with no trainer, unless told otherwise. */
export async function makeHorse(player, name, extra) {
  const horse = await prisma.horse.create({ data: await horseData(player, name, extra) });
  horseIds.push(horse.id);
  return horse;
}

export async function makeTrainer(player, extra = {}) {
  const trainer = await prisma.trainer.create({
    data: {
      userId: player.id,
      firstName: 'Owen',
      lastName: 'Hale',
      personality: 'focused',
      starLevel: 'rookie',
      speciality: 'Dressage',
      bio: 'fixture',
      ...extra,
    },
  });
  trainerIds.push(trainer.id);
  return trainer;
}

export const assign = (player, trainer, horses) =>
  prisma.trainerAssignment.createMany({
    data: horses.map(horse => ({ trainerId: trainer.id, horseId: horse.id, userId: player.id })),
  });

/** A horse with a trainer. */
export async function makeReadyHorse(player, name, extra, trainerExtra) {
  const horse = await makeHorse(player, name, extra);
  await assign(player, await makeTrainer(player, trainerExtra), [horse]);
  return horse;
}

export const inDays = days => new Date(Date.now() + days * dayMs);

/** An open ridden show, for every level, with an entry of `player` for each horse. */
export async function makeShow(player, horses, extra = {}) {
  const closeDate = extra.closeDate === undefined ? inDays(3) : extra.closeDate;
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-grounds-${tag()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 0,
      status: 'open',
      runDate: closeDate ?? inDays(3),
      ...extra,
      closeDate,
    },
  });
  showIds.push(show.id);
  await prisma.showEntry.createMany({
    data: horses.map(horse => ({
      showId: show.id,
      horseId: horse.id,
      userId: player.id,
      feePaid: 0,
    })),
  });
  return show;
}
