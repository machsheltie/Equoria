/**
 * A moderator files a ticket about a horse, show or post of their own, while another action works
 * on that same thing (Equoria-qtkfo).
 *
 * Every action on a player's horse, show or post takes the player's account first, then the thing.
 * The filing took them the other way round: it held the thing, then waited for the filer's own
 * account, which the other action held while it waited for the thing. It now takes the accounts
 * first too.
 *
 * The order is forced, not timed: another transaction holds the filer's account, the other action
 * is sent and waits for it, then the filing is sent and waits behind it.
 *
 * Real HTTP, real DB. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { giveEligibleGroom } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import {
  checkIn,
  createTargetFactory,
  createUserFactory,
  preparePost,
  raceUnderLock,
  removeTicketEmails,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('stfilelock');
const { makeHorse, makeShow, makePost, removeTargets } = createTargetFactory('StaffFileLock');
const groomIds = [];
let owner;
let ownerDevice;
let filer;
let filerDevice;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  const grooms = () => ({ groomId: { in: groomIds } });
  cleanup.add(() => removeTicketEmails({ filedById: scope() }), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: grooms() }), 'groom interactions');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: grooms() }), 'groom synergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: grooms() }), 'groom assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => removeTargets(), 'horses, shows and posts');
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: scope() } }), 'audit log');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  owner = await makeUser('owner');
  filer = await makeUser('moderator');
  ownerDevice = await checkIn(owner);
  filerDevice = await checkIn(filer);
  stopEmailCapture();
}, 60_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());
afterAll(() => cleanup.run(), 60_000);

const reason = 'It breaks the rules';

/** Each `setUp` makes the filer's thing and gives it with the other action's sender and its check. */
const actions = [
  {
    targetType: 'horse',
    action: 'the filer grooms the horse',
    async setUp() {
      const horse = await makeHorse(filer);
      await giveEligibleGroom(prisma, { horseId: horse.id, userId: filer.id }, groomIds);
      return {
        target: horse,
        send: await preparePost(`/api/v1/grooms/care/${horse.id}/groom`, filer, {}),
        expectDone: async () => expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1),
      };
    },
  },
  {
    targetType: 'show',
    action: 'the Owner renames the show',
    async setUp() {
      const show = await makeShow();
      await prisma.show.update({ where: { id: show.id }, data: { createdByUserId: filer.id } });
      const name = `TestFixture-renamed-${uid()}`;
      return {
        target: show,
        send: await preparePost(`${staffApi}/content/shows/${show.id}/rename`, owner, { name, reason }, ownerDevice),
        expectDone: async () =>
          expect((await prisma.show.findUniqueOrThrow({ where: { id: show.id } })).name).toBe(name),
      };
    },
  },
  {
    targetType: 'post',
    action: 'the Owner edits the post',
    async setUp() {
      const made = await makePost(filer);
      const content = `Edited ${uid()}`;
      return {
        target: made,
        send: await preparePost(`${staffApi}/forum/posts/${made.id}/edit`, owner, { content, reason }, ownerDevice),
        expectDone: async () =>
          expect((await prisma.forumPost.findUniqueOrThrow({ where: { id: made.id } })).content).toBe(content),
      };
    },
  },
];

describe("a ticket about the filer's own thing while another action works on it (Equoria-qtkfo)", () => {
  it.each(actions)(
    '$targetType: $action: it and the filing both finish',
    async ({ targetType, setUp }) => {
      const { target, send, expectDone } = await setUp();
      const about = { targetType, targetId: String(target.id) };
      const file = await preparePost(
        `${staffApi}/tickets`,
        filer,
        { ...about, category: 'Needs the admin', note: 'A moderator report' },
        filerDevice,
      );

      const [acted, filed] = await raceUnderLock(
        tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${filer.id} FOR NO KEY UPDATE`,
        [send, file],
      );

      expect({
        action: [acted.status, acted.body.code],
        filing: [filed.status, filed.body.code],
      }).toEqual({ action: [200, undefined], filing: [201, undefined] });
      await expectDone();
      expect(await prisma.staffTicket.count({ where: { ...about, filedById: filer.id } })).toBe(1);
    },
    60_000,
  );
});
