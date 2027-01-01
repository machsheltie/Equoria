/**
 * The owner's quarantine tools when a placed horse is deleted (Equoria-3syej).
 *
 * - A test run saves a ranking (or finds one), then waits for the nightly-job barrier before it
 *   reads the show again. A horse deleted in that wait means the show changed, not that its
 *   placements cannot be read: the answer is the 409 "Test run it again".
 * - Diagnose leaves out a gone horse's place that has nothing left to give, as Test run and Run
 *   Show do.
 *
 * Real DB, the real executor and quarantine tools; suite-owned rows, every run named by show id.
 * The wait is made with the real barrier lock, held by a second client; no mocks and no sleeps.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  cleanUpShows,
  buildRegularShow,
  buildShowRow,
  poisonXp,
  stageFailedRun,
  payOnlyTheWinner,
  ownerXp,
  once,
  readShow,
} from './helpers/vanishedShareFixtures.mjs';

const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanUpShows();
}, 60000);

const deleteHorse = entrant => prisma.horse.delete({ where: { id: entrant.horse.id } });

const quarantine = showId =>
  prisma.show.update({
    where: { id: showId },
    data: { status: 'quarantined', executionAttempts: 3 },
  });

/** Start a test run, delete `entrant`'s horse while it waits for the job barrier, let it go on. */
async function testRunWhileHorseIsDeleted(showId, actor, entrant) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(
    barrierClient,
    tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${jobNameToLockKey('nightlyJobBarrier')}::bigint)`,
  );
  let running;
  try {
    running = testRunQuarantinedShow(showId, { actor }).then(
      result => ({ result }),
      error => ({ error }),
    );
    await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among });
    await deleteHorse(entrant);
  } finally {
    await barrier.release();
  }
  return running;
}

describe('a horse deleted while a test run waits (Equoria-3syej)', () => {
  it.each([
    ['the ranking the test run has just saved', false],
    ['a ranking saved before the test run', true],
  ])(
    'with %s: the answer is "Test run it again", and the next test run passes',
    async (_case, savedBefore) => {
      const show = await buildRegularShow();
      if (savedBefore) {
        await stageFailedRun(show, poisonXp);
        for (const entrant of show.entrants) {
          await poisonXp(entrant.horse.id, 0);
        }
        // Nobody was paid: a show that stopped before its first payment has no executedAt.
        await prisma.show.update({ where: { id: show.showId }, data: { executedAt: null } });
      }
      await quarantine(show.showId);
      const actor = { id: show.others[0].id, role: 'owner' };

      const { result, error } = await testRunWhileHorseIsDeleted(show.showId, actor, show.entrants[1]);

      expect(result).toBeUndefined();
      expect(error).toMatchObject({
        statusCode: 409,
        code: 'testRunStale',
        message: 'The show changed since its test run. Test run it again.',
      });
      expect((await readShow(show.showId)).status).toBe('quarantined');
      expect(await testRunQuarantinedShow(show.showId, { actor })).toMatchObject({ passed: true });
    },
    180_000,
  );
});

const goneLine = (placement, entrant) =>
  `- Placement ${placement}: horse ${entrant.horse.id} (gone), owner account ${entrant.owner.id}, prize 0`;

describe.each([
  ['free player-hosted show', () => buildRegularShow(3, null, 0)],
  ['free Parade', () => buildShowRow({ entrantCount: 3, showType: 'parade' })],
])('%s: Diagnose and a gone horse with nothing left to win (Equoria-3syej)', (_name, build) => {
  it('does not list a settled winner whose horse was deleted later', async () => {
    const show = await build();
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    expect(await ownerXp(first.owner.id)).toEqual(once(20));
    await deleteHorse(first);
    await poisonXp(second.horse.id, 0);
    await poisonXp(third.horse.id, 0);
    await quarantine(show.showId);

    const { report } = await diagnoseQuarantinedShow(show.showId);

    expect(report).not.toContain(goneLine(1, first));
    expect(report).toContain(`- Placement 2: horse ${second.horse.id}, owner account`);
    expect(report).toContain(`- Placement 3: horse ${third.horse.id}, owner account`);
  }, 180_000);
});

describe('Diagnose still lists a gone winner whose unpaid share is not yet returned', () => {
  it('names the place, though its own share rounds down to no coin', async () => {
    const show = await buildShowRow({ entrantCount: 1, prize: 1 });
    const [winner] = await stageFailedRun(show, poisonXp);
    await deleteHorse(winner);
    await quarantine(show.showId);

    const { report } = await diagnoseQuarantinedShow(show.showId);

    expect(report).toContain(goneLine(1, winner));
  }, 180_000);
});
