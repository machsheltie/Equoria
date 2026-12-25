/**
 * The training success response shows no trait numbers and no code names
 * (Equoria-issgt, Equoria-br8s1; Codex round desk-round-1203).
 *
 * Owner rulings: players never see code names, only authored labels, and never
 * read a trait's exact numbers. The old response carried `focusedStatGain`
 * ({ stat, amount: 2 }) and `disciplineGain` ({ base, eagerLearner: 1, total }),
 * and `traitEffects.appliedTraits` listed stored trait ids. The mechanics are
 * unchanged: the stat still rises by 2 and the score still rises by 6, which this
 * suite reads from the database. The approved total (`disciplineScoreIncrease`,
 * "+6 added") stays in the response.
 *
 * Equoria-suky9 (bead acceptance: API effect explanations come from the applied result, and
 * no revealed trait may be presented as mattering when it changed nothing): old contract,
 * `traitEffects.appliedTraits` listed every revealed trait of the horse (a revealed Brave
 * was "applied" to training though Brave has no training effect). New contract: it lists,
 * as authored labels, only the traits whose training effect changed this session (Eager
 * Learner's +1, Focused's stat gain).
 *
 * Real DB, real Express app (auth, CSRF, the POST /api/v1/training/train route),
 * no mocks, id-scoped cleanup.
 *
 * Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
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
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { assignTestTrainer, cleanupTestTrainers, testTrainerFee } from '../../../tests/helpers/assignTrainer.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { disciplineStats } from '../../competition/index.mjs';

const rand = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;

const dressageStats = disciplineStats.Dressage;

// The keys a successful train response may carry, and nothing else.
const allowedBodyKeys = [
  'disciplineScoreIncrease',
  'message',
  'nextEligibleDate',
  'success',
  'trainingFee',
  'traitEffects',
  'updatedScore',
  'xpAwarded',
];

async function makeHorse(epigeneticModifiers) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-issgt-resp-${rand()}`,
      dateOfBirth: birthDateForAge(6),
      age: 6,
      sex: 'Mare',
      userId: user.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      trainingCooldown: null,
      epigeneticModifiers,
    }),
  });
  horseIds.push(horse.id);
  await assignTestTrainer(horse);
  return horse;
}

const readHorse = id =>
  prisma.horse.findUnique({
    where: { id },
    select: {
      disciplineScores: true,
      ...Object.fromEntries(dressageStats.map(stat => [stat, true])),
    },
  });

const statSum = row => dressageStats.reduce((sum, stat) => sum + row[stat], 0);

async function train(horseId) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post('/api/v1/training/train')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId, discipline: 'Dressage', price: testTrainerFee });
}

/** Every key at any depth of a JSON value. */
function allKeys(value, keys = new Set()) {
  if (Array.isArray(value)) {
    value.forEach(item => allKeys(item, keys));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      allKeys(child, keys);
    }
  }
  return keys;
}

function expectNoTraitInternals(body) {
  const json = JSON.stringify(body);
  const keys = allKeys(body);
  for (const leaked of ['focusedStatGain', 'disciplineGain', 'eagerLearner', 'focused', 'amount', 'base']) {
    expect(keys.has(leaked)).toBe(false);
  }
  // No stored trait id anywhere, as a key or a value.
  expect(json).not.toContain('eagerLearner');
  expect(json).not.toContain('"focused"');
  expect(json).not.toContain('focusedStatGain');
  expect(json).not.toContain('disciplineGain');
  expect(Object.keys(body).sort()).toEqual(allowedBodyKeys);
  expect(Object.keys(body.traitEffects).sort()).toEqual(['appliedTraits', 'xpModifier']);
}

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `TestFixture-issgt-${rand()}`.slice(0, 30),
      email: `testfixture-issgt-resp-${rand()}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Response',
      lastName: 'Privacy',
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

describe('POST /api/v1/training/train hides trait numbers and code names (Equoria-issgt, Equoria-br8s1)', () => {
  it('an active Focused raises one Dressage stat by 2, and the response does not say which or by how much', async () => {
    const horse = await makeHorse({ positive: ['focused'], negative: [], hidden: [], dormant: [] });
    const before = await readHorse(horse.id);

    const res = await train(horse.id);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // The mechanic still fired: exactly +2 across the three scoring stats.
    const after = await readHorse(horse.id);
    expect(statSum(after) - statSum(before)).toBe(2);
    expect(after.disciplineScores.Dressage).toBe(5);
    expect(res.body.disciplineScoreIncrease).toBe(5);
    expectNoTraitInternals(res.body);
    // The horse's revealed traits travel as authored labels only.
    expect(res.body.traitEffects.appliedTraits).toEqual(['Focused']);
  });

  it('an active Eager Learner adds 6, and the response shows only the approved total', async () => {
    const horse = await makeHorse({ positive: ['eagerLearner'], negative: [], hidden: [], dormant: [] });

    const res = await train(horse.id);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect((await readHorse(horse.id)).disciplineScores.Dressage).toBe(6);
    expect(res.body.disciplineScoreIncrease).toBe(6);
    expect(res.body.message).toContain('+6 added');
    expectNoTraitInternals(res.body);
    expect(res.body.traitEffects.appliedTraits).toEqual(['Eager Learner']);
  });

  it('a hidden or dormant trait is never named in the response', async () => {
    const horse = await makeHorse({
      positive: ['brave'],
      negative: [],
      hidden: ['focused'],
      dormant: ['eagerLearner'],
    });

    const res = await train(horse.id);

    expect(res.status).toBe(200);
    expect(res.body.disciplineScoreIncrease).toBe(5);
    expectNoTraitInternals(res.body);
    // Brave is revealed but has no training effect, so nothing was applied (Equoria-suky9;
    // the old contract listed it here).
    expect(res.body.traitEffects.appliedTraits).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain('Focused');
    expect(JSON.stringify(res.body)).not.toContain('Eager Learner');
  });

  it('lists only the traits that changed the session, never a revealed trait with no training effect', async () => {
    const horse = await makeHorse({
      positive: ['brave', 'eagerLearner'],
      negative: ['fragile'],
      hidden: [],
      dormant: [],
    });

    const res = await train(horse.id);

    expect(res.status).toBe(200);
    expect(res.body.disciplineScoreIncrease).toBe(6);
    expect(res.body.traitEffects.appliedTraits).toEqual(['Eager Learner']);
  });
});
