/**
 * Equoria-zchsq: the groom pair's familiarity (GroomHorseSynergy.synergyScore) is
 * kept between 0 and 100 by the database itself, as the rider and trainer
 * familiarity rows already are (Equoria-40uae). No writer, service or raw
 * statement can store a score outside the scale.
 *
 * Real database (equoria_test), real Prisma writes, nothing mocked. Asserted on
 * the refusal's own data (see __tests__/helpers/expectPrismaRejection.mjs):
 * 23514 is check_violation.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';

const RUN = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let groom;
let pairRow;

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfzchsq-${RUN}`,
      email: `tfzchsq-${RUN}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Pair',
      lastName: 'Range',
      money: 1000,
    },
  });
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: [...horseIds] } } }), 'pairs');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');

  const horse = await createTestHorse(
    prisma,
    { name: `TestFixture-zchsq-${RUN}`, sex: 'Mare', age: 15, userId: user.id, healthStatus: 'Excellent' },
    horseIds,
  );
  groom = await prisma.groom.create({
    data: { name: `TestFixture-zchsq-${RUN}`, personality: 'patient', sessionRate: 40, startAge: 20, userId: user.id },
  });
  pairRow = await prisma.groomHorseSynergy.create({
    data: { groomId: groom.id, horseId: horse.id, synergyScore: 50 },
  });
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('groom pair familiarity stays 0..100 in the database', () => {
  it('refuses a score above 100 or below 0 on update', async () => {
    for (const synergyScore of [101, -1]) {
      expect(
        await prismaRejectionOf(prisma.groomHorseSynergy.update({ where: { id: pairRow.id }, data: { synergyScore } })),
      ).toBe('23514 on groom_horse_synergies_synergyScore_range');
    }
    expect((await prisma.groomHorseSynergy.findUnique({ where: { id: pairRow.id } })).synergyScore).toBe(50);
  });

  it('refuses a new pair stored above 100 or below 0', async () => {
    const other = await createTestHorse(
      prisma,
      { name: `TestFixture-zchsq-new-${RUN}`, sex: 'Mare', age: 15, userId: user.id, healthStatus: 'Excellent' },
      horseIds,
    );
    for (const synergyScore of [101, -1]) {
      expect(
        await prismaRejectionOf(
          prisma.groomHorseSynergy.create({ data: { groomId: groom.id, horseId: other.id, synergyScore } }),
        ),
      ).toBe('23514 on groom_horse_synergies_synergyScore_range');
    }
  });

  it('accepts the two ends of the scale, 0 and 100', async () => {
    for (const synergyScore of [0, 100]) {
      const stored = await prisma.groomHorseSynergy.update({ where: { id: pairRow.id }, data: { synergyScore } });
      expect(stored.synergyScore).toBe(synergyScore);
    }
  });
});
