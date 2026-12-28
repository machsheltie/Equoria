/**
 * Staff texts the database cannot store, a zero character or half an emoji, answer 400 and change
 * nothing: tickets, ticket replies, show renames and post edits. A show rename also has the limit
 * of naming a show (Equoria-g8g7t). Real HTTP, real database.
 * Security gate: file-name token `Authz`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import {
  ORIGIN,
  checkIn,
  cookiesFor,
  createTargetFactory,
  createUserFactory,
  get,
  post,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const api = '/api/v1/staff';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const unsavable = [
  ['a zero character', 'Zq9\u0000'],
  ['half an emoji', 'Zq9\ud83d'],
];

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('savetext');
const targets = createTargetFactory('savetext');

let steward;
let player;
let show;
let forumPost;
let ticket;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => targets.removeTargets(), 'targets');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  const user = await makeUser('moderator');
  steward = { user, device: await checkIn(user) };
  stopEmailCapture();
  player = await makeUser('user');
  show = await targets.makeShow();
  forumPost = await targets.makePost(player);
  ticket = await prisma.staffTicket.create({
    data: {
      filedById: steward.user.id,
      targetType: 'user',
      targetId: player.id,
      category: 'conduct',
      note: 'TestFixture-savetext ticket',
    },
  });
}, 120_000);

afterAll(() => cleanup.run(), 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => {
  stopEmailCapture();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

const as = (url, body) => post(`${api}${url}`, steward.user, body, steward.device);
const ticketCount = () => prisma.staffTicket.count({ where: { filedById: steward.user.id } });

describe.each(unsavable)('staff text with %s', (_what, bad) => {
  it.each([
    ['category', { category: bad }, 400],
    ['note', { note: bad }, 400],
    ['player id', { targetId: bad }, 400],
    ['player name', { targetId: undefined, targetUsername: bad }, 400],
    ['horse id', { targetType: 'horse', targetId: bad }, 404],
  ])('is refused as a ticket %s', async (_field, change, status) => {
    const before = await ticketCount();
    const res = await as('/tickets', {
      targetType: 'user',
      targetId: player.id,
      category: 'conduct',
      note: 'Words',
      ...change,
    });
    expect(res.status).toBe(status);
    expect(res.text).not.toContain('Zq9');
    expect(await ticketCount()).toBe(before);
  });

  it('is refused as a ticket reply', async () => {
    const res = await as(`/tickets/${ticket.id}/replies`, { body: bad });
    expect(res.status).toBe(400);
    expect(await prisma.staffTicketReply.count({ where: { ticketId: ticket.id } })).toBe(0);
  });

  it('is refused as a new show name', async () => {
    const res = await as(`/content/shows/${show.id}/rename`, { name: bad, reason: 'Rules' });
    expect(res.status).toBe(400);
    expect((await prisma.show.findUnique({ where: { id: show.id } })).name).toBe(show.name);
  });

  it('is refused as an edited post', async () => {
    const res = await as(`/forum/posts/${forumPost.id}/edit`, { content: bad, reason: 'Rules' });
    expect(res.status).toBe(400);
    expect((await prisma.forumPost.findUnique({ where: { id: forumPost.id } })).content).toBe('fixture post');
  });

  it('is refused as the reason for an edit', async () => {
    const res = await as(`/forum/posts/${forumPost.id}/edit`, { content: 'Words', reason: bad });
    expect(res.status).toBe(400);
  });
});

describe('a new show name from a steward', () => {
  /** Exactly `length` characters and like no other show's name. */
  const nameOf = length => `TestFixture-savetext-${uid()}`.padEnd(length, 'n');

  it('is refused one character over 100', async () => {
    const res = await as(`/content/shows/${show.id}/rename`, {
      name: nameOf(101),
      reason: 'Rules',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('renameNameInvalid');
    expect((await prisma.show.findUnique({ where: { id: show.id } })).name).toBe(show.name);
  });

  it('is taken at 100', async () => {
    const other = await targets.makeShow();
    const name = nameOf(100);
    const res = await as(`/content/shows/${other.id}/rename`, { name, reason: 'Rules' });
    expect(res.status).toBe(200);
    expect((await prisma.show.findUnique({ where: { id: other.id } })).name).toBe(name);
  });
});

describe('the Owner’s own boxes and filters', () => {
  let owner;

  beforeAll(async () => {
    startEmailCapture();
    const user = await makeUser('owner');
    owner = { user, device: await checkIn(user) };
    stopEmailCapture();
  }, 60_000);

  const asOwner = (url, body) => post(`${api}${url}`, owner.user, body, owner.device);
  const open = url => get(`${api}${url}`, owner.user, owner.device);
  const conductCount = () => prisma.conductRecord.count({ where: { userId: player.id } });

  it.each(unsavable)('refuses a player lookup with %s', async (_what, bad) => {
    for (const url of ['/conduct/lookup', '/roles/lookup']) {
      const res = await asOwner(url, { username: bad });
      expect(res.status).toBe(400);
      expect(res.text).not.toContain('Zq9');
    }
  });

  it.each(unsavable)('refuses a reason with %s and changes nothing', async (_what, bad) => {
    const before = await conductCount();
    const warned = await asOwner(`/conduct/${player.id}/warn`, { reason: bad });
    expect(warned.status).toBe(400);
    expect(await conductCount()).toBe(before);
    const promoted = await asOwner(`/roles/${player.id}`, { role: 'moderator', reason: bad });
    expect(promoted.status).toBe(400);
    expect((await prisma.user.findUnique({ where: { id: player.id } })).role).toBe('user');
  });

  it('finds no player behind a zero character in an address', async () => {
    expect((await open('/conduct/Zq9%00')).status).toBe(404);
    expect((await asOwner('/conduct/Zq9%00/warn', { reason: 'Rules' })).status).toBe(404);
    const role = await asOwner('/roles/Zq9%00', { role: 'moderator', reason: 'Rules' });
    expect(role.status).toBe(404);
  });

  it.each(['actorId', 'targetType', 'targetId'])('refuses a zero character in the log filter %s', async filter => {
    const res = await open(`/log?${filter}=Zq9%00`);
    expect(res.status).toBe(400);
    expect(res.text).not.toContain('Zq9');
  });

  it.each(unsavable)('refuses a seasonal theme name or story with %s', async (_what, bad) => {
    const monthKey = '2093-05';
    for (const [change, code] of [
      [{ name: bad }, 'themeName'],
      [{ story: bad }, 'themeStory'],
    ]) {
      const url = `/api/v1/admin/weekly-tasks/themes/${monthKey}`;
      const csrf = await fetchCsrf(app, {
        origin: ORIGIN,
        extraCookies: cookiesFor(owner.user, owner.device),
      });
      const res = await request(app)
        .put(url)
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ name: 'TestFixture-savetext theme', itemIds: [], ...change });
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe(code);
      expect(res.text).not.toContain('Zq9');
    }
    expect(await prisma.seasonalTheme.count({ where: { monthKey } })).toBe(0);
  });
});
