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
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';

const prefix = 'TestFixture-h80q4-parade';
const ORIGIN = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const entryFee = 50;
let seq = 0;
const riderIds = [];

const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );
const wholeGaits = { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null };
const brokenGaits = { walk: 70 };

afterAll(async () => {
  await prisma.rider.deleteMany({ where: { id: { in: riderIds } } });
  await cleanupTestData();
}, 60000);

const moneyOf = async id => (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money;

/** A Parade with `count` paid entries, then due: its close date has passed. */
async function dueParadeWithEntrants(count) {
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
    hostUserId: host.id,
    createdByUserId: host.id,
  });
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

const runAt = (show, now) =>
  executeClosedShows({ body: { showIds: [show.id] } }, null, { now, scoreRng: () => 0.5, statGainRng: () => 1 });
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
});
