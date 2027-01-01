/**
 * paradeBrokenDataHold.integration.test.mjs (Equoria-h80q4, design 2.5 and 3.4, Q-DESK-482)
 *
 * A Parade with a horse whose core data is broken (temperament, conformation, gaits) is
 * never scored on an invented value and never quarantined as an unscorable show. Like a
 * Conformation class it is held as it stood on the run night, a broken value is repaired
 * only from a saved record, and a horse no record restores within 7 days of the run is
 * withdrawn: its entry fee goes back to its owner (the host never gets it), it gets no
 * place and no award, and it is not in the field.
 *
 * Real HTTP entry (fees reach the show escrow), the real overnight executor and the real DB;
 * the run clock is passed in, so the 7-day boundary is exercised exactly.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { creditSystemAccount } from '../../economy/index.mjs';
import { startOfGameDayIndex, gameDayIndex } from '../../../utils/gameTime.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { runHeldParade } from '../services/paradeShowRun.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { reapStaleExecutingShows } from '../../../services/jobs/impl/showExecutionReaper.mjs';

const prefix = 'TestFixture-h80q4-parade';
const ORIGIN = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const entryFee = 50;
let seq = 0;
const riderIds = [];
const groomIds = [];
const failedShowIds = [];

const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );
const wholeGaits = { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null };
const brokenGaits = { walk: 70 };

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({
    where: { jobName: 'showFailure', OR: failedShowIds.map(id => ({ summary: { path: ['showId'], equals: id } })) },
  });
  await prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } });
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await prisma.rider.deleteMany({ where: { id: { in: riderIds } } });
  await cleanupTestData();
}, 60000);

const moneyOf = async id => (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money;

/**
 * A Parade with `count` paid entries, then due: its close date has passed. A `gameRun` one has
 * no host: its fees become its prize pot at the payout (Q-DESK-487).
 */
async function dueParadeWithEntrants(count, prize = 0, { gameRun = false } = {}) {
  seq += 1;
  const { user: host } = await createTestUser({
    username: `${prefix}-host${seq}-${tag}`,
    email: `${prefix}-host${seq}-${tag}@example.com`,
    money: 1000,
  });
  const closeDate = new Date(Date.now() + 7 * dayMs);
  const show = await createTestShow({
    name: `${prefix}-s${seq}-${tag}`,
    discipline: 'Dressage',
    showType: 'parade',
    status: 'open',
    entryFee,
    prize: 0,
    levelMin: 0,
    levelMax: 999,
    openDate: new Date(Date.now() - 60 * 60 * 1000),
    closeDate,
    runDate: closeDate,
    hostUserId: gameRun ? null : host.id,
    createdByUserId: gameRun ? null : host.id,
  });
  if (prize > 0) {
    // The prize is held in the show's prize escrow, as createShow holds it.
    await prisma.$transaction(async tx => {
      await creditSystemAccount(tx, 'showEscrow', prize, {
        category: 'showCreatePrizeEscrow',
        description: `Prize escrow for test show ${show.name}`,
      });
      await tx.show.update({ where: { id: show.id }, data: { prize, prizeEscrow: prize } });
    });
  }
  const entrants = [];
  for (let i = 0; i < count; i++) {
    seq += 1;
    const { user, token } = await createTestUser({
      username: `${prefix}-u${seq}-${tag}`,
      email: `${prefix}-u${seq}-${tag}@example.com`,
      money: 1000,
    });
    const horse = await createTestHorse({
      name: `${prefix}-h${seq}-${tag}`,
      userId: user.id,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(7),
      age: 7,
      conformationScores: regions(70 - i * 5),
      gaitScores: wholeGaits,
      temperament: 'Calm',
      bondScore: 50,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
    });
    await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);
    // A Parade horse needs its groom too (owner ruling Q-DESK-549).
    await giveEligibleGroom(prisma, { horseId: horse.id, userId: user.id }, groomIds);
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: show.id });
    expect(res.status).toBe(201);
    entrants.push({ user, horse });
  }
  const moneyAfterEntry = new Map();
  for (const e of entrants) {
    moneyAfterEntry.set(e.user.id, await moneyOf(e.user.id));
  }
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - 8 * dayMs), closeDate: new Date(Date.now() - 60 * 60 * 1000) },
  });
  return { host, show, entrants, moneyAfterEntry };
}

const runAt = (show, now, scoreRng = () => 0.5) =>
  executeClosedShows({ body: { showIds: [show.id] } }, null, { now, scoreRng, statGainRng: () => 1 });
const showRow = id => prisma.show.findUnique({ where: { id } });
const resultsOf = showId => prisma.competitionResult.findMany({ where: { showId } });

describe('a Parade with broken core data (Q-DESK-482)', () => {
  it('is held as it stood on the run night, not scored and not quarantined', async () => {
    const { show, entrants } = await dueParadeWithEntrants(3);
    await prisma.horse.update({ where: { id: entrants[1].horse.id }, data: { gaitScores: brokenGaits } });

    const runNight = new Date();
    await runAt(show, runNight);
    let row = await showRow(show.id);
    expect(row.status).toBe('closed');
    expect(row.stagedOrdering.kind).toBe('paradeHold');
    expect(row.stagedOrdering.entries.map(e => [e.horseId, e.broken])).toEqual(
      entrants.map((e, i) => [e.horse.id, i === 1 ? ['gaits'] : []]),
    );
    expect(await resultsOf(show.id)).toEqual([]);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(3);

    // Many nights still broken inside the 7 days: held, entries kept, no failed try counted.
    for (let night = 1; night <= 5; night++) {
      await runAt(show, new Date(runNight.getTime() + night * dayMs));
    }
    row = await showRow(show.id);
    expect(row.status).toBe('closed');
    expect(row.executionAttempts).toBe(0);
    expect(await resultsOf(show.id)).toEqual([]);
  }, 120000);

  it('is published from the saved run-night record once the value is repaired from a saved record', async () => {
    const { host, show, entrants } = await dueParadeWithEntrants(3);
    const [a, b, c] = entrants;
    await prisma.horse.update({ where: { id: b.horse.id }, data: { gaitScores: brokenGaits } });
    const runNight = new Date();
    await runAt(show, runNight);

    // Life goes on for a whole horse; none of it may reach the held class.
    await prisma.horse.update({
      where: { id: a.horse.id },
      data: { gaitScores: { walk: 1, trot: 1, canter: 1, gallop: 1, gaiting: null } },
    });
    // An admin restores the broken horse from its saved record.
    await prisma.horse.update({ where: { id: b.horse.id }, data: { gaitScores: wholeGaits } });

    await runAt(show, new Date(runNight.getTime() + 2 * dayMs));
    const row = await showRow(show.id);
    expect(row.status).toBe('completed');
    expect(row.stagedOrdering).toBeNull();

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect([...byHorse.values()].map(r => r.placement).sort()).toEqual([1, 2, 3]);
    expect(byHorse.get(b.horse.id).scoreInputs).toMatchObject({ repaired: ['gaits'], showType: 'parade' });
    expect(byHorse.get(a.horse.id).scoreInputs.movement).toBeCloseTo((70 + 68 + 74 + 66) / 4, 5);
    expect(byHorse.get(c.horse.id).scoreInputs.repaired).toBeUndefined();
    // Nobody withdrew: every fee went to the host, none came back.
    expect(await moneyOf(host.id)).toBe(1000 + 3 * entryFee);
    expect((await showRow(show.id)).feeEscrow).toBe(0);
  }, 120000);

  it('is never withdrawn before the 7 days are up', async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(2);
    const lost = entrants[1];
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: brokenGaits } });
    const runNight = new Date();
    await runAt(show, runNight);
    await runAt(show, new Date(runNight.getTime() + 6 * dayMs));

    expect((await showRow(show.id)).status).toBe('closed');
    expect(await resultsOf(show.id)).toEqual([]);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: lost.horse.id } })).toBe(1);
    expect(await moneyOf(lost.user.id)).toBe(moneyAfterEntry.get(lost.user.id));
    expect((await showRow(show.id)).feeEscrow).toBe(2 * entryFee);
  }, 120000);

  it('withdraws a horse no saved record restores within 7 days: fee back, no award, not in the field', async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(3);
    const [first, lost, third] = entrants;
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: brokenGaits } });
    const runNight = new Date();
    await runAt(show, runNight);

    await runAt(show, new Date(runNight.getTime() + 7 * dayMs + 60 * 1000));
    const row = await showRow(show.id);
    expect(row.status).toBe('completed');
    expect(row.stagedOrdering).toBeNull();

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect(byHorse.get(lost.horse.id)).toMatchObject({ placement: null, horsePointsAwarded: 0, prizeWon: null });
    expect(byHorse.get(lost.horse.id).scoreInputs).toMatchObject({ withdrawn: true, broken: ['gaits'] });
    // The field is the two scored horses only.
    expect(byHorse.get(first.horse.id).placement).toBe(1);
    expect(byHorse.get(third.horse.id).placement).toBe(2);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: lost.horse.id } })).toBe(0);

    const lostHorse = await prisma.horse.findUnique({ where: { id: lost.horse.id } });
    expect(lostHorse).toMatchObject({ horseXp: 0, totalEarnings: 0 });

    // The fee is back with its owner; the host gets only the two fees that stayed.
    expect(await moneyOf(lost.user.id)).toBe(moneyAfterEntry.get(lost.user.id) + entryFee);
    expect(await moneyOf(first.user.id)).toBe(moneyAfterEntry.get(first.user.id));
    expect(await moneyOf(host.id)).toBe(1000 + 2 * entryFee);
    expect(row.feeEscrow).toBe(0);
  }, 120000);

  it('completes and returns every fee when no horse in the class can be restored', async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(2);
    for (const e of entrants) {
      await prisma.horse.update({ where: { id: e.horse.id }, data: { temperament: 'NotATemperament' } });
    }
    const runNight = new Date();
    await runAt(show, runNight);
    await runAt(show, new Date(runNight.getTime() + 8 * dayMs));

    expect((await showRow(show.id)).status).toBe('completed');
    const results = await resultsOf(show.id);
    expect(results).toHaveLength(2);
    expect(results.every(r => r.placement === null && r.scoreInputs.withdrawn === true)).toBe(true);
    for (const e of entrants) {
      expect(await moneyOf(e.user.id)).toBe(moneyAfterEntry.get(e.user.id) + entryFee);
    }
    expect(await moneyOf(host.id)).toBe(1000);
  }, 120000);

  it('freezes the luck of each horse at the run night: the held class is scored with that roll, not a fresh one', async () => {
    const { show, entrants } = await dueParadeWithEntrants(3);
    const [a, b] = entrants;
    await prisma.horse.update({ where: { id: b.horse.id }, data: { gaitScores: brokenGaits } });
    const runNight = new Date();
    // The roll made on the run night is the lowest luck (1%): scoreRng 0 gives 1 + floor(0 * 10).
    await runAt(show, runNight, () => 0);
    expect((await showRow(show.id)).stagedOrdering.entries.map(e => e.luckPercent)).toEqual([1, 1, 1]);

    await prisma.horse.update({ where: { id: b.horse.id }, data: { gaitScores: wholeGaits } });
    // The night the class is published, luck would roll 10% if it were rolled again.
    await runAt(show, new Date(runNight.getTime() + dayMs), () => 0.99);

    const results = await resultsOf(show.id);
    expect(results).toHaveLength(3);
    expect(results.map(r => r.scoreInputs.luckPercent)).toEqual([1, 1, 1]);
    expect(results.find(r => r.horseId === a.horse.id).scoreInputs.luckPercent).toBe(1);
  }, 120000);

  it('pays the prize exactly once to the horses left when one is withdrawn, and returns the withdrawn fee', async () => {
    const prize = 1000;
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, prize);
    const lost = entrants[1];
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: brokenGaits } });
    const runNight = new Date();
    await runAt(show, runNight);
    expect((await showRow(show.id)).prizeEscrow).toBe(prize);
    await runAt(show, new Date(runNight.getTime() + 8 * dayMs));

    const row = await showRow(show.id);
    expect(row).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
    const results = await resultsOf(show.id);
    const prizeOf = id => Number(results.find(r => r.horseId === id).prizeWon ?? 0);
    expect(
      results
        .filter(r => r.placement !== null)
        .map(r => [r.placement, Number(r.prizeWon)])
        .sort(),
    ).toEqual([
      [1, 500],
      [2, 300],
      [3, 200],
    ]);
    expect(prizeOf(lost.horse.id)).toBe(0);
    expect(results.reduce((sum, r) => sum + Number(r.prizeWon ?? 0), 0)).toBe(prize);

    const expectedMoney = new Map(
      entrants.map(e => [
        e.user.id,
        moneyAfterEntry.get(e.user.id) + prizeOf(e.horse.id) + (e === lost ? entryFee : 0),
      ]),
    );
    for (const e of entrants) {
      expect(await moneyOf(e.user.id)).toBe(expectedMoney.get(e.user.id));
    }
    // The host keeps only the three fees that stayed; the prize came from escrow, not the host.
    expect(await moneyOf(host.id)).toBe(1000 + 3 * entryFee);

    // Another run pays nothing more.
    await runAt(show, new Date(runNight.getTime() + 9 * dayMs));
    expect(await resultsOf(show.id)).toHaveLength(4);
    for (const e of entrants) {
      expect(await moneyOf(e.user.id)).toBe(expectedMoney.get(e.user.id));
    }
    expect(await moneyOf(host.id)).toBe(1000 + 3 * entryFee);
  }, 120000);

  it('withdraws at Eastern midnight of day 7 and not a millisecond before', async () => {
    const runNight = new Date();
    const midnightOfDay7 = startOfGameDayIndex(gameDayIndex(runNight) + 7);

    const early = await dueParadeWithEntrants(2);
    await prisma.horse.update({ where: { id: early.entrants[1].horse.id }, data: { gaitScores: brokenGaits } });
    await runAt(early.show, runNight);
    await runAt(early.show, new Date(midnightOfDay7.getTime() - 1));
    expect((await showRow(early.show.id)).status).toBe('closed');
    expect(await resultsOf(early.show.id)).toEqual([]);

    const onTime = await dueParadeWithEntrants(2);
    await prisma.horse.update({ where: { id: onTime.entrants[1].horse.id }, data: { gaitScores: brokenGaits } });
    await runAt(onTime.show, runNight);
    await runAt(onTime.show, midnightOfDay7);
    expect((await showRow(onTime.show.id)).status).toBe('completed');
    const lostResult = (await resultsOf(onTime.show.id)).find(r => r.horseId === onTime.entrants[1].horse.id);
    expect(lostResult.scoreInputs.withdrawn).toBe(true);
  }, 120000);
});

describe('a held Parade pays the places it recorded, whoever is gone since (Q-DESK-482)', () => {
  const breakGaits = horse => prisma.horse.update({ where: { id: horse.id }, data: { gaitScores: brokenGaits } });
  const deleteHorse = horse => prisma.horse.delete({ where: { id: horse.id } });
  /** What each entrant got back or won since entering, in order of entry. */
  const gainsOf = async (entrants, moneyAfterEntry) => {
    const gains = [];
    for (const { user } of entrants) {
      gains.push((await moneyOf(user.id)) - moneyAfterEntry.get(user.id));
    }
    return gains;
  };

  it('a game-run Parade pays its fees by the recorded places when a placed horse is deleted during the hold', async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, 0, { gameRun: true });
    const [best, gone, mended, last] = entrants;
    await breakGaits(mended.horse);
    const runNight = new Date();
    await runAt(show, runNight, () => 0); // the lowest luck, 1%

    // Life goes on during the hold: scored again from today's horses, the best one would be last.
    await prisma.horse.update({
      where: { id: best.horse.id },
      data: { gaitScores: { walk: 1, trot: 1, canter: 1, gallop: 1, gaiting: null }, conformationScores: regions(1) },
    });
    await deleteHorse(gone.horse);
    await prisma.horse.update({ where: { id: mended.horse.id }, data: { gaitScores: wholeGaits } });
    await runAt(show, new Date(runNight.getTime() + dayMs), () => 0.99);

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect(byHorse.size).toBe(3);
    expect([best, mended, last].map(e => byHorse.get(e.horse.id).placement)).toEqual([1, 3, 4]);
    expect([best, mended, last].map(e => byHorse.get(e.horse.id).scoreInputs.luckPercent)).toEqual([1, 1, 1]);
    // The pot is the four fees (200), shared 50/30/20; the deleted horse's entrant gets its share.
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([100, 60, 40, 0]);
    expect(await showRow(show.id)).toMatchObject({
      status: 'completed',
      stagedOrdering: null,
      prizeEscrow: 0,
      feeEscrow: 0,
    });

    // Another run pays nothing more.
    await runAt(show, new Date(runNight.getTime() + 2 * dayMs));
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([100, 60, 40, 0]);
  }, 120000);

  /**
   * The server stops right after the held Parade's places were recorded: withdrawn fees are back
   * and the show waits as 'executing', its claim old enough for the reaper.
   */
  const crashAfterRecording = async (show, now) => {
    expect((await runHeldParade(show.id, { now, scoreRng: () => 0.5 })).status).toBe('ready');
    await prisma.show.update({
      where: { id: show.id },
      data: { claimedAt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
    });
  };

  it('a stop right after the places were recorded: the next run pays them, though a placed horse is gone', async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, 1000);
    const [best, gone, third, lost] = entrants;
    await breakGaits(lost.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await crashAfterRecording(show, new Date(runNight.getTime() + 8 * dayMs));
    const recorded = new Map((await showRow(show.id)).stagedOrdering.map(s => [s.horseId, s]));
    expect([best, gone, third].map(e => recorded.get(e.horse.id).placement)).toEqual([1, 2, 3]);
    await deleteHorse(gone.horse);
    // Scored again from today's horses, the best one would be last.
    await prisma.horse.update({
      where: { id: best.horse.id },
      data: { gaitScores: { walk: 1, trot: 1, canter: 1, gallop: 1, gaiting: null }, conformationScores: regions(1) },
    });

    expect(await reapStaleExecutingShows({ showIds: [show.id] })).toMatchObject({ recoveredCount: 1 });

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    for (const { horse } of [best, third]) {
      const { placement, score } = recorded.get(horse.id);
      expect([byHorse.get(horse.id).placement, Number(byHorse.get(horse.id).score)]).toEqual([placement, score]);
    }
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([500, 300, 200, entryFee]);
    expect(await moneyOf(host.id)).toBe(1000 + 3 * entryFee);
    expect(await showRow(show.id)).toMatchObject({
      status: 'completed',
      stagedOrdering: null,
      prizeEscrow: 0,
      feeEscrow: 0,
    });
  }, 120000);

  /**
   * A held Parade whose broken horse was mended, stopped after its places were recorded for the
   * third time: the reaper quarantines it.
   */
  const quarantineAfterRecording = async (show, mended, runNight) => {
    await prisma.horse.update({ where: { id: mended.horse.id }, data: { gaitScores: wholeGaits } });
    await crashAfterRecording(show, new Date(runNight.getTime() + dayMs));
    await prisma.show.update({ where: { id: show.id }, data: { executionAttempts: 2 } });
    expect(await reapStaleExecutingShows({ showIds: [show.id] })).toMatchObject({ quarantinedShowIds: [show.id] });
    return (await showRow(show.id)).stagedOrdering;
  };

  it("the owner's tools keep the recorded places of a quarantined Parade when a placed horse is gone (Equoria-w9jq3)", async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, 1000);
    const [best, gone, third, mended] = entrants;
    await breakGaits(mended.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    const recorded = await quarantineAfterRecording(show, mended, runNight);
    expect(recorded.map(s => [s.horseId, s.placement])).toEqual(entrants.map((e, i) => [e.horse.id, i + 1]));
    // Scored again from today's horses, the best one would be last.
    await prisma.horse.update({
      where: { id: best.horse.id },
      data: { gaitScores: { walk: 1, trot: 1, canter: 1, gallop: 1, gaiting: null }, conformationScores: regions(1) },
    });
    const actor = { id: host.id, role: 'owner' };
    const placesOf = result => result.placements.map(p => [p.placement, p.horseId, p.score, p.prize]).sort();
    const prizes = [500, 300, 200, 0];
    const expected = recorded.map((s, i) => [s.placement, s.horseId, s.score, prizes[i]]);

    const testRun = () => testRunQuarantinedShow(show.id, { actor, scoreRng: () => 0.5 });
    const whole = await testRun();
    expect(whole).toMatchObject({ passed: true, stagedNow: false });
    expect(placesOf(whole)).toEqual(expected);

    await deleteHorse(gone.horse);
    await expect(runQuarantinedShow(show.id, { actor })).rejects.toMatchObject({
      statusCode: 409,
      code: 'testRunStale',
    });
    const again = await testRun();
    expect(again).toMatchObject({ passed: true, stagedNow: false });
    expect(placesOf(again)).toEqual(expected);
    expect((await showRow(show.id)).stagedOrdering).toEqual(recorded);
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([0, 0, 0, 0]);

    expect(await runQuarantinedShow(show.id, { actor })).toMatchObject({ status: 'completed', settled: 4 });
    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect([best, third, mended].map(e => byHorse.get(e.horse.id).placement)).toEqual([1, 3, 4]);
    expect(Number(byHorse.get(best.horse.id).score)).toBe(recorded[0].score);
    const settledOnce = async () => {
      expect(await gainsOf(entrants, moneyAfterEntry)).toEqual(prizes);
      expect(await moneyOf(host.id)).toBe(1000 + 4 * entryFee);
      expect(await prisma.xpEvent.count({ where: { userId: gone.user.id } })).toBe(1);
      expect(await prisma.notification.count({ where: { userId: gone.user.id, type: 'competitionPlacement' } })).toBe(
        1,
      );
      expect(await showRow(show.id)).toMatchObject({
        status: 'completed',
        stagedOrdering: null,
        prizeEscrow: 0,
        feeEscrow: 0,
      });
    };
    await settledOnce();

    await expect(runQuarantinedShow(show.id, { actor })).rejects.toMatchObject({ code: 'showNotQuarantined' });
    await runAt(show, new Date(runNight.getTime() + 3 * dayMs));
    await settledOnce();
  }, 120000);

  it("the owner's Run Show pays a recorded place of a quarantined game-run Parade when no entry is left (Equoria-w9jq3)", async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(1, 0, { gameRun: true });
    const [only] = entrants;
    await breakGaits(only.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await quarantineAfterRecording(show, only, runNight);
    await deleteHorse(only.horse);
    const actor = { id: only.user.id, role: 'owner' };

    const tested = await testRunQuarantinedShow(show.id, { actor });
    expect(tested).toMatchObject({ passed: true, prizeToPlacings: entryFee });
    expect(await runQuarantinedShow(show.id, { actor })).toMatchObject({ status: 'completed', settled: 1 });
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([entryFee]);
    expect(await showRow(show.id)).toMatchObject({
      status: 'completed',
      stagedOrdering: null,
      prizeEscrow: 0,
      feeEscrow: 0,
    });
  }, 120000);

  it('a cancel after a withdrawn horse had its fee back does not refund it again, gone or not', async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, 1000);
    const [, gone, lost, lostAndGone] = entrants;
    await breakGaits(lost.horse);
    await breakGaits(lostAndGone.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await crashAfterRecording(show, new Date(runNight.getTime() + 8 * dayMs));
    await deleteHorse(gone.horse);
    await deleteHorse(lostAndGone.horse);
    // Released, as the reaper does, but not run again yet.
    await prisma.show.update({ where: { id: show.id }, data: { status: 'open', claimedAt: null } });

    expect(await cancelShowByOwner(show.id)).toMatchObject({
      refundedEntries: 2,
      feesRefunded: 2 * entryFee,
      prizeReturned: 1000,
    });

    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([entryFee, entryFee, entryFee, entryFee]);
    expect(await moneyOf(host.id)).toBe(1000 + 1000);
    expect(await showRow(show.id)).toMatchObject({ status: 'cancelled', prizeEscrow: 0, feeEscrow: 0 });
  }, 120000);

  it('still pays a recorded place when no entry is left at all', async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(2, 0, { gameRun: true });
    const [placed, lost] = entrants;
    await breakGaits(lost.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await deleteHorse(placed.horse);
    await runAt(show, new Date(runNight.getTime() + 8 * dayMs));

    // The withdrawn fee went back, so the pot is the one fee that stayed.
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([entryFee, entryFee]);
    expect(await showRow(show.id)).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
  }, 120000);

  it("a hosted Parade withdraws one horse, and pays a deleted horse's recorded place to its entrant", async () => {
    const { host, show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(4, 1000);
    const [best, gone, third, lost] = entrants;
    await breakGaits(lost.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await deleteHorse(gone.horse);
    await runAt(show, new Date(runNight.getTime() + 8 * dayMs));

    const byHorse = new Map((await resultsOf(show.id)).map(r => [r.horseId, r]));
    expect([best, third].map(e => byHorse.get(e.horse.id).placement)).toEqual([1, 3]);
    expect(byHorse.get(lost.horse.id)).toMatchObject({ placement: null, prizeWon: null });
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([500, 300, 200, entryFee]);
    expect(await moneyOf(host.id)).toBe(1000 + 3 * entryFee);
    expect(await showRow(show.id)).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
  }, 120000);

  it('a withdrawn horse that is gone gets its fee back and no result row, and the Parade finishes', async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(3, 0, { gameRun: true });
    const [first, lostAndGone, lost] = entrants;
    await breakGaits(lostAndGone.horse);
    await breakGaits(lost.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await deleteHorse(lostAndGone.horse);
    await runAt(show, new Date(runNight.getTime() + 8 * dayMs));

    const results = await resultsOf(show.id);
    expect(results.map(r => [r.horseId, r.placement]).sort((a, b) => a[0] - b[0])).toEqual([
      [first.horse.id, 1],
      [lost.horse.id, null],
    ]);
    expect(results.find(r => r.horseId === lost.horse.id).scoreInputs.withdrawn).toBe(true);
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([entryFee, entryFee, entryFee]);
    expect(await showRow(show.id)).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
  }, 120000);

  it('moves nothing when the held fees cannot cover the refund, and finishes once they can', async () => {
    const { show, entrants, moneyAfterEntry } = await dueParadeWithEntrants(2, 0, { gameRun: true });
    const [, lost] = entrants;
    await breakGaits(lost.horse);
    const runNight = new Date();
    await runAt(show, runNight);
    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: entryFee - 1 } });
    const day8 = new Date(runNight.getTime() + 8 * dayMs);

    await expect(runAt(show, day8)).rejects.toThrow(/could not cover/);
    const row = await showRow(show.id);
    expect(row).toMatchObject({ status: 'closed', feeEscrow: entryFee - 1 });
    expect(row.stagedOrdering.kind).toBe('paradeHold');
    expect(await resultsOf(show.id)).toEqual([]);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(2);
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([0, 0]);

    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: 2 * entryFee } });
    await runAt(show, day8);
    expect(await gainsOf(entrants, moneyAfterEntry)).toEqual([entryFee, entryFee]);
    expect(await showRow(show.id)).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
  }, 120000);
});

// Equoria-3c98z: the row of a withdrawn horse is written before any payout, so it is no paid placing.
describe('Diagnose of a held Parade quarantined by failed payouts', () => {
  it.each([
    ['every payout failed', [0, 2], 'no placing has a recorded result or prize payment', [null]],
    ['one placing was paid', [2], 'some placings already paid', [1, null]],
  ])(
    'with a withdrawn horse, says only what was settled when %s',
    async (_label, failing, said, placings) => {
      const { show, entrants } = await dueParadeWithEntrants(3);
      failedShowIds.push(show.id);
      await prisma.horse.update({ where: { id: entrants[1].horse.id }, data: { gaitScores: brokenGaits } });
      const runNight = new Date();
      await runAt(show, runNight);
      // A payout counts the show for the horse's rider: with that rider gone it rolls back.
      const riders = await prisma.riderAssignment.findMany({
        where: { horseId: { in: failing.map(i => entrants[i].horse.id) } },
        select: { riderId: true },
      });
      expect(riders).toHaveLength(failing.length);
      await prisma.rider.deleteMany({ where: { id: { in: riders.map(r => r.riderId) } } });

      for (const day of [8, 9, 10]) {
        const failed = await runAt(show, new Date(runNight.getTime() + day * dayMs)).then(
          () => null,
          e => e,
        );
        // The run rejects with the error of its first unpaid placing.
        expect(failed).toMatchObject({ message: expect.stringMatching(/No record was found|not found/) });
      }
      expect(await showRow(show.id)).toMatchObject({ status: 'quarantined', executionAttempts: 3 });
      expect((await resultsOf(show.id)).map(r => r.placement).sort()).toEqual(placings);

      const { report } = await diagnoseQuarantinedShow(show.id);
      expect(report).toContain(`kind: half-settled (${said})`);
    },
    120000,
  );
});
