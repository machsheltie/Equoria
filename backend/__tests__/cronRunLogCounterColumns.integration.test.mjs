/**
 * Equoria-pai1r: every scheduled run keeps its CronRunLog row, whatever its summary holds.
 *
 * The Parade and Conformation Show jobs return lists named `opened`, and the monitor copied
 * them into the whole-number election columns, so Prisma refused the row. Only the club
 * election job's counts belong in those columns.
 *
 * Real jobs, real monitor, real database, no mocks. The shows are opened on fixture clocks
 * in 2037 and 2038, which belong to this file.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import cronJobService from '../services/cronJobs.mjs';
import CronJobMonitor from '../services/jobs/cronJobMonitor.mjs';
import electionTransitionJob from '../services/jobs/electionTransitionJob.mjs';
import hallOfFameRoundsJob from '../services/jobs/hallOfFameRoundsJob.mjs';
import weeklyConformationShowsJob, {
  runWeeklyConformationShows,
} from '../services/jobs/weeklyConformationShowsJob.mjs';
import seasonalThemeParadesJob, { runSeasonalThemeParades } from '../services/jobs/seasonalThemeParadesJob.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

const prefix = 'TestFixture-pai1r';
const tag = randomBytes(4).toString('hex');
// Monday June 1, 2037, 00:12 Eastern: the week's first run.
const showWeekRun = new Date('2037-06-01T04:12:00.000Z');
const showWeekName = ', week of June 1, 2037';
const themeMonth = '2038-05';
// 00:04 Eastern on May 1, 2038.
const paradeRun = new Date('2038-05-01T04:04:00.000Z');

const monitor = new CronJobMonitor();
const rowIds = [];

/** Run a handler as the scheduler does and return the one record it saved. */
async function recordedRun(jobName, handler) {
  const before = new Date();
  const result = await monitor.runWithHeartbeat(jobName, handler);
  const rows = await prisma.cronRunLog.findMany({ where: { jobName, startedAt: { gte: before } } });
  rowIds.push(...rows.map(row => row.id));
  expect(rows).toHaveLength(1);
  return { result, row: rows[0] };
}

async function clearFixtures() {
  await prisma.show.deleteMany({ where: { name: { contains: showWeekName } } });
  await prisma.newsItem.deleteMany({ where: { title: { contains: prefix } } });
  await prisma.show.deleteMany({ where: { name: { startsWith: prefix } } });
  await prisma.seasonalTheme.deleteMany({ where: { monthKey: themeMonth } });
  const clubs = { name: { startsWith: prefix } };
  await prisma.clubElection.deleteMany({ where: { club: clubs } });
  await prisma.clubMembership.deleteMany({ where: { club: clubs } });
  await prisma.club.deleteMany({ where: clubs });
  await prisma.user.deleteMany({ where: { username: { startsWith: prefix } } });
}

beforeAll(clearFixtures);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: rowIds } } }), 'cron run logs');
  cleanup.add(clearFixtures, 'shows, theme, club and user');
  await cleanup.run();
}, 60000);

describe('the two jobs that return lists named opened', () => {
  it('saves the Conformation Show run with shows opened, and with none', async () => {
    const run = () =>
      recordedRun(weeklyConformationShowsJob.jobName, () => runWeeklyConformationShows({ now: showWeekRun }));

    const first = await run();
    expect(first.result.opened).toHaveLength(2);
    expect(first.row).toMatchObject({ status: 'success', electionsOpened: null, electionsClosed: null });
    expect(first.row.summary.opened.map(show => show.id)).toEqual(first.result.opened.map(show => show.id));

    const second = await run();
    expect(second.row).toMatchObject({ status: 'success', electionsOpened: null, summary: { opened: [] } });
  });

  it('saves the Parade run with Parades opened, and with none', async () => {
    await prisma.seasonalTheme.create({
      data: {
        monthKey: themeMonth,
        name: `${prefix} May Fair`,
        status: 'published',
        publishedAt: new Date(),
        paradeDisciplines: ['Dressage'],
        paradeEntryFee: 40,
      },
    });
    const run = () => recordedRun(seasonalThemeParadesJob.jobName, () => runSeasonalThemeParades({ now: paradeRun }));

    const first = await run();
    expect(first.result.opened).toHaveLength(1);
    expect(first.row).toMatchObject({ status: 'success', electionsOpened: null, electionsClosed: null });
    expect(first.row.summary.opened.map(show => show.id)).toEqual(first.result.opened.map(show => show.id));

    const second = await run();
    expect(second.row).toMatchObject({ status: 'success', electionsOpened: null, summary: { opened: [] } });
  });
});

describe('the election columns', () => {
  it('records the club election job’s counts', async () => {
    const user = await prisma.user.create({
      data: {
        username: `${prefix}_${tag}`,
        email: `${prefix}-${tag}@example.com`,
        firstName: 'Cron',
        lastName: 'Test',
        password: 'not-a-login',
      },
    });
    const club = await prisma.club.create({
      data: {
        name: `${prefix}-${tag}`,
        type: 'discipline',
        category: 'racing',
        description: 'Test club',
        leaderId: user.id,
      },
    });
    const hour = 60 * 60 * 1000;
    const due = (status, startsAt, endsAt) => ({ clubId: club.id, position: 'president', status, startsAt, endsAt });
    await prisma.clubElection.createMany({
      data: [
        due('upcoming', new Date(Date.now() - hour), new Date(Date.now() + hour)),
        due('open', new Date(Date.now() - 2 * hour), new Date(Date.now() - hour)),
      ],
    });

    const { result, row } = await recordedRun(electionTransitionJob.jobName, () =>
      electionTransitionJob.run(cronJobService),
    );

    expect(result.opened).toBeGreaterThanOrEqual(1);
    expect(result.closed).toBeGreaterThanOrEqual(1);
    expect(row.electionsOpened).toBe(result.opened);
    expect(row.electionsClosed).toBe(result.closed);
  });

  it('keeps another scheduled job’s closed count out of them', async () => {
    const summary = { closed: 3, inducted: 1, runoffs: 0, nomineesOpened: 2 };

    const { row } = await recordedRun(hallOfFameRoundsJob.jobName, async () => summary);

    expect(row).toMatchObject({ electionsOpened: null, electionsClosed: null, summary: { closed: 3 } });
  });
});

describe('a summary that does not fit the counter columns', () => {
  it('still saves the record, with the whole summary and empty columns', async () => {
    const summary = {
      horsesProcessed: ['a'],
      totalProcessed: 2 ** 40,
      birthdaysFound: '3',
      milestonesEvaluated: 1.5,
      milestonesTriggered: [],
      opened: [],
      closed: {},
      errors: 2.5,
    };

    const { row } = await recordedRun(`${prefix}-${tag}-mismatched`, async () => summary);

    expect(row).toMatchObject({
      status: 'success',
      horsesProcessed: null,
      birthdaysFound: null,
      milestonesEvaluated: null,
      electionsOpened: null,
      electionsClosed: null,
      errorsCount: null,
    });
    expect(row.summary).toEqual(summary);
  });

  it('saves a run that has no summary at all', async () => {
    const { row } = await recordedRun(`${prefix}-${tag}-empty`, async () => undefined);

    expect(row).toMatchObject({ status: 'success', summary: null });
  });
});
