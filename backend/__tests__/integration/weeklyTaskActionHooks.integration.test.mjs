/**
 * The real actions record weekly task progress inside their own transaction
 * (Equoria-m1wpx, slice 2).
 *
 * Real DB (equoria_test), real controllers and services, no mocks. One real action
 * through every hook point, in a set for the CURRENT week: shoeing, grooming, training,
 * a color genetics panel at the vet, hosting a show, entering a show, a ridden and a
 * conformation settlement (top three), and the three breeding paths (own pair, public
 * stud booking, approved private request).
 *
 * Each action also proves its row lands INSIDE the action's own transaction: a deferred
 * constraint trigger (created here, dropped here) refuses to commit the write the action itself
 * makes, which fails the whole transaction at commit; the progress row must then be gone
 * with the action's own rows. A recorder call made outside the action's transaction would
 * commit its row on its own and leave it behind.
 *
 * A current-week set records progress for every player who acts while it exists, so this
 * file holds the game-wide suite lock exclusive; the trigger DDL needs it as well.
 * The recorder's own rules are proved in
 * backend/modules/events/__tests__/weeklyTaskRecorder.integration.test.mjs.
 *
 * Equoria-6ylxn.1 (old contract: no price was sent and today's fee was charged): a vet
 * booking now carries `price`, the fee its button shows. Only the requests changed.
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { makeWeeklySet, removeWeeklyFixtures, removeLeftoverWeeklyFixtures } from '../helpers/weeklyTaskFixtures.mjs';
import { createTestHorse, testHorseData } from '../helpers/createTestHorse.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../../tests/helpers/assignTrainer.mjs';
import { ensureGrowthProfileTx } from '../../services/staffGrowthService.mjs';
import { gameDateKey } from '../../utils/gameTime.mjs';
import { weeklyTaskKinds, weeklyTaskWeekKey, evaluateWeeklyProgress } from '../../modules/events/index.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../helpers/eligibleCompetitor.mjs';
import { shoeHorse } from '../../modules/economy/farrier/controllers/farrierController.mjs';
import { groomHorse } from '../../modules/grooms/services/groomCareService.mjs';
import { trainHorse } from '../../modules/training/controllers/trainingController.mjs';
import { bookVetAppointment, geneticTestingId } from '../../modules/economy/vet/controllers/vetController.mjs';
import { createShow } from '../../modules/competition/shows/showController.mjs';
import { executeClosedShows } from '../../modules/competition/shows/showExecutionService.mjs';
import { executeConformationShow } from '../../modules/competition/services/conformationShowService.mjs';
import { createFundedShowFixtures, fakeRes } from '../../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import {
  sharedBreed,
  makePlayer,
  makeHorse,
  bookStud,
  breedOwnPair,
  seedPendingRequest,
  actOnRequest,
  disconnectLockClient,
  registerCleanup,
} from '../../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-m1wpx-hook';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-02';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const groomIds = [];
const setIds = [];
const triggerNames = [];
let themeId = null;
let currentSet = null;
let fx = null;

afterEach(() => {
  // A leak should fail loudly near 1.5 GB, not take the laptop down (CLAUDE.md memory guard).
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

// ---- Weekly set fixtures ----------------------------------------------------

async function makeSet(spec) {
  const set = await makeWeeklySet(prisma, { themeId, ...spec });
  setIds.push(set.id);
  return set;
}

// ---- Commit-refusing fault injection (real Postgres, no mocks) ---------------

const refuseFunction = 'm1wpxTestRefuseCommit';

const refusableTables = new Set([
  'user_transactions',
  'groom_interactions',
  'training_logs',
  'shows',
  'show_entries',
  'competition_results',
  'breeding_records',
]);

/**
 * Refuse, at COMMIT, the write the action itself makes (an insert, or for a request
 * approval an update) for one fixture row. The action's transaction then fails after
 * the recorder has run, so its progress row must roll back with the action's own rows.
 * A recorder called outside the action's transaction would commit its row on its own
 * and leave it behind.
 */
async function refuseCommit({ table, event = 'INSERT', column, value }) {
  if (!refusableTables.has(table) || !/^[A-Za-z]+$/.test(column)) {
    throw new Error(`unexpected refusal target ${table}.${column}`);
  }
  const literal = Number.isInteger(value)
    ? String(value)
    : /^[0-9a-f-]{36}$/i.test(String(value))
      ? `'${value}'`
      : null;
  if (literal === null) {
    throw new Error(`unexpected refusal value: ${String(value)}`);
  }
  const name = `m1wpxRefuse_${tag()}`;
  await prisma.$executeRawUnsafe(
    `CREATE CONSTRAINT TRIGGER "${name}" AFTER ${event} ON "${table}"
       DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."${column}" = ${literal})
       EXECUTE FUNCTION "${refuseFunction}"()`,
  );
  triggerNames.push({ name, table });
}

async function dropRefuseTriggers() {
  for (const { name, table } of triggerNames) {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON "${table}"`);
  }
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${refuseFunction}"()`);
}

// ---- Fixtures for the actions -----------------------------------------------

async function makeUser(role, money = 5000) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${suffix}`.slice(0, 30),
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Weekly',
      lastName: role,
      money,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeMare(userId, overrides = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      userId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      ...overrides,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

const rowsFor = (userId, kind) =>
  prisma.weeklyTaskProgress.findMany({
    where: { userId, task: { kind, setId: currentSet.id } },
  });

const allRowsFor = userId => prisma.weeklyTaskProgress.findMany({ where: { userId } });

function expectInCurrentWeek(row) {
  expect(weeklyTaskWeekKey(row.occurredAt)).toBe(currentSet.weekKey);
}

let traineeBreedId;

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION "${refuseFunction}"() RETURNS trigger LANGUAGE plpgsql AS
     $fn$ BEGIN RAISE EXCEPTION 'm1wpx test: commit refused'; END; $fn$`,
  );
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: `${prefix}-theme` },
  });
  themeId = theme.id;
  // A published row needs publishedAt (CHECK); this theme stays a draft: the recorder reads sets only.

  // One task of every catalog kind, for the current week, so each hook has its task.
  const week = weeklyTaskWeekKey(new Date());
  const existing = await prisma.weeklyTaskSet.findUnique({ where: { weekKey: week } });
  if (existing) {
    throw new Error(`The current week (${week}) already has a weekly task set in equoria_test`);
  }
  currentSet = await makeSet({
    weekKey: week,
    entries: weeklyTaskKinds.map(kind => [kind, 1]),
    unlockCount: 4,
  });
  fx = createFundedShowFixtures(`${prefix}-fx`);

  // Registered in order: weekly rows and the trigger go first, fixtures after.
  cleanup.add(dropRefuseTriggers, 'refuseTriggers');
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => fx.cleanup(), 'fundedShowFixtures');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
  cleanup.add(() => prisma.horseXpEvent.deleteMany({ where: { horseId: { in: horseIds } } }), 'horseXp');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'userXp');
  cleanup.add(() => cleanupTestTrainers(), 'trainers');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: { in: groomIds } } }), 'interactions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'foalActivity');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'assignments');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: { in: groomIds } } }), 'synergies');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  registerCleanup(cleanup, { userIds, horseIds });
  // The trainee horses' own breed: a borrowed one can be deleted by a file running beside this one
  // (Equoria-zvib4). Removed after the horses.
  const traineeBreed = await prisma.breed.create({
    data: {
      name: `TestFixture-zvib4-weekly-${randomBytes(6).toString('hex')}`,
      description: 'weekly task trainee breed',
    },
  });
  traineeBreedId = traineeBreed.id;
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: traineeBreed.id } }), 'traineeBreed');
  cleanup.add(() => disconnectLockClient(), 'lockClient');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 120000);

// =============================================================================
// 2. One real action through every hook point (set for the current week)
// =============================================================================

describe('the real actions record weekly task progress inside their own transaction', () => {
  it('shoeHorse (shoeHorse): a shoeing counts; a refused-to-commit shoeing leaves nothing', async () => {
    const owner = await makeUser('shoe');
    const horse = await makeMare(owner.id);
    const res = fakeRes();
    await shoeHorse({ user: { id: owner.id }, body: { horseId: horse.id } }, res);
    expect(res.statusCode).toBe(200);
    const stored = await rowsFor(owner.id, 'shoeHorse');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`horse:${horse.id}`);
    expectInCurrentWeek(stored[0]);

    const other = await makeUser('shoeFail');
    const otherHorse = await makeMare(other.id);
    await refuseCommit({ table: 'user_transactions', column: 'userId', value: other.id });
    const failed = fakeRes();
    await shoeHorse({ user: { id: other.id }, body: { horseId: otherHorse.id } }, failed);
    expect(failed.statusCode).not.toBe(200);
    expect((await prisma.horse.findUnique({ where: { id: otherHorse.id } })).lastShod).toBeNull();
    expect(await prisma.userTransaction.count({ where: { userId: other.id, category: 'farrierService' } })).toBe(0);
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 60000);

  it('a refused shoeing (not enough coins) writes no row', async () => {
    const poor = await makeUser('shoePoor', 0);
    const horse = await makeMare(poor.id);
    const res = fakeRes();
    await shoeHorse({ user: { id: poor.id }, body: { horseId: horse.id } }, res);
    expect(res.statusCode).toBe(400);
    expect(await allRowsFor(poor.id)).toHaveLength(0);
  }, 60000);

  async function makeGroomedFoal(owner) {
    const foal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${prefix}-groomed-${tag()}`,
        sex: 'Filly',
        // A grown horse: the groom's plain daily care needs no foal activity choice.
        dateOfBirth: birthDateForAge(5),
        age: 5,
        userId: owner.id,
        healthStatus: 'Excellent',
        bondScore: 40,
      }),
    });
    horseIds.push(foal.id);
    const groom = await prisma.groom.create({
      data: {
        name: `${prefix}-groom-${tag()}`,
        personality: 'gentle',
        sessionRate: 40,
        startAge: 20,
        userId: owner.id,
      },
    });
    groomIds.push(groom.id);
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: foal.id, userId: owner.id, isActive: true },
    });
    return { foal, groom };
  }

  it('groomHorse (groomDays): the owner presses groom, the Eastern day counts once; a refused commit leaves nothing', async () => {
    const owner = await makeUser('groom');
    const { foal, groom } = await makeGroomedFoal(owner);
    const now = new Date();
    await groomHorse({ horseId: foal.id, now });
    const stored = await rowsFor(owner.id, 'groomDays');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(gameDateKey(now));
    expectInCurrentWeek(stored[0]);
    expect(await prisma.groomInteraction.count({ where: { groomId: groom.id } })).toBe(1);

    const other = await makeUser('groomFail');
    const second = await makeGroomedFoal(other);
    await refuseCommit({ table: 'groom_interactions', column: 'foalId', value: second.foal.id });
    // The commit is refused, so the press fails (the service maps it to a plain refusal object).
    const outcome = await groomHorse({ horseId: second.foal.id }).then(
      () => 'committed',
      () => 'refused',
    );
    expect(outcome).toBe('refused');
    expect(await prisma.groomInteraction.count({ where: { groomId: second.groom.id } })).toBe(0);
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 60000);

  async function makeTrainable(owner) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `${prefix}-trainee-${tag()}`,
        age: 5,
        breedId: traineeBreedId,
        userId: owner.id,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(5),
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        trainingCooldown: null,
        disciplineScores: {},
      },
      horseIds,
    );
    await assignTestTrainer(horse);
    return horse;
  }

  it('commitTrainingSession (trainHorse): a session counts the owner; a refused commit leaves nothing', async () => {
    const owner = await makeUser('train');
    const horse = await makeTrainable(owner);
    const result = await trainHorse(horse.id, 'Dressage');
    expect(result.success).toBe(true);
    const stored = await rowsFor(owner.id, 'trainHorse');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`horse:${horse.id}`);
    expectInCurrentWeek(stored[0]);

    const other = await makeUser('trainFail');
    const otherHorse = await makeTrainable(other);
    await refuseCommit({ table: 'training_logs', column: 'horseId', value: otherHorse.id });
    // The commit is refused, so the session does not complete (it may reject or report failure).
    const trained = await trainHorse(otherHorse.id, 'Dressage').then(
      result => result?.success === true,
      () => false,
    );
    expect(trained).toBe(false);
    expect(await prisma.trainingLog.count({ where: { horseId: otherHorse.id } })).toBe(0);
    expect((await prisma.horse.findUnique({ where: { id: otherHorse.id } })).trainingCooldown).toBeNull();
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 60000);

  it('bookVetAppointment (colorGeneticsTest): the color panel counts; a refused commit leaves nothing', async () => {
    const owner = await makeUser('vet');
    const horse = await makeMare(owner.id);
    const res = fakeRes();
    await bookVetAppointment(
      { user: { id: owner.id }, body: { horseId: horse.id, serviceId: geneticTestingId, price: 500 } },
      res,
    );
    expect(res.statusCode).toBe(200);
    const stored = await rowsFor(owner.id, 'colorGeneticsTest');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`horse:${horse.id}`);
    expectInCurrentWeek(stored[0]);

    const other = await makeUser('vetFail');
    const otherHorse = await makeMare(other.id);
    await refuseCommit({ table: 'user_transactions', column: 'userId', value: other.id });
    const failed = fakeRes();
    await bookVetAppointment(
      { user: { id: other.id }, body: { horseId: otherHorse.id, serviceId: geneticTestingId, price: 500 } },
      failed,
    );
    expect(failed.statusCode).not.toBe(200);
    expect((await prisma.horse.findUnique({ where: { id: otherHorse.id } })).colorGeneticsTested).toBe(false);
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 60000);

  it('the vet health check is not a color genetics test: it writes no row', async () => {
    const owner = await makeUser('vetCheck');
    const horse = await makeMare(owner.id, { lastVettedDate: new Date('2024-01-01') });
    const res = fakeRes();
    await bookVetAppointment(
      { user: { id: owner.id }, body: { horseId: horse.id, serviceId: 'health-check', price: 400 } },
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(await allRowsFor(owner.id)).toHaveLength(0);
  }, 60000);

  it('createShow (hostShow): the host counts; a refused commit leaves nothing', async () => {
    const host = await makeUser('host');
    const res = fakeRes();
    await createShow(
      {
        user: { id: host.id },
        body: { name: `${prefix}-show-${tag()}`, discipline: 'Dressage', entryFee: 0, level: 1 },
      },
      res,
    );
    expect(res.statusCode).toBe(201);
    const showId = res.body.data.show.id;
    showIds.push(showId);
    const stored = await rowsFor(host.id, 'hostShow');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`show:${showId}`);
    expectInCurrentWeek(stored[0]);

    const other = await makeUser('hostFail');
    await refuseCommit({ table: 'shows', column: 'createdByUserId', value: other.id });
    const name = `${prefix}-failshow-${tag()}`;
    const failed = fakeRes();
    await createShow({ user: { id: other.id }, body: { name, discipline: 'Dressage', entryFee: 0, level: 1 } }, failed);
    expect(failed.statusCode).not.toBe(201);
    expect(await prisma.show.count({ where: { createdByUserId: other.id } })).toBe(0);
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 60000);

  it('enterShowTx (enterShows): an entry counts; a refused commit leaves no entry and no row', async () => {
    const { creator, showId } = await fx.createFundedShow({ prize: 0, entryFee: 0 });
    showIds.push(showId);
    const entrant = await fx.makeEntrant(0);
    const res = await fx.enter(showId, entrant);
    expect(res.statusCode).toBe(201);
    const stored = await rowsFor(entrant.owner.id, 'enterShows');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`show:${showId}`);
    expectInCurrentWeek(stored[0]);
    // The host's own hostShow row came from createShow, not from the entry.
    expect(await rowsFor(creator.id, 'hostShow')).toHaveLength(1);

    const other = await fx.makeEntrant(0);
    await refuseCommit({ table: 'show_entries', column: 'userId', value: other.owner.id });
    const failed = await fx.enter(showId, other);
    expect(failed.statusCode).not.toBe(201);
    expect(await prisma.showEntry.count({ where: { showId, userId: other.owner.id } })).toBe(0);
    expect(await allRowsFor(other.owner.id)).toHaveLength(0);
  }, 60000);

  it('enterShowTx (enterShows): three horses of one player in one show count as 1 show; three shows count as 3', async () => {
    const { showId } = await fx.createFundedShow({ prize: 0, entryFee: 0 });
    const first = await fx.makeEntrant(0);
    const owner = first.owner;
    const extraHorses = [];
    const extraRiderIds = [];
    try {
      for (let i = 0; i < 2; i++) {
        const horse = await makeMare(owner.id, {
          dateOfBirth: competitionDateOfBirth(),
          age: 7,
          speed: 60,
          stamina: 60,
          agility: 60,
          balance: 60,
          precision: 60,
        });
        await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, extraRiderIds);
        extraHorses.push(horse);
      }
      for (const horse of [first.horse, ...extraHorses]) {
        const res = await fx.enter(showId, { owner, horse });
        expect(res.statusCode).toBe(201);
      }
      expect(await prisma.showEntry.count({ where: { showId, userId: owner.id } })).toBe(3);
      const oneShow = await rowsFor(owner.id, 'enterShows');
      expect(oneShow.map(r => r.subjectKey)).toEqual([`show:${showId}`]);

      const more = [];
      for (let i = 0; i < 2; i++) {
        const next = await fx.createFundedShow({ prize: 0, entryFee: 0 });
        more.push(next.showId);
        const res = await fx.enter(next.showId, first);
        expect(res.statusCode).toBe(201);
      }
      const threeShows = await rowsFor(owner.id, 'enterShows');
      expect(threeShows.map(r => r.subjectKey).sort()).toEqual([showId, ...more].map(id => `show:${id}`).sort());
      const progress = evaluateWeeklyProgress({
        weekKey: currentSet.weekKey,
        tasks: [{ position: 1, kind: 'enterShows', target: 3 }],
        unlockCount: 1,
        userId: owner.id,
        events: threeShows.map(r => ({
          userId: r.userId,
          kind: 'enterShows',
          subjectKey: r.subjectKey,
          at: r.occurredAt,
        })),
      });
      expect(progress.tasks[0]).toMatchObject({ count: 3, done: true });
    } finally {
      // These extra horses belong to the owner the fixture deletes first: remove them here.
      const extraHorseIds = extraHorses.map(h => h.id);
      await prisma.showEntry.deleteMany({ where: { horseId: { in: extraHorseIds } } });
      await prisma.rider.deleteMany({ where: { id: { in: extraRiderIds } } });
      await prisma.horse.deleteMany({ where: { id: { in: extraHorseIds } } });
    }
  }, 90000);

  it('ridden settlement (topThreeFinish): placings 1 to 3 count in the results week, the 4th does not', async () => {
    const fee = 10;
    const show = await fx.buildClosedShow({ prize: 10 * fee, entryFee: fee, entrantCount: 4 });
    showIds.push(show.showId);
    await executeClosedShows({ body: { showIds: [show.showId] } }, null);
    const results = await prisma.competitionResult.findMany({
      where: { showId: show.showId },
      select: { id: true, horseId: true, placement: true },
    });
    expect(results).toHaveLength(4);
    const ownerOf = new Map(show.entrants.map(e => [e.horse.id, e.owner.id]));
    for (const result of results) {
      const stored = await rowsFor(ownerOf.get(result.horseId), 'topThreeFinish');
      if (Number(result.placement) <= 3) {
        expect(stored).toHaveLength(1);
        expect(stored[0].subjectKey).toBe(`show:${show.showId}`);
        expectInCurrentWeek(stored[0]);
      } else {
        expect(stored).toHaveLength(0);
      }
    }
    expect(results.filter(r => Number(r.placement) <= 3)).toHaveLength(3);
    // The same settlement hosted the show and took the entries, once each.
    expect(await rowsFor(show.creator.id, 'hostShow')).toHaveLength(1);
  }, 120000);

  it('ridden settlement: an entrant whose result cannot commit has no result and no row', async () => {
    const fee = 10;
    const show = await fx.buildClosedShow({ prize: 10 * fee, entryFee: fee, entrantCount: 3 });
    showIds.push(show.showId);
    const refused = show.entrants[0];
    await refuseCommit({ table: 'competition_results', column: 'horseId', value: refused.horse.id });
    // The executor settles entries one at a time; the refused entry fails, the others go on.
    const outcome = await executeClosedShows({ body: { showIds: [show.showId] } }, null).then(
      () => 'returned',
      () => 'rejected',
    );
    expect(['returned', 'rejected']).toContain(outcome);
    expect(await prisma.competitionResult.count({ where: { showId: show.showId, horseId: refused.horse.id } })).toBe(0);
    expect(await rowsFor(refused.owner.id, 'topThreeFinish')).toHaveLength(0);
  }, 120000);

  async function makeConformationShow(owner) {
    const groom = await prisma.groom.create({
      data: { name: `${prefix}-cgroom-${tag()}`, personality: 'gentle', starLevel: 'rookie', userId: owner.id },
    });
    groomIds.push(groom.id);
    await prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'groom', groom.id));
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${prefix}-cfoal-${tag()}`,
        sex: 'Filly',
        dateOfBirth: new Date(),
        age: 2,
        userId: owner.id,
        healthStatus: 'Good',
        bondScore: 50,
      }),
    });
    horseIds.push(horse.id);
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: owner.id, isActive: true },
    });
    const show = await prisma.show.create({
      data: {
        name: `${prefix}-cshow-${tag()}`,
        discipline: 'conformation',
        levelMin: 0,
        levelMax: 10,
        entryFee: 0,
        prize: 0,
        runDate: new Date(),
        closeDate: new Date(Date.now() - 60 * 60 * 1000),
        showType: 'conformation',
      },
    });
    showIds.push(show.id);
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: owner.id, groomId: groom.id },
    });
    return { show, horse };
  }

  it('conformation settlement (topThreeFinish): the winner counts; a refused commit settles nothing', async () => {
    const owner = await makeUser('conf');
    const { show, horse } = await makeConformationShow(owner);
    const results = await executeConformationShow(show.id);
    expect(results).toHaveLength(1);
    const result = await prisma.competitionResult.findFirst({ where: { showId: show.id, horseId: horse.id } });
    expect(Number(result.placement)).toBe(1);
    const stored = await rowsFor(owner.id, 'topThreeFinish');
    expect(stored).toHaveLength(1);
    expect(stored[0].subjectKey).toBe(`show:${show.id}`);
    expectInCurrentWeek(stored[0]);

    const other = await makeUser('confFail');
    const failing = await makeConformationShow(other);
    await refuseCommit({ table: 'competition_results', column: 'horseId', value: failing.horse.id });
    const settled = await executeConformationShow(failing.show.id).then(
      () => 'settled',
      () => 'refused',
    );
    expect(settled).toBe('refused');
    expect(await prisma.competitionResult.count({ where: { showId: failing.show.id } })).toBe(0);
    expect(await allRowsFor(other.id)).toHaveLength(0);
  }, 120000);

  describe('breeding paths (breedMare, the mare owner)', () => {
    let breed;

    beforeAll(async () => {
      breed = await sharedBreed();
    });

    async function player(role, money) {
      const made = await makePlayer(prefix, role, money);
      userIds.push(made.user.id);
      return made;
    }

    async function horse(spec) {
      const made = await makeHorse(prefix, { breedId: breed.id, ...spec });
      horseIds.push(made.id);
      return made;
    }

    it('createFoal (own pair): the breeding counts the owner; a refused commit leaves no pregnancy', async () => {
      const owner = await player('ownPair', 5000);
      const sire = await horse({ ownerId: owner.user.id, sex: 'Stallion' });
      const dam = await horse({ ownerId: owner.user.id, sex: 'Mare' });
      const res = await breedOwnPair(owner.token, sire.id, dam.id);
      expect(res.status).toBe(200);
      const stored = await rowsFor(owner.user.id, 'breedMare');
      expect(stored).toHaveLength(1);
      expect(stored[0].subjectKey).toBe(`dam:${dam.id}`);
      expectInCurrentWeek(stored[0]);

      const other = await player('ownPairFail', 5000);
      const otherSire = await horse({ ownerId: other.user.id, sex: 'Stallion' });
      const otherDam = await horse({ ownerId: other.user.id, sex: 'Mare' });
      await refuseCommit({ table: 'breeding_records', column: 'damId', value: otherDam.id });
      const failed = await breedOwnPair(other.token, otherSire.id, otherDam.id);
      expect(failed.status).not.toBe(200);
      expect(await prisma.breedingRecord.count({ where: { damId: otherDam.id } })).toBe(0);
      expect((await prisma.horse.findUnique({ where: { id: otherDam.id } })).inFoalSinceDate).toBeNull();
      expect(await allRowsFor(other.user.id)).toHaveLength(0);
    }, 60000);

    it('bookPublicStud: the mare owner who books counts, not the stud owner; a refused commit leaves no booking', async () => {
      const fee = 300;
      const studOwner = await player('studOwner', 100);
      const mareOwner = await player('mareOwner', 5000);
      const stud = await horse({
        ownerId: studOwner.user.id,
        sex: 'Stallion',
        studStatus: 'At Public Stud',
        studFee: fee,
      });
      const dam = await horse({ ownerId: mareOwner.user.id, sex: 'Mare' });
      const res = await bookStud(mareOwner.token, stud.id, { damId: dam.id, expectedStudFee: fee });
      expect(res.status).toBe(200);
      const stored = await rowsFor(mareOwner.user.id, 'breedMare');
      expect(stored).toHaveLength(1);
      expect(stored[0].subjectKey).toBe(`dam:${dam.id}`);
      expect(await rowsFor(studOwner.user.id, 'breedMare')).toHaveLength(0);

      const failMare = await player('mareOwnerFail', 5000);
      const failDam = await horse({ ownerId: failMare.user.id, sex: 'Mare' });
      await refuseCommit({ table: 'breeding_records', column: 'damId', value: failDam.id });
      const failed = await bookStud(failMare.token, stud.id, { damId: failDam.id, expectedStudFee: fee });
      expect(failed.status).not.toBe(200);
      expect(await prisma.breedingRecord.count({ where: { damId: failDam.id } })).toBe(0);
      expect(Number((await prisma.user.findUnique({ where: { id: failMare.user.id } })).money)).toBe(5000);
      expect(await allRowsFor(failMare.user.id)).toHaveLength(0);
    }, 60000);

    it('approveStudRequest: counts the mare owner at approval, never at the request; a refused commit leaves it pending', async () => {
      const fee = 300;
      const studOwner = await player('privStudOwner', 100);
      const mareOwner = await player('privMareOwner', 5000);
      const stud = await horse({
        ownerId: studOwner.user.id,
        sex: 'Stallion',
        studStatus: 'At Private Stud',
        studFee: fee,
      });
      const dam = await horse({ ownerId: mareOwner.user.id, sex: 'Mare' });
      const pending = await seedPendingRequest({
        sire: stud,
        dam,
        mareOwner: mareOwner.user,
        stallionOwner: studOwner.user,
        fee,
      });
      expect(await rowsFor(mareOwner.user.id, 'breedMare')).toHaveLength(0);
      const res = await actOnRequest(studOwner.token, pending.id, 'approve');
      expect(res.status).toBe(200);
      const stored = await rowsFor(mareOwner.user.id, 'breedMare');
      expect(stored).toHaveLength(1);
      expect(stored[0].subjectKey).toBe(`dam:${dam.id}`);
      expect(await rowsFor(studOwner.user.id, 'breedMare')).toHaveLength(0);

      const failMare = await player('privMareFail', 5000);
      const failDam = await horse({ ownerId: failMare.user.id, sex: 'Mare' });
      const failPending = await seedPendingRequest({
        sire: stud,
        dam: failDam,
        mareOwner: failMare.user,
        stallionOwner: studOwner.user,
        fee,
      });
      await refuseCommit({ table: 'breeding_records', event: 'UPDATE', column: 'damId', value: failDam.id });
      const failed = await actOnRequest(studOwner.token, failPending.id, 'approve');
      expect(failed.status).not.toBe(200);
      expect((await prisma.breedingRecord.findUnique({ where: { id: failPending.id } })).status).toBe('PENDING');
      expect(await allRowsFor(failMare.user.id)).toHaveLength(0);
    }, 60000);
  });
});
