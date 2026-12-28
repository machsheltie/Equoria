/**
 * What players read about Prestige Clubs (Equoria-1zgbx.2), on the real app and database: a
 * member's own clubs and pennants, and the latest months of any club for the club cards.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { clubPrestigeFixture, evidenceMarker, quarterEnd } from './helpers/clubPrestigeFixture.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const f = clubPrestigeFixture('TestFixture-1zgbx2read');
const past = () => new Date(Date.now() - 1000);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(() => f.cleanUp(), 60_000);

/** A code such as 2026-Q1, what earned the quarter, or a player's id must never be sent. */
const expectNothingHidden = (res, ...players) => {
  expect(res.text).not.toMatch(/\d{4}-Q\d/);
  for (const hidden of ['evidence', evidenceMarker, 'rulesNobodyReads', ...players.map(({ id }) => id)]) {
    expect(res.text).not.toContain(hidden);
  }
};

describe("a member's Prestige Clubs", () => {
  const prestigeOf = async player => {
    const res = await (await f.signIn(player)).get('/clubs/prestige');
    expect(res.status).toBe(200);
    expectNothingHidden(res, player);
    return res.body.data.prestige;
  };

  it('say what can be made, until when, and what was made', async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const line = {
      id: prestige.id,
      clubId: club.id,
      clubName: club.name,
      months: 'January to March 2026',
      closesAt: prestige.closesAt.toISOString(),
      windowOpen: true,
      wasMember: true,
      canMake: true,
      made: null,
    };
    expect(await prestigeOf(member)).toEqual([line]);

    const { body } = await (await f.signIn(member)).make(club, { prestigeQuarterId: prestige.id });
    expect(await prestigeOf(member)).toEqual([{ ...line, canMake: false, made: body.data.pennant }]);
  });

  it('say when the member came too late, or the window has closed', async () => {
    const member = await f.rows.player();
    const joinedLate = await f.club();
    const closed = await f.club();
    await f.join(joinedLate, member, quarterEnd);
    await f.join(closed, member);
    await f.name(joinedLate);
    await f.name(closed, undefined, { closesAt: past() });
    const lines = await prestigeOf(member);
    expect(lines).toHaveLength(2);
    expect(lines.find(({ clubId }) => clubId === joinedLate.id)).toMatchObject({
      windowOpen: true,
      wasMember: false,
      canMake: false,
      made: null,
    });
    expect(lines.find(({ clubId }) => clubId === closed.id)).toMatchObject({
      windowOpen: false,
      wasMember: true,
      canMake: false,
      made: null,
    });
  });

  it("name the pennant made in the member's other club, and offer no second one", async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const other = await f.club();
    await f.join(other, member);
    await f.name(other);
    await (await f.signIn(member)).make(club, { prestigeQuarterId: prestige.id });
    const lines = await prestigeOf(member);
    expect(lines.map(({ canMake, made }) => [canMake, made.clubName])).toEqual([
      [false, club.name],
      [false, club.name],
    ]);
  });

  it('are the latest quarter of each club and any other still open, newest first', async () => {
    const { member, club } = await f.prestigeClub();
    await f.name(club, '2025-Q3', { closesAt: past() });
    await f.name(club, '2026-Q2');
    const quiet = await f.club();
    await f.join(quiet, member);
    await f.name(quiet, '2025-Q3', { closesAt: past() });
    await f.name(quiet, '2025-Q4', { closesAt: past() });
    expect((await prestigeOf(member)).map(({ clubId, months }) => [clubId, months])).toEqual([
      [club.id, 'April to June 2026'],
      [club.id, 'January to March 2026'],
      [quiet.id, 'October to December 2025'],
    ]);
  });

  it('are none for a player whose clubs were not named, or who has left', async () => {
    const { member, club } = await f.prestigeClub();
    const stranger = await f.rows.player();
    await f.join(await f.club(), stranger);
    expect(await prestigeOf(stranger)).toEqual([]);
    expect(await prestigeOf(member)).toHaveLength(1);
    await (await f.signIn(member)).leave(club);
    expect(await prestigeOf(member)).toEqual([]);
  });

  it("do not show another member's pennant", async () => {
    const { member, club, prestige } = await f.prestigeClub();
    const other = await f.rows.player();
    await f.join(club, other);
    await (await f.signIn(member)).make(club, { prestigeQuarterId: prestige.id });
    expect(await prestigeOf(other)).toEqual([expect.objectContaining({ canMake: true, made: null })]);
  });
});

describe('the named clubs among a list', () => {
  const named = async (player, clubIds) => (await f.signIn(player)).get(`/clubs/prestige/named?clubIds=${clubIds}`);

  it('come with the months of the latest quarter each won, to any player', async () => {
    const { club, member } = await f.prestigeClub({ closesAt: past() });
    await f.name(club, '2025-Q4', { closesAt: past() });
    const unnamed = await f.club();
    const stranger = await f.rows.player();
    const res = await named(stranger, `${club.id},${unnamed.id},${club.id}`);
    expect([res.status, res.body]).toEqual([
      200,
      { success: true, data: { named: [{ clubId: club.id, months: 'January to March 2026' }] } },
    ]);
    expectNothingHidden(res, member, stranger);
  });

  it('are asked for 1 to 100 at a time, by number', async () => {
    const player = await f.rows.player();
    const ids = count => Array.from({ length: count }, (_, i) => 2147483647 - i).join(',');
    expect((await named(player, ids(100))).body).toEqual({ success: true, data: { named: [] } });
    // Short enough as text, so only the count of ids can refuse it.
    const shortIds = Array(101).fill('1').join(',');
    for (const clubIds of [ids(101), shortIds, '', '0', '1,', '1,2x', '99999999999', '1&clubIds=2']) {
      const res = await named(player, clubIds);
      expect([clubIds, res.status, res.body.success]).toEqual([clubIds, 400, false]);
    }
    expect((await (await f.signIn(player)).get('/clubs/prestige/named')).status).toBe(400);
  });
});

it('nothing of this is open without signing in', async () => {
  const { club, prestige } = await f.prestigeClub();
  const origin = 'http://localhost:3000';
  const answers = [
    await request(app).get('/api/v1/clubs/prestige').set('Origin', origin),
    await request(app).get(`/api/v1/clubs/prestige/named?clubIds=${club.id}`).set('Origin', origin),
    await request(app)
      .post(`/api/v1/clubs/${club.id}/prestige-piece`)
      .set('Origin', origin)
      .send({ prestigeQuarterId: prestige.id }),
  ];
  expect(answers.map(({ status }) => status)).toEqual([401, 401, 401]);
  expect(await prisma.clubPrestigePiece.count({ where: { clubPrestigeQuarterId: prestige.id } })).toBe(0);
});
