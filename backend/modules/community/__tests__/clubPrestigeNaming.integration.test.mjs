/**
 * Naming a quarter's Prestige Clubs (Equoria-1zgbx.1; Q-DESK-777, 1064): three different members
 * with a Qualifier-or-higher placing, and among those results a win above Qualifier.
 *
 * Real database, no mocks. Every run is handed this file's own clubs. A show's result is a ledger
 * row, stored directly or, where the settlement's own words matter, by the settlement itself.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { registryBreedFor, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import logger from '../../../utils/logger.mjs';
import { settleScheduledPrunes } from '../../../utils/notificationService.mjs';
import { recordClassPrestigeTx } from '../../horses/index.mjs';
import { nameClubPrestigeQuarters } from '../services/clubPrestigeNaming.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const prefix = 'TestFixture-1zgbxNaming';
const rows = schemaRows(prefix);
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const horses = [];

// A run in the small hours, Eastern. The clocks go forward on March 14, 2027.
const inWinter = new Date('2027-02-10T12:00:00.000Z');
const aprilFirstNight = new Date('2027-04-01T09:40:00.000Z');
const nextNight = new Date('2027-04-02T09:40:00.000Z');
const won = '2027-Q1';

// Each result: which member's horse, in what class, placed where.
const earned = [
  [0, 'qualifier', 2],
  [1, 'qualifier', 3],
  [2, 'championship', 1],
];
const twoMembers = [
  [0, 'qualifier', 2],
  [1, 'championship', 1],
];

beforeAll(async () => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => settleScheduledPrunes(), 'prunes');
  cleanup.add(
    () => prisma.clubPrestigeQuarter.deleteMany({ where: { clubName: { startsWith: prefix } } }),
    'named quarters',
  );
  cleanup.add(() => rows.cleanUp(), 'rows');
  for (let i = 0; i < 5; i++) {
    horses.push(await rows.horse());
  }
}, 60_000);

afterEach(() => {
  jest.restoreAllMocks();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60_000);

const joinClub = (club, player) => prisma.clubMembership.create({ data: { clubId: club.id, userId: player.id } });

/** A club and its three members. */
async function makeClub() {
  const members = [await rows.player(), await rows.player(), await rows.player()];
  const club = await rows.club(members[0].id);
  for (const member of members) {
    await joinClub(club, member);
  }
  return { club, members };
}

/** A finished show of a class, as the game creates it. */
async function makeShow(eventClass, extra) {
  const event = eventClass !== 'regular' && {
    prestigeEventClass: eventClass,
    prestigeOccurrenceKey: rows.name(),
    ...(await registryBreedFor(eventClass)),
  };
  return rows.show({ ...event, ...extra });
}

/** One result of its own show. `clubs`: the owner's clubs that night, longest membership first. */
async function addResult(clubs, owner, eventClass, placement, { horse = horses[0], ...extra } = {}) {
  const { id: showId } = await makeShow(eventClass);
  await prisma.horsePrestigeEvent.create({
    data: {
      horseId: horse.id,
      showId,
      discipline: 'Dressage',
      showType: 'ridden',
      eventClass,
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      placement,
      prestigeValid: true,
      placementBase: 0,
      fieldWeight: 1,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: 0,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 0,
      prestigeAwarded: 0,
      rulesVersion: 'test',
      settledAt: inWinter,
      runOwnerId: owner.id,
      runOwnerClubIds: clubs.map(club => club.id),
      ranAt: inWinter,
      ...extra,
    },
    select: { id: true },
  });
  return showId;
}

async function addResults({ club, members }, results, extra) {
  for (const [member, eventClass, placement] of results) {
    await addResult([club], members[member], eventClass, placement, extra);
  }
}

/** A club that has earned the quarter its results ran in. */
async function earningClub(extra) {
  const made = await makeClub();
  await addResults(made, earned, extra);
  return made;
}

const run = (now, ...clubs) => nameClubPrestigeQuarters({ now, clubIds: clubs.map(club => club.id) });

/** What was named for these clubs, as [club id, quarter]. */
async function quartersOf(...clubs) {
  const named = await prisma.clubPrestigeQuarter.findMany({
    where: { clubId: { in: clubs.map(club => club.id) } },
    orderBy: [{ clubId: 'asc' }, { quarter: 'asc' }],
    select: { clubId: true, quarter: true },
  });
  return named.map(({ clubId, quarter }) => [clubId, quarter]);
}

const byPlayer = (a, b) => (a.userId < b.userId ? -1 : 1);

/** Every Club Prestige notice of these players: who, and what it says. */
async function noticesOf(players) {
  const notices = await prisma.notification.findMany({
    where: { userId: { in: players.map(player => player.id) }, type: 'clubPrestigeNamed' },
    select: { userId: true, payload: true },
  });
  return notices.toSorted(byPlayer);
}

const oneNoticeEach = (club, players, months = 'January to March 2027') =>
  players
    .map(({ id }) => ({ userId: id, payload: { clubId: club.id, clubName: club.name, months } }))
    .toSorted(byPlayer);

describe('which clubs are named', () => {
  it('names a club for a Qualifier 2nd, a Qualifier 3rd and a Championship win of three members', async () => {
    const { club, members } = await earningClub();
    expect(await run(aprilFirstNight, club)).toEqual({ named: 1 });

    const stored = await prisma.clubPrestigeQuarter.findMany({
      where: { clubId: club.id },
      omit: { evidence: false },
    });
    expect(stored).toEqual([
      {
        id: expect.any(Number),
        clubId: club.id,
        clubName: club.name,
        quarter: won,
        evidence: earned.map(([member, eventClass, placement]) => ({
          showId: expect.any(Number),
          horseId: horses[0].id,
          eventClass,
          placement,
          runOwnerId: members[member].id,
        })),
        rulesVersion: 'quarter.1',
        closesAt: new Date('2027-07-01T04:00:00.000Z'),
        namedAt: aprilFirstNight,
      },
    ]);
    expect(await noticesOf(members)).toEqual(oneNoticeEach(club, members));
  });

  const onlyQualifierWins = [
    [0, 'qualifier', 1],
    [1, 'championship', 2],
    [2, 'seasonalChampionship', 3],
  ];
  it.each([
    ['two members with ten placings', Array(5).fill(twoMembers).flat()],
    ['three members whose only win is in a Qualifier', onlyQualifierWins],
    ['a third member who placed 4th', [...twoMembers, [2, 'championship', 4]]],
    ['a third member who won a regular show', [...twoMembers, [2, 'regular', 1]]],
    ['a third member who won a theme show', [...twoMembers, [2, 'seasonalEvent', 1]]],
  ])('does not name a club for %s', async (_label, results) => {
    const made = await makeClub();
    await addResults(made, results);
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
    expect(await quartersOf(made.club)).toEqual([]);
    expect(await noticesOf(made.members)).toEqual([]);
  });

  it('counts nothing from an invalid field', async () => {
    const made = await makeClub();
    await addResults(made, twoMembers);
    await addResult([made.club], made.members[2], 'championship', 1, { prestigeValid: false });
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
  });

  it('credits only the club the owner had been in longest', async () => {
    const older = await makeClub();
    const newer = await makeClub();
    await addResults(older, twoMembers);
    await addResults(newer, twoMembers);
    await addResult([older.club, newer.club], await rows.player(), 'qualifier', 3);
    expect(await run(aprilFirstNight, older.club, newer.club)).toEqual({ named: 1 });
    expect(await quartersOf(older.club, newer.club)).toEqual([[older.club.id, won]]);
  });

  it('counts a result with no clubs, or none recorded, for no one', async () => {
    const made = await makeClub();
    await addResults(made, twoMembers);
    await addResult([], made.members[2], 'championship', 1);
    const showId = await addResult([], made.members[2], 'championship', 1);
    await prisma.$executeRaw`
      UPDATE "horse_prestige_events" SET "runOwnerClubIds" = NULL WHERE "showId" = ${showId}`;
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
  });

  it('is not changed by leaving, rejoining or selling the horse after the show', async () => {
    const { club, members } = await makeClub();
    const [stays, leaves, rejoins] = members;
    const [buyer, joinedSince] = [await rows.player(), await rows.player()];
    const horse = await rows.horse({ userId: stays.id });
    await addResult([club], stays, 'championship', 1, { horse });
    await addResult([club], leaves, 'qualifier', 2);
    await addResult([club], rejoins, 'qualifier', 3);

    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    await prisma.clubMembership.deleteMany({
      where: { clubId: club.id, userId: { in: [leaves.id, rejoins.id] } },
    });
    await joinClub(club, rejoins);
    await joinClub(club, joinedSince);

    expect(await run(aprilFirstNight, club)).toEqual({ named: 1 });
    // The members of today are told, whoever earned it.
    expect(await noticesOf([...members, buyer, joinedSince])).toEqual(
      oneNoticeEach(club, [stays, rejoins, joinedSince]),
    );
  });
});

describe('results as the settlement writes them', () => {
  /** Pay a whole show: the club's three members first, then other players' horses. */
  async function settle(show, { club, members }, { ranAt, settledAt = ranAt, others = 2 }) {
    const owners = [...members];
    for (let i = 0; i < others; i++) {
      owners.push(await rows.player());
    }
    const field = owners.map((owner, i) => ({
      horseId: horses[i].id,
      ownerId: owner.id,
      placement: i + 1,
      runOwnerId: owner.id,
      runOwnerClubIds: i < members.length ? [club.id] : [],
      ranAt: ranAt.toISOString(),
    }));
    const facts = { id: show.id, discipline: 'Dressage', showType: 'ridden', levelMin: 1 };
    await prisma.$transaction(tx => recordClassPrestigeTx(tx, { show: facts, field, settledAt }), {
      timeout: 30_000,
    });
  }

  it('counts a show for the quarter it ran in, on the first run after it is paid', async () => {
    const made = await makeClub();
    const show = await makeShow('championship');
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });

    // 11:30 at night on March 31, Eastern: already April in UTC.
    await settle(show, made, {
      ranAt: new Date('2027-04-01T03:30:00.000Z'),
      settledAt: new Date('2027-04-02T07:00:00.000Z'),
    });
    expect(await run(nextNight, made.club)).toEqual({ named: 1 });
    expect(await quartersOf(made.club)).toEqual([[made.club.id, won]]);
  });

  it('counts a show run at 3:00 on April 1 for the new quarter', async () => {
    const made = await makeClub();
    await settle(await makeShow('championship'), made, { ranAt: new Date('2027-04-01T07:00:00.000Z') });
    expect(await run(nextNight, made.club)).toEqual({ named: 0 });
    expect(await run(new Date('2027-07-01T09:40:00.000Z'), made.club)).toEqual({ named: 1 });
    expect(await quartersOf(made.club)).toEqual([[made.club.id, '2027-Q2']]);
    expect(await noticesOf(made.members)).toEqual(oneNoticeEach(made.club, made.members, 'April to June 2027'));
  });

  it.each(['regular', 'showcase', 'championship'])('counts nothing from a %s club show', async clubShowKind => {
    const made = await makeClub();
    const show = await makeShow('regular', { createdByClubId: made.club.id, clubShowKind });
    await settle(show, made, { ranAt: inWinter });
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
  });

  it('counts nothing from a Championship with four horses', async () => {
    const made = await makeClub();
    await settle(await makeShow('championship'), made, { ranAt: inWinter, others: 1 });
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
  });

  it('waits for a show that is still paying its prizes', async () => {
    const made = await makeClub();
    const show = await makeShow('championship', { stagedOrdering: [{ placement: 5 }] });
    await settle(show, made, { ranAt: inWinter });
    expect(await run(aprilFirstNight, made.club)).toEqual({ named: 0 });
    expect(await noticesOf(made.members)).toEqual([]);

    await prisma.$executeRaw`UPDATE "shows" SET "stagedOrdering" = NULL WHERE "id" = ${show.id}`;
    expect(await run(nextNight, made.club)).toEqual({ named: 1 });
  });
});

describe('once each and for good', () => {
  it('names once when run twice, and when two runs meet', async () => {
    const again = await earningClub();
    expect(await run(aprilFirstNight, again.club)).toEqual({ named: 1 });
    // A later payout for the same quarter adds nothing either.
    await addResults(again, earned);
    expect(await run(nextNight, again.club)).toEqual({ named: 0 });

    // Both runs have judged the club and queue on its row before either can write.
    const raced = await earningClub();
    const answers = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${raced.club.id} FOR UPDATE`,
      [() => run(aprilFirstNight, raced.club), () => run(aprilFirstNight, raced.club)],
    );
    expect(answers.map(({ named }) => named).toSorted()).toEqual([0, 1]);

    for (const { club, members } of [again, raced]) {
      expect(await quartersOf(club)).toEqual([[club.id, won]]);
      expect(await noticesOf(members)).toEqual(oneNoticeEach(club, members));
    }
  }, 60_000);

  it('leaves no row when a notice fails, names the other clubs, and does both the next night', async () => {
    const failing = await earningClub();
    const other = await earningClub();
    const lastMember = failing.members.toSorted((a, b) => (a.id < b.id ? -1 : 1)).at(-1);

    // The last notice waits for this player's row, and there the database ends that statement.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${lastMember.id} FOR UPDATE`,
    );
    const outcome = run(aprilFirstNight, failing.club, other.club).catch(error => error);
    try {
      await barrier.waitForQueued(1);
      await barrierClient.$queryRaw`
        SELECT pg_cancel_backend(pid) FROM pg_stat_activity
        WHERE ${barrier.pid}::int = ANY (pg_blocking_pids(pid))`;
      expect(await outcome).toBeInstanceOf(AggregateError);
    } finally {
      await barrier.release();
    }

    const { errors, message } = await outcome;
    expect(errors).toHaveLength(1);
    expect(message).toContain(`club ${failing.club.id}, ${won}`);
    expect(await noticesOf(failing.members)).toEqual([]);
    expect(await quartersOf(failing.club, other.club)).toEqual([[other.club.id, won]]);

    expect(await run(nextNight, failing.club, other.club)).toEqual({ named: 1 });
    expect(await quartersOf(failing.club)).toEqual([[failing.club.id, won]]);
    for (const { club, members } of [failing, other]) {
      expect(await noticesOf(members)).toEqual(oneNoticeEach(club, members));
    }
  }, 60_000);

  it('skips a removed club, and a club removed after its naming keeps its row and name', async () => {
    const removed = await earningClub();
    const kept = await earningClub();
    await prisma.club.delete({ where: { id: removed.club.id } });
    expect(await run(aprilFirstNight, removed.club, kept.club)).toEqual({ named: 1 });
    expect(await noticesOf(removed.members)).toEqual([]);

    await prisma.club.delete({ where: { id: kept.club.id } });
    expect(await run(nextNight, removed.club, kept.club)).toEqual({ named: 0 });
    expect(
      await prisma.clubPrestigeQuarter.findMany({
        where: { clubName: { in: [removed.club.name, kept.club.name] } },
        select: { clubId: true, clubName: true, quarter: true },
      }),
    ).toEqual([{ clubId: null, clubName: kept.club.name, quarter: won }]);
  });
});

describe('which quarters are judged, and until when a pennant can be made', () => {
  // Midnight Eastern is 05:00 UTC in winter and 04:00 in summer.
  it.each([
    ['2026-Q4', '2026-11-10T12:00:00Z', '2027-01-01T10:40:00Z', '2027-04-01T04:00:00.000Z'],
    ['2027-Q2', '2027-05-10T12:00:00Z', '2027-07-01T09:40:00Z', '2027-10-01T04:00:00.000Z'],
    ['2027-Q3', '2027-08-10T12:00:00Z', '2027-10-01T09:40:00Z', '2028-01-01T05:00:00.000Z'],
  ])('closes %s when the next quarter ends', async (quarter, ranAt, now, closesAt) => {
    const { club } = await earningClub({ ranAt: new Date(ranAt) });
    expect(await run(new Date(now), club)).toEqual({ named: 1 });
    expect(
      await prisma.clubPrestigeQuarter.findMany({
        where: { clubId: club.id },
        select: { quarter: true, closesAt: true },
      }),
    ).toEqual([{ quarter, closesAt: new Date(closesAt) }]);
  });

  it('names a club of the quarter before last, and reports once that its time is already over', async () => {
    const errors = jest.spyOn(logger, 'error');
    const { club, members } = await earningClub();
    expect(await run(new Date('2027-07-01T09:40:00.000Z'), club)).toEqual({ named: 1 });
    expect(await run(new Date('2027-07-02T09:40:00.000Z'), club)).toEqual({ named: 0 });
    expect(await noticesOf(members)).toEqual(oneNoticeEach(club, members));
    expect(errors.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining(`club ${club.id} was named for ${won} after`),
    ]);
  });

  it('names nobody for a quarter three back, and reports a result that arrived too late', async () => {
    const errors = jest.spyOn(logger, 'error');
    const { club, members } = await makeClub();
    const now = new Date('2027-10-01T09:40:00.000Z');
    const hoursAgo = hours => new Date(now.getTime() - hours * 3_600_000);
    await addResult([club], members[0], 'qualifier', 2, { createdAt: hoursAgo(31) });
    await addResult([club], members[1], 'qualifier', 3, { createdAt: hoursAgo(31) });
    expect(await run(now, club)).toEqual({ named: 0 });
    expect(errors).not.toHaveBeenCalled();

    const late = await addResult([club], members[2], 'championship', 1, { createdAt: hoursAgo(29) });
    expect(await run(now, club)).toEqual({ named: 0 });
    expect(await quartersOf(club)).toEqual([]);
    expect(errors.mock.calls.map(([message]) => message)).toEqual([expect.stringMatching(`too late.*: ${late}$`)]);
  });

  it('names nobody while the quarter is still running', async () => {
    const { club } = await earningClub();
    expect(await run(new Date('2027-04-01T03:59:59.999Z'), club)).toEqual({ named: 0 });
  });
});
