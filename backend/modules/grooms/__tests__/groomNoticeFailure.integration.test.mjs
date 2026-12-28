import { afterAll, afterEach, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { processWeeklyCareerProgression } from '../services/groomCareerProgressionService.mjs';

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
afterEach(() => cleanup.run());
afterAll(() => barrierClient.$disconnect());

function createGroom(userId, name, careerWeeks) {
  return prisma.groom.create({
    data: {
      userId,
      name,
      personality: 'gentle',
      startAge: 20,
      careerWeeks,
      retirementSchedule: { create: { retirementAge: 50 } },
    },
  });
}

async function readProgress(groomId) {
  const [groom, ticks] = await Promise.all([
    prisma.groom.findUniqueOrThrow({
      where: { id: groomId },
      select: { careerWeeks: true, retired: true, retirementSchedule: { select: { noticeSentAt: true } } },
    }),
    prisma.staffCareerTick.count({ where: { staffKind: 'groom', staffId: groomId } }),
  ]);
  return {
    careerWeeks: groom.careerWeeks,
    retired: groom.retired,
    noticeSentAt: groom.retirementSchedule.noticeSentAt,
    ticks,
  };
}

it('retries a blocked retirement notice on the next weekly pass before retiring the groom', async () => {
  const username = `TestFixture-hu0tu-${randomUUID()}`;
  const owner = await prisma.user.create({
    data: {
      username,
      email: `${username}@example.com`,
      password: 'unused',
      firstName: 'Groom',
      lastName: 'Owner',
    },
  });
  const groomIds = [];
  cleanup.add(
    () => prisma.staffCareerTick.deleteMany({ where: { staffKind: 'groom', staffId: { in: groomIds } } }),
    'career ticks',
  );
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.user.delete({ where: { id: owner.id } }), 'owner and notices');
  const nearingRetirement = await createGroom(owner.id, 'Nearing retirement', 28);
  groomIds.push(nearingRetirement.id);
  const ordinary = await createGroom(owner.id, 'Early career', 5);
  groomIds.push(ordinary.id);
  const notices = () => prisma.notification.findMany({ where: { userId: owner.id, type: 'groomRetiring' } });

  const barrier = await openRowLockBarrier(
    barrierClient,
    tx => tx.$queryRaw`
    SELECT "groomId" FROM "groom_retirement_schedules"
    WHERE "groomId" = ${nearingRetirement.id} FOR UPDATE`,
  );
  const blockedPass = processWeeklyCareerProgression(owner.id);
  let blocked;
  try {
    await waitForBlockedSessions(barrierClient, barrier.pid, 1);
    // Keep the real schedule claim blocked past Prisma's five-second transaction timeout.
    await delay(5500);
  } finally {
    await barrier.release();
    blocked = await blockedPass;
  }

  expect(blocked.errors).toEqual([expect.objectContaining({ groomId: nearingRetirement.id })]);
  expect(await readProgress(nearingRetirement.id)).toEqual({
    careerWeeks: 28,
    retired: false,
    noticeSentAt: null,
    ticks: 0,
  });
  expect(await notices()).toEqual([]);
  expect(blocked).toMatchObject({ processed: 1, retired: 0 });
  expect(await readProgress(ordinary.id)).toEqual({
    careerWeeks: 6,
    retired: false,
    noticeSentAt: null,
    ticks: 1,
  });

  const retry = await processWeeklyCareerProgression(owner.id);
  expect(retry).toMatchObject({ processed: 2, retired: 0, errors: [] });
  expect(await readProgress(nearingRetirement.id)).toEqual({
    careerWeeks: 29,
    retired: false,
    noticeSentAt: expect.anything(),
    ticks: 1,
  });
  const sent = await notices();
  expect(sent).toEqual([
    expect.objectContaining({
      payload: { groomId: nearingRetirement.id, groomName: nearingRetirement.name, horses: [] },
    }),
  ]);

  // The week between the two passes: told seven game days ago (Equoria-b3511).
  await prisma.groomRetirementSchedule.update({
    where: { groomId: nearingRetirement.id },
    data: { noticeSentAt: sameGameClockDaysLater(new Date(), -7) },
  });
  const retirement = await processWeeklyCareerProgression(owner.id);
  expect(retirement).toMatchObject({ processed: 2, retired: 1, errors: [] });
  expect(await readProgress(nearingRetirement.id)).toEqual({
    careerWeeks: 30,
    retired: true,
    noticeSentAt: expect.anything(),
    ticks: 2,
  });
  expect(await notices()).toEqual(sent);
}, 30000);
