/**
 * 7-Day Deferred-Window Competition Show Model (Equoria-nx8t1).
 *
 * Verifies the user-decided spec (2026-05-18) rule-by-rule against the REAL
 * test database — no mocks, real controllers, real Prisma:
 *
 *  R1. Player creates a show choosing discipline + level.
 *  R2. Show auto-runs exactly 7 days after createdAt (cron picks up
 *      createdAt+7d <= now AND status=open).
 *  R3. Unlimited entries during the window (no entry cap).
 *  R4. Entry fee set by creator at creation; the prize is derived (R6).
 *  R5. Prize charged to creator at creation; 400 if insufficient funds.
 *  R6. prize is exactly 10 * entryFee, derived by the server (owner ruling
 *      2026-10-23, Equoria-v0ys3). Before that ruling the host chose any prize
 *      >= 10 * entryFee and a smaller one was a 400. Now a client-sent prize is
 *      ignored; the stored, debited and returned prize is always 10 * entryFee.
 *  R7. Entry fees credited to the creator as each horse is entered.
 *  R8. At day 7 execution: score all entrants, distribute prize, mark
 *      completed; idempotent re-run does NOT double-pay.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createEscrowedShowRow } from './helpers/escrowedShowRow.mjs';
// Equoria-576c0 B9: entering needs age 3-20 game years and an eligible rider
// (owner entry rules + C10); horses that enter get a game-age dateOfBirth and a
// rider. Fixture-only; no assertion changed.
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';

let creator;
let creatorToken;
let entrant;
let entrantToken;
let entrantHorse;
const showIds = [];
let entrantHorseId;
let creatorHorseId;
const riderIds = [];
const cleanup = createCleanupTracker();

const uid = () => `${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`;

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-1ohys). showIds is populated by the
  // tests, so the closures read it at run() time (afterAll). FK order: per-show
  // results + entries -> show; then per-horse results -> horse -> user
  // (Horse.userId is onDelete:Restrict, so the owned horses are deleted before
  // their owners). A cleanup failure now fails the suite instead of being
  // swallowed.
  cleanup.add(async () => {
    // Equoria-r3mv2: hand back the escrow these shows still hold before the raw deletes.
    await releaseShowEscrow(showIds);
    for (const id of showIds) {
      await prisma.competitionResult.deleteMany({ where: { showId: id } });
      await prisma.showEntry.deleteMany({ where: { showId: id } });
      await prisma.show.delete({ where: { id } });
    }
  }, 'shows');
  cleanup.add(async () => {
    if (entrantHorseId) {
      await prisma.competitionResult.deleteMany({ where: { horseId: entrantHorseId } });
      await prisma.horse.delete({ where: { id: entrantHorseId } });
    }
  }, 'entrantHorse');
  cleanup.add(async () => {
    if (creatorHorseId) {
      await prisma.competitionResult.deleteMany({ where: { horseId: creatorHorseId } });
      await prisma.horse.delete({ where: { id: creatorHorseId } });
    }
  }, 'creatorHorse');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => (entrant ? prisma.user.delete({ where: { id: entrant.id } }) : undefined), 'entrant');
  cleanup.add(() => (creator ? prisma.user.delete({ where: { id: creator.id } }) : undefined), 'creator');

  creator = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `nx8-creator-${uid()}@test.com`,
      username: `nx8c${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Show',
      lastName: 'Creator',
      money: 100000,
    },
  });
  creatorToken = generateTestToken({ id: creator.id, email: creator.email, role: 'user' });

  entrant = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `nx8-entrant-${uid()}@test.com`,
      username: `nx8e${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Show',
      lastName: 'Entrant',
      money: 100000,
    },
  });
  entrantToken = generateTestToken({ id: entrant.id, email: entrant.email, role: 'user' });

  entrantHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-nx8-EntrantHorse-${Date.now()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: entrant.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
    }),
  });
  entrantHorseId = entrantHorse.id;
  await giveEligibleRider(prisma, { horseId: entrantHorse.id, userId: entrant.id }, riderIds);

  const creatorHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-nx8-CreatorHorse-${Date.now()}`,
      sex: 'Stallion',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: creator.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
    }),
  });
  creatorHorseId = creatorHorse.id;
  await giveEligibleRider(prisma, { horseId: creatorHorse.id, userId: creator.id }, riderIds);
}, 30000);

afterAll(() => cleanup.run(), 30000);

async function createShowReq(body, token = creatorToken) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/shows/create')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

describe('R1+R4: player creates show with discipline, level, entryFee', () => {
  it('creates a show storing the chosen level, the creator-set entryFee and the derived prize', async () => {
    const res = await createShowReq({
      name: `TestFixture-nx8-R1-${Date.now()}`,
      discipline: 'Dressage',
      level: 5,
      entryFee: 10,
    });
    expect(res.status).toBe(201);
    const { show } = res.body.data;
    showIds.push(show.id);
    expect(show.discipline).toBe('Dressage');
    expect(show.entryFee).toBe(10);
    expect(show.prize).toBe(100);
    // level chosen by creator must be persisted (levelMin/levelMax bracket it)
    expect(show.levelMin).toBeLessThanOrEqual(5);
    expect(show.levelMax).toBeGreaterThanOrEqual(5);
  });
});

describe('R2: executesAt = createdAt + 7 days', () => {
  it('sets closeDate exactly 7 days after createdAt', async () => {
    const res = await createShowReq({
      name: `TestFixture-nx8-R2-${Date.now()}`,
      discipline: 'Reining',
      level: 3,
      entryFee: 0,
      prize: 0,
    });
    expect(res.status).toBe(201);
    const { show } = res.body.data;
    showIds.push(show.id);
    // closeDate (== executesAt) must be exactly openDate + 7 days, and
    // openDate is stamped at creation (≈ createdAt). Re-read from the DB so
    // we assert against the persisted createdAt, not just the response.
    const persisted = await prisma.show.findUnique({
      where: { id: show.id },
      select: { createdAt: true, openDate: true, closeDate: true },
    });
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    const open = new Date(persisted.openDate).getTime();
    const close = new Date(persisted.closeDate).getTime();
    const created = new Date(persisted.createdAt).getTime();
    expect(close - open).toBe(sevenDays);
    // openDate is set within a few seconds of the DB-stamped createdAt
    expect(Math.abs(open - created)).toBeLessThan(5000);
    // therefore closeDate ≈ createdAt + 7d
    expect(Math.abs(close - (created + sevenDays))).toBeLessThan(5000);
  });
});

describe('R6: prize is exactly 10 * entryFee (derived, never host-chosen)', () => {
  it('derives prize = 10 * entryFee when the client sends no prize', async () => {
    const res = await createShowReq({
      name: `TestFixture-nx8-R6ok-${Date.now()}`,
      discipline: 'Roping',
      level: 1,
      entryFee: 50,
    });
    expect(res.status).toBe(201);
    showIds.push(res.body.data.show.id);
    expect(res.body.data.show.prize).toBe(500);
    const persisted = await prisma.show.findUnique({
      where: { id: res.body.data.show.id },
      select: { prize: true, prizeEscrow: true },
    });
    expect(persisted).toEqual({ prize: 500, prizeEscrow: 500 });
  });

  it('ignores a client-sent prize: a larger or smaller one is neither stored nor debited', async () => {
    for (const sentPrize of [400, 9000]) {
      const before = await prisma.user.findUnique({
        where: { id: creator.id },
        select: { money: true },
      });
      const res = await createShowReq({
        name: `TestFixture-nx8-R6ignore${sentPrize}-${Date.now()}`,
        discipline: 'Cutting',
        level: 2,
        entryFee: 50,
        prize: sentPrize,
      });
      expect(res.status).toBe(201);
      showIds.push(res.body.data.show.id);
      expect(res.body.data.show.prize).toBe(500);
      const after = await prisma.user.findUnique({
        where: { id: creator.id },
        select: { money: true },
      });
      expect(after.money).toBe(before.money - 500);
    }
  });

  it('a free show (entryFee 0) has a prize of 0 whatever the client sends', async () => {
    const res = await createShowReq({
      name: `TestFixture-nx8-R6free-${Date.now()}`,
      discipline: 'Cutting',
      level: 1,
      entryFee: 0,
      prize: 1000,
    });
    expect(res.status).toBe(201);
    showIds.push(res.body.data.show.id);
    expect(res.body.data.show.prize).toBe(0);
  });
});

describe('R5: prize charged to creator at creation; insufficient funds rejected', () => {
  it('debits the full prize from the creator at creation', async () => {
    const before = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });
    const res = await createShowReq({
      name: `TestFixture-nx8-R5-${Date.now()}`,
      discipline: 'Hunter',
      level: 4,
      entryFee: 30,
    });
    expect(res.status).toBe(201);
    showIds.push(res.body.data.show.id);
    const after = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });
    expect(after.money).toBe(before.money - 300);
  });

  it('rejects creation with 400 when creator cannot afford the prize', async () => {
    const poor = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `nx8-poor-${uid()}@test.com`,
        username: `nx8p${uid()}`,
        password: 'irrelevant-hash',
        firstName: 'Poor',
        lastName: 'Creator',
        money: 100,
      },
    });
    const poorToken = generateTestToken({ id: poor.id, email: poor.email, role: 'user' });
    const res = await createShowReq(
      {
        name: `TestFixture-nx8-R5poor-${Date.now()}`,
        discipline: 'Eventing',
        level: 1,
        entryFee: 50, // prize derives to 500; the creator holds 100
      },
      poorToken,
    );
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/insufficient funds/i);
    const stillPoor = await prisma.user.findUnique({
      where: { id: poor.id },
      select: { money: true },
    });
    expect(stillPoor.money).toBe(100); // not debited
    // Fail-loud cleanup (Equoria-1ohys): the `poor` user created no horses
    // (creation 400'd on insufficient funds), so a plain delete is safe and a
    // failure should surface rather than be swallowed.
    await prisma.user.delete({ where: { id: poor.id } });
  });
});

describe('R3+R7: unlimited entries; entry fee credited to creator', () => {
  let showId;
  // Bulk horses created in the "unlimited entries" test below are owned by
  // `entrant`. They were previously never cleaned up — only their
  // competitionResults were deleted with a swallowed catch — so the rows leaked
  // and would make the module-level `entrant` delete FAIL (Horse.userId is
  // onDelete:Restrict). Equoria-1ohys: collect their ids and remove them (and
  // their results + entries) fail-loud in this inner afterAll, which runs before
  // the module-level user delete.
  const bulkHorseIds = [];
  const bulkCleanup = createCleanupTracker();
  bulkCleanup.add(
    () =>
      bulkHorseIds.length
        ? prisma.competitionResult.deleteMany({ where: { horseId: { in: bulkHorseIds } } })
        : undefined,
    'bulkHorseResults',
  );
  bulkCleanup.add(
    () => (bulkHorseIds.length ? prisma.showEntry.deleteMany({ where: { horseId: { in: bulkHorseIds } } }) : undefined),
    'bulkHorseEntries',
  );
  bulkCleanup.add(
    () => (bulkHorseIds.length ? prisma.horse.deleteMany({ where: { id: { in: bulkHorseIds } } }) : undefined),
    'bulkHorses',
  );
  afterAll(() => bulkCleanup.run(), 30000);

  it('creates a fee show (no entry cap)', async () => {
    const res = await createShowReq({
      // Equoria-g8qg0: the entrant + bulk horses below are created with default
      // horseXp (0 → level 1). The show's advertised bracket is now enforced at
      // entry (levelMin <= floor(horseXp/100)+1 <= levelMax), so a level-1 show
      // is what those level-1 horses are eligible for. (Leveled-vs-mismatched
      // entry is covered exhaustively by showEntryLevelBracket.integration.test.mjs;
      // this suite is about the 7-day window + escrow flow, not the bracket.)
      name: `TestFixture-nx8-R7-${Date.now()}`,
      discipline: 'Show Jumping',
      level: 1,
      entryFee: 25,
    });
    expect(res.status).toBe(201);
    showId = res.body.data.show.id;
    showIds.push(showId);
    // Old contract: maxEntries null. Owner ruling q339 (2026-11-03): shows have
    // no entry cap, ever; the column is dropped (20261103120000_shows_drop_max_entries).
    expect(res.body.data.show).not.toHaveProperty('maxEntries');
  });

  // Equoria-si69u / Equoria-9iffb: entry fees are held in
  // SystemAccount[showEscrow] (tracked per-show via Show.feeEscrow) on entry,
  // NOT credited to the creator's wallet on entry. The creator is paid the
  // accumulated fees at EXECUTION (or the escrow is burned if the creator
  // GDPR-deleted before then). This is the post-si69u correct economics:
  // pre-si69u the fee went straight to the creator, which silently destroyed
  // entry fees if the creator deleted their account mid-show. The original
  // nx8t1 R7 ("credit creator on entry") was that pre-si69u behavior; this
  // test was stale relative to the shipped escrow design and is corrected
  // here to assert the real money flow (debit == escrow increment; creator
  // unchanged on entry; money conserved).
  it('debits entrant and escrows the entry fee on entry (creator credited at execution, not on entry)', async () => {
    const creatorBefore = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });
    const entrantBefore = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    const showBefore = await prisma.show.findUnique({
      where: { id: showId },
      select: { feeEscrow: true },
    });

    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${entrantToken}`] });
    const res = await request(app)
      // POST /competition/enter: the duplicate POST /shows/:id/enter door was
      // removed by owner ruling Q-DESK-511 A (Equoria-xfzxz).
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${entrantToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: entrantHorseId, showId });

    expect(res.status).toBe(201);

    const creatorAfter = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });
    const entrantAfter = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    const showAfter = await prisma.show.findUnique({
      where: { id: showId },
      select: { feeEscrow: true },
    });

    // Entrant is debited the entry fee.
    expect(entrantAfter.money).toBe(entrantBefore.money - 25);
    // Creator is NOT credited on entry — the fee is held in escrow until execution.
    expect(creatorAfter.money).toBe(creatorBefore.money);
    // The fee lands in the per-show fee escrow (the scoped accounting view of
    // SystemAccount[showEscrow]).
    expect(showAfter.feeEscrow).toBe(showBefore.feeEscrow + 25);
    // Money conservation: the amount debited from the entrant equals the
    // amount added to escrow — the fee is held, not lost or minted.
    const entrantDebit = entrantBefore.money - entrantAfter.money;
    const escrowIncrement = showAfter.feeEscrow - showBefore.feeEscrow;
    expect(entrantDebit).toBe(escrowIncrement);
  });

  it('accepts many entries with no cap (unlimited)', async () => {
    // Create 5 more horses for the entrant and enter them all.
    for (let i = 0; i < 5; i++) {
      const h = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `TestFixture-nx8-bulk-${i}-${Date.now()}`,
          sex: 'Mare',
          dateOfBirth: competitionDateOfBirth(),
          age: 7,
          userId: entrant.id,
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        }),
      });
      // Track for fail-loud cleanup in this describe's afterAll (Equoria-1ohys).
      bulkHorseIds.push(h.id);
      await giveEligibleRider(prisma, { horseId: h.id, userId: entrant.id }, riderIds);
      const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${entrantToken}`] });
      const res = await request(app)
        .post('/api/v1/competition/enter')
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${entrantToken}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ horseId: h.id, showId });
      expect(res.status).toBe(201);
    }
    const count = await prisma.showEntry.count({ where: { showId } });
    expect(count).toBeGreaterThanOrEqual(6);
  }, 30000);

  // Equoria-si69u / Equoria-9iffb: the escrowed entry fees are settled to the
  // creator at EXECUTION (the deferred half of the money flow the on-entry
  // test above proves is NOT paid immediately). This asserts the full
  // round-trip: fees are held during the window, then credited to the creator
  // when the cron scores the show. Money conservation holds — the creator
  // receives exactly the accumulated fee escrow, which is zeroed afterward.
  it('settles the accumulated entry-fee escrow to the creator at execution', async () => {
    const showBefore = await prisma.show.findUnique({
      where: { id: showId },
      select: { feeEscrow: true, status: true },
    });
    // 6 entries × 25 fee accrued above (1 in the on-entry test + 5 bulk).
    expect(showBefore.feeEscrow).toBe(150);
    expect(showBefore.status).toBe('open');

    const creatorBefore = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });

    // Force the close window into the past and run the cron executor scoped to
    // ONLY this show (Equoria-rsss0) so a parallel suite's shows are untouched.
    await prisma.show.update({
      where: { id: showId },
      data: { closeDate: new Date(Date.now() - 60_000), status: 'open' },
    });
    await executeClosedShows({ body: { showIds: [showId] } }, undefined);

    const showAfter = await prisma.show.findUnique({
      where: { id: showId },
      select: { feeEscrow: true, status: true },
    });
    const creatorAfter = await prisma.user.findUnique({
      where: { id: creator.id },
      select: { money: true },
    });

    expect(showAfter.status).toBe('completed');
    // The fee escrow is drained to the creator's wallet at execution.
    expect(showAfter.feeEscrow).toBe(0);
    // Creator receives exactly the accumulated fees (their hosting compensation).
    expect(creatorAfter.money).toBe(creatorBefore.money + showBefore.feeEscrow);
  }, 30000);
});

describe('R8: cron executes only past-window open shows; idempotent', () => {
  let pastShowId;

  beforeAll(async () => {
    const pastClose = new Date(Date.now() - 60 * 60 * 1000); // 1h ago
    // Equoria-law5w (owner ruling q52): a show pays prizes only from escrow, so the
    // fixture escrows its prize the way createShow does (old fixture: unescrowed row).
    const show = await createEscrowedShowRow(prisma, {
      name: `TestFixture-nx8-R8-${Date.now()}`,
      discipline: 'Dressage',
      entryFee: 0,
      levelMin: 1,
      levelMax: 999,
      prize: 1000,
      runDate: pastClose,
      status: 'open',
      openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      closeDate: pastClose,
      createdByUserId: creator.id,
    });
    pastShowId = show.id;
    showIds.push(pastShowId);
    await prisma.showEntry.create({
      data: { showId: pastShowId, horseId: entrantHorseId, userId: entrant.id, feePaid: 0 },
    });
  });

  it('executes the past-window show, distributes prize, marks completed', async () => {
    const entrantBefore = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    // Equoria-rsss0: scope to this suite's show so a parallel competition
    // suite's past-due open shows are not swept up by this global executor.
    await executeClosedShows({ body: { showIds: [pastShowId] } }, undefined);
    const show = await prisma.show.findUnique({ where: { id: pastShowId } });
    expect(show.status).toBe('completed');
    expect(show.executedAt).not.toBeNull();
    const entrantAfter = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    // single entrant takes 1st place → 50% of 1000 = 500
    expect(entrantAfter.money).toBe(entrantBefore.money + 500);
  }, 30000);

  it('idempotent: re-running does not double-pay or re-process', async () => {
    const entrantBefore = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    const resultsBefore = await prisma.competitionResult.count({
      where: { showId: pastShowId },
    });
    // Equoria-rsss0: scoped to this suite's show (see above).
    await executeClosedShows({ body: { showIds: [pastShowId] } }, undefined);
    const entrantAfter = await prisma.user.findUnique({
      where: { id: entrant.id },
      select: { money: true },
    });
    const resultsAfter = await prisma.competitionResult.count({
      where: { showId: pastShowId },
    });
    expect(entrantAfter.money).toBe(entrantBefore.money); // no double-pay
    expect(resultsAfter).toBe(resultsBefore); // no duplicate results
  }, 30000);
});
