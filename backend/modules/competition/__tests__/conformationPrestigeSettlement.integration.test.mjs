/**
 * Equoria-jyf8c (review-1 I-1): a Conformation show settlement writes the
 * Prestige Event Ledger rows of its placed horses inside the class settlement
 * transaction (owner rulings Q-3F-3, Q-3F-3-FINAL; bible vol 13 V6), and a
 * horse withdrawn for broken core data (Q-DESK-482) is not in the field: it
 * gets no row and counts toward neither the field size nor the owners.
 *
 * Real conformation executor (executeConformationShow), real in-transaction
 * entry rules, real DB, no mocks. TestFixture- rows, id-scoped cleanup.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { checkConformationEntryInTx, executeConformationShow } from '../services/conformationShowService.mjs';
import { computeHorsePrestige } from '../../horses/index.mjs';

const prefix = 'TestFixture-jyf8c-conf';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
let seq = 0;
const groomIds = [];

const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );
const basicGaits = { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null };
const fixed = value => () => value;

afterAll(async () => {
  // Ledger rows cascade with their show and horse.
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await cleanupTestData();
}, 60000);

async function makeOwner() {
  seq += 1;
  const { user } = await createTestUser({
    username: `${prefix}-u${seq}-${tag}`,
    email: `${prefix}-u${seq}-${tag}@example.com`,
    money: 1000,
  });
  return user;
}

/** A horse with its own groom on the owner's staff, assigned five days ago. */
async function makeEntrant(owner, regionScore) {
  seq += 1;
  const horse = await createTestHorse({
    name: `${prefix}-h${seq}-${tag}`,
    userId: owner.id,
    conformationScores: regions(regionScore),
    gaitScores: basicGaits,
    temperament: 'Calm',
    bondScore: 50,
    horseXp: 0,
    titlePoints: 0,
    breedingValueBoost: 0,
    ...careForHealth('Good'),
  });
  const groom = await prisma.groom.create({
    data: { name: `${prefix}-g${seq}-${tag}`, personality: 'gentle', userId: owner.id },
  });
  groomIds.push(groom.id);
  await prisma.groomAssignment.create({
    data: {
      groomId: groom.id,
      foalId: horse.id,
      userId: owner.id,
      isActive: true,
      startDate: new Date(Date.now() - 5 * dayMs),
    },
  });
  return { owner, horse, groom };
}

/** A due conformation show: closed at noon yesterday, so it runs tonight's date. */
async function dueShow(host) {
  seq += 1;
  return createTestShow({
    name: `${prefix}-s${seq}-${tag}`,
    discipline: 'Conformation',
    showType: 'conformation',
    status: 'open',
    entryFee: 0,
    prize: 0,
    levelMin: 1,
    levelMax: 10,
    openDate: noonOf(today - 8),
    closeDate: noonOf(today - 1),
    runDate: noonOf(today - 1),
    hostUserId: host.id,
    createdByUserId: host.id,
  });
}

/** Enter through the real in-transaction entry rules (they take the Show Handling snapshot). */
async function enter(show, { horse, groom, owner }) {
  const decided = await prisma.$transaction(tx =>
    checkConformationEntryInTx(tx, { horseId: horse.id, groomId: groom.id, userId: owner.id }),
  );
  await prisma.showEntry.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      userId: owner.id,
      groomId: decided.groomId,
      groomSnapshot: decided.groomSnapshot,
    },
  });
}

const ledgerOfShow = showId =>
  prisma.$queryRaw`SELECT * FROM "horse_prestige_events" WHERE "showId" = ${showId} ORDER BY "placement"`;

describe('a Conformation settlement writes the Prestige Event Ledger (Equoria-jyf8c)', () => {
  it('a valid 5-horse, 5-owner class records every placing once, as showType conformation', async () => {
    const host = await makeOwner();
    const show = await dueShow(host);
    const entrants = [];
    for (let i = 0; i < 5; i++) {
      entrants.push(await makeEntrant(await makeOwner(), 90 - i * 10));
    }
    for (const e of entrants) {
      await enter(show, e);
    }

    const results = await executeConformationShow(show.id, { rng: fixed(0.5) });
    expect(results).toHaveLength(5);

    const resultRows = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    const rows = await ledgerOfShow(show.id);
    expect(rows.map(r => [r.placement, r.prestigeAwarded])).toEqual([
      [1, 10],
      [2, 6],
      [3, 4],
      [4, 0],
      [5, 0],
    ]);
    for (const row of rows) {
      const result = resultRows.find(r => r.horseId === row.horseId);
      expect(row.placement).toBe(result.placement);
      expect(row.settledAt.getTime()).toBe(result.runDate.getTime());
      expect(row).toMatchObject({
        showType: 'conformation',
        discipline: 'Conformation',
        prestigeValid: true,
        fieldSize: 5,
        distinctOwnerCount: 5,
        eventClass: 'regular',
        eventLevel: 1,
        streakBefore: 0,
      });
    }
    expect(await computeHorsePrestige(rows[0].horseId)).toBe(10);
  }, 120000);

  it('a withdrawn horse gets no row and does not count: 5 placed over 4 owners is not Prestige-valid', async () => {
    const host = await makeOwner();
    const show = await dueShow(host);
    // Five horses that place, over four owners; a sixth horse, of a fifth owner,
    // is withdrawn. Counting it would make the field 6 horses and 5 owners (valid).
    const owners = [];
    for (let i = 0; i < 4; i++) {
      owners.push(await makeOwner());
    }
    const placedEntrants = [];
    for (let i = 0; i < 5; i++) {
      placedEntrants.push(await makeEntrant(owners[i % 4], 90 - i * 5));
    }
    const lost = await makeEntrant(await makeOwner(), 95);
    for (const e of [...placedEntrants, lost]) {
      await enter(show, e);
    }
    // Its gaits are found broken on the run night: the class is held, and no saved
    // record restores them within 7 days, so the horse is withdrawn.
    await prisma.horse.update({ where: { id: lost.horse.id }, data: { gaitScores: { walk: 70 } } });
    const runNight = new Date();
    expect(await executeConformationShow(show.id, { now: runNight, rng: fixed(0.5) })).toEqual([]);
    expect(await ledgerOfShow(show.id)).toHaveLength(0);

    const deadline = new Date(runNight.getTime() + 7 * dayMs + 60 * 1000);
    const results = await executeConformationShow(show.id, { now: deadline, rng: fixed(0.5) });
    expect(results).toHaveLength(5);
    const withdrawnResult = await prisma.competitionResult.findUnique({
      where: { showIdHorseId: { showId: show.id, horseId: lost.horse.id } },
    });
    expect(withdrawnResult.placement).toBeNull();

    const rows = await ledgerOfShow(show.id);
    expect(rows.map(r => r.placement)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.map(r => r.horseId)).not.toContain(lost.horse.id);
    for (const row of rows) {
      expect(row).toMatchObject({
        showType: 'conformation',
        prestigeValid: false,
        fieldSize: 5,
        distinctOwnerCount: 4,
        prestigeAwarded: 0,
      });
    }
    expect(await computeHorsePrestige(lost.horse.id)).toBe(0);
  }, 120000);
});
