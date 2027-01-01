/**
 * The Vet's horse list is read against one clock (Equoria-7tlt5): a read that crosses Eastern
 * midnight lists a horse, and says how it is, as of the moment the list was asked for. A mare
 * on the eve of 21 is never listed by the old day and described by the new one.
 *
 * Real DB and the real controller. Only the moment is set: the real findMany runs, and the
 * date (only Date) passes midnight as its rows come back.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { atInstant } from '../../../../__tests__/helpers/atInstant.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { getVetHorses } from '../controllers/vetController.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();

let user;

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `vetoneclock-${tag}@test.com`,
      username: `vetoneclock${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Vet',
      lastName: 'Clock',
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'users');
}, 30000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(() => cleanup.run(), 30000);

async function list() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(answer) {
      res.body = answer;
      return res;
    },
  };
  await getVetHorses({ user: { id: user.id } }, res);
  return res;
}

describe('GET /vet/horses across Eastern midnight', () => {
  it('answers for one moment on the night a horse turns 21', async () => {
    const midnight = startOfGameDayIndex(gameDayIndex(new Date()) + 1).getTime();

    await atInstant(new Date(midnight - 1000), async () => {
      // 20 today and 21 tomorrow; vetted 7 days ago, so Excellent today and Very Good tomorrow.
      const mare = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `TestFixture-VetOneClock-${randomBytes(4).toString('hex')}`,
          sex: 'Mare',
          age: 20,
          dateOfBirth: gameCalendarDate(new Date(), -(21 * 7 - 1)),
          userId: user.id,
          healthStatus: 'Good',
          lastFedDate: new Date(),
          lastVettedDate: gameCalendarDate(new Date(), -7),
        }),
      });

      // The client is shared: keep the unbound method and put it back by assignment.
      const realFindMany = prisma.horse.findMany;
      prisma.horse.findMany = async function (...args) {
        const rows = await realFindMany.apply(this, args);
        jest.setSystemTime(new Date(midnight + 1000));
        return rows;
      };
      let res;
      try {
        res = await list();
      } finally {
        prisma.horse.findMany = realFindMany;
      }

      expect(res.statusCode).toBe(200);
      expect(res.body.data).toEqual([
        {
          id: mare.id,
          name: mare.name,
          vetted: true,
          vetHealth: 'Excellent',
          healthCheckFee: null,
          geneticsTested: false,
        },
      ]);

      // The real method is back, and the next read is the new day's: she is no longer listed.
      expect((await list()).body.data).toEqual([]);
    });
  }, 30000);
});
