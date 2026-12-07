/**
 * Equoria-masgo: the foal care port fails closed until the app registers the schedule.
 *
 * The horses module's familiarity accrual checks a Playful foal's enrichment against the
 * grooms module's foal care schedule (foalCareToday) through a port
 * (modules/horses/services/foalCarePort.mjs, Equoria-40uae.4). Only the app layer fills
 * it: backend/app/routers.mjs calls registerFoalCareSchedule in buildRouters. Unfilled,
 * the port throws rather than answer "no enrichment", so Playful can never silently stop
 * applying. This file proves both halves on real code and the equoria_test database.
 *
 * It never loads app.mjs or routers.mjs, so the copies it imports statically are exactly
 * what a script or test that skips the app sees (the last case). The port cases each take
 * a fresh copy of the port in its own module registry (jest.isolateModulesAsync, as in
 * modules/staff/__tests__/staffDeviceCookieProfiles.integration.test.mjs), so registering
 * one there changes nothing any other test in this worker reads.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time.
 */

import { describe, it, expect, jest, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { foalCareToday } from '../modules/grooms/index.mjs';
import { accrueStaffFamiliarityTx } from '../modules/horses/index.mjs';

const RUN = randomBytes(4).toString('hex');
const hourMs = 60 * 60 * 1000;
const notRegistered = 'The foal care schedule was not registered at start-up';

/** Noon Eastern, 30 game days ago: a past day every case below shares. */
const now = new Date(startOfGameDayIndex(gameDayIndex(new Date()) - 30).getTime() + 12 * hourMs);
/** A birth date that makes the horse `daysOld` Eastern days old at `now`. */
const bornDaysBefore = daysOld => gameCalendarDate(now, -daysOld);

const cleanup = createCleanupTracker();
const horseIds = [];
let user;

const playfulTraits = { positive: ['playful'], negative: [], hidden: [], dormant: [] };
const noTraits = { positive: [], negative: [], hidden: [], dormant: [] };

/** A fresh, never-registered copy of the port, in its own module registry. */
async function freshPort() {
  let port;
  await jest.isolateModulesAsync(async () => {
    port = await import('../modules/horses/services/foalCarePort.mjs');
  });
  return port;
}

async function makeGroom(label) {
  return prisma.groom.create({
    data: {
      name: `TestFixture-masgo-${label}-${RUN}`,
      personality: 'gentle',
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });
}

async function makeHorse(label, { daysOld, modifiers = noTraits }) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-masgo-${label}-${RUN}`,
      sex: 'Filly',
      age: 0,
      dateOfBirth: bornDaysBefore(daysOld),
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament: 'Independent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

/** The groom's interaction with the foal at `now`, as the "groom horse" press stores it. */
const activityRow = (horse, groom, activity) =>
  prisma.groomInteraction.create({
    data: {
      foalId: horse.id,
      groomId: groom.id,
      interactionType: activity,
      taskType: activity,
      duration: 0,
      timestamp: now,
    },
  });

const enrichmentQuestion = (horse, groom) => ({
  horseId: horse.id,
  groomId: groom.id,
  dateOfBirth: horse.dateOfBirth,
  now,
});

afterEach(() => jest.resetModules());

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfmasgo-${suffix}`,
      email: `tfmasgo-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Port',
      lastName: 'Check',
      money: 100000,
    },
  });
  const ids = () => [...horseIds];
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('foal care port: fails closed until start-up registers the schedule (Equoria-masgo)', () => {
  it('unregistered, it throws a clear error instead of answering, even with the enrichment done', async () => {
    const groom = await makeGroom('unregistered');
    const foal = await makeHorse('unregistered', { daysOld: 5 });
    const offered = foalCareToday(foal.dateOfBirth, now);
    expect(offered).not.toBeNull();
    await activityRow(foal, groom, offered.activities[0].id);

    const port = await freshPort();
    await expect(port.foalEnrichmentDoneTx(prisma, enrichmentQuestion(foal, groom))).rejects.toThrow(notRegistered);
  });

  it("registered with the grooms schedule, it answers from the day's real groom interactions", async () => {
    const groom = await makeGroom('registered');
    const foal = await makeHorse('registered', { daysOld: 5 });
    const grown = await makeHorse('registeredGrown', { daysOld: 40 });
    const offered = foalCareToday(foal.dateOfBirth, now).activities.map(activity => activity.id);
    const notOffered = ['gentleTouch', 'trustBuilding', 'halterIntroduction'].find(id => !offered.includes(id));
    expect(notOffered).toBeDefined();

    const port = await freshPort();
    port.registerFoalCareSchedule(foalCareToday);

    // Nothing done yet that day.
    await expect(port.foalEnrichmentDoneTx(prisma, enrichmentQuestion(foal, groom))).resolves.toBe(false);
    // An activity the schedule does not offer this foal today is not its enrichment.
    await activityRow(foal, groom, notOffered);
    await expect(port.foalEnrichmentDoneTx(prisma, enrichmentQuestion(foal, groom))).resolves.toBe(false);
    // One it does offer is.
    await activityRow(foal, groom, offered[0]);
    await expect(port.foalEnrichmentDoneTx(prisma, enrichmentQuestion(foal, groom))).resolves.toBe(true);
    // A grown horse is offered nothing, so it is never an enrichment day.
    await activityRow(grown, groom, offered[0]);
    await expect(port.foalEnrichmentDoneTx(prisma, enrichmentQuestion(grown, groom))).resolves.toBe(false);
  });

  it('without the app, an enrichment claim for an active Playful foal throws; a plain foal still accrues', async () => {
    // What a script or test sees if it grooms foals without loading backend/app/routers.mjs:
    // only a claim whose answer could change the day (Playful) needs the schedule.
    const groom = await makeGroom('noApp');
    const lively = await makeHorse('noAppPlayful', { daysOld: 5, modifiers: playfulTraits });
    const plain = await makeHorse('noAppPlain', { daysOld: 5 });
    await createAssignment(groom.id, lively.id, user.id);
    await createAssignment(groom.id, plain.id, user.id);
    const claim = horse =>
      prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, {
          kind: 'groom',
          horseId: horse.id,
          staffId: groom.id,
          now,
          foalEnrichment: true,
        }),
      );

    await expect(claim(lively)).rejects.toThrow(notRegistered);
    await expect(claim(plain)).resolves.toMatchObject({ accrued: true });
  });
});
