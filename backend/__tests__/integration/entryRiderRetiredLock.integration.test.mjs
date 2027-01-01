/**
 * A paid ridden entry beside its rider retiring in the weekly pass (Equoria-n92w8).
 * Retired first: the entry waits, is refused in the usual words and takes no coins.
 * Entered first: the pass waits, and the entry stands. The other ways a rider leaves,
 * and how the overlap is forced: entryStaffLeaveLock.integration.test.mjs.
 *
 * The retirement pass acts on every player's riders, so the file takes the game-wide
 * suite lock.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { processRiderRetirement } from '../../modules/riders/index.mjs';
import {
  createEntryStaffLeaveFixtures,
  entered,
  riderAssignmentRow,
  showFeeAccount,
  untouched,
} from '../helpers/entryStaffLeaveFixtures.mjs';
import { sameGameClockDaysLater } from '../../utils/gameTime.mjs';

const fixtures = createEntryStaffLeaveFixtures('TestFixture-n92w8r');
const { makeCase, enter, overlap, entryState } = fixtures;
afterAll(() => fixtures.cleanup.run(), 60000);

/** A rider at the retirement age, with the notice sent a week ago. */
async function retiringCase(showType) {
  const c = await makeCase(showType, { rider: { startAge: 20, careerWeeks: 30 } });
  await prisma.riderRetirementSchedule.create({
    data: {
      riderId: c.rider.id,
      retirementAge: 50,
      noticeSentAt: sameGameClockDaysLater(new Date(), -7),
    },
  });
  return c;
}

describe.each(['ridden', 'parade'])('a %s entry while its rider retires', showType => {
  it('retired first: the entry waits, then is refused and nothing is taken', async () => {
    const c = await retiringCase(showType);
    const race = await overlap(
      riderAssignmentRow(c.riderAssignment.id),
      () => processRiderRetirement(),
      () => enter(c),
    );

    expect(race.first.retiredIds).toContain(c.rider.id);
    expect({ status: race.second.status, body: race.second.body }).toEqual({
      status: 400,
      body: { success: false, code: 'riderRequired', message: 'An assigned rider is required to compete' },
    });
    expect(race.secondWhileHeld).toBe('queued');
    expect(await entryState(c)).toEqual(untouched);
  }, 60000);

  it('entry first: the pass waits, and the entry stands', async () => {
    const c = await retiringCase(showType);
    const race = await overlap(
      showFeeAccount,
      () => enter(c),
      () => processRiderRetirement(),
    );

    expect(race.secondWhileHeld).toBe('queued');
    expect(race.first.status).toBe(201);
    expect(race.second.retiredIds).toContain(c.rider.id);
    expect(await entryState(c)).toEqual(entered);
    const assignment = await prisma.riderAssignment.findUnique({ where: { id: c.riderAssignment.id } });
    expect(assignment.isActive).toBe(false);
  }, 60000);
});
