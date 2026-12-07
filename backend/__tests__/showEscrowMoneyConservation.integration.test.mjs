/**
 * Show escrow money-conservation sentinel (Equoria-si69u).
 *
 * The bug si69u fixes: pre-fix, every entry fee was credited directly to
 * Show.createdByUser.money. If the creator GDPR-deleted their account
 * mid-show, createdByUserId was nulled and subsequent entry fees vanished
 * with no counterparty — money silently destroyed from the in-game economy
 * with no audit trail. Winners were still paid the prize, but from "nowhere"
 * (the system implicitly minted at payout time).
 *
 * The fix routes show money through SystemAccount[showEscrow] with per-show
 * `prizeEscrow` + `feeEscrow` accounting columns. At execute time:
 *   - Winner prize comes from escrow (no implicit minting).
 *   - Accumulated fees go to creator if still around; else to
 *     SystemAccount[burn] (explicit destruction with audit trail).
 *
 * THIS SENTINEL asserts the resulting INVARIANT:
 *   total = sum(User.money for all involved users)
 *         + sum(SystemAccount.balance for showEscrow + burn)
 *   remains CONSTANT across the entire lifecycle, including the
 *   creator-deletion path that the bug allowed to leak money.
 *
 * Real DB, no mocks, scoped fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { systemAccountBurn } from '../modules/economy/index.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
// Equoria-576c0 B9: entering needs age 3-20 game years and an eligible rider
// (owner entry rules + C10); horses that enter get a game-age dateOfBirth and a
// rider. Fixture-only; no assertion changed.
import { competitionDateOfBirth, giveEligibleRider } from '../__tests__/helpers/eligibleCompetitor.mjs';
import { createShow } from '../modules/competition/shows/showController.mjs';
import { enterCompetitionShow } from '../modules/competition/controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../modules/competition/index.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';

const fixturePrefix = 'TestFixture-si69u-conserv';
const cleanup = createCleanupTracker();

let creator;
let entrants;
let entrantHorses;
let showId;
const createdUserIds = [];
const createdHorseIds = [];
const createdShowIds = [];
const createdRiderIds = [];

async function snapMoney(userIds) {
  if (userIds.length === 0) {
    return 0;
  }
  const rows = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { money: true },
  });
  return rows.reduce((s, r) => s + Number(r.money), 0);
}

async function snapBurn() {
  const row = await prisma.systemAccount.findUnique({
    where: { name: systemAccountBurn },
    select: { balance: true },
  });
  return row ? Number(row.balance) : 0;
}

function fakeRes() {
  // Minimal Express res shim for direct controller invocation.
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

async function makeUser(money, suffix) {
  const tag = randomBytes(4).toString('hex');
  const pw = await bcrypt.hash('TestPassword123!', 1);
  const u = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${suffix}-${tag}`,
      email: `${fixturePrefix}-${suffix}-${tag}@example.com`,
      password: pw,
      firstName: 'Cons',
      lastName: suffix,
      money,
    },
  });
  createdUserIds.push(u.id);
  return u;
}

async function makeHorse(ownerId) {
  const h = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-horse-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: ownerId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
      speed: 60,
      stamina: 60,
      agility: 60,
      balance: 60,
      precision: 60,
      boldness: 60,
    }),
  });
  createdHorseIds.push(h.id);
  await giveEligibleRider(prisma, { horseId: h.id, userId: ownerId }, createdRiderIds);
  return h;
}

beforeAll(async () => {
  creator = await makeUser(10000, 'creator');
  entrants = await Promise.all([makeUser(500, 'entrant1'), makeUser(500, 'entrant2'), makeUser(500, 'entrant3')]);
  entrantHorses = await Promise.all(entrants.map(e => makeHorse(e.id)));
}, 60000);

// Equoria-bmnch: fail-loud cleanup. Each step used to end in
// `.catch(err => console.warn(...))`, so a delete that failed left fixtures in the
// canonical database while the suite stayed green. The tracker runs every step even
// if an earlier one throws, then fails afterAll with one aggregated error.
// Registration order is the delete order (shows, horses, transactions, riders, users).
cleanup.add(async () => {
  for (const sid of createdShowIds) {
    await prisma.competitionResult.deleteMany({ where: { showId: sid } });
    await prisma.showEntry.deleteMany({ where: { showId: sid } });
    await prisma.show.deleteMany({ where: { id: sid } });
  }
}, 'shows, results and entries');
cleanup.add(async () => {
  if (createdHorseIds.length) {
    await prisma.horse.deleteMany({ where: { id: { in: createdHorseIds } } });
  }
}, 'horses');
cleanup.add(async () => {
  if (createdUserIds.length) {
    await prisma.userTransaction.deleteMany({ where: { userId: { in: createdUserIds } } });
  }
}, 'user transactions');
cleanup.add(async () => {
  if (createdRiderIds.length) {
    await prisma.rider.deleteMany({ where: { id: { in: createdRiderIds } } });
  }
}, 'riders');
cleanup.add(async () => {
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
}, 'users');

afterAll(async () => {
  await cleanup.run();
  // Equoria-3n2g4: do NOT reset the shared SystemAccount[showEscrow]/[burn]
  // rows here. Those rows are SHARED across every money-conservation suite, and
  // sibling suites run concurrently under maxWorkers=50%. Forcing them to 0
  // clobbered a sibling suite's in-flight balance mid-measurement (the exact
  // cross-interference this issue tracks). This suite now asserts SUITE-SCOPED
  // signals only (per-show escrow columns + suite-owned user money deltas), so
  // it neither needs nor is allowed to mutate the shared singletons globally.
}, 30000);

describe('Show escrow money-conservation sentinel (Equoria-si69u)', () => {
  it('SENTINEL: creator stays alive — money conserved + creator gets accumulated fees', async () => {
    const userIds = [creator.id, ...entrants.map(e => e.id)];
    // Equoria-3n2g4: conservation is asserted over SUITE-OWNED user wallets +
    // the per-show escrow columns ONLY — never the shared SystemAccount
    // singletons. Every dollar in this flow originates from and returns to a
    // user this suite owns: creator funds the prize, entrants pay fees, the
    // winning entrant collects the prize, and the (surviving) creator collects
    // the accumulated fees. So the suite-user total is invariant across the
    // lifecycle without reading any shared account a sibling worker can touch.
    const moneyBefore = await snapMoney(userIds);

    // 1. Create show (debits creator's prize → escrow).
    const createReq = {
      user: { id: creator.id },
      body: {
        name: `${fixturePrefix}-show-${randomBytes(4).toString('hex')}`,
        discipline: 'Dressage',
        entryFee: 100, // the prize derives to 1000 (10x, owner ruling 2026-10-23)
        level: 1,
      },
    };
    const createRes = fakeRes();
    await createShow(createReq, createRes);
    expect(createRes.statusCode).toBe(201);
    showId = createRes.body.data.show.id;
    createdShowIds.push(showId);

    // 2. 3 entrants pay fees → escrow (NOT directly to creator).
    for (let i = 0; i < entrants.length; i++) {
      const enterReq = {
        user: { id: entrants[i].id },
        body: { horseId: entrantHorses[i].id, showId },
      };
      const enterRes = fakeRes();
      await enterCompetitionShow(enterReq, enterRes);
      expect(enterRes.statusCode).toBe(201);
    }

    // 3. Force-close + execute the show.
    await prisma.show.update({
      where: { id: showId },
      data: { closeDate: new Date(Date.now() - 60 * 60 * 1000) },
    });
    await executeClosedShows({ body: { showIds: [showId] } }, null);

    // Conservation over suite-owned wallets: the prize and all fees flowed
    // among this suite's users and returned to them in full (winner + creator),
    // so the suite-user total is unchanged.
    const moneyAfter = await snapMoney(userIds);
    expect(moneyAfter).toBe(moneyBefore);

    // Per-show escrow columns are the concurrency-proof drained-to-zero signal:
    // every dollar this show held reached a final owner. (Reading the SHARED
    // SystemAccount balances here would be racy under parallel siblings; the
    // per-show columns are owned exclusively by THIS show row.)
    const showAfter = await prisma.show.findUnique({ where: { id: showId } });
    expect(showAfter.prizeEscrow).toBe(0);
    expect(showAfter.feeEscrow).toBe(0);
  });

  it('SENTINEL: creator deleted mid-show — money STILL conserved + accumulated fees burned with audit', async () => {
    const userIds = [creator.id, ...entrants.map(e => e.id)];
    const FEE = 100;
    const entrantCount = entrants.length;
    const expectedBurnedFees = FEE * entrantCount; // 300
    // Equoria-3n2g4: suite-scoped conservation. With the creator FK nulled at
    // execute time the accumulated fees go to the SHARED burn account (no
    // creator wallet to receive them). We prove conservation via SUITE-OWNED
    // signals: the suite-user wallet total drops by EXACTLY the burned fees
    // (winner reclaims the prize, entrants' fees are the only money that left
    // the suite), and the per-show escrow columns drain to 0. We additionally
    // assert the burn account GAINED at least the fee total (delta lower bound)
    // — a concurrent sibling can only inflate it, so an exact equality on the
    // shared row would be racy.
    const moneyBefore = await snapMoney(userIds);
    const burnBefore = await snapBurn();

    const createReq = {
      user: { id: creator.id },
      body: {
        name: `${fixturePrefix}-show-${randomBytes(4).toString('hex')}`,
        discipline: 'Dressage',
        entryFee: 100, // the prize derives to 1000 (10x, owner ruling 2026-10-23)
        level: 1,
      },
    };
    const createRes = fakeRes();
    await createShow(createReq, createRes);
    expect(createRes.statusCode).toBe(201);
    const sid = createRes.body.data.show.id;
    createdShowIds.push(sid);

    for (let i = 0; i < entrants.length; i++) {
      const enterReq = {
        user: { id: entrants[i].id },
        body: { horseId: entrantHorses[i].id, showId: sid },
      };
      await enterCompetitionShow(enterReq, fakeRes());
    }

    // ATTACKER STEP: null the creator's createdByUserId on the show row
    // (this is what gdprAccountService does for shows hosted/created by
    // the deleting user — the user row itself is deleted by the cascade,
    // but the show row survives with createdByUserId = null).
    await prisma.show.update({
      where: { id: sid },
      data: { createdByUserId: null, closeDate: new Date(Date.now() - 60 * 60 * 1000) },
    });

    await executeClosedShows({ body: { showIds: [sid] } }, null);

    // The creator's user row still exists in our fixture (we only nulled the
    // FK), so we can still snap their money. The suite-user total must drop by
    // exactly the burned fees: the winner reclaimed the prize (net 0 on prize),
    // and the 3 entry fees are the only money that left the suite — routed to
    // the shared burn account because the FK was null at execute time.
    const moneyAfter = await snapMoney(userIds);
    expect(moneyBefore - moneyAfter).toBe(expectedBurnedFees);

    // Per-show escrow columns drained — all prize paid, all fees burned. These
    // columns belong exclusively to THIS show row (concurrency-proof).
    const showAfter = await prisma.show.findUnique({ where: { id: sid } });
    expect(showAfter.prizeEscrow).toBe(0);
    expect(showAfter.feeEscrow).toBe(0);

    // The SHARED burn account GAINED at least the accumulated fees. A
    // concurrent money-conservation sibling can only inflate this delta, so we
    // assert the lower bound rather than an exact equality (Equoria-3n2g4).
    // Pre-si69u this case lost 300 from the economy with no audit row.
    const burnAfter = await snapBurn();
    expect(burnAfter - burnBefore).toBeGreaterThanOrEqual(expectedBurnedFees);
  });
});
