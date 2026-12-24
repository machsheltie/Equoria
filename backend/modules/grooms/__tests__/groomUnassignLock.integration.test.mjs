/**
 * Taking a groom off a horse beside something else that ends the same assignment, and
 * when the groom's row stays busy (Equoria-n92w8).
 *
 * An assignment ends once: whoever comes second is told it is already inactive, and the
 * day it ended is not written again. When the groom's row cannot be had in time, the
 * player is asked to try again and the groom is still on the horse.
 *
 * Each overlap is forced by a real row lock on a second client and seen in the database
 * (entryStaffLeaveFixtures.overlap). Real routes, real JWT, real CSRF, real DB.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  createEntryStaffLeaveFixtures,
  groomAssignmentRow,
  groomRow,
} from '../../../__tests__/helpers/entryStaffLeaveFixtures.mjs';

const fixtures = createEntryStaffLeaveFixtures('TestFixture-n92w8u');
const { makeCase, send, overlap, whileHeld } = fixtures;
afterAll(() => fixtures.cleanup.run(), 60000);

// Prisma's own limit for a transaction that sets none.
const transactionLimitMs = 5000;

const unassign = c => send(c, 'delete', `/api/v1/groom-assignments/${c.groomAssignment.id}`);
const release = c => send(c, 'post', `/api/v1/grooms/${c.groom.id}/release`);
const assignmentOf = c => prisma.groomAssignment.findUnique({ where: { id: c.groomAssignment.id } });

describe('taking a groom off a horse', () => {
  it('answers with the assignment as it is now', async () => {
    const c = await makeCase('ridden');
    const res = await unassign(c);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(`${c.groom.name} has been unassigned from ${c.horse.name}`);
    expect(res.body.data.assignment).toMatchObject({
      id: c.groomAssignment.id,
      isActive: false,
      groom: { id: c.groom.id, name: c.groom.name },
      foal: { id: c.horse.id, name: c.horse.name },
    });
    expect(res.body.data.assignment.endDate).toBe((await assignmentOf(c)).endDate.toISOString());
  }, 60000);

  it.each([
    ['taken off', unassign],
    ['released', release],
  ])(
    'groom %s at the same moment: the second is told it is already inactive',
    async (_name, first) => {
      const c = await makeCase('ridden');
      const race = await overlap(
        groomAssignmentRow(c.groomAssignment.id),
        () => first(c).then(async res => ({ status: res.status, endDate: (await assignmentOf(c)).endDate })),
        () => unassign(c),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first.status).toBe(200);
      expect([race.second.status, race.second.body.message]).toEqual([400, 'Assignment is already inactive']);
      const ended = await assignmentOf(c);
      expect([ended.isActive, ended.endDate]).toEqual([false, race.first.endDate]);
    },
    60000,
  );

  it('the groom stays busy too long: the player is asked to try again, and the groom stays', async () => {
    const c = await makeCase('ridden');
    const { outcome, result } = await whileHeld(groomRow(c.groom.id), () => unassign(c), {
      forMs: transactionLimitMs + 1000,
    });

    expect(outcome).toBe('queued');
    expect([result.status, result.body.message]).toEqual([
      503,
      'Could not unassign the groom just now. Please try again.',
    ]);
    expect(await assignmentOf(c)).toMatchObject({ isActive: true, endDate: null });
    expect((await unassign(c)).status).toBe(200);
  }, 60000);
});
