/**
 * The seven feeding days of a mare in foal after a time-back (Equoria-n7kna,
 * docs/features/admin-time-back.md). A time-back moves the pregnancy and the feed clock. Her feeds
 * keep the real days they were given on, and the count is taken again from those: each feed once,
 * each day once, only the seven Eastern days of the pregnancy, never more than seven.
 *
 * Real routes, sign-in, the Owner's real fresh codes, real database; only the date is set while
 * something is bred or fed. Day 0 is the breeding day, far enough back that every day a case needs
 * is over. Apply changes every matching row in the shared database, so every time-back is undone.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route, restoreHold,
 * the jobs hold route, undoTimeBack, the time-back undo route over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../helpers/deleteUsersInLockOrder.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import { sharedBreed } from '../../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';
import { feedingHerbById, herbFeedingEffects } from '../../modules/economy/index.mjs';
import { answer, feedRecord, herbPlayers, herbRecord } from '../../modules/horses/__tests__/helpers/herbPlayers.mjs';
import { checkFreshCode, requestFreshCode } from '../../modules/staff/services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../../modules/staff/services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from '../../modules/staff/__tests__/helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  inGameBeforeTheOutage,
  restoreHold,
  snapshotHold,
} from '../../modules/staff/__tests__/helpers/timeBackFixtures.mjs';

const tier = 'performance';
const hourMs = 3_600_000;
const firstDay = gameDayIndex(new Date()) - 14;
/** `hour` o'clock on day `day` of the case. No case uses 1 or 2, which a clock change may touch. */
const at = (day, hour) => new Date(startOfGameDayIndex(firstDay + day).getTime() + hour * hourMs);

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbfeed');
const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-n7kna');
const playerIds = [];
const staffMembers = [];
let holdBefore;
let breedId;

/** An Owner of her own for each case: the server sends each only 3 codes per purpose. */
async function newOwner() {
  const user = await makeUser('owner');
  const staff = { user, device: await checkIn(user) };
  staffMembers.push(staff);
  return staff;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  breedId = (await sharedBreed()).id;
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  // Only undone time-backs: one still applied keeps its record, so it can still be reversed.
  cleanup.add(async () => {
    const ids = (
      await prisma.timeBack.findMany({
        where: { appliedById: scope(), reversedAt: { not: null } },
        select: { id: true },
      })
    ).map(row => row.id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(
    () => prisma.breedingRecord.deleteMany({ where: { mareOwnerId: { in: playerIds } } }),
    'breeding records',
  );
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: { in: playerIds } } }), 'audit log');
  cleanup.add(() => cleanUp(), 'players and horses');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'staff');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  const holder = await newOwner();
  // Apply needs the nightly jobs held.
  expect((await post(`${staffApi}/jobs/hold`, holder.user, {}, holder.device)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

beforeEach(() => startEmailCapture());

// Safety net after every case: never leave a time-back applied, so the next can apply.
afterEach(async () => {
  try {
    const open = await prisma.timeBack.findMany({
      where: { appliedById: { in: createdUserIds }, reversedAt: null },
      orderBy: { id: 'desc' },
      select: { id: true, appliedById: true },
    });
    for (const { id, appliedById } of open) {
      const owner = staffMembers.find(staff => staff.user.id === appliedById).user;
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

/** Gives the outage from `start` to `end` back; answers the time-back's number. */
async function giveBack(staff, start, end) {
  const code = await freshCode(staff.user, staff.device, 'timeBackApply');
  const res = await post(
    `${staffApi}/time-back/apply`,
    staff.user,
    { start: easternWall(start), end: easternWall(end), code },
    staff.device,
  );
  expect(res.status).toBe(200);
  return res.body.data.id;
}

async function undo(staff, timeBackId) {
  const code = await freshCode(staff.user, staff.device, 'timeBackUndo');
  const url = `${staffApi}/time-back/${timeBackId}/undo`;
  expect((await post(url, staff.user, { code }, staff.device)).status).toBe(200);
}

/** A player with feed, a stallion, and a mare last fed the day before day 0 unless `extra` says so. */
async function breeder(extra = {}, inventory = []) {
  const owner = await player([feedRecord(tier, 30), ...inventory]);
  playerIds.push(owner.id);
  const row = {
    breedId,
    dateOfBirth: gameCalendarDate(at(0, 12), -6 * 7),
    lastVettedDate: gameCalendarDate(at(0, 12), -1),
    createdAt: inGameBeforeTheOutage,
    equippedFeedType: tier,
    lastFedDate: at(-1, 12),
    hungerSince: null,
  };
  const sire = await horse(owner, { ...row, sex: 'Stallion' });
  const mare = await horse(owner, { ...row, sex: 'Mare', ...extra });
  const feed = (when, herb) => atInstant(when, () => owner.feed(mare, herb));
  return {
    owner,
    mare,
    feed,
    /** Fed once at `hour` on each of these days; every one must be accepted. */
    async fedOn(days, hour = 12) {
      for (const day of days) {
        expect({ day, status: (await feed(at(day, hour))).status }).toEqual({ day, status: 200 });
      }
    },
    async breed(when) {
      const res = await atInstant(when, () => owner.post('/horses/foals', { sireId: sire.id, damId: mare.id }));
      expect(res.body).toMatchObject({ success: true });
      return res;
    },
    async bredOnDay() {
      return gameDayIndex((await horseNow(mare.id)).inFoalSinceDate) - firstDay;
    },
    counts: async () => (await horseNow(mare.id)).pregnancyFeedingsByTier,
  };
}

describe('the feeding days of a mare in foal after a time-back (Equoria-n7kna)', () => {
  it('an evening breeding moved past midnight never lets eight days count', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));
    await mare.fedOn([1]);
    expect(await mare.counts()).toEqual({ [tier]: 2 });
    // In foal with no record of her days, as every mare bred before there was one: left as she is.
    const unrecorded = await horse(mare.owner, {
      inFoalSinceDate: at(0, 22),
      pregnancyFeedingsByTier: { [tier]: 2 },
      createdAt: inGameBeforeTheOutage,
    });

    const timeBackId = await giveBack(staff, at(2, 4), at(2, 10));
    expect(await mare.bredOnDay()).toBe(1);
    // Two feeds now lie on day 1, her new first day, and a day counts once.
    expect(await mare.counts()).toEqual({ [tier]: 1 });

    await mare.fedOn([2, 3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
    // Day 8 is the day she is due.
    await mare.fedOn([8]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });

    await undo(staff, timeBackId);
    expect(await mare.bredOnDay()).toBe(0);
    // Days 0 to 6 as they really were.
    expect(await mare.counts()).toEqual({ [tier]: 7 });
    expect((await horseNow(unrecorded.id)).pregnancyFeedingsByTier).toEqual({ [tier]: 2 });
  }, 120_000);

  it('a missed day stays missed, and undo gives back the count there was', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));
    await mare.fedOn([1, 2]);

    const timeBackId = await giveBack(staff, at(3, 4), at(3, 10));
    expect(await mare.counts()).toEqual({ [tier]: 2 });
    await undo(staff, timeBackId);
    expect(await mare.counts()).toEqual({ [tier]: 3 });
  }, 120_000);

  it('a feed on the day she was due counts once the pregnancy has moved over it', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.breed(at(0, 22));
    await mare.fedOn([1, 2, 3, 4, 5, 6, 7]);
    // Nothing on day 0, and day 7 is the day she is due.
    expect(await mare.counts()).toEqual({ [tier]: 6 });

    const timeBackId = await giveBack(staff, at(7, 14), at(7, 20));
    expect(await mare.bredOnDay()).toBe(1);
    expect(await mare.counts()).toEqual({ [tier]: 7 });

    await undo(staff, timeBackId);
    expect(await mare.counts()).toEqual({ [tier]: 6 });
  }, 120_000);

  it('a mare fed on every day she could be keeps all seven', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));

    await giveBack(staff, at(1, 4), at(1, 10));
    // Her feed moved to day 1 with the pregnancy, so day 1 is not open to another.
    expect((await mare.feed(at(1, 12))).status).toBe(400);
    expect(await mare.counts()).toEqual({ [tier]: 1 });
    await mare.fedOn([2, 3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('a second feed the time-back puts on the next day keeps a day of its own', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 21));
    await mare.fedOn([1], 22);

    await giveBack(staff, at(2, 4), at(2, 10));
    expect(await mare.bredOnDay()).toBe(1);
    expect((await mare.feed(at(2, 12))).status).toBe(400);
    expect(await mare.counts()).toEqual({ [tier]: 2 });
    await mare.fedOn([3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('a day an earlier feed has taken is not counted again, nor open to a pregnancy herb', async () => {
    const staff = await newOwner();
    const mare = await breeder({}, [herbRecord('raspberryLeafBlend')]);
    // The feed clock stays on day 0; the pregnancy, and that feed with it, go to day 1.
    await mare.fedOn([0], 8);
    await mare.breed(at(0, 22));
    await giveBack(staff, at(1, 4), at(1, 10));
    expect(await mare.bredOnDay()).toBe(1);

    const shelf = await atInstant(at(1, 12), () => mare.owner.get(`/horses/${mare.mare.id}/herbs`));
    expect(shelf.body.data.herbs).toMatchObject([{ refusal: { code: 'alreadyCounted' } }]);
    expect(answer(await mare.feed(at(1, 12), 'raspberryLeafBlend'))).toEqual({
      status: 409,
      code: 'alreadyCounted',
    });
    await mare.fedOn([1], 13);
    expect(await mare.counts()).toEqual({ [tier]: 1 });
    await mare.fedOn([2, 3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('a day only the feed clock moved to is still open, to a pregnancy herb too', async () => {
    const staff = await newOwner();
    // Hungry enough to be fed twice on a day.
    const mare = await breeder({ lastFedDate: at(-5, 12) }, [herbRecord('raspberryLeafBlend')]);
    await mare.breed(at(0, 12));
    await mare.fedOn([1], 22);
    const timeBackId = await giveBack(staff, at(2, 4), at(2, 10));
    expect(await mare.bredOnDay()).toBe(0);
    expect(gameDayIndex((await horseNow(mare.mare.id)).lastFedDate) - firstDay).toBe(2);

    expect(answer(await mare.feed(at(2, 12), 'raspberryLeafBlend'))).toEqual({
      status: 200,
      code: undefined,
    });
    const { pregnancyPoints } = herbFeedingEffects(feedingHerbById('raspberryLeafBlend'), tier);
    expect(pregnancyPoints).toBeGreaterThan(0);
    const counted = { [tier]: 2, herbPoints: pregnancyPoints };
    expect(await mare.counts()).toEqual(counted);

    await undo(staff, timeBackId);
    expect(await mare.counts()).toEqual(counted);
  }, 120_000);

  it('two time-backs are both followed, and undone one by one', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));
    await mare.fedOn([1]);
    const first = await giveBack(staff, at(2, 4), at(2, 10));
    await mare.fedOn([2, 3]);
    expect(await mare.counts()).toEqual({ [tier]: 3 });

    // A whole day: the pregnancy and the feeds before it move together.
    const second = await giveBack(staff, at(4, 4), at(5, 4));
    expect(await mare.bredOnDay()).toBe(2);
    expect(await mare.counts()).toEqual({ [tier]: 3 });
    await mare.fedOn([5, 6, 7, 8, 9]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });

    await undo(staff, second);
    // Days 1 to 7: fed on 1, 2, 3, 5, 6 and 7.
    expect(await mare.counts()).toEqual({ [tier]: 6 });
    await undo(staff, first);
    // Days 0 to 6: fed on 0, 1, 2, 3, 5 and 6.
    expect(await mare.counts()).toEqual({ [tier]: 6 });
  }, 120_000);

  it('the record of her days is in no answer a player gets', async () => {
    const mare = await breeder();
    await mare.fedOn([0], 20);
    const answers = [await mare.breed(at(0, 22)), await mare.feed(at(1, 12))];
    const { id } = mare.mare;
    for (const path of [`/horses/${id}`, `/horses/${id}/overview`, '/horses', '/inventory']) {
      answers.push(await mare.owner.get(path));
    }
    expect(answers.every(res => res.status < 300)).toBe(true);
    expect(answers[1].body.data.horse).toHaveProperty('tack');
    for (const res of answers) {
      expect(JSON.stringify(res.body)).not.toMatch(/"(pregnancyFeeds|bredAt)"/);
    }

    const { tack } = await horseNow(id);
    expect(Object.keys(tack.pregnancyFeeds.fed)).toHaveLength(2);
  }, 120_000);
});
