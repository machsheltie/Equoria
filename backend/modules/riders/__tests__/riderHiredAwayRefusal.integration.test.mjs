/**
 * Hiring a rider who is no longer waiting: which plain answer the player gets
 * (Equoria-cs5sh.7, owner ruling Q-DESK-873).
 *
 * A player's list is often some seconds old. When another stable has just hired the rider the
 * answer is 409, which the page words "Another stable hired that rider a moment ago." Every
 * other case keeps the answer of a rider who does not exist (404), and a hire never says who
 * has the rider or anything about retirement.
 *
 * Real DB, real hire route.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createRiderPayFixtures, hire, moneyOf } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderHiredAway');
afterAll(() => cleanup.run(), 30000);

const takenAnswer = {
  success: false,
  message: 'That rider was hired by someone else a moment ago.',
  data: null,
};
const unknownRider = { id: 2147483000 };
const minutesAgo = minutes => new Date(Date.now() - minutes * 60 * 1000);

describe('hiring a rider another stable has just hired (Equoria-cs5sh.7)', () => {
  it('the slower player, seconds later, is told another stable hired them, and pays nothing', async () => {
    const [first, second] = [await makePlayer(), await makePlayer()];
    const rider = await makeRider();
    expect((await hire(first, rider)).status).toBe(201);

    const late = await hire(second, rider);

    expect(late.status).toBe(409);
    expect(late.body).toEqual(takenAnswer);
    expect(await moneyOf(second)).toBe(1000);
  }, 60000);

  it('answers the same whether or not that rider has retired since', async () => {
    const [holder, player] = [await makePlayer(), await makePlayer()];
    const working = await makeRider(holder, { hiredAt: minutesAgo(1) });
    const retired = await makeRider(holder, { hiredAt: minutesAgo(1), retired: true });

    const answers = [await hire(player, working), await hire(player, retired)];

    expect(answers.map(res => [res.status, res.body])).toEqual([
      [409, takenAnswer],
      [409, takenAnswer],
    ]);
  }, 60000);

  it("says it only when true: not for the player's own rider, nor one hired long ago or gone unhired", async () => {
    const [holder, player] = [await makePlayer(), await makePlayer()];
    const own = await makeRider(player, { hiredAt: minutesAgo(1) });
    const hiredLongAgo = await makeRider(holder, { hiredAt: minutesAgo(60) });
    const given = await makeRider();
    await prisma.riderRetirementSchedule.create({
      data: { riderId: given.id, retirementAge: 50, noticeSentAt: new Date() },
    });

    const unknown = await hire(player, unknownRider);
    expect(unknown.status).toBe(404);
    for (const rider of [own, hiredLongAgo, given]) {
      const res = await hire(player, rider);
      expect([res.status, res.body]).toEqual([404, unknown.body]);
    }
  }, 60000);
});
