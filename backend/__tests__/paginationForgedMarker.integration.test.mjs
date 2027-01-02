/**
 * A page marker the game never makes is refused with 400, not answered with a server fault
 * (Equoria-2wuce). Every list that reads a `?cursor` through the shared pager is asked with
 * markers of the right shape whose values the database cannot take: an id past the column
 * (int4), text with a NUL, a year no timestamp holds.
 *
 * Real database, real app, real sign-in.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { decodeCursor, encodeCursor, InvalidCursorError } from '../utils/paginationHelper.mjs';
import { checkMemory } from './helpers/prestigeRankStore.mjs';
import { schemaRows } from './helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-2wuce');
const pastInt4 = 2147483648;
const day = new Date('2026-01-01T00:00:00Z');

let player;
let horse;
let club;
let breed;
let thread;

beforeAll(async () => {
  player = await rows.player();
  horse = await rows.horse({ userId: player.id });
  // Without a result the history answers at once and never reads the marker.
  const show = await rows.show();
  await prisma.competitionResult.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      score: 1,
      discipline: 'Dressage',
      runDate: day,
      showName: rows.name(),
    },
  });
  club = await rows.club(player.id);
  await prisma.clubMembership.create({
    data: { clubId: club.id, userId: player.id, role: 'president' },
  });
  breed = await rows.breed();
  thread = await prisma.forumThread.create({
    data: { section: 'general', title: rows.name(), authorId: player.id },
  });
}, 60_000);

afterEach(checkMemory);
// The show's result goes with the show.
afterAll(async () => {
  await prisma.forumThread.deleteMany({ where: { authorId: { in: rows.ids.users } } });
  await rows.cleanUp();
}, 60_000);

const get = (path, cursor) => {
  const joint = path.includes('?') ? '&' : '?';
  return request(app)
    .get(`/api/v1${path}${joint}cursor=${encodeURIComponent(cursor)}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email, role: 'user' })}`);
};

const expectRefused = async (path, values) => {
  const res = await get(path, encodeCursor(values));
  expect({ status: res.status, message: res.body.message }).toEqual({
    status: 400,
    message: 'Invalid cursor',
  });
};

const dated = id => [day, id];

// Each list with the marker shape it reads, the id last.
const lists = [
  ['clubs', () => '/clubs', dated],
  ['my clubs', () => '/clubs/mine', dated],
  ['a club’s members', () => `/clubs/${club.id}`, dated],
  ['a club’s elections', () => `/clubs/${club.id}/elections`, dated],
  ['a club’s vote results', () => `/clubs/${club.id}/vote-results`, dated],
  ['forum threads', () => '/forum/threads', id => [false, day, id]],
  ['a thread’s posts', () => `/forum/threads/${thread.id}`, dated],
  ['the inbox', () => '/messages/inbox', dated],
  ['sent messages', () => '/messages/sent', dated],
  ['shows', () => '/competition', dated],
  ['bank transactions', () => '/users/transactions', dated],
  ['my horses', () => '/horses', dated],
  ['a horse’s show history', () => `/horses/${horse.id}/competition-history`, dated],
  ['a horse’s later foals', () => `/horses/${horse.id}/visit/offspring`, dated],
  ['horse search, newest', () => '/marketplace/search', dated],
  ['horse search, sale price', () => '/marketplace/search?forSale=true&sort=priceAsc', id => [1, id]],
  ['horse search, both prices', () => '/marketplace/search?forSale=true&atStud=true&sort=priceAsc', id => [1, id]],
  ['sale history', () => '/marketplace/history', dated],
  ['a breed’s registry book', () => `/breeds/registry/${breed.id}`, id => ['Champion', id]],
];

describe('a forged page marker on a paged list', () => {
  it.each(lists)('with an id over the database limit is refused: %s', async (_name, path, mark) => {
    await expectRefused(path(), mark(pastInt4));
  });

  it('with a NUL in its text is refused on the breed registry', async () => {
    await expectRefused(`/breeds/registry/${breed.id}`, ['Champion\0', 1]);
  });

  it('with half a character in its text is refused on the breed registry', async () => {
    await expectRefused(`/breeds/registry/${breed.id}`, ['\ud800', 1]);
  });

  it('with a year no timestamp holds is refused', async () => {
    await expectRefused('/messages/inbox', ['+275760-09-13T00:00:00.000Z', 1]);
  });

  it('with an offer price over the database limit is refused', async () => {
    await expectRefused('/marketplace/search?forSale=true&atStud=true&sort=priceAsc', [pastInt4, 1]);
  });
});

describe('the marker readers at the column limits', () => {
  const read = (value, type) => () => decodeCursor(encodeCursor([value]), [type]);

  it('take the int4 and int8 ends and refuse one past them', () => {
    expect(read(2147483647, 'int')()).toEqual([2147483647]);
    expect(read(-2147483648, 'int')()).toEqual([-2147483648]);
    expect(read(-2147483649, 'int')).toThrow(InvalidCursorError);
    expect(read(9223372036854775807n, 'bigint')()).toEqual([9223372036854775807n]);
    expect(read(-9223372036854775808n, 'bigint')()).toEqual([-9223372036854775808n]);
    expect(read(9223372036854775808n, 'bigint')).toThrow(InvalidCursorError);
    expect(read(-9223372036854775809n, 'bigint')).toThrow(InvalidCursorError);
  });
});
