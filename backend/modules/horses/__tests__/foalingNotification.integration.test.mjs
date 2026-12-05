/**
 * Sentinel test: foaling creates a foalBorn Notification row.
 *
 * Calls createFoalFromPregnancy() directly (same code path as runFoalingJob)
 * and asserts that a foalBorn Notification row is written to the DB.
 * The old code never touched the Notification table, so this test fails
 * before the foalingService fix.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const dayMs = 24 * 60 * 60 * 1000;

describe('SENTINEL: foal born → foalBorn Notification', () => {
  let user;
  let sire;
  let dam;
  let foalId;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `foal_notif_${Date.now()}@test.com`,
        username: `foal_notif_${Date.now()}`,
        password: 'irrelevant',
        firstName: 'Foal',
        lastName: 'Notif',
      },
    });

    const breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'sentinel test breed' },
    });

    const dob = gameCalendarDate(new Date(), -5 * 365);

    sire = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-FoalNotifSire-${Date.now()}`,
        sex: 'Stallion',
        dateOfBirth: dob,
        age: 5,
        breedId: breed.id,
        userId: user.id,
      }),
    });

    dam = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-FoalNotifDam-${Date.now()}`,
        sex: 'Mare',
        dateOfBirth: dob,
        age: 5,
        breedId: breed.id,
        userId: user.id,
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: {},
      }),
    });
  }, 30000);

  afterAll(async () => {
    // Scoped, fail-loud cleanup (Equoria-pemoo). All deletes are scoped (by
    // userId, id, or name-prefix) and run via the tracker so a failure surfaces
    // instead of being swallowed. Ordered: notifications, foal, sire/dam, user.
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: user.id } }), 'notifications');
    if (foalId) {
      cleanup.add(() => prisma.horse.delete({ where: { id: foalId } }), 'foal');
    }
    cleanup.add(
      () =>
        prisma.horse.deleteMany({
          where: { name: { startsWith: 'TestFixture-FoalNotif' }, userId: user.id },
        }),
      'sireDam',
    );
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    await cleanup.run();
  }, 30000);

  it('creates a foalBorn Notification row when a foal is born', async () => {
    const result = await createFoalFromPregnancy({
      damId: dam.id,
      sireId: sire.id,
      options: { userId: user.id },
    });

    expect(result.foal).toBeDefined();
    foalId = result.foal.id;

    const rows = await prisma.notification.findMany({
      where: { userId: user.id, type: 'foalBorn' },
    });

    expect(rows.length).toBeGreaterThanOrEqual(1);
    const payload = rows[0].payload;
    const expectedSex = result.foal.sex.toLowerCase();
    const expectedDate = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(result.foal.dateOfBirth));

    expect(payload).toMatchObject({
      foalName: result.foal.name,
      foalId: result.foal.id,
      foalSex: expectedSex,
      damName: dam.name,
      sireName: sire.name,
      bornDate: new Date(result.foal.dateOfBirth).toISOString().slice(0, 10),
      link: `/horses/${result.foal.id}`,
      message: `${dam.name} foaled a ${expectedSex} (${result.foal.id}) on ${expectedDate}`,
    });
  }, 30000);
});
