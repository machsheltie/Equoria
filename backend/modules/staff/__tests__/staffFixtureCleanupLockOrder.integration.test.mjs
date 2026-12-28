/**
 * Removing a suite's accounts while another suite files a ticket: real HTTP,
 * real DB (Equoria-ei76j).
 *
 * A filing share-locks every admin and owner in the database, other suites'
 * included, in ascending id order compared code unit by code unit (COLLATE
 * "C", lockTicketAccounts). A teardown that deletes several of those accounts
 * in another order holds one the filing still needs while it waits for one the
 * filing already holds, and Postgres ends one of the two (40P01, Quality Gate
 * run 52325079683). deleteUsersInLockOrder takes the rows in the filing's own
 * order, so it waits holding nothing the filing needs.
 *
 * The ids are chosen so the two orders cross on every run. In "C" order
 * B < M < A; in the database's own collation, and in the order the rows are
 * made, A comes before B. The filing takes B and waits at M, which the test
 * holds. The teardown of [A, B] then starts, and M is released.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  staffApi,
  checkIn,
  createTargetFactory,
  createUserFactory,
  preparePost,
  raceUnderLock,
  removeTicketEmails,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('stlockorder');
const { makePost, removeTargets } = createTargetFactory('StaffLockOrder');

beforeAll(() => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => removeTicketEmails({ filedById: scope() }), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => removeTargets(), 'posts');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');
  startEmailCapture();
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    stopEmailCapture();
  }
}, 60_000);

describe('Accounts removed while a ticket is being filed', () => {
  it('the removal waits for the filing, and both succeed', async () => {
    // Without this the two orders would agree and the test would prove nothing.
    const [collation] = await prisma.$queryRaw`
      SELECT 'a-' < 'B-' AS "aFirstByDefault", 'B-' < 'a-' COLLATE "C" AS "bFirstInC"`;
    expect(collation).toEqual({ aFirstByDefault: true, bFirstInC: true });

    const run = uid();
    const first = await makeUser('admin', { id: `a-ei76j-${run}` });
    const second = await makeUser('admin', { id: `B-ei76j-${run}` });
    const held = await makeUser('admin', { id: `M-ei76j-${run}` });

    const mod = await makeUser('moderator');
    const modDevice = await checkIn(mod);
    const subject = await makePost(await makeUser('user'));
    const file = await preparePost(
      `${staffApi}/tickets`,
      mod,
      { targetType: 'post', targetId: String(subject.id), category: 'Filed during a removal', note: `n ${uid()}` },
      modDevice,
    );

    const [filing, removal] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${held.id} FOR UPDATE`,
      [file, () => deleteUsersInLockOrder([first.id, second.id])],
    );

    expect(filing.status).toBe(201);
    expect(removal).toEqual({ count: 2 });
    expect(await prisma.user.count({ where: { id: { in: [first.id, second.id] } } })).toBe(0);
  }, 60_000);
});
