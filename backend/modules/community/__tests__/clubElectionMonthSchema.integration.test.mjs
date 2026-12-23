/**
 * The month of a vote the game opens by itself (Equoria-0p4lt, for Equoria-eg6wa): one per club
 * and month, held by the real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltVote');
let club;
let otherClub;
beforeAll(async () => {
  const leader = await rows.player();
  club = await rows.club(leader.id);
  otherClub = await rows.club(leader.id);
});
afterAll(() => rows.cleanUp(), 60000);

const addVote = (clubId, extra = {}) =>
  prisma.clubElection.create({
    data: { clubId, position: 'president', status: 'closed', startsAt: at, endsAt: at, ...extra },
  });

describe('the month of an automatic vote', () => {
  it.each([['2027-1'], ['2027-13'], ['2027-00'], ['2027-01-01'], ['']])('refuses "%s"', async automaticMonth => {
    expect(await prismaRejectionOf(addVote(club.id, { automaticMonth }))).toBe(
      '23514 on ClubElection_automaticMonth_check',
    );
  });

  it('opens once in a club, and in every club', async () => {
    const automaticMonth = '2027-01';
    await addVote(club.id, { automaticMonth });
    expect(await prismaRejectionOf(addVote(club.id, { automaticMonth }))).toBe('P2002 on automaticMonth+clubId');
    expect(await prismaRejectionOf(addVote(otherClub.id, { automaticMonth }))).toBe(accepted);
    expect(await prismaRejectionOf(addVote(club.id, { automaticMonth: '2027-12' }))).toBe(accepted);
  });

  it('a club may have any number of votes with no month', async () => {
    const votes = [await addVote(club.id), await addVote(club.id)];
    expect(
      await prisma.clubElection.findMany({
        where: { id: { in: votes.map(({ id }) => id) } },
        select: { automaticMonth: true },
      }),
    ).toEqual([{ automaticMonth: null }, { automaticMonth: null }]);
  });

  it('is left out of every whole vote row', async () => {
    const created = await addVote(club.id, { automaticMonth: '2027-06' });
    const read = await prisma.clubElection.findUnique({ where: { id: created.id } });
    const { elections } = await prisma.club.findUnique({ where: { id: club.id }, include: { elections: true } });
    for (const vote of [created, read, elections.find(({ id }) => id === created.id)]) {
      expect(vote.id).toBe(created.id);
      expect(Object.keys(vote)).not.toContain('automaticMonth');
    }
  });

  it('the server before this change still opens a vote', async () => {
    // Exactly the columns the earlier code names.
    const [vote] = await prisma.$queryRaw`
      INSERT INTO "ClubElection" ("clubId", "position", "status", "startsAt", "endsAt")
      VALUES (${club.id}, 'president', 'closed', NOW(), NOW()) RETURNING "automaticMonth"`;
    expect(vote).toEqual({ automaticMonth: null });
  });
});
