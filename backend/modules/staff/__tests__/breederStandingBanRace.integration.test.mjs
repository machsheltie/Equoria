/**
 * A steward's ban and the nightly breeder standing run meeting on the same player
 * (Equoria-2xni0.4, Q-DESK-1128 A: no new title while banned).
 *
 * Real HTTP ban, real run, real database, no mocks and no timers as proof: the test holds one of
 * the player's sessions, which stops the ban after it has locked the player and written its record,
 * and before it commits. The run starts in that gap.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkMemory, seedLedger } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { nameBreederStandings } from '../../horses/index.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  preparePost,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';

const prefix = 'TestFixture-2xni04race';
const rows = schemaRows(prefix);
const barrierClient = createBarrierClient();
const { makeUser, createdUserIds } = createUserFactory('standingrace');
const cleanup = createCleanupTracker();
cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
// The breeder's conduct records and sessions go with the breeder.
cleanup.add(() => rows.cleanUp(), 'rows');
const staffOwn = () => ({ userId: { in: createdUserIds } });
cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: { in: createdUserIds } } }), 'action log');
cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: staffOwn() }), 'checkin codes');
cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: staffOwn() }), 'devices');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'staff');

let admin;
let device;

beforeAll(async () => {
  startEmailCapture();
  try {
    admin = await makeUser('admin');
    device = await checkIn(admin);
  } finally {
    stopEmailCapture();
  }
}, 120_000);
afterEach(checkMemory);
afterAll(() => cleanup.run(), 60_000);

/** A player who has bred three show winners in a breed of their own: Established, not yet named. */
async function unnamedBreeder() {
  const [breeder, breed] = [await rows.player(), await rows.breed()];
  for (let i = 0; i < 3; i += 1) {
    const horse = await rows.horse({ breederId: breeder.id, breedId: breed.id });
    await seedLedger(prefix, rows.ids.shows, horse.id, [
      {
        showType: 'conformation',
        discipline: 'Conformation',
        eventClass: 'regular',
        prestigeOccurrenceKey: null,
        placement: 1,
        prestigeValid: true,
        points: 0,
        settledAt: new Date(Date.UTC(2026, 5, 1, 8)),
      },
    ]);
  }
  return breeder;
}

const conductUrl = (player, action) => `${staffApi}/conduct/${player.id}/${action}`;
const reason = { reason: 'breeder standing ban race' };

describe('a ban that has not committed when the run reaches the breeder (Q-DESK-1128 A)', () => {
  it('holds the run back, and the breeder is not named until the ban is lifted', async () => {
    const breeder = await unnamedBreeder();
    const ban = await preparePost(conductUrl(breeder, 'ban/account'), admin, reason, device);
    const run = () => nameBreederStandings({ userIds: [breeder.id] });
    // The ban ends the player's sessions last: holding one session holds the ban, with the player
    // locked and the ban record written, short of its commit.
    await prisma.refreshToken.create({
      data: {
        userId: breeder.id,
        tokenHash: randomBytes(32).toString('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "refresh_tokens" WHERE "userId" = ${breeder.id} FOR UPDATE`,
    );
    let banned;
    let judged;
    try {
      banned = Promise.resolve(ban());
      await barrier.waitForQueued(1);
      judged = run();
      // Both are now waiting: the run behind the ban, at whichever statement it stops.
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }

    expect((await banned).status).toBe(200);
    expect(await judged).toEqual({ named: 0 });
    expect(await prisma.breederStanding.count({ where: { userId: breeder.id } })).toBe(0);

    // The same breeder is named once the ban ends: nothing else kept them out above.
    const lifted = await post(conductUrl(breeder, 'lift/account'), admin, reason, device);
    expect(lifted.status).toBe(200);
    expect(await run()).toEqual({ named: 1 });
  }, 60_000);
});
// Named for one wide run, never to land (Equoria-dklvd.2).
