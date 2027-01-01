/**
 * The places a groom has, as GET /api/v1/grooms/user/:userId sends them (Equoria-oiwo1): how
 * many horses the groom looks after now, the most one groom may have, and what is left. The
 * Assign Groom window reads all three. An ended assignment is not a taken place.
 *
 * Real route, real database.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { cleanupTestHorses, createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { maxHorsesPerGroom } from '../services/groomFeeBasisService.mjs';
import { createGroomPayFixtures } from './helpers/groomPayFixtures.mjs';

const prefix = 'TestFixture-oiwo1';
const { cleanup, makePlayer, makeGroom } = createGroomPayFixtures(prefix);
const horses = [];
// Runs before the shared cleanup: the horses' assignments go first.
const ownCleanup = createCleanupTracker();
ownCleanup.add(
  () => prisma.groomAssignment.deleteMany({ where: { groom: { name: { startsWith: prefix } } } }),
  'assignments',
);
ownCleanup.add(() => cleanupTestHorses(prisma, horses), 'horses');

afterAll(async () => {
  await ownCleanup.run();
  await cleanup.run();
}, 120000);

/** `groom` has `active` horses now and had `ended` others before. */
async function giveHorses(player, groom, active, ended) {
  for (let i = 0; i < active + ended; i += 1) {
    const horse = await createTestHorse(
      prisma,
      { name: `${prefix}-horse-${groom.id}-${i}`, sex: 'Mare', age: 5, userId: player.id },
      horses,
    );
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: player.id, isActive: i < active },
    });
  }
}

describe('GET /api/v1/grooms/user/:userId sends each groom’s places', () => {
  it('counts only the horses the groom has now, of the most a groom may have', async () => {
    const player = await makePlayer();
    const full = await makeGroom(player);
    const roomy = await makeGroom(player);
    const idle = await makeGroom(player);
    await giveHorses(player, full, maxHorsesPerGroom, 1);
    await giveHorses(player, roomy, 1, 1);
    // More than the most, which the service refuses to make: the places left stay at none.
    const over = await makeGroom(player);
    await giveHorses(player, over, maxHorsesPerGroom + 1, 0);

    const res = await request(app)
      .get(`/api/v1/grooms/user/${player.id}`)
      .set('Authorization', `Bearer ${player.token}`);

    expect(res.status).toBe(200);
    const places = groom => {
      const sent = res.body.grooms.find(row => row.id === groom.id);
      return [sent.currentAssignments, sent.maxAssignments, sent.availableSlots];
    };
    expect(maxHorsesPerGroom).toBe(20);
    expect(places(full)).toEqual([20, 20, 0]);
    expect(places(roomy)).toEqual([1, 20, 19]);
    expect(places(idle)).toEqual([0, 20, 20]);
    expect(places(over)).toEqual([21, 20, 0]);
    const active = res.body.activeGrooms.find(row => row.id === full.id);
    expect(active).toMatchObject({ currentAssignments: 20, maxAssignments: 20, availableSlots: 0 });
  }, 120000);
});
