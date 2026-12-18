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
import { createClubShow } from '../shows/clubShowService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { computeHorsePrestige } from '../../horses/index.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];
const userIds = [];
const clubIds = [];

cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
cleanup.add(async () => {
  await releaseShowEscrow(showIds);
  // Ledger rows cascade with the show.
  await prisma.show.deleteMany({ where: { id: { in: showIds } } });
}, 'show');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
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

async function makeOwners(count) {
  const players = [];
  for (let i = 0; i < count; i++) {
    players.push(await makeOwner());
  }
  return players;
}

/** A closed show with `horses` entrants spread over `owners` players. */
async function closedShow({ horses, owners }) {
  const players = await makeOwners(owners);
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
  await enterField(show, players, horses);
  return show;
}

/**
 * A closed club show of `kind` (regular, showcase or championship), created by
 * the real club show service for a club whose president is the first owner, with
 * the same field as closedShow. The service opens it for a week; the test closes
 * it an hour ago, as the overnight run finds it.
 */
async function closedClubShow({ kind, horses, owners }) {
  const players = await makeOwners(owners);
  const club = await prisma.club.create({
    data: {
      name: `TestFixture-jyf8c-club-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'jyf8c club show Prestige test club',
      leaderId: players[0].id,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.create({ data: { clubId: club.id, userId: players[0].id, role: 'president' } });
  const created = await createClubShow({
    clubId: club.id,
    userId: players[0].id,
    name: `TestFixture-jyf8c-${kind}-${uid()}`,
    discipline: 'Dressage',
    level: 1,
    entryFee: 0,
    kind,
  });
  showIds.push(created.id);
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.update({
    where: { id: created.id },
    data: { runDate: pastClose, closeDate: pastClose },
  });
  expect(show.clubShowKind).toBe(kind);
  await enterField(show, players, horses);
  return show;
}

/** Enter `horses` horses spread over `players`, strongest first. */
async function enterField(show, players, horses) {
  const owners = players.length;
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
        strength: band,
      },
      horseIds,
    );
    entries.push({ showId: show.id, horseId: horse.id, userId: player.id, feePaid: 0 });
  }
  await prisma.showEntry.createMany({ data: entries });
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

/** A ledger row without the ids and times that differ between two shows. */
const prestigeOf = row => ({
  placement: row.placement,
  discipline: row.discipline,
  showType: row.showType,
  eventClass: row.eventClass,
  eventLevel: row.eventLevel,
  fieldSize: row.fieldSize,
  distinctOwnerCount: row.distinctOwnerCount,
  prestigeValid: row.prestigeValid,
  placementBase: row.placementBase,
  fieldWeight: row.fieldWeight === null ? null : String(row.fieldWeight),
  levelWeight: String(row.levelWeight),
  eventClassWeight: String(row.eventClassWeight),
  basePrestige: row.basePrestige,
  repeatWinBonus: row.repeatWinBonus,
  streakBefore: row.streakBefore,
  streakAfter: row.streakAfter,
  prestigeAwarded: row.prestigeAwarded,
  rulesVersion: row.rulesVersion,
});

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

  // Bible vol 13 (Parades "can support prestige") and no ruling excludes them.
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

// Q-DESK-803 says the club Showcase and Club Championship "change no scoring or
// Prestige rules". Orchestrator reading (2026-12-17, from that question's own
// context): club shows of every kind earn Horse Prestige under exactly the same
// rules as any other show of their type. They are not excluded from Prestige.
describe('club shows earn Prestige by the same rules as any show (Q-DESK-803)', () => {
  it.each(['regular', 'showcase', 'championship'])(
    'a valid 5-horse, 5-owner %s club show writes the same ledger rows as a non-club show',
    async kind => {
      const clubShow = await closedClubShow({ kind, horses: 5, owners: 5 });
      const plainShow = await closedShow({ horses: 5, owners: 5 });
      await executeClosedShows({ body: { showIds: [clubShow.id, plainShow.id] } });

      const clubResults = await prisma.competitionResult.findMany({ where: { showId: clubShow.id } });
      expect(clubResults).toHaveLength(5);
      const clubRows = await ledgerOfShow(clubShow.id);
      expect(clubRows.map(r => [r.placement, r.prestigeAwarded])).toEqual([
        [1, 10],
        [2, 6],
        [3, 4],
        [4, 0],
        [5, 0],
      ]);
      for (const row of clubRows) {
        expect(row.placement).toBe(clubResults.find(r => r.horseId === row.horseId).placement);
        expect(row).toMatchObject({
          prestigeValid: true,
          fieldSize: 5,
          distinctOwnerCount: 5,
          eventClass: 'regular',
          eventLevel: 1,
          discipline: 'Dressage',
          showType: 'ridden',
        });
      }
      expect((await ledgerOfShow(plainShow.id)).map(prestigeOf)).toEqual(clubRows.map(prestigeOf));
      expect(await computeHorsePrestige(clubRows[0].horseId)).toBe(10);
    },
    180000,
  );

  it.each(['regular', 'showcase', 'championship'])(
    'a %s club show with 5 horses over 4 owners is not Prestige-valid: every row is 0, as at a non-club show',
    async kind => {
      const clubShow = await closedClubShow({ kind, horses: 5, owners: 4 });
      const plainShow = await closedShow({ horses: 5, owners: 4 });
      await executeClosedShows({ body: { showIds: [clubShow.id, plainShow.id] } });

      expect(await prisma.competitionResult.count({ where: { showId: clubShow.id } })).toBe(5);
      const clubRows = await ledgerOfShow(clubShow.id);
      expect(clubRows).toHaveLength(5);
      expect(
        clubRows.every(r => r.prestigeValid === false && r.prestigeAwarded === 0 && r.distinctOwnerCount === 4),
      ).toBe(true);
      expect((await ledgerOfShow(plainShow.id)).map(prestigeOf)).toEqual(clubRows.map(prestigeOf));
    },
    180000,
  );
});
