/**
 * Time Back job descriptions in preview and saved summaries (Equoria-7hvjf,
 * Equoria-slwfx, owner rulings Q-DESK-1170 / Q-DESK-1169).
 *
 * Game-wide suite lock exclusive: the failed-run summary test applies and undoes
 * a real time-back and holds/restores the nightly job hold.
 *
 * @gameWideLock exclusive
 */

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { setJobHold } from '../services/jobHoldService.mjs';
import {
  applyTimeBack,
  listTimeBacks,
  parseWindow,
  previewTimeBack,
  undoTimeBack,
} from '../services/timeBackService.mjs';
import { createUserFactory, startEmailCapture, stopEmailCapture } from './helpers/staffFixtures.mjs';
import { actionCodesFor, easternWall, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const registeredJobs = cronJobRegistry.map(({ jobName }) => jobName);
const retiredJob = 'weeklyFlagEvaluation';
const fallback = 'A housekeeping job ran.';
const failedEffect = 'A scheduled task reported an error and may not have finished.';
const fixtureIds = [];
let effects;

describe('Time Back preview job words', () => {
  beforeAll(async () => {
    const now = new Date();
    const day = easternWall(new Date(now.getTime() - 3 * 86_400_000)).slice(0, 10);
    const input = { start: `${day}T12:00`, end: `${day}T13:00` };
    const { start } = parseWindow(input, now);
    const data = [...registeredJobs, retiredJob].map((jobName, index) => ({
      jobName,
      startedAt: new Date(start.getTime() + 60_173 + index),
      finishedAt: new Date(start.getTime() + 61_173 + index),
      status: 'success',
    }));
    const rows = await prisma.cronRunLog.createManyAndReturn({ data, select: { id: true } });
    fixtureIds.push(...rows.map(({ id }) => id));

    const expectedTimes = new Map(data.map(({ jobName, startedAt }) => [jobName, startedAt.getTime()]));
    const { jobRuns } = await previewTimeBack(input, now);
    effects = Object.fromEntries(
      jobRuns
        .filter(({ jobName, startedAt }) => expectedTimes.get(jobName) === startedAt.getTime())
        .map(({ jobName, effect }) => [jobName, effect]),
    );
  });

  afterAll(async () => {
    await prisma.cronRunLog.deleteMany({ where: { id: { in: fixtureIds } } });
  });

  it('gives every registered job a plain description', () => {
    const missing = registeredJobs.filter(jobName => !effects[jobName] || effects[jobName] === fallback);
    expect(missing).toEqual([]);
  });

  it('uses the approved words for shows and unpaid staff', () => {
    expect(effects).toMatchObject({
      seasonalThemeParades: "The month's themed Parades may have opened, and their news may have been posted.",
      weeklyConformationShows: "The week's Conformation Shows may have opened.",
      weeklySalaries: 'Staff left unpaid stopped working or left. No wages were taken.',
    });
  });

  it('keeps a fallback for a retired job in the run log', () => {
    expect(effects[retiredJob]).toBe(fallback);
  });
});

describe('Time Back failed scheduled task descriptions (Equoria-slwfx, Q-DESK-1169)', () => {
  const cleanup = createCleanupTracker();
  const { makeUser, createdUserIds } = createUserFactory('sttbjerr');
  const failedRunIds = [];
  let holdBefore;
  let owner;
  let input;
  let now;
  let expectedStarts;
  let historicalRecord;
  let appliedId;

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
    cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: failedRunIds } } }), 'failed run logs');
    cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
    cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
    cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

    owner = await makeUser('owner');
    now = new Date();
    const day = easternWall(new Date(now.getTime() - 4 * 86_400_000)).slice(0, 10);
    input = { start: `${day}T12:00`, end: `${day}T13:00` };
    const { start } = parseWindow(input, now);

    const planted = [
      { jobName: 'docCoverageSnapshot', status: 'error', offsetMs: 70_173 },
      { jobName: 'hallOfFameRounds', status: 'error', offsetMs: 70_273 },
      { jobName: retiredJob, status: 'error', offsetMs: 70_373 },
      { jobName: 'nightlyShowExecution', status: 'success', offsetMs: 70_473 },
      { jobName: 'dailyHorseAging', status: 'running', offsetMs: 70_573 },
      { jobName: 'dailyHorseAging', status: 'skipped-held', offsetMs: 70_673 },
    ].map(({ jobName, status, offsetMs }) => ({
      jobName,
      startedAt: new Date(start.getTime() + offsetMs),
      finishedAt: status === 'running' ? null : new Date(start.getTime() + offsetMs + 1000),
      status,
    }));
    const rows = await prisma.cronRunLog.createManyAndReturn({
      data: planted,
      select: { id: true },
    });
    failedRunIds.push(...rows.map(({ id }) => id));
    expectedStarts = new Map(planted.map(({ jobName, status, startedAt }) => [`${jobName}:${status}`, startedAt]));

    const oldDay = easternWall(new Date(now.getTime() - 10 * 86_400_000)).slice(0, 10);
    const oldWindow = parseWindow({ start: `${oldDay}T12:00`, end: `${oldDay}T13:00` }, now);
    historicalRecord = await prisma.timeBack.create({
      data: {
        windowStart: oldWindow.start,
        windowEnd: oldWindow.end,
        pauseSeconds: 3600,
        appliedById: owner.id,
        reversedAt: new Date(now.getTime() - 9 * 86_400_000),
        summary: {
          pauseDays: 0,
          fields: {},
          horsesUnretired: 0,
          jobRuns: [
            {
              jobName: 'docCoverageSnapshot',
              startedAt: new Date(oldWindow.start.getTime() + 60_000).toISOString(),
              status: 'error',
              effect: 'A documentation snapshot was recorded.',
            },
          ],
          unruledFields: [],
          unprovableCounters: [],
        },
      },
    });
  }, 60_000);

  afterAll(async () => {
    if (appliedId) {
      const open = await prisma.timeBack.findFirst({
        where: { id: appliedId, reversedAt: null },
        select: { id: true },
      });
      if (open) {
        startEmailCapture();
        await requestFreshCode(owner, 'timeBackUndo');
        const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
        await undoTimeBack({ actor: owner, timeBackId: open.id, proof });
        stopEmailCapture();
      }
    }
    await cleanup.run();
  }, 120_000);

  it('never gives an error run its success sentence, agrees between preview and saved summary, and preserves history', async () => {
    const preview = await previewTimeBack(input, now);
    const byKey = runs =>
      Object.fromEntries(
        runs
          .filter(r => {
            const expected = expectedStarts.get(`${r.jobName}:${r.status}`);
            const startedMs = typeof r.startedAt === 'string' ? Date.parse(r.startedAt) : r.startedAt.getTime();
            return expected && expected.getTime() === startedMs;
          })
          .map(r => [`${r.jobName}:${r.status}`, r]),
      );

    const previewRuns = byKey(preview.jobRuns);
    expect(previewRuns['docCoverageSnapshot:error']?.effect).toBe(failedEffect);
    expect(previewRuns['hallOfFameRounds:error']?.effect).toBe(failedEffect);
    expect(previewRuns[`${retiredJob}:error`]?.effect).toBe(failedEffect);
    expect(previewRuns['nightlyShowExecution:success']?.effect).toBe('Shows were run and their prizes paid.');
    expect(previewRuns['dailyHorseAging:running']).toBeUndefined();
    expect(previewRuns['dailyHorseAging:skipped-held']).toBeUndefined();

    await prisma.gameControl.deleteMany({ where: { id: 1 } });
    await setJobHold({ actor: owner, held: true });
    startEmailCapture();
    await requestFreshCode(owner, 'timeBackApply');
    const applyProof = await checkFreshCode(owner, 'timeBackApply', actionCodesFor(owner.email).at(-1));
    stopEmailCapture();

    const applied = await applyTimeBack({ actor: owner, input, proof: applyProof }, now);
    appliedId = applied.id;
    await setJobHold({ actor: owner, held: false });

    const listed = await listTimeBacks(50);
    const saved = listed.find(row => row.id === applied.id);
    expect(saved).toBeDefined();
    const savedRuns = byKey(saved.summary.jobRuns);

    for (const key of [
      'docCoverageSnapshot:error',
      'hallOfFameRounds:error',
      `${retiredJob}:error`,
      'nightlyShowExecution:success',
    ]) {
      expect(savedRuns[key]).toEqual({
        jobName: previewRuns[key].jobName,
        startedAt: previewRuns[key].startedAt.toISOString(),
        status: previewRuns[key].status,
        effect: previewRuns[key].effect,
      });
    }
    expect(savedRuns['dailyHorseAging:running']).toBeUndefined();
    expect(savedRuns['dailyHorseAging:skipped-held']).toBeUndefined();

    const preserved = listed.find(row => row.id === historicalRecord.id);
    expect(preserved?.summary?.jobRuns).toEqual([
      {
        jobName: 'docCoverageSnapshot',
        startedAt: historicalRecord.summary.jobRuns[0].startedAt,
        status: 'error',
        effect: 'A documentation snapshot was recorded.',
      },
    ]);
  }, 120_000);
});
