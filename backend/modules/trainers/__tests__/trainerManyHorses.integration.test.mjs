/**
 * One trainer, many horses (Equoria-sriba).
 *
 * Owner ruling 2026-12-25 (chat-1225-trainers): "Trainers shouldnt only be able to
 * train one horse." Old contract: one active horse per trainer. A horse still has one
 * trainer, and a trainer and horse are together once.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs autoRetireOverdueTrainers and
 * accrueAssignedStaffFamiliarity, which read every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, horseRowLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { accrueAssignedStaffFamiliarity } from '../../horses/index.mjs';
import {
  autoRetireOverdueTrainers,
  trainerMandatoryRetirementWeeks,
} from '../services/riderTrainerRetirementService.mjs';

const prefix = 'TestFixture-sriba';
const noviceFee = 200; // two stars (owner ruling q226)
const startMoney = 1000;
const tag = () => randomBytes(5).toString('hex');
const barrierClient = createBarrierClient();

describe('one trainer, many horses (Equoria-sriba)', () => {
  let cleanup;
  let player;
  let trainer;
  let horses;

  const makeTrainer = (lastName, extra = {}) =>
    prisma.trainer.create({
      data: {
        firstName: prefix,
        lastName: `${lastName}-${tag()}`,
        personality: 'focused',
        speciality: 'Dressage',
        starLevel: 'novice',
        userId: player.id,
        ...extra,
      },
    });

  async function send(method, path, body) {
    const csrf = await fetchCsrf(app);
    const call = request(app)[method](path);
    return call
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${player.token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  }

  const assign = (trainerId, horseId) => send('post', '/api/v1/trainers/assignments', { trainerId, horseId });
  const activeRows = where =>
    prisma.trainerAssignment.findMany({ where: { ...where, isActive: true }, orderBy: { horseId: 'asc' } });
  const horsesOf = async trainerId => (await activeRows({ trainerId })).map(row => row.horseId);
  const ids = () => horses.map(horse => horse.id);

  async function assignAll() {
    for (const horse of horses) {
      expect((await assign(trainer.id, horse.id)).status).toBe(201);
    }
  }

  beforeEach(async () => {
    cleanup = createCleanupTracker();
    const createdHorseIds = [];
    const suffix = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${prefix}-${suffix}`,
        email: `${prefix}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Many',
        lastName: 'Horses',
        money: startMoney,
        level: 5,
      },
    });
    player = { id: user.id, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
    cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: createdHorseIds } } }), 'trainingLogs');
    cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { userId: user.id } }), 'trainerAssignments');
    cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
    cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: user.id } }), 'staffMarketplaceState');
    cleanup.add(() => cleanupTestHorses(prisma, createdHorseIds), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');

    trainer = await makeTrainer('Shared');
    horses = [];
    for (let i = 0; i < 3; i += 1) {
      horses.push(
        await createTestHorse(
          prisma,
          {
            name: `${prefix}-horse-${i}-${suffix}`,
            sex: 'Mare',
            dateOfBirth: birthDateForAge(6),
            age: 6,
            userId: user.id,
            healthStatus: 'Excellent',
            lastFedDate: new Date(),
          },
          createdHorseIds,
        ),
      );
    }
    horses.sort((a, b) => a.id - b.id);
  }, 60000);

  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect(), 30000);

  it('is assigned to three horses, the list names each one, and unassigning one keeps the others', async () => {
    await assignAll();
    expect(await horsesOf(trainer.id)).toEqual(ids());

    const list = await send('get', '/api/v1/trainers/assignments');
    expect(list.body.data.map(row => row.horseId).sort((a, b) => a - b)).toEqual(ids());

    const [, middle] = await activeRows({ trainerId: trainer.id });
    expect((await send('delete', `/api/v1/trainers/assignments/${middle.id}`)).status).toBe(200);
    expect(await horsesOf(trainer.id)).toEqual([horses[0].id, horses[2].id]);
  }, 60000);

  it('a trainer hired from a horse page can take the next horse too', async () => {
    const marketplaceId = `mid-${tag()}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: player.id,
        staffType: 'trainer',
        offers: [
          {
            marketplaceId,
            firstName: 'Offer',
            lastName: 'Trainer',
            personality: 'patient',
            starLevel: 'novice',
            speciality: 'Dressage',
            sessionRate: noviceFee,
            bio: 'fixture',
          },
        ],
        refreshCount: 0,
      },
    });
    const hired = await send('post', '/api/v1/trainers/marketplace/hire', { marketplaceId, horseId: horses[0].id });
    expect(hired.status).toBe(201);
    const hiredId = hired.body.data.trainer.id;

    expect((await assign(hiredId, horses[1].id)).status).toBe(201);
    expect(await horsesOf(hiredId)).toEqual([horses[0].id, horses[1].id]);
  }, 60000);

  it('each horse trains with them and pays the usual fee once', async () => {
    await assignAll();
    for (const horse of horses.slice(0, 2)) {
      const res = await send('post', '/api/v1/training/train', {
        horseId: horse.id,
        discipline: 'Dressage',
        price: noviceFee,
      });
      expect(res.status).toBe(200);
      expect(res.body.trainingFee).toBe(noviceFee);
    }

    const { money } = await prisma.user.findUnique({ where: { id: player.id }, select: { money: true } });
    expect(Number(money)).toBe(startMoney - 2 * noviceFee);
    for (const horse of horses.slice(0, 2)) {
      expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(1);
    }
  }, 60000);

  it('two of their horses trained at the same moment pay one fee each', async () => {
    await assignAll();
    // Both sessions read the trainer's row, so holding it keeps both in flight at once.
    const answers = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "trainers" WHERE "id" = ${trainer.id} FOR UPDATE`,
      horses
        .slice(0, 2)
        .map(
          horse => () =>
            send('post', '/api/v1/training/train', { horseId: horse.id, discipline: 'Dressage', price: noviceFee }),
        ),
    );

    expect(answers.map(res => [res.status, res.body.trainingFee])).toEqual([
      [200, noviceFee],
      [200, noviceFee],
    ]);
    const { money } = await prisma.user.findUnique({ where: { id: player.id }, select: { money: true } });
    expect(Number(money)).toBe(startMoney - 2 * noviceFee);
    for (const horse of horses.slice(0, 2)) {
      expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(1);
    }
  }, 60000);

  it('another trainer replaces them on that horse only', async () => {
    await assignAll();
    const second = await makeTrainer('Second');

    expect((await assign(second.id, horses[1].id)).status).toBe(201);

    expect(await horsesOf(second.id)).toEqual([horses[1].id]);
    expect(await horsesOf(trainer.id)).toEqual([horses[0].id, horses[2].id]);
  }, 60000);

  it('the same pair again is refused with its own code, and the first row is untouched', async () => {
    expect((await assign(trainer.id, horses[0].id)).status).toBe(201);
    const [before] = await activeRows({ horseId: horses[0].id });

    const again = await assign(trainer.id, horses[0].id);

    expect([again.status, again.body.code]).toEqual([400, 'alreadyOnHorse']);
    const rows = await prisma.trainerAssignment.findMany({ where: { horseId: horses[0].id } });
    expect(rows).toEqual([before]);
  }, 60000);

  it('letting them go ends every assignment', async () => {
    await assignAll();
    expect((await send('delete', `/api/v1/trainers/${trainer.id}/dismiss`)).status).toBe(200);
    expect(await horsesOf(trainer.id)).toEqual([]);

    const refused = await assign(trainer.id, horses[0].id);
    expect([refused.status, refused.body.code]).toEqual([400, 'staffRetired']);
  }, 60000);

  it('retiring ends every assignment', async () => {
    await assignAll();
    await prisma.trainer.update({
      where: { id: trainer.id },
      data: { careerWeeks: trainerMandatoryRetirementWeeks },
    });

    const result = await autoRetireOverdueTrainers();

    expect(result.retiredIds).toContain(trainer.id);
    expect(await horsesOf(trainer.id)).toEqual([]);
  }, 60000);

  it('the nightly pass gives each of their horses its own day', async () => {
    await assignAll();
    await accrueAssignedStaffFamiliarity();

    const pairs = await prisma.horseTrainerRelationship.findMany({
      where: { trainerId: trainer.id },
      orderBy: { horseId: 'asc' },
      select: { horseId: true, activeAssignmentDays: true },
    });
    expect(pairs).toEqual(ids().map(horseId => ({ horseId, activeAssignmentDays: 1 })));
  }, 60000);

  it('the same pair sent at once makes one row; the rest hear it is already so', async () => {
    const [horse] = horses;
    const answers = await raceBehindLock(
      barrierClient,
      horseRowLock(horse.id),
      Array.from({ length: 3 }, () => () => assign(trainer.id, horse.id)),
    );

    expect(answers.map(res => res.status).sort()).toEqual([201, 400, 400]);
    for (const refused of answers.filter(res => res.status === 400)) {
      expect(refused.body.code).toBe('alreadyOnHorse');
    }
    expect(await prisma.trainerAssignment.count({ where: { horseId: horse.id } })).toBe(1);
  }, 60000);

  it('two trainers and two horses assigned every way at once: each horse ends with one trainer', async () => {
    const second = await makeTrainer('Second');
    const pairs = [trainer, second].flatMap(t => horses.slice(0, 2).map(h => [t.id, h.id]));

    const answers = await Promise.all(pairs.map(([trainerId, horseId]) => assign(trainerId, horseId)));

    expect(answers.map(res => res.status)).toEqual([201, 201, 201, 201]);
    for (const horse of horses.slice(0, 2)) {
      expect(await activeRows({ horseId: horse.id })).toHaveLength(1);
    }
  }, 60000);
});
