/**
 * Owner time-back, apply and undo, beside a player letting a groom or trainer go
 * (Equoria-n92w8). Letting go takes the staff member and then their assignments, so the
 * time-back takes them in that order too: both finish, whoever is first.
 *
 * The staff member here owes nothing (no unpaid mark) and aged a week inside the window,
 * so the only thing the time-back moves on their own row is that career week.
 *
 * Each overlap is forced, not timed: a second client holds the assignment row, the first
 * side is seen queued on it, the second is seen queued as well (pg_blocking_pids, this
 * file's own sessions only), then the row is let go.
 *
 * The career week is added now, so the window is the minutes around now and the service
 * is called with a clock past its end (its `now` parameter), as in
 * staffTimeBackCareerWeeks. Real routes, the Owner's real fresh codes, real DB.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold, undoTimeBack,
 * setJobHold and applyTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createEntryStaffLeaveFixtures } from '../../../__tests__/helpers/entryStaffLeaveFixtures.mjs';
import { tickOneStaff } from '../../../utils/staffCareerTicks.mjs';
import { setJobHold } from '../services/jobHoldService.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { applyTimeBack, undoTimeBack } from '../services/timeBackService.mjs';
import { createUserFactory, startEmailCapture, stopEmailCapture, uid } from './helpers/staffFixtures.mjs';
import { actionCodesFor, easternWall, restoreHold, snapshotHold, toMinute } from './helpers/timeBackFixtures.mjs';

const minute = 60_000;
const day = 86_400_000;
const careerWeeks = 4;
const { makeUser, createdUserIds } = createUserFactory('sttbassign');
const fixtures = createEntryStaffLeaveFixtures('TestFixture-n92w8t');
const { cleanup, makeCase, send, overlap } = fixtures;
const made = { grooms: [], trainers: [] };
let holdBefore;
let owner;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = { in: createdUserIds };
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const applied = await prisma.timeBack.findMany({ where: { appliedById: scope }, select: { id: true } });
    const ids = { in: applied.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }, 'time-backs');
  // The staff_career_ticks ledger is raw SQL only.
  cleanup.add(
    () => prisma.$executeRaw`
      DELETE FROM "staff_career_ticks"
      WHERE ("staffKind" = 'groom' AND "staffId" = ANY(${made.grooms}::int[]))
        OR ("staffKind" = 'trainer' AND "staffId" = ANY(${made.trainers}::int[]))`,
    'career-week records',
  );
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: made.trainers } } }), 'trainers');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope } }), 'checkin codes');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope } }), 'owners');
}, 60_000);

afterAll(() => cleanup.run(), 120_000);

beforeEach(async () => {
  startEmailCapture();
  // Each case has its own Owner, so none meets another's code limit.
  owner = await makeUser('owner');
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
});

// Safety net: a case that failed never leaves its time-back applied.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  for (const { id } of open) {
    await undo(id);
  }
  stopEmailCapture();
}, 60_000);

async function ownerProof(purpose) {
  await requestFreshCode(owner, purpose);
  return checkFreshCode(owner, purpose, actionCodesFor(owner.email).at(-1));
}

const undo = async timeBackId => undoTimeBack({ actor: owner, timeBackId, proof: await ownerProof('timeBackUndo') });

/** The minutes around now, once the career-week record covers them (staffTimeBackCareerWeeks). */
async function windowAroundNow() {
  const [{ completeSince }] = await prisma.$queryRaw`
    SELECT "completeSince" FROM "staff_career_tick_ledger" WHERE "id" = 1`;
  const covered = Math.ceil(completeSince.getTime() / minute) * minute - Date.now();
  if (covered > 0) {
    await new Promise(resolve => setTimeout(resolve, covered));
  }
  const start = toMinute(Date.now());
  const end = new Date(start.getTime() + 3 * minute);
  return {
    input: { start: easternWall(start), end: easternWall(end) },
    now: new Date(end.getTime() + minute),
  };
}

const row = (table, id) => tx =>
  table === 'groom'
    ? tx.$queryRaw`SELECT "id" FROM "groom_assignments" WHERE "id" = ${id} FOR UPDATE`
    : tx.$queryRaw`SELECT "id" FROM "trainer_assignments" WHERE "id" = ${id} FOR UPDATE`;

const staffKinds = {
  groom: {
    async make(c) {
      made.grooms.push(c.groom.id);
      await prisma.groom.update({ where: { id: c.groom.id }, data: { careerWeeks } });
      const assignment = await prisma.groomAssignment.update({
        where: { id: c.groomAssignment.id },
        data: { startDate: new Date(Date.now() - 5 * day) },
      });
      return { id: c.groom.id, assignment };
    },
    letGo: (c, member) => send(c, 'post', `/api/v1/grooms/${member.id}/release`),
    weeks: async member => (await prisma.groom.findUnique({ where: { id: member.id } })).careerWeeks,
    assignment: member => prisma.groomAssignment.findUnique({ where: { id: member.assignment.id } }),
  },
  trainer: {
    async make(c) {
      const trainer = await prisma.trainer.create({
        data: {
          firstName: 'TestFixture',
          lastName: `n92w8t-${uid()}`,
          personality: 'focused',
          speciality: 'Dressage',
          userId: c.player.id,
          careerWeeks,
        },
      });
      made.trainers.push(trainer.id);
      const assignment = await prisma.trainerAssignment.create({
        data: {
          trainerId: trainer.id,
          horseId: c.horse.id,
          userId: c.player.id,
          isActive: true,
          startDate: new Date(Date.now() - 5 * day),
        },
      });
      return { id: trainer.id, assignment };
    },
    letGo: (c, member) => send(c, 'delete', `/api/v1/trainers/${member.id}/dismiss`),
    weeks: async member => (await prisma.trainer.findUnique({ where: { id: member.id } })).careerWeeks,
    assignment: member => prisma.trainerAssignment.findUnique({ where: { id: member.assignment.id } }),
  },
};

/** A groom or trainer on a horse who has just aged a week, and the window that gives it back. */
async function agedMember(kindName) {
  const kind = staffKinds[kindName];
  const c = await makeCase('ridden');
  const member = await kind.make(c);
  const window = await windowAroundNow();
  expect(await tickOneStaff(prisma, kindName, member.id)).toBe(1);
  return { kind, c, member, window };
}

const startedAt = async (kind, member) => (await kind.assignment(member)).startDate.getTime();
/** A failure (a deadlock included) is an answer to compare, not a crash. */
const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error: error.message }),
  );

describe.each(['groom', 'trainer'])('the Owner’s time-back while a %s is let go', kindName => {
  it.each(['time-back', 'letting go'])(
    'apply, %s first: both finish',
    async first => {
      const { kind, c, member, window } = await agedMember(kindName);
      const proof = await ownerProof('timeBackApply');
      const giveBack = () => outcomeOf(applyTimeBack({ actor: owner, input: window.input, proof }, window.now));
      const letGo = () => outcomeOf(kind.letGo(c, member).then(res => res.status));
      const before = await startedAt(kind, member);

      const timeBackFirst = first === 'time-back';
      const race = await overlap(
        row(kindName, member.assignment.id),
        timeBackFirst ? giveBack : letGo,
        timeBackFirst ? letGo : giveBack,
      );
      const [applied, gone] = timeBackFirst ? [race.first, race.second] : [race.second, race.first];

      expect(applied.error).toBeUndefined();
      expect(gone).toEqual({ value: 200 });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await kind.assignment(member)).toMatchObject({ isActive: false });
      expect(await startedAt(kind, member)).toBe(before + 3 * minute);
      // A trainer let go has retired, and a retired staff member keeps their weeks.
      const keepsWeek = kindName === 'trainer' && !timeBackFirst;
      expect(await kind.weeks(member)).toBe(keepsWeek ? careerWeeks + 1 : careerWeeks);

      // Undo puts back exactly what the record says.
      await undo(applied.value.id);
      expect(await startedAt(kind, member)).toBe(before);
      expect(await kind.weeks(member)).toBe(careerWeeks + 1);
    },
    180_000,
  );

  it('undo first: both finish', async () => {
    const { kind, c, member, window } = await agedMember(kindName);
    const before = await startedAt(kind, member);
    const applied = await applyTimeBack(
      { actor: owner, input: window.input, proof: await ownerProof('timeBackApply') },
      window.now,
    );
    expect(await kind.weeks(member)).toBe(careerWeeks);
    const proof = await ownerProof('timeBackUndo');

    const race = await overlap(
      row(kindName, member.assignment.id),
      () => outcomeOf(undoTimeBack({ actor: owner, timeBackId: applied.id, proof })),
      () => outcomeOf(kind.letGo(c, member).then(res => res.status)),
    );

    expect(race.first.error).toBeUndefined();
    expect(race.second).toEqual({ value: 200 });
    expect(race.secondWhileHeld).toBe('queued');
    expect(await startedAt(kind, member)).toBe(before);
    expect(await kind.weeks(member)).toBe(careerWeeks + 1);
    expect(await kind.assignment(member)).toMatchObject({ isActive: false });
  }, 180_000);
});
