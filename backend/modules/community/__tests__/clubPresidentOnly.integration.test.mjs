/**
 * A club has a president and members only (Equoria-82i2l).
 *
 * Owner rulings 2026-12-22: Q-DESK-1003 ("Clubs should only have a president"),
 * Q-DESK-1008 ("there are no officers"), Q-DESK-1011 ("no officers"), and
 * Q-DESK-1002 (nobody starts a club vote by hand).
 *
 * Real database and real routes, no mocks. The migration's own statements run
 * on temporary copies of the two tables, inside a transaction that is rolled
 * back, so no other row is read, locked or changed.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-82i2l';
const uid = () => randomBytes(5).toString('hex');
const msPerDay = 24 * 60 * 60 * 1000;
const roleCheck = 'ClubMembership_role_president_or_member';
const refusedByCheck = { message: expect.stringContaining(roleCheck) };

const players = {};
let club;
const cleanup = createCleanupTracker();

async function createPlayer(label) {
  const tag = uid();
  return prisma.user.create({
    data: {
      emailVerified: true,
      username: `82i2l-${label}-${tag}`.slice(0, 30),
      email: `${prefix}-${label}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Club',
      lastName: 'Player',
    },
  });
}

async function post(path, player, body) {
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

beforeAll(async () => {
  const userIds = () => Object.values(players).map(p => p.id);
  const inClub = () => ({ where: { clubId: club?.id ?? -1 } });
  cleanup.add(() => prisma.show.deleteMany({ where: { createdByClubId: club?.id ?? -1 } }), 'show');
  cleanup.add(() => prisma.clubElection.deleteMany(inClub()), 'clubElection');
  cleanup.add(() => prisma.clubMembership.deleteMany(inClub()), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: club?.id ?? -1 } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'user');

  for (const label of ['president', 'member', 'joiner']) {
    players[label] = await createPlayer(label);
  }
  club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'president only test club',
      leaderId: players.president.id,
      members: {
        create: [
          { userId: players.president.id, role: 'president' },
          { userId: players.member.id, role: 'member' },
        ],
      },
    },
  });
}, 60000);

afterAll(() => cleanup.run(), 30000);

const roleOf = async player =>
  (await prisma.clubMembership.findFirst({ where: { clubId: club.id, userId: player.id } }))?.role;

describe('the officer role cannot be stored (Q-DESK-1003, 1008, 1011)', () => {
  it('a new membership cannot be an officer', async () => {
    await expect(
      prisma.clubMembership.create({ data: { clubId: club.id, userId: players.joiner.id, role: 'officer' } }),
    ).rejects.toMatchObject(refusedByCheck);
    expect(await roleOf(players.joiner)).toBeUndefined();
  });

  it('a member cannot be made an officer', async () => {
    await expect(
      prisma.clubMembership.updateMany({
        where: { clubId: club.id, userId: players.member.id },
        data: { role: 'officer' },
      }),
    ).rejects.toMatchObject(refusedByCheck);
    expect(await roleOf(players.member)).toBe('member');
  });
});

describe('only the president acts for the club', () => {
  it.each([
    ['a Parade', { showType: 'parade' }],
    ['a regular show', { kind: 'regular' }],
    ['a Showcase', { kind: 'showcase' }],
    ['a Championship', { kind: 'championship' }],
  ])('a member cannot create %s: 403, and nothing is spent', async (_what, choice) => {
    const res = await post('/api/v1/shows/club', players.member, {
      clubId: club.id,
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      entryFee: 0,
      ...choice,
    });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('notClubPresident');
    expect(res.body.message).toBe("Only the club's president can create a club show.");
    expect(await prisma.show.count({ where: { createdByClubId: club.id } })).toBe(0);
    const { treasuryBalance } = await prisma.club.findUnique({
      where: { id: club.id },
      select: { treasuryBalance: true },
    });
    expect(treasuryBalance).toBe(100_000);
  });
});

describe('nobody starts a club vote by hand (Q-DESK-1002)', () => {
  it.each(['president', 'member'])('the %s gets a 404 and no vote is written', async label => {
    const res = await post(`/api/v1/clubs/${club.id}/elections`, players[label], {
      position: 'Officer',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: new Date(Date.now() + msPerDay).toISOString(),
    });

    expect(res.status).toBe(404);
    expect(await prisma.clubElection.count({ where: { clubId: club.id } })).toBe(0);
  });
});

describe('the migration', () => {
  class RollBack extends Error {}

  const statements = () =>
    readFileSync(
      new URL(
        '../../../../packages/database/prisma/migrations/20261223190000_club_president_and_members_only/migration.sql',
        import.meta.url,
      ),
      'utf8',
    )
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map(s => s.trim())
      .filter(Boolean);

  /** Runs `work` on temporary copies (without checks) that hide the real tables, then rolls back. */
  async function onCopies(work) {
    await prisma
      .$transaction(
        async tx => {
          for (const table of ['ClubMembership', 'ClubElection']) {
            await tx.$executeRawUnsafe(
              `CREATE TEMP TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS) ON COMMIT DROP`,
            );
          }
          await work(tx);
          throw new RollBack();
        },
        { timeout: 30_000 },
      )
      .catch(error => {
        if (!(error instanceof RollBack)) {
          throw error;
        }
      });
  }

  const rowsOf = (tx, table) =>
    tx.$queryRawUnsafe(`SELECT to_jsonb(t) AS "row" FROM pg_temp."${table}" t ORDER BY t."id"`);

  it('makes officers members once, ends open votes without a result, and changes nothing else', async () => {
    await onCopies(async tx => {
      // A database whose clock reads 14 hours ahead of UTC, the zone the columns hold.
      await tx.$executeRawUnsafe("SET LOCAL TIME ZONE 'Pacific/Kiritimati'");
      await tx.$executeRawUnsafe(`
        INSERT INTO pg_temp."ClubMembership" ("id", "clubId", "userId", "role", "joinedAt") VALUES
          (1, 1, 'a', 'president', '2026-01-01'), (2, 1, 'b', 'officer', '2026-01-02'),
          (3, 1, 'c', 'officer', '2026-01-03'), (4, 1, 'd', 'member', '2026-01-04'),
          (5, 2, 'b', 'president', '2026-01-05'), (6, 2, 'a', 'officer', '2026-01-06')`);
      const now = Date.now();
      const day = days => new Date(now + days * msPerDay).toISOString().slice(0, 23);
      await tx.$executeRawUnsafe(`
        INSERT INTO pg_temp."ClubElection"
          ("id", "clubId", "position", "status", "startsAt", "endsAt", "outcome", "winnerCandidateId") VALUES
          (1, 1, 'Officer', 'open', '${day(-1)}', '${day(6)}', NULL, NULL),
          (2, 1, 'President', 'upcoming', '${day(1)}', '${day(8)}', NULL, NULL),
          (3, 2, 'Treasurer', 'open', '${day(-9)}', '${day(-2)}', NULL, NULL),
          (4, 2, 'President', 'closed', '${day(-20)}', '${day(-13)}', 'won', 77),
          (5, 2, 'President', 'closed', '${day(-1)}', '${day(5)}', NULL, NULL)`);
      const members = (await rowsOf(tx, 'ClubMembership')).map(r => r.row);
      const votes = (await rowsOf(tx, 'ClubElection')).map(r => r.row);

      const [toMembers, endVotes, addCheck, ...rest] = statements();
      expect(rest).toEqual([]);
      expect(await tx.$executeRawUnsafe(toMembers)).toBe(3);
      expect(await tx.$executeRawUnsafe(endVotes)).toBe(3);
      await tx.$executeRawUnsafe(addCheck);

      const membersAfter = (await rowsOf(tx, 'ClubMembership')).map(r => r.row);
      expect(membersAfter).toEqual(
        members.map(row => ({ ...row, role: row.role === 'officer' ? 'member' : row.role })),
      );

      const votesAfter = (await rowsOf(tx, 'ClubElection')).map(r => r.row);
      expect(votesAfter).toEqual(
        votes.map((row, i) => ({
          ...row,
          status: 'closed',
          // Only a vote that was still to end ends now, so News never calls it open.
          endsAt: i < 2 ? votesAfter[i].endsAt : row.endsAt,
        })),
      );
      for (const vote of votesAfter.slice(0, 2)) {
        expect(Math.abs(Date.parse(`${vote.endsAt}Z`) - now)).toBeLessThan(60_000);
      }

      // A second run changes nothing.
      expect(await tx.$executeRawUnsafe(toMembers)).toBe(0);
      expect(await tx.$executeRawUnsafe(endVotes)).toBe(0);
      await expect(
        tx.$executeRawUnsafe('UPDATE pg_temp."ClubMembership" SET "role" = \'officer\' WHERE "id" = 4'),
      ).rejects.toMatchObject(refusedByCheck);
    });
  });
});
// title probe
