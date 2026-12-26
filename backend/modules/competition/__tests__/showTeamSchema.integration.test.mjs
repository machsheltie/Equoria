/**
 * What the database itself refuses about a team show's teams and their places (Equoria-sanaf, for
 * Equoria-t6jpd.2; Q-DESK-1018 to 1020, 1070 to 1073). Real rows, no feature code: none exists yet.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, foreignKeyRefusing, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-sanafTeam');
afterAll(() => rows.cleanUp(), 60000);

const teamCheck = '23514 on show_entries_team_check';
const teamKey = 'show_entries_teamId_showId_fkey';

const makeTeam = (show, club, extra = {}) =>
  prisma.showTeam.create({
    data: { showId: show.id, clubId: club.id, clubName: club.name, teamNumber: 1, ...extra },
  });

/** Enter a new horse of `player` in `show`, in a team when `place` names one. */
async function enter(show, player, place = {}) {
  const horse = await rows.horse({ userId: player.id });
  return prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: player.id, ...place } });
}

/** A show with one team of a new club, and as many players as asked. */
async function teamShow(playerCount = 1) {
  const players = [];
  for (let i = 0; i < playerCount; i += 1) {
    players.push(await rows.player());
  }
  const club = await rows.club(players[0].id);
  const show = await rows.show({ status: 'open' });
  return { players, club, show, team: await makeTeam(show, club) };
}

describe('a place in a team', () => {
  it('takes each of the six parts, each once', async () => {
    const { players, show, team } = await teamShow(6);
    const parts = ['charge', 'ring', 'turn', 'firstLap', 'turningPosts', 'lastLap'];
    for (const [i, teamPart] of parts.entries()) {
      expect(await enter(show, players[i], { teamId: team.id, teamPart })).toMatchObject({ teamPart });
    }
    const again = enter(show, await rows.player(), { teamId: team.id, teamPart: 'charge' });
    expect(await prismaRejectionOf(again)).toBe('P2002 on teamId+teamPart');
  }, 30000);

  it.each([
    ['a part without a team', () => ({ teamPart: 'charge' })],
    ['a team without a part', team => ({ teamId: team.id })],
    ['a part the game does not have', team => ({ teamId: team.id, teamPart: 'gallop' })],
  ])('refuses %s', async (_label, placeIn) => {
    const { players, show, team } = await teamShow();
    expect(await prismaRejectionOf(enter(show, players[0], placeIn(team)))).toBe(teamCheck);
  });

  it('refuses one player a second place in the same show, in their team or another', async () => {
    const { players, club, show, team } = await teamShow();
    const second = await makeTeam(show, club, { teamNumber: 2 });
    await enter(show, players[0], { teamId: team.id, teamPart: 'charge' });
    for (const { id: teamId } of [team, second]) {
      const again = enter(show, players[0], { teamId, teamPart: 'ring' });
      expect(await prismaRejectionOf(again)).toBe('P2002 on showId+userId');
    }

    const other = await rows.show();
    const { id: teamId } = await makeTeam(other, club);
    expect(await prismaRejectionOf(enter(other, players[0], { teamId, teamPart: 'charge' }))).toBe(accepted);
  });

  it('leaves an ordinary show open to several horses of one player', async () => {
    const [player, show] = [await rows.player(), await rows.show()];
    for (let i = 0; i < 3; i += 1) {
      expect(await prismaRejectionOf(enter(show, player))).toBe(accepted);
    }
  });

  it('refuses a team of another show', async () => {
    const { players, team } = await teamShow();
    const place = { teamId: team.id, teamPart: 'charge' };
    expect(await foreignKeyRefusing(enter(await rows.show(), players[0], place))).toBe(teamKey);
  });
});

describe('a team', () => {
  it("is numbered from 1, each of a club's numbers once per show", async () => {
    const { club, show } = await teamShow();
    expect(await prismaRejectionOf(makeTeam(show, club))).toBe('P2002 on clubId+showId+teamNumber');
    expect(await prismaRejectionOf(makeTeam(show, club, { teamNumber: 0 }))).toBe(
      '23514 on show_teams_teamNumber_check',
    );
    expect(await prismaRejectionOf(makeTeam(show, club, { teamNumber: 2 }))).toBe(accepted);
    const rival = await rows.club((await rows.player()).id);
    expect(await prismaRejectionOf(makeTeam(show, rival))).toBe(accepted);
    expect(await prismaRejectionOf(makeTeam(await rows.show(), club))).toBe(accepted);
  });

  it('needs a real show and a real club', async () => {
    const { club, show } = await teamShow();
    expect(await foreignKeyRefusing(makeTeam({ id: -1 }, club))).toBe('show_teams_showId_fkey');
    expect(await foreignKeyRefusing(makeTeam(show, { id: -1, name: rows.name() }))).toBe('show_teams_clubId_fkey');
  });

  it('cannot be deleted while a horse has a place in it', async () => {
    const { players, show, team } = await teamShow();
    const entry = await enter(show, players[0], { teamId: team.id, teamPart: 'charge' });
    const remove = () => prisma.showTeam.delete({ where: { id: team.id } });
    expect(await foreignKeyRefusing(remove())).toBe(teamKey);
    await prisma.showEntry.delete({ where: { id: entry.id } });
    expect(await foreignKeyRefusing(remove())).toBe(accepted);
  });

  it('goes with its show, entries and all', async () => {
    const { players, show, team } = await teamShow(3);
    for (const [i, teamPart] of ['charge', 'ring', 'turn'].entries()) {
      await enter(show, players[i], { teamId: team.id, teamPart });
    }
    await prisma.show.delete({ where: { id: show.id } });
    expect(await prisma.showTeam.count({ where: { showId: show.id } })).toBe(0);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(0);
  });

  it('outlives its club, name and all', async () => {
    const { club, team } = await teamShow();
    await prisma.club.delete({ where: { id: club.id } });
    expect(await prisma.showTeam.findUnique({ where: { id: team.id } })).toEqual({ ...team, clubId: null });
  });
});

describe('what the server sends and writes today', () => {
  it("leaves a show's saved team run out of every whole row, and gives it when named", async () => {
    const teamRun = { draw: [1, 2] };
    const { id } = await rows.show({ teamRun });
    expect(await prisma.show.findUnique({ where: { id } })).not.toHaveProperty('teamRun');
    const entry = await enter({ id }, await rows.player());
    const nested = await prisma.showEntry.findUnique({ where: { id: entry.id }, include: { show: true } });
    expect(nested.show).not.toHaveProperty('teamRun');
    expect(await prisma.show.findUnique({ where: { id }, select: { teamRun: true } })).toEqual({ teamRun });
  });

  it('still takes an entry from the server before this, which names only its own columns', async () => {
    const [player, show] = [await rows.player(), await rows.show()];
    const horse = await rows.horse({ userId: player.id });
    const [entry] = await prisma.$queryRaw`
      INSERT INTO "show_entries" ("showId", "horseId", "userId", "feePaid", "groomId", "createdAt")
      VALUES (${show.id}, ${horse.id}, ${player.id}, 0, NULL, NOW())
      RETURNING "teamId", "teamPart"`;
    expect(entry).toEqual({ teamId: null, teamPart: null });
  });
});
