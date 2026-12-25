/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * recordTransactionTx migration sentinel (Equoria-vp393).
 * Read the ledger after a real hire to prove the post-debit balance and metadata.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { staffLevelFee } from '../../../constants/staffLevels.mjs';

import { createRiderPayFixtures, hire, makeWaitingRider } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer } = createRiderPayFixtures('TestFixture-vp393-rider');
const startingMoney = 10000;
const starLevel = 'intermediate';
const hiringCost = staffLevelFee(starLevel);

afterAll(() => cleanup.run(), 30000);

describe('free agent rider hire recordTransactionTx migration sentinel (Equoria-vp393)', () => {
  it('SENTINEL: ledger row balanceAfter is sourced from inside the tx (post-debit)', async () => {
    const user = await makePlayer(startingMoney);
    const waiting = await makeWaitingRider(cleanup, { starLevel });
    const res = await hire(user, waiting);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const hiredRiderId = res.body.data.rider.id;
    expect(hiredRiderId).toBe(waiting.id);

    // User money was debited correctly
    const afterUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { money: true },
    });
    const expectedMoneyAfter = startingMoney - hiringCost;
    expect(Number(afterUser.money)).toBe(expectedMoneyAfter);

    // Ledger row was created with the correct shape — balanceAfter
    // matches the user's money column AFTER the debit, proving
    // recordTransactionTx read inside the same tx (the migration's
    // structural guarantee).
    const ledgerRow = await prisma.userTransaction.findFirst({
      where: { userId: user.id, category: 'riderHire' },
      orderBy: { createdAt: 'desc' },
    });
    expect(ledgerRow).not.toBeNull();
    expect(ledgerRow.type).toBe('debit');
    expect(Number(ledgerRow.amount)).toBe(hiringCost);
    expect(ledgerRow.category).toBe('riderHire');
    expect(Number(ledgerRow.balanceAfter)).toBe(expectedMoneyAfter);
    expect(ledgerRow.metadata).toMatchObject({
      riderId: hiredRiderId,
      freeAgent: true,
    });
  });
});
