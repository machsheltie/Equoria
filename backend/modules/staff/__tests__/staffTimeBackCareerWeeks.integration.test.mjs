/**
 * Outage time-back gives back only the career weeks a weekly staff pass really
 * added (Equoria-puj1e.5, Codex r2 #2/#3; docs/features/admin-time-back.md,
 * rule 3). Real DB, the real weekly passes run through the real cron monitor
 * with their production locks, the Owner's real fresh codes. Nothing is mocked.
 *
 * The defects this closes: the reversal took every current groom, rider and
 * trainer created before a logged run and took a week off each, so an inactive
 * groom the pass skips, or one whose own increment failed, lost a week it never
 * gained; and it trusted the run log alone, which can be missing (written after
 * the pass commits, insert failures swallowed) or say 'error' after riders had
 * already aged.
 *
 * A pass happens now, so its window is the minutes around it and the service is
 * called with a clock a minute past the window's end (its `now` parameter: the
 * HTTP route always uses the real clock, and a window may not end in the
 * future). Apply moves every matching row in the database, so each scenario
 * undoes what it applied, and afterAll undoes anything a failed test left.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold,
 * undoTimeBack, setJobHold, applyTimeBack, incrementWeeklyCareerWeeks, the
 * jobs hold route, the time-back apply route, the time-back undo route, the
 * jobs release route over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { CronJobMonitor } from '../../../services/jobs/cronJobMonitor.mjs';
import { processWeeklyCareerProgression } from '../../grooms/index.mjs';
import { incrementWeeklyCareerWeeks } from '../../trainers/index.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { setJobHold } from '../services/jobHoldService.mjs';
import { applyTimeBack, parseWindow, previewTimeBack, undoTimeBack } from '../services/timeBackService.mjs';
import { applyCounterRuleTx, jobCounterRules, windowParams } from '../services/timeBackRules.mjs';
import { tickOneStaff } from '../../../utils/staffCareerTicks.mjs';
import {
  checkIn,
  createUserFactory,
  get,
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
  restoreHold,
  snapshotHold,
  toMinute,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbweeks');
const minute = 60_000;
const day = 86_400_000;
// A career count whose next week overflows the column: that staff member's increment fails.
const intMax = 2_147_483_647;
const counterKeys = ['Groom.careerWeeks', 'Rider.careerWeeks', 'Trainer.careerWeeks'];

let holdBefore;
let owner;
const made = { grooms: [], riders: [], trainers: [], runLogs: [] };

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
  cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: made.runLogs } } }), 'run logs');
  // The career weeks recorded for this suite's own staff (by the passes and
  // tickOneStaff). The staff_career_ticks ledger is raw SQL only.
  cleanup.add(
    () => prisma.$executeRaw`
      DELETE FROM "staff_career_ticks"
      WHERE ("staffKind" = 'groom' AND "staffId" = ANY(${made.grooms}::int[]))
        OR ("staffKind" = 'rider' AND "staffId" = ANY(${made.riders}::int[]))
        OR ("staffKind" = 'trainer' AND "staffId" = ANY(${made.trainers}::int[]))`,
    'career-week records',
  );
  cleanup.add(
    () => prisma.groomRetirementSchedule.deleteMany({ where: { groomId: { in: made.grooms } } }),
    'schedules',
  );
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: made.grooms } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: made.riders } } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: made.trainers } } }), 'trainers');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
}, 60_000);

afterAll(() => cleanup.run(), 120_000);

beforeEach(async () => {
  startEmailCapture();
  // Each scenario has its own Owner, so no scenario meets another's code limit.
  owner = await makeUser('owner');
  // Every scenario starts with the jobs running (not held).
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
});

// Safety net: a scenario that failed never leaves its time-back applied in the
// shared database, or in the way of the next scenario's window.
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

async function makeGroom(userId, careerWeeks, extra = {}) {
  const row = await prisma.groom.create({
    data: {
      name: `TestFixture-tbw-${uid()}`,
      personality: 'gentle',
      userId,
      careerWeeks,
      startAge: 20,
      ...extra,
    },
  });
  made.grooms.push(row.id);
  return row;
}

async function makeRider(userId, careerWeeks) {
  const row = await prisma.rider.create({
    data: { firstName: 'TestFixture', lastName: `tbw-${uid()}`, personality: 'methodical', userId, careerWeeks },
  });
  made.riders.push(row.id);
  return row;
}

async function makeTrainer(userId, careerWeeks) {
  const row = await prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `tbw-${uid()}`,
      personality: 'focused',
      skillLevel: 'novice',
      speciality: 'Dressage',
      userId,
      careerWeeks,
    },
  });
  made.trainers.push(row.id);
  return row;
}

const weeksOf = async (model, rows) =>
  Promise.all(rows.map(async r => (await prisma[model].findUnique({ where: { id: r.id } })).careerWeeks));

const changesOf = (timeBackId, tableName, rows) =>
  prisma.timeBackChange.findMany({
    where: { timeBackId, tableName, rowId: { in: rows.map(r => String(r.id)) } },
    select: { rowId: true, oldValue: true, newValue: true },
  });

/** Since when the career-week record is complete (the ledger's one row), in ms. */
async function recordStartMs() {
  const [{ completeSince }] = await prisma.$queryRaw`
    SELECT "completeSince" FROM "staff_career_tick_ledger" WHERE "id" = 1`;
  return completeSince.getTime();
}

/**
 * A window starts on a whole minute, and only a window starting inside the
 * career-week record gives career weeks back. On a database migrated this very
 * minute (CI migrates just before the run) the record began after this
 * minute's start: wait for the next minute, so the pass's window lies inside it.
 */
async function untilRecordCoversThisMinute() {
  const from = Math.ceil((await recordStartMs()) / minute) * minute;
  const wait = from - Date.now();
  if (wait > 0) {
    await new Promise(resolve => setTimeout(resolve, wait));
  }
}

/**
 * Run one weekly pass through a real monitor, and give back the window of
 * minutes around it: from the minute it started to two minutes after it ended.
 */
async function passInWindow(jobName, body) {
  await untilRecordCoversThisMinute();
  const before = Date.now();
  const outcome = await new CronJobMonitor().runWithHeartbeat(jobName, body, { applyLock: true }).then(
    result => ({ result }),
    error => ({ error }),
  );
  const after = Date.now();
  const runs = await prisma.cronRunLog.findMany({
    where: { jobName, startedAt: { gte: new Date(before - 1000) } },
    select: { id: true, status: true },
  });
  made.runLogs.push(...runs.map(r => r.id));
  const end = new Date(toMinute(after).getTime() + 2 * minute);
  return {
    outcome,
    runs,
    input: { start: easternWall(toMinute(before)), end: easternWall(end) },
    now: new Date(end.getTime() + minute),
  };
}

async function applyHeld(input, now) {
  await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
  return applyTimeBack({ actor: owner, input, proof: await ownerProof('timeBackApply') }, now);
}

async function undoAndRelease(timeBackId) {
  await undoTimeBack({ actor: owner, timeBackId, proof: await ownerProof('timeBackUndo') });
  await setJobHold({ actor: owner, held: false });
}

describe('Time-back gives back only the career weeks a weekly pass added', () => {
  it('a groom the pass skipped (inactive) or failed to age keeps its weeks; the aged one gives one back', async () => {
    const player = await makeUser('user');
    const aged = await makeGroom(player.id, 3);
    const inactive = await makeGroom(player.id, 4, { isActive: false });
    const failing = await makeGroom(player.id, intMax);
    const grooms = [aged, inactive, failing];

    const pass = await passInWindow('groomCareerProgression', () => processWeeklyCareerProgression(player.id));
    expect(pass.outcome.result.processed).toBe(1);
    expect(pass.outcome.result.errors).toEqual([expect.objectContaining({ groomId: failing.id })]);
    expect(pass.runs).toEqual([expect.objectContaining({ status: 'success' })]);
    expect(await weeksOf('groom', grooms)).toEqual([4, 4, intMax]);

    const preview = await previewTimeBack(pass.input, pass.now);
    expect(preview.fields['Groom.careerWeeks']).toBeGreaterThanOrEqual(1);

    const applied = await applyHeld(pass.input, pass.now);
    expect(await weeksOf('groom', grooms)).toEqual([3, 4, intMax]);
    expect(await changesOf(applied.id, 'grooms', grooms)).toEqual([
      { rowId: String(aged.id), oldValue: 4, newValue: 3 },
    ]);
    expect(preview.unprovableCounters).toEqual([]);
    expect(applied.summary.unprovableCounters).toEqual([]);

    await undoAndRelease(applied.id);
    expect(await weeksOf('groom', grooms)).toEqual([4, 4, intMax]);
  }, 120_000);

  it('a pass whose run-log row was never written is still given back', async () => {
    const player = await makeUser('user');
    const groom = await makeGroom(player.id, 6);
    // The earlier scenario's groom pass may have started in this same minute,
    // inside this window: remove this suite's earlier run logs so the only run
    // the window could show is this pass's own.
    await prisma.cronRunLog.deleteMany({ where: { id: { in: made.runLogs } } });

    const pass = await passInWindow('groomCareerProgression', () => processWeeklyCareerProgression(player.id));
    expect(pass.outcome.result.processed).toBe(1);
    // The monitor writes the run log after the pass commits and swallows a
    // failed insert: this is the run log such a failure leaves.
    await prisma.cronRunLog.deleteMany({ where: { id: { in: pass.runs.map(r => r.id) } } });
    expect(await weeksOf('groom', [groom])).toEqual([7]);

    const preview = await previewTimeBack(pass.input, pass.now);
    expect(preview.jobRuns.filter(r => r.jobName === 'groomCareerProgression')).toEqual([]);

    const applied = await applyHeld(pass.input, pass.now);
    expect(await weeksOf('groom', [groom])).toEqual([6]);
    expect(preview.fields['Groom.careerWeeks']).toBeGreaterThanOrEqual(1);
    expect(applied.summary.fields['Groom.careerWeeks']).toBeGreaterThanOrEqual(1);

    await undoAndRelease(applied.id);
    expect(await weeksOf('groom', [groom])).toEqual([7]);
  }, 120_000);

  it('riders that aged before the trainers failed give their week back; the trainers keep theirs', async () => {
    const player = await makeUser('user');
    const rider = await makeRider(player.id, 5);
    const trainer = await makeTrainer(player.id, 5);
    // Its week overflows, so the trainers' half of the pass fails after the riders' commits.
    const overflowing = await makeTrainer(player.id, intMax);
    const trainers = [trainer, overflowing];

    const pass = await passInWindow('weeklyRiderTrainerCareerWeeks', () => incrementWeeklyCareerWeeks());
    expect(pass.outcome.error).toBeDefined();
    expect(pass.runs).toEqual([expect.objectContaining({ status: 'error' })]);
    expect(await weeksOf('rider', [rider])).toEqual([6]);
    expect(await weeksOf('trainer', trainers)).toEqual([5, intMax]);

    const applied = await applyHeld(pass.input, pass.now);
    expect(await weeksOf('rider', [rider])).toEqual([5]);
    expect(await weeksOf('trainer', trainers)).toEqual([5, intMax]);
    expect(await changesOf(applied.id, 'riders', [rider])).toEqual([
      { rowId: String(rider.id), oldValue: 6, newValue: 5 },
    ]);
    expect(await changesOf(applied.id, 'trainers', trainers)).toEqual([]);

    await undoAndRelease(applied.id);
    expect(await weeksOf('rider', [rider])).toEqual([6]);
  }, 120_000);

  it('a window older than the career-week record leaves every career count alone and says so', async () => {
    const device = await checkIn(owner);
    const [{ completeSince }] = await prisma.$queryRaw`
      SELECT "completeSince" FROM "staff_career_tick_ledger" WHERE "id" = 1`;
    const S = toMinute(completeSince.getTime() - 2 * day);
    const E = toMinute(completeSince.getTime() - day);
    const window = { start: easternWall(S), end: easternWall(E) };
    const player = await makeUser('user');
    const groom = await makeGroom(player.id, 3, { createdAt: new Date(S.getTime() - day) });
    // The run log says a groom pass succeeded inside the window; nothing says which grooms aged.
    const run = await prisma.cronRunLog.create({
      data: {
        jobName: 'groomCareerProgression',
        startedAt: new Date(S.getTime() + 3_600_000),
        finishedAt: new Date(S.getTime() + 3_601_000),
        status: 'success',
      },
    });
    made.runLogs.push(run.id);

    const res = await get(`${staffApi}/time-back/preview?start=${window.start}&end=${window.end}`, owner, device);
    expect(res.status).toBe(200);
    expect(res.body.data.unprovableCounters).toEqual(counterKeys);
    for (const key of counterKeys) {
      expect(res.body.data.fields[key]).toBe(0);
    }

    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const applied = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(applied.status).toBe(200);
    expect(await weeksOf('groom', [groom])).toEqual([3]);
    const { summary } = applied.body.data;
    expect(summary.unprovableCounters).toEqual(counterKeys);
    for (const key of counterKeys) {
      expect(summary.fields[key]).toBe(0);
    }

    const undoUrl = `${staffApi}/time-back/${applied.body.data.id}/undo`;
    const undone = await post(undoUrl, owner, { code: await freshCode(owner, device, 'timeBackUndo') }, device);
    expect(undone.status).toBe(200);
    expect((await post(`${staffApi}/jobs/release`, owner, {}, device)).status).toBe(200);
  }, 120_000);
});

/**
 * Equoria-puj1e.5.1: each recorded career week is given back at most once, and
 * an undo adds back exactly the weeks its apply took. The outage's week is
 * recorded through the passes' own recorder at the outage's time (tickOneStaff
 * with its instant); the later week by the real pass, run now.
 *
 * The outage lies a few minutes ahead of now, and the service is called with a
 * clock a minute past the last window's end (its `now` parameter, as above).
 * Only a window inside the career-week record gives weeks back, and on a
 * database migrated moments before the run (CI) no window in the past is; one
 * ahead of now always is. The real pass, run now, is recorded before the
 * outage and outside every window: like the Monday pass, a week no time-back
 * of the outage covers.
 */
describe('A recorded career week is given back at most once', () => {
  const second = 1000;

  /**
   * The outage's first whole minute (at least two minutes from now, or `ahead`
   * minutes, clear of the earlier scenarios' windows) and the service's clock.
   */
  function outage(ahead = 3) {
    const P = toMinute(Date.now() + ahead * minute).getTime();
    return { P, clock: new Date(P + 5 * minute) };
  }

  const wall = (from, to) => ({ start: easternWall(new Date(from)), end: easternWall(new Date(to)) });
  const groomRule = jobCounterRules.find(r => r.key === 'Groom.careerWeeks');

  /**
   * The groom counter rule alone, as its own time-back record. The service
   * refuses an overlapping apply; this checks the counter rule itself.
   */
  async function giveBack(input, clock) {
    const window = parseWindow(input, clock);
    const record = await prisma.timeBack.create({
      data: {
        windowStart: window.start,
        windowEnd: window.end,
        pauseSeconds: Math.round(window.pauseMs / 1000),
        appliedById: owner.id,
        summary: {},
      },
    });
    await prisma.$transaction(tx => applyCounterRuleTx(tx, record.id, groomRule, windowParams(window)));
    return record;
  }

  it('undo after a later week, then a corrected re-apply: the outage week comes off once, never twice', async () => {
    const player = await makeUser('user');
    const groom = await makeGroom(player.id, 9);
    const rider = await makeRider(player.id, 9);
    const trainer = await makeTrainer(player.id, 9);
    const { P, clock } = outage();
    const weeks = async () => [
      ...(await weeksOf('groom', [groom])),
      ...(await weeksOf('rider', [rider])),
      ...(await weeksOf('trainer', [trainer])),
    ];

    // 1. Each ages a week inside the outage window W: 9 -> 10.
    for (const [kind, row] of [
      ['groom', groom],
      ['rider', rider],
      ['trainer', trainer],
    ]) {
      expect(await tickOneStaff(prisma, kind, row.id, new Date(P + 30 * second))).toBe(1);
    }
    expect(await weeks()).toEqual([10, 10, 10]);
    const W = wall(P, P + 2 * minute);
    const before = await previewTimeBack(W, clock);
    expect(before.unprovableCounters).toEqual([]);
    for (const key of counterKeys) {
      expect(before.fields[key]).toBeGreaterThanOrEqual(1);
    }

    // 2. T1 gives the outage week back (10 -> 9); the Owner releases the hold.
    const t1 = await applyHeld(W, clock);
    expect(await weeks()).toEqual([9, 9, 9]);
    await setJobHold({ actor: owner, held: false });
    // Every week recorded in W is given back now: the preview counts none.
    const given = await previewTimeBack(W, clock);
    for (const key of counterKeys) {
      expect(given.fields[key]).toBe(0);
    }

    // 3. Monday's pass ages them again (9 -> 10), after the give-back.
    const pass = await passInWindow('groomCareerProgression', () => processWeeklyCareerProgression(player.id));
    expect(pass.outcome.result.processed).toBe(1);
    expect(await tickOneStaff(prisma, 'rider', rider.id)).toBe(1);
    expect(await tickOneStaff(prisma, 'trainer', trainer.id)).toBe(1);
    expect(await weeks()).toEqual([10, 10, 10]);

    // 4. Undoing T1 adds back the week it took, keeping Monday's: 11.
    const undone = await undoTimeBack({ actor: owner, timeBackId: t1.id, proof: await ownerProof('timeBackUndo') });
    expect(await weeks()).toEqual([11, 11, 11]);
    expect(undone.reverseSummary.skippedRows['Groom.careerWeeks'] ?? []).not.toContain(String(groom.id));

    // 5. T2 over a corrected window overlapping W gives the outage week back
    // once (11 -> 10), never a second time on top of T1's (old code: 10 -> 9).
    const t2 = await applyHeld(wall(P, P + 3 * minute), clock);
    expect(await weeks()).toEqual([10, 10, 10]);
    expect(await changesOf(t2.id, 'grooms', [groom])).toEqual([
      { rowId: String(groom.id), oldValue: 11, newValue: 10 },
    ]);

    // Undoing T2 too leaves every week they really worked: 11.
    await undoAndRelease(t2.id);
    expect(await weeks()).toEqual([11, 11, 11]);
  }, 120_000);

  it('two overlapping give-backs never take the same recorded week twice', async () => {
    const player = await makeUser('user');
    const groom = await makeGroom(player.id, 8);
    const { P, clock } = outage();
    // Two weeks recorded: one in both windows, one only in the second.
    await tickOneStaff(prisma, 'groom', groom.id, new Date(P + 30 * second));
    await tickOneStaff(prisma, 'groom', groom.id, new Date(P + 2 * minute + 30 * second));
    expect(await weeksOf('groom', [groom])).toEqual([10]);
    const A = wall(P, P + 2 * minute);
    const B = wall(P + minute, P + 4 * minute);

    // A second time-back over the same weeks gives none of them back.
    const first = await giveBack(A, clock);
    expect(await weeksOf('groom', [groom])).toEqual([9]);
    expect((await previewTimeBack(A, clock)).fields['Groom.careerWeeks']).toBe(0);

    // B overlaps A: only the week A did not cover comes off.
    const overlapping = await giveBack(B, clock);
    expect(await weeksOf('groom', [groom])).toEqual([8]);
    expect(await changesOf(overlapping.id, 'grooms', [groom])).toEqual([
      { rowId: String(groom.id), oldValue: 9, newValue: 8 },
    ]);

    // A again: both of its weeks are already given back.
    const again = await giveBack(A, clock);
    expect(await weeksOf('groom', [groom])).toEqual([8]);
    expect(await changesOf(again.id, 'grooms', [groom])).toEqual([]);

    // Undoing each adds back exactly what it took, in any order.
    for (const record of [first, again, overlapping]) {
      await undoTimeBack({ actor: owner, timeBackId: record.id, proof: await ownerProof('timeBackUndo') });
    }
    expect(await weeksOf('groom', [groom])).toEqual([10]);
  }, 120_000);

  it('when the 0 floor stops a give-back short, only the weeks it took are marked given back (Equoria-tosyd)', async () => {
    const player = await makeUser('user');
    const groom = await makeGroom(player.id, 5);
    const { P, clock } = outage(10);
    const A = wall(P, P + 2 * minute);
    // Three weeks recorded inside A: 5 -> 8.
    for (const at of [20, 40, 60]) {
      expect(await tickOneStaff(prisma, 'groom', groom.id, new Date(P + at * second))).toBe(1);
    }
    // The count falls below the weeks recorded. No game code lowers it today
    // (the passes only add, a time-back takes only recorded weeks), so the test sets it.
    await prisma.groom.update({ where: { id: groom.id }, data: { careerWeeks: 2 } });

    // A takes the 2 weeks the count holds, and marks 2 of the 3 given back.
    const taken = await giveBack(A, clock);
    expect(await weeksOf('groom', [groom])).toEqual([0]);
    expect(await changesOf(taken.id, 'grooms', [groom])).toEqual([
      { rowId: String(groom.id), oldValue: 2, newValue: 0 },
    ]);
    const takenMarks = await givenBackMarks(taken.id, groom);
    expect(takenMarks).toHaveLength(2);

    // The week it could not take stays open: once the count holds weeks
    // again, a give-back over A takes that week, and only it.
    await prisma.groom.update({ where: { id: groom.id }, data: { careerWeeks: 4 } });
    const rest = await giveBack(A, clock);
    expect(await weeksOf('groom', [groom])).toEqual([3]);
    expect(await changesOf(rest.id, 'grooms', [groom])).toEqual([
      { rowId: String(groom.id), oldValue: 4, newValue: 3 },
    ]);
    const restMarks = await givenBackMarks(rest.id, groom);
    expect(restMarks).toHaveLength(1);
    expect([...takenMarks, ...restMarks].sort((a, b) => a - b)).toEqual(await recordedWeeks(groom));

    // Every recorded week is given back once now.
    const none = await giveBack(A, clock);
    expect(await weeksOf('groom', [groom])).toEqual([3]);
    expect(await changesOf(none.id, 'grooms', [groom])).toEqual([]);

    // Undoing each adds back exactly what it took: 2 and 1.
    for (const record of [taken, rest, none]) {
      await undoTimeBack({ actor: owner, timeBackId: record.id, proof: await ownerProof('timeBackUndo') });
    }
    expect(await weeksOf('groom', [groom])).toEqual([6]);
  }, 120_000);
});

/** The ids of the career weeks recorded for `groom`, ascending. */
async function recordedWeeks(groom) {
  const rows = await prisma.$queryRaw`
    SELECT "id" FROM "staff_career_ticks"
    WHERE "staffKind" = 'groom' AND "staffId" = ${groom.id} ORDER BY "id"`;
  return rows.map(r => r.id);
}

/** The ids of `groom`'s recorded weeks that time-back `timeBackId` marked given back, ascending. */
async function givenBackMarks(timeBackId, groom) {
  const recorded = (await recordedWeeks(groom)).map(String);
  const rows = await prisma.timeBackChange.findMany({
    where: { timeBackId, tableName: 'staff_career_ticks', field: 'givenBack', rowId: { in: recorded } },
    select: { rowId: true },
  });
  return rows.map(r => Number(r.rowId)).sort((a, b) => a - b);
}

/**
 * Apply and undo lock the staff rows of a career-week counter in ascending id
 * order (Equoria-tosyd), the order every multi-row lock in the time-back takes,
 * whatever order the window's records or a time-back's change rows list them.
 *
 * A barrier on its own connection holds the highest-id groom; the give-back
 * queues on it (counted by pg_blocking_pids of the barrier only). While it
 * waits, every lower-id groom must already be locked by it: a probe that skips
 * locked rows sees none of them.
 */
describe('Apply and undo lock career-week rows in ascending id order', () => {
  let barrierClient;

  beforeAll(() => {
    barrierClient = createBarrierClient();
    cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  });

  /** Ids among `ids` that no transaction holds a row lock on now (probe on the app client). */
  const unlockedGrooms = ids =>
    prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw`
        SELECT "id" FROM "grooms" WHERE "id" = ANY(${ids}::int[])
        ORDER BY "id" FOR NO KEY UPDATE SKIP LOCKED`;
      return rows.map(r => r.id);
    });

  /** Run `work` while the barrier holds the highest-id groom; returns its outcome and the probe. */
  async function behindHighestGroom(grooms, work) {
    const ids = grooms.map(g => g.id).sort((a, b) => a - b);
    const highest = ids.at(-1);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${highest} FOR NO KEY UPDATE`,
    );
    let running;
    let unlocked;
    try {
      running = work().then(
        result => ({ result }),
        error => ({ error }),
      );
      await barrier.waitForQueued(1);
      unlocked = await unlockedGrooms(ids.slice(0, -1));
    } finally {
      await barrier.release();
    }
    return { ...(await running), unlocked };
  }

  const second = 1000;
  const wall = (from, to) => ({ start: easternWall(new Date(from)), end: easternWall(new Date(to)) });

  async function fourGrooms(careerWeeks) {
    const player = await makeUser('user');
    const grooms = [];
    for (let i = 0; i < 4; i += 1) {
      grooms.push(await makeGroom(player.id, careerWeeks));
    }
    return grooms;
  }

  it('apply: queued on the highest-id groom, it already holds every lower one', async () => {
    const grooms = await fourGrooms(5);
    const P = toMinute(Date.now() + 20 * minute).getTime();
    const clock = new Date(P + 5 * minute);
    // One week each inside the window, recorded highest id first.
    for (const groom of [...grooms].reverse()) {
      expect(await tickOneStaff(prisma, 'groom', groom.id, new Date(P + 30 * second))).toBe(1);
    }
    const groomRule = jobCounterRules.find(r => r.key === 'Groom.careerWeeks');
    const window = parseWindow(wall(P, P + 2 * minute), clock);
    const record = await prisma.timeBack.create({
      data: {
        windowStart: window.start,
        windowEnd: window.end,
        pauseSeconds: Math.round(window.pauseMs / 1000),
        appliedById: owner.id,
        summary: {},
      },
    });

    const { error, unlocked } = await behindHighestGroom(grooms, () =>
      prisma.$transaction(tx => applyCounterRuleTx(tx, record.id, groomRule, windowParams(window))),
    );
    expect(error).toBeUndefined();
    expect(unlocked).toEqual([]);
    expect(await weeksOf('groom', grooms)).toEqual([5, 5, 5, 5]);

    await undoTimeBack({ actor: owner, timeBackId: record.id, proof: await ownerProof('timeBackUndo') });
    expect(await weeksOf('groom', grooms)).toEqual([6, 6, 6, 6]);
  }, 120_000);

  it('undo: queued on the highest-id groom, it already holds every lower one', async () => {
    const grooms = await fourGrooms(4);
    // Play since touched the lower-id grooms, so their current rows now sit
    // after the highest one in the table: a scan meets the highest first.
    for (const groom of grooms.slice(0, -1)) {
      await prisma.groom.update({ where: { id: groom.id }, data: { careerWeeks: 4 } });
    }
    const P = toMinute(Date.now() + 30 * minute).getTime();
    const window = parseWindow(wall(P, P + 2 * minute), new Date(P + 5 * minute));
    // The record of an apply that took one week from each, its change rows in
    // the order that apply met the grooms: highest id first (an apply before
    // Equoria-tosyd recorded them in its join order).
    const record = await prisma.timeBack.create({
      data: {
        windowStart: window.start,
        windowEnd: window.end,
        pauseSeconds: Math.round(window.pauseMs / 1000),
        appliedById: owner.id,
        summary: {},
      },
    });
    for (const groom of [...grooms].reverse()) {
      await prisma.timeBackChange.create({
        data: {
          timeBackId: record.id,
          tableName: 'grooms',
          rowId: String(groom.id),
          field: 'careerWeeks',
          oldValue: 5,
          newValue: 4,
        },
      });
    }
    const proof = await ownerProof('timeBackUndo');

    const { error, unlocked } = await behindHighestGroom(grooms, () =>
      undoTimeBack({ actor: owner, timeBackId: record.id, proof }),
    );
    expect(error).toBeUndefined();
    expect(unlocked).toEqual([]);
    expect(await weeksOf('groom', grooms)).toEqual([5, 5, 5, 5]);
  }, 120_000);
});
