/**
 * The leaked-fixture purge and a player's custom barns (Equoria-zo8qx).
 *
 * Game-wide suite lock exclusive (Equoria-cv50k): the purge script is refused while another
 * file holds the nightly-job barrier.
 *
 * @gameWideLock exclusive
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { executeScopedPurge } from '../../../scripts/purge-leaked-test-fixtures.mjs';

// Equoria-zo8qx: CustomBarn.userId is ON DELETE RESTRICT, so the leaked-fixture purge must
// clear a fixture user's barns (and the horses in them) before it deletes the user.
const fixturePrefix = 'TestFixture-zo8qx-purge';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const barnIds = [];

let breed;

async function makeUserWithBarnAndHorse(label) {
  const tag = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      username: `${fixturePrefix}-${label}-${tag}`,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Purge',
      lastName: label,
      emailVerified: true,
      customBarnSlots: 1,
    },
  });
  userIds.push(user.id);
  const barn = await prisma.customBarn.create({ data: { userId: user.id, name: `${label} barn`, isActive: true } });
  barnIds.push(barn.id);
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-${label}-${tag}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId: breed.id,
      userId: user.id,
      customBarnId: barn.id,
    }),
  });
  horseIds.push(horse.id);
  return { user, barn, horse };
}

beforeAll(async () => {
  cleanup.add(
    () => prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { customBarnId: null } }),
    'detachCustomBarns',
  );
  cleanup.add(() => prisma.customBarn.deleteMany({ where: { id: { in: barnIds } } }), 'customBarns');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'custom barn test breed' },
  });
});

afterAll(async () => {
  await cleanup.run();
  await prisma.$disconnect();
});

describe('leaked-fixture purge and custom barns', () => {
  it('without the barn seam the RESTRICT key would block: a barn owner cannot simply be deleted', async () => {
    const { user } = await makeUserWithBarnAndHorse('restrict');
    let refused = false;
    try {
      await prisma.user.deleteMany({ where: { id: user.id } });
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
  });

  it('purges a fixture user who owns a barn with a horse in it, and leaves other users untouched', async () => {
    const target = await makeUserWithBarnAndHorse('target');
    const bystander = await makeUserWithBarnAndHorse('bystander');

    const result = await executeScopedPurge([target.user.id], [target.horse.id]);

    expect(result.deletedUsers).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: target.user.id } })).toBeNull();
    expect(await prisma.customBarn.findUnique({ where: { id: target.barn.id } })).toBeNull();
    expect(await prisma.horse.findUnique({ where: { id: target.horse.id } })).toBeNull();

    // Not in the purge scope: user, barn and horse (still inside its barn) are unchanged.
    expect(await prisma.user.findUnique({ where: { id: bystander.user.id } })).not.toBeNull();
    expect(await prisma.customBarn.findUnique({ where: { id: bystander.barn.id } })).not.toBeNull();
    const kept = await prisma.horse.findUnique({ where: { id: bystander.horse.id } });
    expect(kept.customBarnId).toBe(bystander.barn.id);
  });
});
