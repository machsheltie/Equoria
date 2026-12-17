/**
 * Equoria-jyf8c: the nightly show settlement writes each result's Prestige Event
 * Ledger row in the same per-entry transaction (owner rulings Q-3F-3,
 * Q-3F-3-FINAL; bible vol 13 V6). Before this bead no ledger existed and
 * Prestige was a placeholder projection of result rows.
 *
 * Real executor (executeClosedShows), real DB, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createEscrowedShowRow } from './helpers/escrowedShowRow.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { computeHorsePrestige } from '../../horses/index.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];
const userIds = [];

cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
cleanup.add(async () => {
  await releaseShowEscrow(showIds);
  // Ledger rows cascade with the show.
  await prisma.show.deleteMany({ where: { id: { in: showIds } } });
}, 'show');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
afterAll(() => cleanup.run(), 60000);

async function makeOwner() {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `jyf8c-${uid()}@test.local`,
      username: `jyf8c${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Prestige',
      lastName: 'Owner',
      money: 0,
    },
  });
  userIds.push(user.id);
  return user;
}

/** A closed show with `horses` entrants spread over `owners` players. */
async function closedShow({ horses, owners }) {
  const players = [];
  for (let i = 0; i < owners; i++) {
    players.push(await makeOwner());
  }
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await createEscrowedShowRow(prisma, {
    name: `TestFixture-jyf8c-${uid()}`,
    discipline: 'Dressage',
    entryFee: 0,
    levelMin: 1,
    levelMax: 999,
    prize: 1000,
    runDate: pastClose,
    status: 'open',
    openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    closeDate: pastClose,
    createdByUserId: players[0].id,
  });
  showIds.push(show.id);
  const entries = [];
  for (let i = 0; i < horses; i++) {
    const player = players[i % owners];
    const band = 90 - i * 15;
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-jyf8c-${i}-${uid()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2018-01-01'),
        age: 7,
        userId: player.id,
        healthStatus: 'healthy',
        speed: band,
        stamina: band,
        agility: band,
        balance: band,
        precision: band,
        boldness: band,
      },
      horseIds,
    );
    entries.push({ showId: show.id, horseId: horse.id, userId: player.id, feePaid: 0 });
  }
  await prisma.showEntry.createMany({ data: entries });
  return show;
}

/**
 * A closed Parade (showType 'parade') with five horses, one per owner. Each horse
 * carries every input the Parade scorer reads (gaits, conformation, health,
 * temperament), with conformation stepped down so the placings rarely tie.
 */
async function closedParade() {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const players = [];
  for (let i = 0; i < 5; i++) {
    players.push(await makeOwner());
  }
  const show = await createEscrowedShowRow(prisma, {
    name: `TestFixture-jyf8c-parade-${uid()}`,
    discipline: 'Dressage',
    showType: 'parade',
    entryFee: 0,
    levelMin: 1,
    levelMax: 999,
    prize: 1000,
    runDate: pastClose,
    status: 'open',
    openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    closeDate: pastClose,
    createdByUserId: players[0].id,
  });
  showIds.push(show.id);
  const entries = [];
  for (let i = 0; i < 5; i++) {
    const region = 90 - i * 10;
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-jyf8c-parade-${i}-${uid()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2018-01-01'),
        age: 7,
        userId: players[i].id,
        ...careForHealth('Very Good'),
        temperament: 'Calm',
        conformationScores: Object.fromEntries(
          ['head', 'neck', 'shoulders', 'back', 'legs', 'hooves', 'topline', 'hindquarters'].map(r => [r, region]),
        ),
        gaitScores: { walk: region, trot: region, canter: region, gallop: region, gaiting: null },
        epigeneticModifiers: { positive: [], negative: [], hidden: [], dormant: [] },
      },
      horseIds,
    );
    entries.push({ showId: show.id, horseId: horse.id, userId: players[i].id, feePaid: 0 });
  }
  await prisma.showEntry.createMany({ data: entries });
  return show;
}

const ledgerOfShow = showId =>
  prisma.$queryRaw`SELECT * FROM "horse_prestige_events" WHERE "showId" = ${showId} ORDER BY "placement"`;

describe('settlement writes the Prestige Event Ledger (Equoria-jyf8c)', () => {
  it('a valid 5-horse, 5-owner show records every placing once, in the settlement', async () => {
    const show = await closedShow({ horses: 5, owners: 5 });
    await executeClosedShows({ body: { showIds: [show.id] } });

    const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    expect(results).toHaveLength(5);
    const rows = await ledgerOfShow(show.id);
    expect(rows.map(r => [r.placement, r.prestigeAwarded])).toEqual([
      [1, 10],
      [2, 6],
      [3, 4],
      [4, 0],
      [5, 0],
    ]);
    for (const row of rows) {
      const result = results.find(r => r.horseId === row.horseId);
      expect(row.placement).toBe(result.placement);
      expect(row).toMatchObject({
        prestigeValid: true,
        fieldSize: 5,
        distinctOwnerCount: 5,
        eventClass: 'regular',
        eventLevel: 1,
        discipline: 'Dressage',
        showType: 'ridden',
      });
      expect(row.settledAt.getTime()).toBe(result.runDate.getTime());
    }
    expect(await computeHorsePrestige(rows[0].horseId)).toBe(10);

    // A second run settles nothing again and writes no second award.
    await executeClosedShows({ body: { showIds: [show.id] } });
    expect(await ledgerOfShow(show.id)).toHaveLength(5);
  }, 120000);

  it('5 horses with 4 owners: placings and prizes resolve, Prestige is 0 for all', async () => {
    const show = await closedShow({ horses: 5, owners: 4 });
    await executeClosedShows({ body: { showIds: [show.id] } });

    expect(await prisma.competitionResult.count({ where: { showId: show.id } })).toBe(5);
    const rows = await ledgerOfShow(show.id);
    expect(rows).toHaveLength(5);
    expect(rows.every(r => r.prestigeValid === false && r.prestigeAwarded === 0 && r.distinctOwnerCount === 4)).toBe(
      true,
    );
  }, 120000);

  // Bible vol 13 (Parades "can support prestige") and no ruling excludes them:
  // Q-DESK-803 takes Prestige only from the club Showcase and Club Championship.
  // A Parade settles through the same per-entry transaction as a ridden show.
  it('a valid Parade records every placing once, as showType parade', async () => {
    const show = await closedParade();
    await executeClosedShows({ body: { showIds: [show.id] } });

    const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    expect(results).toHaveLength(5);
    const rows = await ledgerOfShow(show.id);
    expect(rows.map(r => [r.placement, r.prestigeAwarded])).toEqual([
      [1, 10],
      [2, 6],
      [3, 4],
      [4, 0],
      [5, 0],
    ]);
    for (const row of rows) {
      expect(row.placement).toBe(results.find(r => r.horseId === row.horseId).placement);
      expect(row).toMatchObject({
        showType: 'parade',
        discipline: 'Dressage',
        prestigeValid: true,
        fieldSize: 5,
        distinctOwnerCount: 5,
        eventClass: 'regular',
        eventLevel: 1,
      });
    }
    expect(await computeHorsePrestige(rows[0].horseId)).toBe(10);
  }, 120000);
});
