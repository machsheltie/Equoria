import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { parseWindow, previewTimeBack } from '../services/timeBackService.mjs';
import { easternWall } from './helpers/timeBackFixtures.mjs';

const registeredJobs = cronJobRegistry.map(({ jobName }) => jobName);
const retiredJob = 'weeklyFlagEvaluation';
const fallback = 'A housekeeping job ran.';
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
