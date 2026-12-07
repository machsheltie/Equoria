/**
 * Equoria-aghl (FR-CN8): Integration test for nightly show execution cron.
 *
 * Sentinel-positive test: seeds a Show with status='open' and closeDate in the
 * past, calls cronJobService.executeOvernightShows(), and asserts the show is
 * marked 'completed' with executedAt populated and a CompetitionResult row
 * created.
 *
 * Without the cron change in this commit, this test would never observe the
 * scoring/prize/completion pipeline executing without a manual HTTP admin call.
 *
 * Real DB. No mocks. Cleanup is scoped by TestFixture- prefix per CLAUDE.md
 * "REAL DB ONLY" rule.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs executeOvernightShows
 * over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import cronJobService from '../services/cronJobs.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud, scoped cleanup. A leaked fixture (NULL-phenotype
// horse, orphaned show/result) trips canonical sentinels; a silent no-op catch
// arm hid that. The tracker runs every scoped delete and fails afterAll loudly.
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createEscrowedShowRow } from '../modules/competition/__tests__/helpers/escrowedShowRow.mjs';
import { releaseShowEscrow } from './helpers/releaseShowEscrow.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';

const fixturePrefix = 'TestFixture-CronOvernightExec';

const cleanup = createCleanupTracker();

let execUser;
let execHorse;
let pastShowId;

beforeAll(async () => {
  const uid = randomBytes(4).toString('hex');

  // Equoria-1ohys: register scoped, FK-ordered, fail-loud cleanup. Order:
  // competitionResult/showEntry (children of show + horse) -> show -> horse
  // (Horse.userId is Restrict, so horse before user) -> user. The defensive
  // username-prefix sweep runs last to reap any row leaked by an interrupted run.
  cleanup.add(
    () => (pastShowId ? prisma.competitionResult.deleteMany({ where: { showId: pastShowId } }) : undefined),
    'competitionResult',
  );
  cleanup.add(
    () => (pastShowId ? prisma.showEntry.deleteMany({ where: { showId: pastShowId } }) : undefined),
    'showEntry',
  );
  // Equoria-law5w: hand back any escrow the show still holds before the raw delete.
  cleanup.add(async () => {
    if (!pastShowId) {
      return;
    }
    await releaseShowEscrow([pastShowId]);
    await prisma.show.delete({ where: { id: pastShowId } });
  }, 'show');
  cleanup.add(() => prisma.horse.delete({ where: { id: execHorse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: execUser.id } }), 'user');
  cleanup.add(
    () => prisma.user.deleteMany({ where: { username: { startsWith: fixturePrefix } } }),
    'defensive-user-sweep',
  );

  execUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${uid}@test.com`,
      username: `${fixturePrefix}-${uid}`,
      password: 'irrelevant-hash',
      firstName: 'Cron',
      lastName: 'OvernightExec',
      money: 10000,
      level: 1,
      xp: 0,
    },
  });

  execHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-Horse-${uid}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: execUser.id,
      healthStatus: 'healthy',
      speed: 60,
      stamina: 60,
      agility: 60,
      balance: 60,
      precision: 60,
      boldness: 60,
    }),
  });

  const pastDate = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago

  // Equoria-law5w (owner ruling q52): a show pays prizes only from escrow, so the
  // fixture escrows its prize the way createShow does (old fixture: unescrowed row).
  const pastShow = await createEscrowedShowRow(prisma, {
    name: `${fixturePrefix}-Show-${uid}`,
    discipline: 'Dressage',
    entryFee: 0,
    levelMin: 1,
    levelMax: 999,
    prize: 1000,
    runDate: pastDate,
    status: 'open',
    openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    closeDate: pastDate,
    createdByUserId: execUser.id,
  });
  pastShowId = pastShow.id;

  await prisma.showEntry.create({
    data: {
      showId: pastShowId,
      horseId: execHorse.id,
      userId: execUser.id,
      feePaid: 0,
    },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('CronJobService.executeOvernightShows() — Equoria-aghl', () => {
  it('marks an open show with past closeDate as completed and creates CompetitionResult rows', async () => {
    // Sanity: precondition holds — show is still 'open'.
    const beforeShow = await prisma.show.findUnique({ where: { id: pastShowId } });
    expect(beforeShow.status).toBe('open');
    expect(beforeShow.executedAt).toBeNull();

    // Action: run the cron handler exactly as the scheduler would.
    await cronJobService.executeOvernightShows();

    // Assert: show is now completed, executedAt populated, results created.
    const afterShow = await prisma.show.findUnique({ where: { id: pastShowId } });
    expect(afterShow.status).toBe('completed');
    // executedAt is a Date from Prisma — check truthiness + parseable timestamp
    // instead of toBeInstanceOf(Date) (cross-realm Date prototype mismatch).
    expect(afterShow.executedAt).toBeTruthy();
    expect(Number.isFinite(new Date(afterShow.executedAt).getTime())).toBe(true);

    const results = await prisma.competitionResult.findMany({
      where: { showId: pastShowId },
    });
    expect(results.length).toBe(1);
    expect(results[0].horseId).toBe(execHorse.id);
    expect(results[0].placement).toBe(1);
    // Prize for 1st place = floor(1000 * 0.5) = 500
    // prizeWon may be Prisma Decimal — coerce via Number() before comparison.
    expect(Number(results[0].prizeWon)).toBe(500);
  }, 30000);
});

describe('CronJobService — Equoria-aghl: cron registration', () => {
  it('registers nightlyShowExecution in the job map when started', () => {
    cronJobService.start();
    const status = cronJobService.getStatus();
    expect(status.serviceRunning).toBe(true);
    expect(status.jobs).toHaveProperty('nightlyShowExecution');
    cronJobService.stop();
  });
});
