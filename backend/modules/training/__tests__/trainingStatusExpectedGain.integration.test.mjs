/**
 * The training status carries the gain the next session will add
 * (Equoria-i6lbj), so the training window never hardcodes +5.
 *
 * An active (revealed) Eager Learner is +6; hidden, dormant or no trait is +5, so
 * the status never reveals a hidden trait. The number is checked against what a
 * real train call then adds. Real DB, real Express app, id-scoped cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import prisma from '../../../../packages/database/prismaClient.mjs';
import app from '../../../app.mjs';
import config from '../../../config/config.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { assignTestTrainer, cleanupTestTrainers, testTrainerFee } from '../../../tests/helpers/assignTrainer.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const rand = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;
let breed;

async function makeHorse(epigeneticModifiers) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-i6lbj-${rand()}`,
      dateOfBirth: gameCalendarDate(new Date(), -(6 * 7 + 1)),
      age: 6,
      sex: 'Mare',
      userId: user.id,
      breedId: breed.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      epigeneticModifiers,
    }),
  });
  horseIds.push(horse.id);
  await assignTestTrainer(horse);
  return horse;
}

async function post(path, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const getStatus = (horseId, discipline) =>
  request(app)
    .get(`/api/v1/training/status/${horseId}/${encodeURIComponent(discipline)}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Thoroughbred' } });
  if (!breed) {
    throw new Error('Needs the seeded Thoroughbred breed; refusing to skip.');
  }
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `TestFixture-i6lbj-${rand()}`,
      email: `testfixture-i6lbj-${rand()}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Gain',
      lastName: 'Preview',
      money: 100000,
    },
  });
  token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  cleanup.add(() => cleanupTestTrainers(), 'trainers');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'training logs');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: user.id } }), 'xp events');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 60000);

const active = { positive: ['eagerLearner'], negative: [], hidden: [], dormant: [] };
const hidden = { positive: [], negative: [], hidden: ['eagerLearner'], dormant: [] };
const dormant = { positive: [], negative: [], hidden: [], dormant: ['eagerLearner'] };
const plain = { positive: ['brave'], negative: [], hidden: [], dormant: [] };

describe('training status expectedDisciplineGain (Equoria-i6lbj)', () => {
  it('is 6 for a revealed active Eager Learner', async () => {
    const horse = await makeHorse(active);
    const res = await getStatus(horse.id, 'Dressage');
    expect(res.status).toBe(200);
    expect(res.body.data.expectedDisciplineGain).toBe(6);
  });

  it.each([
    ['hidden Eager Learner', hidden],
    ['dormant Eager Learner', dormant],
    ['another revealed trait', plain],
    ['no traits', undefined],
  ])('is 5 for %s, so a hidden trait is never revealed', async (_label, modifiers) => {
    const horse = await makeHorse(modifiers);
    const res = await getStatus(horse.id, 'Dressage');
    expect(res.status).toBe(200);
    expect(res.body.data.expectedDisciplineGain).toBe(5);
  });

  it('is null for a name that is no discipline', async () => {
    const horse = await makeHorse(active);
    const res = await getStatus(horse.id, 'Swimming');
    expect(res.status).toBe(200);
    expect(res.body.data.expectedDisciplineGain).toBeNull();
  });

  it('matches what the train call then adds to the score', async () => {
    const horse = await makeHorse(active);
    const before = await getStatus(horse.id, 'Dressage');
    const expected = before.body.data.expectedDisciplineGain;
    // Equoria-6ylxn.3 (old contract: no price sent): the fee the Train button shows.
    const trained = await post('/api/v1/training/train', {
      horseId: horse.id,
      discipline: 'Dressage',
      price: testTrainerFee,
    });
    expect(trained.status).toBe(200);
    const after = await getStatus(horse.id, 'Dressage');
    expect(after.body.data.score - before.body.data.score).toBe(expected);
  });
});
