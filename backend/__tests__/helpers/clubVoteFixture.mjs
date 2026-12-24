/**
 * Clubs with a President vote, for the real-database club vote suites (Equoria-eg6wa.1).
 *
 * Every row belongs to a player made here and is removed by id, children first.
 */

import { randomBytes } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { createClubTx } from '../../modules/community/services/clubCreation.mjs';
import { settleScheduledPrunes } from '../../utils/notificationService.mjs';

const hour = 60 * 60 * 1000;

/**
 * @param {string} prefix starts every name this suite writes
 * @param {{ add: Function }} cleanup a tracker from createCleanupTracker
 */
export function clubVoteFixture(prefix, cleanup) {
  const userIds = [];
  const clubIds = [];
  const inClubs = () => ({ where: { clubId: { in: clubIds } } });
  const inVotes = () => ({ where: { election: { clubId: { in: clubIds } } } });

  cleanup.add(() => settleScheduledPrunes(), 'settleScheduledPrunes');
  cleanup.add(
    () => prisma.clubBallot.deleteMany({ where: { candidate: inVotes().where } }),
    'clubBallot',
  );
  cleanup.add(() => prisma.clubCandidate.deleteMany(inVotes()), 'clubCandidate');
  cleanup.add(() => prisma.clubElection.deleteMany(inClubs()), 'clubElection');
  cleanup.add(() => prisma.clubMembership.deleteMany(inClubs()), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');

  async function makePlayer(label) {
    const tag = randomBytes(5).toString('hex');
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${prefix}${label}${tag}`.slice(0, 30),
        email: `${prefix}-${label}-${tag}@test.local`,
        password: 'irrelevant-hash',
        firstName: 'Club',
        lastName: 'Player',
      },
    });
    userIds.push(user.id);
    return user;
  }

  /** A club led by a new president, with one new member per label: `{ club, president, ...members }`. */
  async function makeClub(...labels) {
    const players = { president: await makePlayer('president') };
    for (const label of labels) {
      players[label] = await makePlayer(label);
    }
    const club = await prisma.club.create({
      data: {
        name: `${prefix}-${randomBytes(5).toString('hex')}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'club vote test club',
        leaderId: players.president.id,
        members: {
          create: Object.entries(players).map(([label, player]) => ({
            userId: player.id,
            role: label === 'president' ? 'president' : 'member',
          })),
        },
      },
    });
    clubIds.push(club.id);
    return { club, ...players };
  }

  /**
   * A club as the Owner creates it (Equoria-nsgsk): no president, and here one new member per
   * label who joined since. `{ club, ...members }`.
   */
  async function makeClubWithoutPresident(...labels) {
    const club = await prisma.$transaction(tx =>
      createClubTx(tx, {
        name: `${prefix}-${randomBytes(5).toString('hex')}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'club without a president',
      }),
    );
    clubIds.push(club.id);
    const players = {};
    for (const label of labels) {
      players[label] = await makePlayer(label);
      await prisma.clubMembership.create({
        data: { clubId: club.id, userId: players[label].id, role: 'member' },
      });
    }
    return { club, ...players };
  }

  /**
   * A President vote, ended a minute ago unless `extra` says otherwise.
   *
   * @param {Array<[object, object[]]>} votes each candidate with the players who voted for them
   */
  async function makeVote(club, votes, extra = {}) {
    const election = await prisma.clubElection.create({
      data: {
        clubId: club.id,
        position: 'President',
        status: 'open',
        startsAt: new Date(Date.now() - 168 * hour),
        endsAt: new Date(Date.now() - 60_000),
        ...extra,
      },
    });
    for (const [player, voters] of votes) {
      await addCandidate(election, player, voters);
    }
    return election;
  }

  async function addCandidate(election, player, voters = []) {
    const candidate = await prisma.clubCandidate.create({
      data: { electionId: election.id, userId: player.id, statement: `I am ${player.username}` },
    });
    await addVotes(election, player, voters);
    return candidate;
  }

  async function addVotes(election, player, voters) {
    const { id: candidateId } = await prisma.clubCandidate.findUnique({
      where: { electionIdUserId: { electionId: election.id, userId: player.id } },
    });
    await prisma.clubBallot.createMany({
      data: voters.map(voter => ({ electionId: election.id, candidateId, voterId: voter.id })),
    });
  }

  /** Who holds the club, from both places it is written. */
  async function leadershipOf(club) {
    const memberships = await prisma.clubMembership.findMany({ where: { clubId: club.id } });
    const { leaderId } = await prisma.club.findUnique({ where: { id: club.id } });
    return {
      presidents: memberships.filter(m => m.role === 'president').map(m => m.userId),
      leaderId,
      roles: Object.fromEntries(memberships.map(m => [m.userId, m.role])),
    };
  }

  /** The club notices a player holds, oldest first. */
  async function noticesOf(player) {
    const rows = await prisma.notification.findMany({
      where: { userId: player.id },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(({ type, payload }) => ({ type, payload }));
  }

  const leaveClubNow = (club, player) =>
    prisma.clubMembership.deleteMany({ where: { clubId: club.id, userId: player.id } });

  const voteOf = election => prisma.clubElection.findUnique({ where: { id: election.id } });
  const runoffsOf = election =>
    prisma.clubElection.findMany({
      where: { runoffOfId: election.id },
      include: { candidates: { orderBy: { id: 'asc' } } },
    });

  return {
    makePlayer,
    makeClub,
    makeClubWithoutPresident,
    makeVote,
    addCandidate,
    addVotes,
    leadershipOf,
    noticesOf,
    leaveClubNow,
    voteOf,
    runoffsOf,
  };
}

/** Run a real controller with a minimal req/res double: `{ status, body }`. */
export async function callController(controller, req) {
  let status = 200;
  let body;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  await controller(req, res);
  return { status, body };
}
