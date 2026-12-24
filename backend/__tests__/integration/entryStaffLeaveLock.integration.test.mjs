/**
 * A paid show entry beside its rider, or its Conformation groom, leaving at the same
 * moment (Equoria-n92w8).
 *
 * Whoever is first decides. Gone first: the entry waits, is refused in the usual words
 * and takes no coins. Entered first: the leaving waits, and the entry stands with the
 * rider or groom it had.
 *
 * Each overlap is forced, not timed (entryStaffLeaveFixtures.overlap): a second client
 * holds a row the first side needs near its end, and the other side must be seen queued
 * behind it (pg_blocking_pids, this file's own sessions only) before the row is let go.
 *
 * The groom released, retired and taken off the horse were already in order with a
 * Conformation entry, through the groom's own row: those cases are guards. So is the
 * rider replaced by one who can ride. A rider retired by the weekly job is in
 * entryRiderRetiredLock.integration.test.mjs, which needs the game-wide lock.
 *
 * Real app, real JWT, real CSRF, real routes, real DB.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { cancelShowByOwner } from '../../modules/competition/shows/showCancelService.mjs';
import { processRetirement } from '../../modules/grooms/services/groomRetirementService.mjs';
import { getRiderPayWeekStart } from '../../modules/riders/services/riderPayWeek.mjs';
import { handleUnpaidRiders } from '../../modules/riders/services/riderUnpaidService.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import {
  createEntryStaffLeaveFixtures,
  entered,
  entryFee,
  groomAssignmentRow,
  riderAssignmentRow,
  riderRow,
  showFeeAccount,
  startingMoney,
  untouched,
  wageAccount,
} from '../helpers/entryStaffLeaveFixtures.mjs';

const fixtures = createEntryStaffLeaveFixtures('TestFixture-n92w8');
const { makeCase, makeSpareRider, makeSpareGroom, send, enter, overlap, whileHeld } = fixtures;
const { entryState, activeRiderIds } = fixtures;
afterAll(() => fixtures.cleanup.run(), 60000);

const refusals = {
  riderRequired: {
    success: false,
    code: 'riderRequired',
    message: 'An assigned rider is required to compete',
  },
  riderFeeUnpaid: {
    success: false,
    code: 'riderFeeUnpaid',
    message:
      "This horse's rider has not been paid and cannot ride. Press Pay Rider on the Staff page. The pay week ends Saturday night at midnight (Eastern).",
  },
  groomNotAssigned: {
    success: false,
    code: 'conformationIneligible',
    message: 'Horse does not meet conformation show entry requirements',
    errors: ['Groom must be assigned to this horse before entering conformation shows'],
  },
  groomNotOnStaff: {
    success: false,
    code: 'groomNotOnStaff',
    message: 'Groom not found or not on your staff',
  },
};

const weeksAgo = weeks => startOfGameDayIndex(gameDayIndex(getRiderPayWeekStart(new Date())) - 7 * weeks);

/** The week-end settlement of the ended week for this one rider, as the job runs it. */
async function endUnpaidWeek({ player, rider }) {
  const failures = [];
  const row = await prisma.rider.findUnique({ where: { id: rider.id } });
  const outcome = await handleUnpaidRiders(player.id, [row], weeksAgo(1), {
    onFailure: async (_rider, error) => failures.push(error.message),
  });
  return failures.length === 0 && outcome;
}

const assignRider = (c, rider) =>
  send(c, 'post', '/api/v1/riders/assignments', { riderId: rider.id, horseId: c.horse.id }).then(r => r.status === 201);

/** On the player's staff since long before the week that ended. */
const heldLongAgo = { createdAt: new Date('2026-03-01T12:00:00Z'), hiredAt: new Date('2026-03-01T12:00:00Z') };
/**
 * The ways a horse loses a rider who may ride. `leave` starts it and resolves to true
 * once done; `holdLeaver` is a row it needs after its first locks (the assignment unless
 * given). A rider gone after a SECOND unpaid week was already refused, so is not one.
 */
const riderDoors = [
  {
    door: 'taken off the horse',
    leave: c => send(c, 'delete', `/api/v1/riders/assignments/${c.riderAssignment.id}`).then(r => r.status === 200),
    refusal: refusals.riderRequired,
  },
  {
    door: 'let go',
    leave: c => send(c, 'delete', `/api/v1/riders/${c.rider.id}/dismiss`).then(r => r.status === 200),
    refusal: refusals.riderRequired,
  },
  {
    door: 'unpaid when the week ends',
    rider: heldLongAgo,
    leave: c => endUnpaidWeek(c).then(outcome => outcome.graced === 1),
    holdLeaver: c => riderRow(c.rider.id),
    refusal: refusals.riderFeeUnpaid,
    staysAssigned: true,
  },
  {
    door: 'replaced by a rider waiting for pay',
    replacement: { feeUnpaidSince: new Date() },
    leave: c => assignRider(c, c.replacement),
    refusal: refusals.riderFeeUnpaid,
  },
];

const groomDoors = [
  {
    door: 'replaced by another groom',
    leave: c =>
      send(c, 'post', '/api/v1/groom-assignments', {
        groomId: c.replacement.id,
        horseId: c.horse.id,
        replacePrimary: true,
      }).then(r => r.status === 201),
    refusal: () => refusals.groomNotAssigned,
  },
  {
    door: 'taken off the horse',
    leave: c => send(c, 'delete', `/api/v1/groom-assignments/${c.groomAssignment.id}`).then(r => r.status === 200),
    refusal: () => refusals.groomNotAssigned,
  },
  {
    door: 'released',
    leave: c => send(c, 'post', `/api/v1/grooms/${c.groom.id}/release`).then(r => r.status === 200),
    refusal: () => refusals.groomNotOnStaff,
  },
  {
    door: 'retired',
    leave: c => processRetirement(c.groom.id, 'age', true).then(() => true),
    refusal: ({ groom }) => ({
      success: false,
      code: 'groomCannotWork',
      message: `${groom.name} has retired and can no longer work.`,
    }),
  },
];

const riddenCases = [
  ...riderDoors.map(d => ({ showType: 'ridden', ...d })),
  { showType: 'parade', ...riderDoors[0] },
  { showType: 'parade', ...riderDoors[1] },
];

async function riddenCase({ showType, rider, replacement }) {
  const c = await makeCase(showType, { rider });
  if (replacement) {
    c.replacement = await makeSpareRider(c.player, replacement);
  }
  return c;
}

describe('a ridden entry while its rider is leaving', () => {
  it.each(riddenCases)(
    '$showType, rider $door first: the entry waits, then is refused and nothing is taken',
    async d => {
      const c = await riddenCase(d);
      const race = await overlap(
        d.holdLeaver ? d.holdLeaver(c) : riderAssignmentRow(c.riderAssignment.id),
        () => d.leave(c),
        () => enter(c),
      );

      expect(race.first).toBe(true);
      expect({ status: race.second.status, body: race.second.body }).toEqual({ status: 400, body: d.refusal });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await entryState(c)).toEqual(untouched);
    },
    60000,
  );

  it.each(riddenCases)(
    '$showType, entry first, rider $door: the entry stands and the rider leaves after it',
    async d => {
      const c = await riddenCase(d);
      const race = await overlap(
        showFeeAccount,
        () => enter(c),
        () => d.leave(c),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first.status).toBe(201);
      expect(race.second).toBe(true);
      expect(await entryState(c)).toEqual(entered);
      const assignment = await prisma.riderAssignment.findUnique({ where: { id: c.riderAssignment.id } });
      expect(assignment.isActive).toBe(d.staysAssigned === true);
    },
    60000,
  );

  it('rider replaced first by one who can ride: the entry stands with the new rider', async () => {
    const c = await riddenCase({ showType: 'ridden', replacement: {} });
    const race = await overlap(
      riderAssignmentRow(c.riderAssignment.id),
      () => assignRider(c, c.replacement),
      () => enter(c),
    );

    expect(race.secondWhileHeld).toBe('queued');
    expect(race.first).toBe(true);
    expect(race.second.status).toBe(201);
    expect(await entryState(c)).toEqual(entered);
    expect(await activeRiderIds(c)).toEqual([c.replacement.id]);
  }, 60000);
});

describe('a Conformation entry while its groom is leaving', () => {
  async function conformationCase() {
    const c = await makeCase('conformation');
    c.replacement = await makeSpareGroom(c.player);
    return c;
  }

  it.each(groomDoors)(
    'groom $door first: the entry waits, then is refused and nothing is taken',
    async d => {
      const c = await conformationCase();
      const race = await overlap(
        groomAssignmentRow(c.groomAssignment.id),
        () => d.leave(c),
        () => enter(c),
      );

      expect(race.first).toBe(true);
      expect({ status: race.second.status, body: race.second.body }).toEqual({ status: 400, body: d.refusal(c) });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await entryState(c)).toEqual(untouched);
    },
    60000,
  );

  it.each(groomDoors)(
    'entry first, groom $door: the entry stands with that groom, who leaves after it',
    async d => {
      const c = await conformationCase();
      const race = await overlap(
        showFeeAccount,
        () => enter(c),
        () => d.leave(c),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first.status).toBe(201);
      expect(race.second).toBe(true);
      expect(await entryState(c)).toEqual(entered);
      const entry = await prisma.showEntry.findFirst({ where: { showId: c.show.id, horseId: c.horse.id } });
      expect(entry.groomId).toBe(c.groom.id);
      const assignment = await prisma.groomAssignment.findUnique({ where: { id: c.groomAssignment.id } });
      expect(assignment.isActive).toBe(false);
    },
    60000,
  );
});

describe('an entry beside the other coin and staff actions of the same player', () => {
  const ok = status => r => r.status === status;
  // Equoria-6ylxn.2 (old contract: no amount sent): both presses send the amount their button
  // shows, a Rookie's 100.
  const actions = [
    {
      action: 'Pay Rider',
      run: c => send(c, 'post', `/api/v1/riders/${c.rider.id}/pay`, { price: 100 }).then(ok(200)),
    },
    {
      action: 'Pay Groom',
      run: c => send(c, 'post', `/api/v1/groom-salaries/grooms/${c.groom.id}/pay`, { price: 100 }).then(ok(200)),
    },
    {
      action: 'hiring a rider',
      run: c => send(c, 'post', '/api/v1/riders/free-agents/hire', { riderId: c.poolRider.id }).then(ok(201)),
    },
  ];
  const showTypes = ['ridden', 'parade', 'conformation'];
  const pairs = actions.flatMap(a => showTypes.map(showType => ({ showType, ...a })));

  async function pairCase({ showType }) {
    const c = await makeCase(showType, { rider: heldLongAgo });
    c.poolRider = await makeSpareRider(null);
    return c;
  }

  async function expectBothDone(c, results) {
    expect(results).toEqual([true, true]);
    const state = await entryState(c);
    expect(state).toEqual({ ...entered, money: state.money });
    expect(state.money).toBeLessThan(startingMoney - entryFee);
  }

  it.each(pairs)(
    '$showType, $action first: both finish',
    async d => {
      const c = await pairCase(d);
      const race = await overlap(
        wageAccount,
        () => d.run(c),
        () => enter(c).then(ok(201)),
      );
      expect(race.secondWhileHeld).toBe('queued');
      await expectBothDone(c, [race.first, race.second]);
    },
    60000,
  );

  it.each(pairs)(
    '$showType, entry first, then $action: both finish',
    async d => {
      const c = await pairCase(d);
      const race = await overlap(
        showFeeAccount,
        () => enter(c).then(ok(201)),
        () => d.run(c),
      );
      expect(race.secondWhileHeld).toBe('queued');
      await expectBothDone(c, [race.first, race.second]);
    },
    60000,
  );

  it.each(showTypes)(
    '%s: the show is cancelled first, the entry is refused and nothing is taken',
    async showType => {
      const c = await makeCase(showType);
      const other = await makeCase(showType);
      other.show = c.show;
      expect((await enter(other)).status).toBe(201);
      const race = await overlap(
        showFeeAccount,
        () => cancelShowByOwner(c.show.id),
        () => enter(c),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first).toMatchObject({ refundedEntries: 1, feesRefunded: entryFee });
      expect(race.second.status).toBe(409);
      expect(await entryState(c)).toEqual(untouched);
      expect(await entryState(other)).toMatchObject({ money: startingMoney, feeEscrow: 0 });
    },
    60000,
  );

  it.each(showTypes)(
    '%s: entered first, the cancel waits and leaves the late entry alone',
    async showType => {
      const c = await makeCase(showType);
      const race = await overlap(
        showFeeAccount,
        () => enter(c),
        () => cancelShowByOwner(c.show.id).catch(error => error.code),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first.status).toBe(201);
      expect(race.second).toBe('showFieldChanged');
      expect(await entryState(c)).toEqual(entered);
    },
    60000,
  );
});

describe('what an entry must never wait for', () => {
  // Ridden results hold the show-fee account and then take the rider, so an entry that
  // took the rider before that account could stop both.
  it('a ridden entry does not wait for a rider whose row is held', async () => {
    const c = await makeCase('ridden');
    const { outcome, result } = await whileHeld(riderRow(c.rider.id), () => enter(c));
    expect([outcome, result.status]).toEqual(['finished', 201]);
  }, 60000);

  // Results and the Owner's time-back hold horses this way, and time-back wants the show next.
  it.each(['ridden', 'parade', 'conformation'])(
    '%s: an entry does not wait for a horse being written to',
    async type => {
      const c = await makeCase(type);
      const { outcome, result } = await whileHeld(
        tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${c.horse.id} FOR NO KEY UPDATE`,
        () => enter(c),
      );
      expect([outcome, result.status]).toEqual(['finished', 201]);
    },
    60000,
  );
});
