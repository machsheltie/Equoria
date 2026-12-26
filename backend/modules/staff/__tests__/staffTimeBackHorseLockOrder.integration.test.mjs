/**
 * Owner time-back, apply and undo, beside a player deleting a barn (Equoria-83sgo).
 *
 * Deleting a barn takes its horses lowest id first, as letting a rider go and a stud booking do.
 * The time-back moves one clock at a time, each on its own set of horses, so it held a horse
 * whose clock comes early in the rulebook while it waited for one whose clock comes later. When
 * the first had the higher id the two waited on each other, and Postgres cancelled one.
 *
 * The two horses here are laid so that both ways of getting the order wrong show: the higher one
 * has the earlier clock (lastGroomed, against lastShod), and its row is stored first, so a lock
 * over all horses that asks for no order meets it first too.
 *
 * The overlap is forced, not timed: a second client holds the lower horse, the barn deletion is
 * seen queued on it, the time-back is seen queued as well (pg_blocking_pids, this file's own
 * sessions only), then the row is let go.
 *
 * Real route, the Owner's real fresh codes, real DB. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold, undoTimeBack,
 * setJobHold and applyTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { competitionDateOfBirth } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createEntryStaffLeaveFixtures } from '../../../__tests__/helpers/entryStaffLeaveFixtures.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { setJobHold } from '../services/jobHoldService.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { applyTimeBack, undoTimeBack } from '../services/timeBackService.mjs';
import { createUserFactory, startEmailCapture, stopEmailCapture, uid } from './helpers/staffFixtures.mjs';
import { actionCodesFor, easternWall, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const minute = 60_000;
const hour = 60 * minute;
const pauseMs = 3 * minute;
const caseTimeout = 180_000;

// Three minutes from noon Eastern, ten days ago: too short to move a birth date or a pay week.
const windowStart = new Date(startOfGameDayIndex(gameDayIndex(new Date()) - 10).getTime() + 12 * hour);
const windowEnd = new Date(windowStart.getTime() + pauseMs);
const input = { start: easternWall(windowStart), end: easternWall(windowEnd) };
/** Well before the outage, so the time-back adds the pause to it. */
const clock = new Date(windowStart.getTime() - 48 * hour);
const movedClock = new Date(clock.getTime() + pauseMs);

const { makeUser, createdUserIds } = createUserFactory('sttbbarn');
const fixtures = createEntryStaffLeaveFixtures('TestFixture-83sgotb');
const { makeCase, send, overlap } = fixtures;
const playerIds = [];
const extraHorseIds = [];
const own = createCleanupTracker();
let owner;

beforeAll(async () => {
  const holdBefore = await snapshotHold();
  const owners = { in: createdUserIds };
  own.add(() => restoreHold(holdBefore), 'job hold');
  own.add(async () => {
    const applied = await prisma.timeBack.findMany({ where: { appliedById: owners }, select: { id: true } });
    const ids = { in: applied.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }, 'time-backs');
  own.add(
    () => prisma.horse.updateMany({ where: { userId: { in: playerIds } }, data: { customBarnId: null } }),
    'horses out of barns',
  );
  own.add(() => prisma.customBarn.deleteMany({ where: { userId: { in: playerIds } } }), 'barns');
  own.add(() => prisma.horse.deleteMany({ where: { id: { in: extraHorseIds } } }), 'extra horses');
  own.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: owners } }), 'action log');
  own.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: owners } }), 'checkin codes');
  own.add(() => prisma.user.deleteMany({ where: { id: owners } }), 'owners');
}, 60_000);

afterAll(async () => {
  await own.run();
  await fixtures.cleanup.run();
}, 120_000);

beforeEach(async () => {
  startEmailCapture();
  // Each case has its own Owner, so none meets another's code limit.
  owner = await makeUser('owner');
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
});

// Safety net: a case that failed never leaves its time-back applied.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  for (const { id } of open) {
    await undoTimeBack({ actor: owner, timeBackId: id, proof: await ownerProof('timeBackUndo') });
  }
  stopEmailCapture();
}, 60_000);

async function ownerProof(purpose) {
  await requestFreshCode(owner, purpose);
  return checkFreshCode(owner, purpose, actionCodesFor(owner.email).at(-1));
}

/** Every horse clock a time-back moves, empty: each horse gets back only the one it is given. */
const noClocks = {
  traitRevealCompletedAt: null,
  lastBredDate: null,
  lastVettedDate: null,
  inFoalSinceDate: null,
  lastGroomed: null,
  lastShod: null,
  lastFedDate: null,
  hungerSince: null,
  trainingCooldown: null,
};

/** A barn of two horses: the higher one has the clock that moves first and is stored first. */
async function barnOfTwo() {
  const c = await makeCase('ridden');
  playerIds.push(c.player.id);
  const extra = await createTestHorse(
    prisma,
    {
      name: `TestFixture-83sgotb-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(7),
      age: 7,
      userId: c.player.id,
    },
    extraHorseIds,
  );
  const [lower, higher] = [c.horse.id, extra.id].sort((a, b) => a - b);
  await prisma.user.update({ where: { id: c.player.id }, data: { customBarnSlots: 1 } });
  const barn = await prisma.customBarn.create({ data: { userId: c.player.id, name: `Barn ${uid()}` } });
  const inBarn = { ...noClocks, customBarnId: barn.id };
  await prisma.horse.update({ where: { id: higher }, data: { ...inBarn, lastGroomed: clock } });
  await prisma.horse.update({ where: { id: lower }, data: { ...inBarn, lastShod: clock } });
  return { c, barn, lower, higher };
}

/** Rewrites the lower horse until its row is stored after the higher one's. */
async function storeLowerLast({ lower, higher }) {
  for (let tries = 0; tries < 50; tries += 1) {
    const [{ after }] = await prisma.$queryRaw`
      SELECT a."ctid" > b."ctid" AS "after" FROM "horses" a, "horses" b
      WHERE a."id" = ${lower} AND b."id" = ${higher}`;
    if (after) {
      return;
    }
    await prisma.horse.update({ where: { id: lower }, data: { updatedAt: new Date() } });
  }
  throw new Error('The lower horse could not be stored after the higher one');
}

/** Both horses' clock and barn. */
async function horsesNow({ lower, higher }) {
  const read = id =>
    prisma.horse.findUnique({
      where: { id },
      select: { lastGroomed: true, lastShod: true, customBarnId: true },
    });
  return { lower: await read(lower), higher: await read(higher) };
}

/** What a time-back recorded for the two horses. */
const recorded = (timeBackId, { lower, higher }) =>
  prisma.timeBackChange
    .findMany({
      where: { timeBackId, tableName: 'horses', rowId: { in: [String(lower), String(higher)] } },
      orderBy: { field: 'asc' },
      select: { rowId: true, field: true },
    })
    .then(rows => rows.map(row => [Number(row.rowId), row.field]));

const deleteBarn = ({ c, barn }) => send(c, 'delete', `/api/v1/custom-barns/${barn.id}`);
/** A failure (a deadlock included) is an answer to compare, not a crash. */
const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error: error.message }),
  );

describe('the Owner’s time-back while a player deletes a barn of two horses', () => {
  it(
    'apply: both finish, and the horses move as they would have',
    async () => {
      const two = await barnOfTwo();
      const proof = await ownerProof('timeBackApply');
      await storeLowerLast(two);

      const race = await overlap(
        horseRowLock(two.lower),
        () => deleteBarn(two),
        () => outcomeOf(applyTimeBack({ actor: owner, input, proof })),
      );

      expect({ barn: race.first.status, timeBack: race.second.error }).toEqual({ barn: 200, timeBack: undefined });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await horsesNow(two)).toEqual({
        lower: { lastGroomed: null, lastShod: movedClock, customBarnId: null },
        higher: { lastGroomed: movedClock, lastShod: null, customBarnId: null },
      });
      expect(await recorded(race.second.value.id, two)).toEqual([
        [two.higher, 'lastGroomed'],
        [two.lower, 'lastShod'],
      ]);
    },
    caseTimeout,
  );

  it(
    'undo: both finish, and both clocks go back',
    async () => {
      const two = await barnOfTwo();
      const applied = await applyTimeBack({ actor: owner, input, proof: await ownerProof('timeBackApply') });
      expect(await recorded(applied.id, two)).toEqual([
        [two.higher, 'lastGroomed'],
        [two.lower, 'lastShod'],
      ]);
      const proof = await ownerProof('timeBackUndo');
      await storeLowerLast(two);

      const race = await overlap(
        horseRowLock(two.lower),
        () => deleteBarn(two),
        () => outcomeOf(undoTimeBack({ actor: owner, timeBackId: applied.id, proof })),
      );

      expect({ barn: race.first.status, timeBack: race.second.error }).toEqual({ barn: 200, timeBack: undefined });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await horsesNow(two)).toEqual({
        lower: { lastGroomed: null, lastShod: clock, customBarnId: null },
        higher: { lastGroomed: clock, lastShod: null, customBarnId: null },
      });
    },
    caseTimeout,
  );
});
