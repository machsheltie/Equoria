/**
 * Only the Owner creates a club: real HTTP, real DB (Equoria-nsgsk, owner ruling
 * chat-1224-club-founding, 2026-12-24: "No members can found clubs. They should be created by me
 * only."). Security gate: file-name token `Authz`.
 *
 * Rules pinned here:
 *  - no signed-in account founds a club through the players' club routes, whatever its role;
 *  - in the Steward's Office only the Owner may, on a checked-in browser; a refusal writes nothing;
 *  - the new club has no members and no president, starts with a club's usual coins, and costs and
 *    changes nothing for the Owner; it and its one staff log entry are written together;
 *  - one name, one club, also when two creates arrive at once.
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
  createUserFactory,
  post,
  preparePost,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const playerRoute = '/api/v1/clubs';
const staffRoute = '/api/v1/staff/clubs';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('staffclubs');
const names = [];

let owner;
let admin;
let mod;
let player;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  const ownClubs = () => ({ name: { in: names } });
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { club: ownClubs() } }), 'memberships');
  cleanup.add(() => prisma.club.deleteMany({ where: ownClubs() }), 'clubs');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  const staff = async role => {
    const user = await makeUser(role);
    return { user, device: await checkIn(user) };
  };
  owner = await staff('owner');
  admin = await staff('admin');
  mod = await staff('moderator');
  stopEmailCapture();
  player = { user: await makeUser('user') };
}, 120_000);

afterAll(() => cleanup.run(), 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => {
  stopEmailCapture();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

/** A new club's texts, under a name no other test uses. */
function clubInput(overrides = {}) {
  const input = {
    name: `TestFixture-staffclubs-${uid()}`,
    type: 'discipline',
    category: 'Dressage',
    description: 'A club for riders who like straight lines.',
    ...overrides,
  };
  names.push(input.name);
  return input;
}

const create = (who, input) => post(staffRoute, who.user, input, who.device);
const clubsNamed = name => prisma.club.count({ where: { name } });
const logOf = who =>
  prisma.staffActionLog.findMany({
    where: { actorId: who.user.id, capability: 'clubs.create' },
    orderBy: { id: 'asc' },
  });
const accountOf = who =>
  prisma.user.findUnique({
    where: { id: who.user.id },
    select: { money: true, clubMemberships: true, clubsLed: true },
  });

describe('founding a club from the player side', () => {
  it.each(['player', 'moderator', 'admin', 'owner'])(
    'is refused to a signed-in %s, and nothing is written',
    async role => {
      const who = { player, moderator: mod, admin, owner }[role];
      const input = clubInput();
      const before = await accountOf(who);

      const res = await post(playerRoute, who.user, input, who.device);

      expect(res.status).toBe(404);
      expect(await clubsNamed(input.name)).toBe(0);
      expect(await accountOf(who)).toEqual(before);
    },
  );
});

describe("creating a club in the Steward's Office", () => {
  it('lets the Owner create one with no members and no president, and logs it once', async () => {
    const input = clubInput({ type: 'breed', category: 'Morgan' });
    const ownerBefore = await accountOf(owner);
    const logBefore = (await logOf(owner)).length;

    const res = await create(owner, input);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { club: { id: expect.any(Number), ...input } },
    });
    const club = await prisma.club.findUnique({
      where: { name: input.name },
      include: { members: true, elections: true },
    });
    expect(club).toMatchObject({
      ...input,
      id: res.body.data.club.id,
      leaderId: null,
      treasuryBalance: 100_000,
      treasuryPaidWeekStart: null,
      members: [],
      elections: [],
    });
    expect(await accountOf(owner)).toEqual(ownerBefore);
    const log = (await logOf(owner)).slice(logBefore);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      actorRole: 'owner',
      targetType: 'club',
      targetId: String(club.id),
      after: { id: club.id, ...input },
      outcome: 'succeeded',
      reason: null,
    });
  });

  it.each(['admin', 'moderator'])('refuses the %s role and writes nothing', async role => {
    const who = { admin, moderator: mod }[role];
    const input = clubInput();

    const res = await create(who, input);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('staffCapabilityRequired');
    expect(await clubsNamed(input.name)).toBe(0);
    expect(await logOf(who)).toEqual([]);
  });

  it('answers a player as an unknown address, and a visitor who is not signed in with 401', async () => {
    const input = clubInput();
    expect((await create(player, input)).status).toBe(404);

    const csrf = await fetchCsrf(app, { origin: ORIGIN });
    const visitor = await request(app)
      .post(staffRoute)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(input);
    expect(visitor.status).toBe(401);
    expect(await clubsNamed(input.name)).toBe(0);
  });

  it('asks the Owner to check in on a browser that has not', async () => {
    const input = clubInput();
    const res = await post(staffRoute, owner.user, input);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('staffCheckinRequired');
    expect(await clubsNamed(input.name)).toBe(0);
  });

  it.each([
    ['no name', { name: '   ' }],
    ['a name that is not text', { name: ['a', 'b'] }],
    ['a name of 101 characters', { name: 'n'.repeat(101) }],
    ['a name with a zero character', { name: 'Club\u0000' }],
    ['a name with half an emoji', { name: 'Club \ud83d' }],
    ['a category with a zero character', { category: 'Dressage\u0000' }],
    ['a description with half an emoji', { description: 'Riders \ud83d' }],
    ['an unknown type', { type: 'region' }],
    ['a type that is not text', { type: ['discipline'] }],
    ['no category', { category: '' }],
    ['a category of 51 characters', { category: 'c'.repeat(51) }],
    ['no description', { description: undefined }],
    ['a description of 501 characters', { description: 'd'.repeat(501) }],
    ['a description that is not text', { description: { text: 'hello' } }],
  ])('refuses %s, and writes nothing', async (_what, wrong) => {
    const valid = clubInput();
    const clubsBefore = await prisma.club.count({ where: { name: { startsWith: 'TestFixture-staffclubs-' } } });
    const logBefore = (await logOf(owner)).length;

    const res = await create(owner, { ...valid, ...wrong });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalidClub');
    expect(await prisma.club.count({ where: { name: { startsWith: 'TestFixture-staffclubs-' } } })).toBe(clubsBefore);
    expect(await logOf(owner)).toHaveLength(logBefore);
  });

  it('takes each text at its full length, and saves it trimmed', async () => {
    const name = `${uid()}${'n'.repeat(90)}`;
    const texts = { name, category: 'c'.repeat(50), description: 'd'.repeat(500) };
    expect(name).toHaveLength(100);
    const full = await create(owner, clubInput(texts));
    expect(full.status).toBe(200);
    expect(full.body.data.club).toMatchObject(texts);

    const padded = clubInput();
    const trimmed = await create(owner, {
      ...padded,
      name: ` ${padded.name} `,
      category: ' Dressage ',
      description: ` ${padded.description} `,
    });
    expect(trimmed.status).toBe(200);
    expect(trimmed.body.data.club).toMatchObject(padded);
  });

  it('refuses a name an existing club has, and leaves that club as it was', async () => {
    const input = clubInput();
    const existing = await prisma.club.create({
      data: {
        ...input,
        leaderId: player.user.id,
        members: { create: { userId: player.user.id, role: 'president' } },
      },
    });
    const logBefore = (await logOf(owner)).length;

    const res = await create(owner, { ...input, description: 'Another club of that name.' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('clubNameTaken');
    expect(await prisma.club.findUnique({ where: { name: input.name } })).toEqual(existing);
    expect(await logOf(owner)).toHaveLength(logBefore);
  });

  it('makes one club of two creates at once, and tells the other the name is taken', async () => {
    const input = clubInput();
    const logBefore = (await logOf(owner)).length;
    const starters = [
      await preparePost(staffRoute, owner.user, input, owner.device),
      await preparePost(staffRoute, owner.user, input, owner.device),
    ];

    // The held transaction writes the name and deletes it again. A create cannot see that row, and
    // cannot finish inserting the same name until the holder commits, so both are in flight at once.
    // Without the name lock in createClubTx both would pass the "taken" check and one would fail
    // (Equoria-r9gla: this test used to hold that lock itself and passed without it).
    const answers = await raceUnderLock(async tx => {
      const held = await tx.club.create({ data: input, select: { id: true } });
      await tx.club.delete({ where: { id: held.id } });
    }, starters);

    expect(answers.map(res => res.status).sort()).toEqual([200, 409]);
    expect(await clubsNamed(input.name)).toBe(1);
    expect((await logOf(owner)).slice(logBefore)).toHaveLength(1);
  }, 60_000);
});
