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
import { foalBornPayload } from '../services/foalBirthRecords.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// This file plants a mare in foal for 8 days with a sire: a due mare. Suites that
// hold the game-wide lock exclusive run the foaling job over every due mare in
// the database, and time-back suites move Horse.inFoalSinceDate on every
// player's rows (modules/staff/services/timeBackRules.mjs); either would foal or
// un-due this file's mare mid-test. It takes the game-wide suite lock in shared
// mode first and releases it last. It changes nothing game-wide, so other shared
// holders run alongside it (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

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

  it('creates a foalBorn Notification row using Eastern calendar date across UTC midnight', async () => {
    // 2026-12-05T02:00:00Z is 2026-12-04 9:00 PM EST — bornDate must be Dec 4, 2026.
    const easternEvening = new Date('2026-12-05T02:00:00.000Z');
    const result = await createFoalFromPregnancy({
      damId: dam.id,
      sireId: sire.id,
      options: { userId: user.id, now: easternEvening },
    });

    expect(result.foal).toBeDefined();
    foalId = result.foal.id;

    const rows = await prisma.notification.findMany({
      where: { userId: user.id, type: 'foalBorn' },
    });

    expect(rows.length).toBeGreaterThanOrEqual(1);
    const payload = rows[0].payload;
    const expectedSex = result.foal.sex.toLowerCase();

    expect(payload).toMatchObject({
      foalName: result.foal.name,
      foalId: result.foal.id,
      foalSex: expectedSex,
      damName: dam.name,
      sireName: sire.name,
      bornDate: '2026-12-04',
      link: `/horses/${result.foal.id}`,
      message: `${dam.name} foaled a ${expectedSex} (${result.foal.id}) on Dec 4, 2026`,
    });
  }, 30000);

  it('normalizes colt, filly, padded, and unknown sexes and falls back to Eastern calendar date', () => {
    const easternEvening = new Date('2026-12-05T02:00:00.000Z');
    const coltPayload = foalBornPayload(
      { id: 101, name: 'unnamed', sex: ' Colt ', dateOfBirth: new Date('2026-10-08T00:00:00.000Z') },
      { name: 'Starlight' },
      { name: 'Comet' },
    );
    expect(coltPayload).toMatchObject({
      foalSex: 'colt',
      bornDate: '2026-10-08',
      link: '/horses/101',
      message: 'Starlight foaled a colt (101) on Oct 8, 2026',
    });

    const fillyPayload = foalBornPayload(
      { id: 202, name: 'Moonflower', sex: 'Filly', dateOfBirth: new Date('2026-10-08T00:00:00.000Z') },
      { name: 'Wren' },
      { name: 'Thunder' },
    );
    expect(fillyPayload).toMatchObject({
      foalSex: 'filly',
      bornDate: '2026-10-08',
      link: '/horses/202',
      message: 'Wren foaled a filly (202) on Oct 8, 2026',
    });

    const fallbackPayload = foalBornPayload(
      { id: 303, name: 'unnamed', sex: '', dateOfBirth: null },
      { name: 'Wren' },
      { name: 'Thunder' },
      easternEvening,
    );
    expect(fallbackPayload).toMatchObject({
      foalSex: 'foal',
      bornDate: '2026-12-04',
      link: '/horses/303',
      message: 'Wren foaled a foal (303) on Dec 4, 2026',
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
