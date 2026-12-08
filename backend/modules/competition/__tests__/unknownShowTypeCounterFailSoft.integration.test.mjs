/**
 * A failed-try counter write cannot stop the nightly batch (Equoria-72jy8, review 1 finding 1).
 *
 * When a due show fails before its claim, the batch loop's catch records the
 * failure and counts one failed try (recordFailedSettlementAttempt). That count
 * is a database write and can fail too, on the same pool timeout or dropped
 * connection that failed the show. Equoria-wmwbr: one show's failure never holds
 * back the rest of the batch, so the counter must be fail-soft like
 * recordShowFailure: logged, the loop goes on, and the run still rethrows the
 * show's own error for the cron log.
 *
 * The counter write is made to fail for real: a temporary Postgres trigger
 * rejects any change to executionAttempts on the one stuck show, and is dropped
 * in `finally`. Real controllers fund and enter both shows; the real executor runs.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file creates and drops a
 * trigger on shows. A table-level lock beside another file queues behind that
 * file's held row lock and holds up its next write to the table, which that
 * file's row-lock barrier would count as queued.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../index.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';

const fixtures = createFundedShowFixtures('TestFixture-72jy8c');
const prize = 500;
const entryFee = 50;
let stuck;
let due;
let stuckMoney;
let triggerNames;

const showIds = () => [stuck.showId, due.showId];
const run = () => executeClosedShows({ body: { showIds: showIds() } }, undefined);

/** Every change to the stuck show's executionAttempts fails inside Postgres. Returns the remover. */
async function failCounterWritesFor(showId) {
  const fn = `failcounter72jy8fn${Number(showId)}`;
  const trg = `failcounter72jy8trg${Number(showId)}`;
  triggerNames = { fn, trg };
  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION ${fn}() RETURNS trigger AS $$
    BEGIN
      IF OLD.id = ${Number(showId)} AND NEW."executionAttempts" IS DISTINCT FROM OLD."executionAttempts" THEN
        RAISE EXCEPTION 'injected counter write failure (Equoria-72jy8)';
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe(`CREATE TRIGGER ${trg} BEFORE UPDATE ON shows FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
  return dropCounterTrigger;
}

async function dropCounterTrigger() {
  if (!triggerNames) {
    return;
  }
  await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerNames.trg} ON shows`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${triggerNames.fn}()`);
  triggerNames = undefined;
}

const showState = showId =>
  prisma.show.findUnique({
    where: { id: showId },
    select: {
      status: true,
      executionAttempts: true,
      prizeEscrow: true,
      feeEscrow: true,
      _count: { select: { competitionResults: true } },
    },
  });

beforeAll(async () => {
  stuck = await fixtures.buildClosedShow({ prize, entryFee, entrantCount: 1 });
  due = await fixtures.buildClosedShow({ prize, entryFee, entrantCount: 1 });
  // A hand SQL edit the scorer refuses, so the stuck show fails before its claim.
  await prisma.show.update({ where: { id: stuck.showId }, data: { showType: 'exhibition' } });
  // Written last, so the healthy show is read after the stuck one: the order in
  // which a counter failure escaping the catch would leave it unsettled.
  await fixtures.close(due.showId);
  stuckMoney = await fixtures.heldMoney(stuck);
}, 60_000);

afterAll(async () => {
  const tracker = createCleanupTracker();
  tracker.add(() => dropCounterTrigger(), 'counter trigger');
  tracker.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: {
          jobName: 'showFailure',
          OR: showIds().map(id => ({ summary: { path: ['showId'], equals: id } })),
        },
      }),
    'show failure rows',
  );
  tracker.add(() => releaseShowEscrow(showIds()), 'show escrow');
  tracker.add(() => fixtures.cleanup(), 'funded show fixtures');
  await tracker.run();
}, 60_000);

describe('Equoria-72jy8 — a failed-try counter write is fail-soft in the nightly batch', () => {
  it("the other due show still settles and the run reports the stuck show's own error", async () => {
    const removeTrigger = await failCounterWritesFor(stuck.showId);
    let runError;
    try {
      await run();
    } catch (error) {
      runError = error;
    } finally {
      await removeTrigger();
    }

    // The cron records the show's original failure, not the counter's.
    expect(runError?.message).toMatch(/Unknown showType: "exhibition"/);

    // The healthy show in the same batch settled.
    expect(await showState(due.showId)).toEqual({
      status: 'completed',
      executionAttempts: 0,
      prizeEscrow: 0,
      feeEscrow: 0,
      _count: { competitionResults: 1 },
    });

    // The stuck show: its try could not be counted, nothing moved, still open.
    expect(await showState(stuck.showId)).toEqual({
      status: 'open',
      executionAttempts: 0,
      prizeEscrow: prize,
      feeEscrow: entryFee,
      _count: { competitionResults: 0 },
    });
    expect(await fixtures.heldMoney(stuck)).toBe(stuckMoney);

    // Diagnose still has the stuck show's failure.
    const failures = await prisma.cronRunLog.findMany({
      where: { jobName: 'showFailure', summary: { path: ['showId'], equals: stuck.showId } },
    });
    expect(failures).toHaveLength(1);
    expect(failures[0].errorMessage).toMatch(/Unknown showType: "exhibition"/);
  }, 90_000);

  it('once the counter can write again, the next failed run counts its try as usual', async () => {
    await expect(run()).rejects.toThrow(/Unknown showType/);
    expect(await showState(stuck.showId)).toMatchObject({ status: 'open', executionAttempts: 1 });
  }, 90_000);
});
