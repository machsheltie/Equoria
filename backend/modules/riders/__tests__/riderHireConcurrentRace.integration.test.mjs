/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * Concurrent hire with funds for one rider (Equoria-kyrqo). Real DB, scoped fixtures.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createRiderPayFixtures, hire, makeWaitingRider, moneyOf } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer } = createRiderPayFixtures('TestFixture-kyrqo-rider');
const hiringCost = 100;

afterAll(() => cleanup.run(), 30000);

describe('POST /api/riders/free-agents/hire — concurrent-race sentinel (Equoria-kyrqo)', () => {
  it('SENTINEL: N parallel hires from same buyer with only ONE hire of money, never goes negative + tx atomic', async () => {
    const buyer = await makePlayer(hiringCost);
    const riders = await Promise.all(Array.from({ length: 4 }, () => makeWaitingRider(cleanup)));
    const results = await Promise.all(riders.map(rider => hire(buyer, rider)));
    const successes = results.filter(res => res.status === 201);
    expect(successes).toHaveLength(1);
    const refusals = results.filter(res => res.status === 400);
    expect(refusals).toHaveLength(3);
    for (const refusal of refusals) {
      expect(refusal.body.code).toBe('insufficientFunds');
    }
    expect(await moneyOf(buyer)).toBe(0);

    // Tx atomic: rider rows == successes (no orphan rider with no debit).
    const riderCount = await prisma.rider.count({ where: { userId: buyer.id } });
    expect(riderCount).toBe(successes.length);
  });
});
