/**
 * Outage time-back reopens the canonical final trait evaluation (q391, B2).
 * The completion receipt is refreshed without rolling or writing history twice.
 * Historical development markers remain independently auditable on apply/undo.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { runNightlyTraitReveal } from '../../traits/index.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  gameWideSuiteLock,
  gameWideSuiteWaitMs,
  restoreHold,
  snapshotHold,
  toMinute,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbfoal');
const day = 86_400_000;
const pauseMs = 2 * day;

const now = Date.now();
const S = toMinute(now - 3 * day);
const E = toMinute(now - day);
const windowBody = { start: easternWall(S), end: easternWall(E) };
const plus = (date, ms) => new Date(date.getTime() + ms);
const inWindowFinish = plus(S, day + 3_600_000);
const beforeWindowFinish = plus(S, -day);

let holdBefore;
let owner;
let player;
let device;
const madeHorses = [];
let finishedInWindow;
let untouchedInWindow;
let finishedBefore;
let applied;

const suiteLock = gameWideSuiteLock();
// First: one game-wide suite at a time (gameWideSuiteLock).
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

async function finishedFoal(daysOld, finishedAt) {
  const row = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbfoal-${uid()}`,
      sex: 'Filly',
      age: 1,
      dateOfBirth: gameCalendarDate(new Date(now), -daysOld),
      userId: player.id,
      epigeneticModifiers: { hidden: ['fearful'], revealEvaluatedThroughDay: 21 },
    }),
  });
  madeHorses.push(row.id);
  await prisma.$executeRaw`
    UPDATE "horses" SET "traitRevealCompletedAt" = ${finishedAt.toISOString()}::timestamp WHERE "id" = ${row.id}`;
  await prisma.foalDevelopment.create({
    data: { foalId: row.id, currentDay: 6, finalDayEvaluatedAt: finishedAt },
  });
  return row;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (await prisma.timeBack.findMany({ where: { appliedById: scope() }, select: { id: true } })).map(
      r => r.id,
    );
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: madeHorses } } }), 'development');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: madeHorses } } }), 'horses');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  stopEmailCapture();
  player = await makeUser('user');
  // The final 21-day evaluation was completed during the outage.
  finishedInWindow = await finishedFoal(23, inWindowFinish);
  untouchedInWindow = await finishedFoal(23, inWindowFinish);
  // Finished the day before the outage began.
  finishedBefore = await finishedFoal(25, beforeWindowFinish);
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  if (open.length > 0) {
    startEmailCapture();
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());

beforeEach(() => startEmailCapture());

afterEach(() => stopEmailCapture());

const reloadDev = foalId => prisma.foalDevelopment.findUnique({ where: { foalId } });
const finalDayKey = 'FoalDevelopment.finalDayEvaluatedAt';
const canonicalKey = 'Horse.traitRevealCompletedAt';
const reloadHorse = async id => {
  const [horse] = await prisma.$queryRaw`
    SELECT "dateOfBirth", "traitRevealCompletedAt", "epigeneticModifiers"
    FROM "horses" WHERE "id" = ${id}`;
  return horse;
};

describe('Outage time-back sets back a foal that finished during the outage (q391)', () => {
  it('apply sets back a foal that finished inside the outage; one that finished before stays finished', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;
    expect(applied.summary.fields[finalDayKey]).toBeUndefined();
    expect(applied.summary.fields[canonicalKey]).toBeGreaterThanOrEqual(3);
    expect((await reloadHorse(finishedBefore.id)).traitRevealCompletedAt).toEqual(plus(beforeWindowFinish, pauseMs));

    for (const foal of [finishedInWindow, untouchedInWindow]) {
      const dev = await reloadDev(foal.id);
      expect(dev.finalDayEvaluatedAt).toEqual(inWindowFinish);
      const horse = await reloadHorse(foal.id);
      expect(horse.traitRevealCompletedAt).toBeNull();
      expect(horse.epigeneticModifiers.revealEvaluatedThroughDay).toBe(21);
      expect(dev.currentDay).toBe(6);
      // Recorded like every other change, so undo can put it back.
      const changes = await prisma.timeBackChange.findMany({
        where: {
          timeBackId: applied.id,
          tableName: 'horses',
          rowId: String(foal.id),
          field: 'traitRevealCompletedAt',
        },
      });
      expect(changes).toHaveLength(1);
      expect(new Date(`${changes[0].oldValue}Z`)).toEqual(inWindowFinish);
      expect(changes[0].newValue).toBeNull();
    }
    expect((await reloadDev(finishedBefore.id)).finalDayEvaluatedAt).toEqual(beforeWindowFinish);
  }, 120_000);

  it('reissues the receipt when due without another roll or legacy-counter change', async () => {
    expect(applied?.id).toBeDefined();
    expect((await post(`${staffApi}/jobs/release`, owner, {}, device)).status).toBe(200);

    let rolls = 0;
    const rng = () => {
      rolls++;
      return 0;
    };
    const id = finishedInWindow.id;
    const prior = await reloadHorse(id);
    const beforeDue = new Date(now - day);
    const options = { rng, horseIds: [id] };
    expect(await runNightlyTraitReveal({ ...options, now: beforeDue })).toMatchObject({
      horsesEvaluated: 1,
      changes: 0,
      errors: 0,
    });
    expect((await reloadHorse(id)).traitRevealCompletedAt).toBeNull();

    // The durable outage record also reaches a foal now outside the ordinary scan window.
    const evaluationTime = new Date(now + 4 * day);
    const pass = await runNightlyTraitReveal({ ...options, now: evaluationTime });
    expect(pass).toMatchObject({ horsesEvaluated: 1, changes: 0, errors: 0 });
    expect(await reloadHorse(id)).toMatchObject({
      epigeneticModifiers: prior.epigeneticModifiers,
    });
    expect(await runNightlyTraitReveal({ ...options, now: evaluationTime })).toMatchObject({
      horsesEvaluated: 0,
      changes: 0,
      errors: 0,
    });
    expect((await reloadHorse(id)).traitRevealCompletedAt.getTime()).toBe(evaluationTime.getTime());
    expect(rolls).toBe(0);
    expect(await prisma.traitHistoryLog.count({ where: { horseId: id } })).toBe(0);
    expect(await reloadDev(id)).toMatchObject({ currentDay: 6, finalDayEvaluatedAt: inWindowFinish });
    expect((await reloadDev(finishedBefore.id)).finalDayEvaluatedAt).toEqual(beforeWindowFinish);
  }, 60_000);

  it('undo restores untouched finish times and reports a marker changed since apply', async () => {
    expect(applied?.id).toBeDefined();
    // Simulate audit entries written by an older release before the fields
    // retired. Both new values match the live legacy data.
    const { id: legacyId } = await reloadDev(untouchedInWindow.id);
    const rowId = String(legacyId);
    await prisma.timeBackChange.createMany({
      data: [
        { field: 'currentDay', oldValue: 7, newValue: 6 },
        {
          field: 'finalDayEvaluatedAt',
          oldValue: beforeWindowFinish.toISOString(),
          newValue: inWindowFinish.toISOString(),
        },
      ].map(change => ({ ...change, timeBackId: applied.id, tableName: 'foal_development', rowId })),
    });
    const undoUrl = `${staffApi}/time-back/${applied.id}/undo`;
    const res = await post(undoUrl, owner, { code: await freshCode(owner, device, 'timeBackUndo') }, device);
    expect(res.status).toBe(200);
    const summary = res.body.data.reverseSummary;

    const untouched = await reloadDev(untouchedInWindow.id);
    expect(untouched.finalDayEvaluatedAt).toEqual(inWindowFinish);
    expect(untouched.currentDay).toBe(6);
    expect((await reloadDev(finishedBefore.id)).finalDayEvaluatedAt).toEqual(beforeWindowFinish);
    for (const foal of [finishedInWindow, untouchedInWindow, finishedBefore]) {
      expect((await prisma.horse.findUnique({ where: { id: foal.id } })).dateOfBirth).toEqual(foal.dateOfBirth);
    }
    for (const key of [finalDayKey, 'FoalDevelopment.currentDay']) {
      expect(summary.restored[key]).toBe(0);
      expect(summary.skipped[key]).toBe(1);
      expect(summary.skippedRows[key]).toEqual([rowId]);
    }
    expect((await reloadHorse(untouchedInWindow.id)).traitRevealCompletedAt).toEqual(inWindowFinish);
    expect((await reloadHorse(finishedBefore.id)).traitRevealCompletedAt).toEqual(beforeWindowFinish);
    expect(summary.skippedRows[canonicalKey]).toContain(String(finishedInWindow.id));
  }, 120_000);

  it('does not restore a stale receipt when undoing an older outage while a later reset is pending', async () => {
    const { id } = await finishedFoal(35, inWindowFinish);
    const initial = await reloadHorse(id);
    const hour = 3_600_000;
    const reissuedAt = plus(E, 3 * hour);
    const secondWindow = { start: easternWall(plus(E, 2 * hour)), end: easternWall(plus(E, 4 * hour)) };
    let rolls = 0;
    const rng = () => {
      rolls++;
      return 0;
    };

    const applyOutage = async window => {
      expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
      const code = await freshCode(owner, device, 'timeBackApply');
      const res = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
      expect(res.status).toBe(200);
      expect((await post(`${staffApi}/jobs/release`, owner, {}, device)).status).toBe(200);
      return res.body.data.id;
    };

    const first = await applyOutage(windowBody);
    expect((await reloadHorse(id)).traitRevealCompletedAt).toBeNull();
    expect(await runNightlyTraitReveal({ now: reissuedAt, rng, horseIds: [id] })).toMatchObject({
      horsesEvaluated: 1,
      changes: 0,
      errors: 0,
    });
    expect((await reloadHorse(id)).traitRevealCompletedAt).toEqual(reissuedAt);

    await applyOutage(secondWindow);
    expect((await reloadHorse(id)).traitRevealCompletedAt).toBeNull();
    const code = await freshCode(owner, device, 'timeBackUndo');
    const undo = await post(`${staffApi}/time-back/${first}/undo`, owner, { code }, device);
    expect(undo.status).toBe(200);
    expect(undo.body.data.reverseSummary.skippedRows[canonicalKey]).toContain(String(id));
    expect((await reloadHorse(id)).traitRevealCompletedAt).toBeNull();

    const nextPassAt = plus(E, 5 * hour);
    expect(await runNightlyTraitReveal({ now: nextPassAt, rng, horseIds: [id] })).toMatchObject({
      horsesEvaluated: 1,
      changes: 0,
      errors: 0,
    });
    expect(await reloadHorse(id)).toMatchObject({
      traitRevealCompletedAt: nextPassAt,
      epigeneticModifiers: initial.epigeneticModifiers,
    });
    expect(rolls).toBe(0);
    expect(await prisma.traitHistoryLog.count({ where: { horseId: id } })).toBe(0);
  }, 120_000);
});
