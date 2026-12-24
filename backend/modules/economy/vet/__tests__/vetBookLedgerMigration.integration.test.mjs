/**
 * POST /api/vet/book-appointment — recordTransactionTx migration sentinel
 * (Equoria-2hfss).
 *
 * Per Equoria-pqp69 migration plan: the vet booking path was migrated from
 * the legacy `recordTransaction(opts, tx)` signature to
 * `recordTransactionTx(tx, opts)`. The structural guarantee of the new
 * signature is that `balanceAfter` is read inside the same tx by the
 * service — the caller no longer supplies it.
 *
 * This sentinel proves the migration is wired correctly by:
 *
 *   1. Booking a real vet service via the controller (no HTTP — same
 *      pattern as vetBookConcurrentRace, dodges the pre-existing CSRF
 *      flake Equoria-pyz4z).
 *   2. Reading back the most recent `userTransaction` row for this user.
 *   3. Asserting `balanceAfter` on the ledger row equals the user's
 *      money column AFTER the debit (i.e. starting money minus service
 *      cost).
 *
 * If the migration had left the legacy call site in place, this test
 * would still pass (the legacy form also supplied a correct
 * balanceAfter) — but the migration is *structurally* what makes that
 * guarantee independent of caller hygiene. The real failure mode being
 * defended against is a future regression where a caller starts passing
 * a stale `balanceAfter` (computed before the debit landed) — the new
 * signature makes that impossible by construction.
 *
 * Sentinel-positive coverage: we also assert the ledger row has the
 * correct category, amount, type, and metadata.horseId so a refactor
 * that drops one of those fields fails loudly.
 *
 * Real DB, no mocks, scoped fixtures (TestFixture-2hfss prefix).
 *
 * Equoria-6ylxn.1 (old contract: no price was sent and today's fee was charged): a booking
 * now carries `price`, the fee its button shows. Only the requests changed.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { bookVetAppointment, healthCheckFee, vetServices } from '../controllers/vetController.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const fixturePrefix = 'TestFixture-2hfss-vet';
const startingMoney = 10000;

let user;
let horse;
const createdUserIds = [];
const createdHorseIds = [];

function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(c) {
      res.statusCode = c;
      return res;
    },
    json(b) {
      res.body = b;
      return res;
    },
  };
  return res;
}

beforeAll(async () => {
  const tag = randomBytes(4).toString('hex');
  const pw = await bcrypt.hash('TestPassword123!', 1);

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${tag}`,
      email: `${fixturePrefix}-${tag}@example.com`,
      password: pw,
      firstName: 'Vet',
      lastName: 'Migration',
      money: startingMoney,
    },
  });
  createdUserIds.push(user.id);

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-horse-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 6,
      userId: user.id,
      healthStatus: 'Good',
      // Owner ruling 2026-10-26 (Equoria-7dmzp): a horse vetted within the last week is
      // refused a second health check, so this fixture was last vetted long ago.
      lastVettedDate: new Date('2024-01-01'),
    }),
  });
  createdHorseIds.push(horse.id);
}, 60000);

afterAll(async () => {
  if (createdUserIds.length) {
    await prisma.userTransaction
      .deleteMany({ where: { userId: { in: createdUserIds } } })
      .catch(err => console.warn(`[cleanup] ${err.message}`));
  }
  if (createdHorseIds.length) {
    await prisma.horse
      .deleteMany({ where: { id: { in: createdHorseIds } } })
      .catch(err => console.warn(`[cleanup] ${err.message}`));
  }
  if (createdUserIds.length) {
    await prisma.user
      .deleteMany({ where: { id: { in: createdUserIds } } })
      .catch(err => console.warn(`[cleanup] ${err.message}`));
  }
}, 30000);

describe('vet bookVetAppointment recordTransactionTx migration sentinel (Equoria-2hfss)', () => {
  it('SENTINEL: ledger row balanceAfter is sourced from inside the tx (post-debit)', async () => {
    // Owner ruling 2026-10-27 (old contract: flat 100): the fixture horse was last
    // vetted in 2024, so its vet health is Bad and the check costs 400.
    const service = { ...vetServices[0], cost: healthCheckFee('Bad') };
    const req = {
      user: { id: user.id },
      body: { horseId: horse.id, serviceId: service.id, price: service.cost },
    };
    const res = fakeRes();
    await bookVetAppointment(req, res);

    // Booking succeeded
    expect(res.statusCode).toBe(200);
    expect(res.body?.success).toBe(true);

    // User money was debited correctly
    const afterUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { money: true },
    });
    const expectedMoneyAfter = startingMoney - service.cost;
    expect(Number(afterUser.money)).toBe(expectedMoneyAfter);

    // Ledger row was created with the correct shape — and balanceAfter
    // matches the user's money column AFTER the debit, proving
    // recordTransactionTx read inside the same tx (the migration's
    // structural guarantee).
    const ledgerRow = await prisma.userTransaction.findFirst({
      where: { userId: user.id, category: 'vetService' },
      orderBy: { createdAt: 'desc' },
    });
    expect(ledgerRow).not.toBeNull();
    expect(ledgerRow.type).toBe('debit');
    expect(Number(ledgerRow.amount)).toBe(service.cost);
    expect(ledgerRow.category).toBe('vetService');
    expect(Number(ledgerRow.balanceAfter)).toBe(expectedMoneyAfter);
    expect(ledgerRow.metadata).toMatchObject({
      horseId: horse.id,
      serviceId: service.id,
    });
  });
});
