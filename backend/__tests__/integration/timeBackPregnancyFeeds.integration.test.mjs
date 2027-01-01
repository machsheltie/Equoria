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
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../helpers/rowLockBarrier.mjs';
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
  preparePost,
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
let barrierClient;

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
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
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

/** Asks for the code; gives what sends the undo. */
async function prepareUndo(staff, timeBackId) {
  const code = await freshCode(staff.user, staff.device, 'timeBackUndo');
  return preparePost(`${staffApi}/time-back/${timeBackId}/undo`, staff.user, { code }, staff.device);
}

async function undo(staff, timeBackId) {
  const send = await prepareUndo(staff, timeBackId);
  expect((await send()).status).toBe(200);
}

async function dayOpenFor(owner, { id }, when) {
  const res = await atInstant(when, () => owner.get(`/horses/${id}`));
  expect(res.status).toBe(200);
  return res.body.data.feedingDayOpen;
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
    /** What her page is told then: is this day open to a feed for her foal? */
    dayOpen: when => dayOpenFor(owner, mare, when),
    clockDay: async () => gameDayIndex((await horseNow(mare.id)).lastFedDate) - firstDay,
    /** Her next feeds are of this kind. */
    equip: equippedFeedType => prisma.horse.update({ where: { id: mare.id }, data: { equippedFeedType } }),
    /** Units of feed left of the 30. */
    unitsLeft: () => owner.unitsOf(tier),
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

  it('a hungry mare: a day only the feed clock moved to is still open, to a pregnancy herb too', async () => {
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

  it('a well-fed mare is fed once on a day only her feed clock moved to', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.breed(at(0, 12));
    await mare.fedOn([0, 1], 20);
    // Not in foal, and fed on the same evenings.
    const other = await horse(mare.owner, {
      createdAt: inGameBeforeTheOutage,
      equippedFeedType: tier,
      lastFedDate: at(1, 20),
    });

    const timeBackId = await giveBack(staff, at(1, 22), at(2, 4));
    expect(await mare.bredOnDay()).toBe(0);
    for (const { id } of [mare.mare, other]) {
      expect(gameDayIndex((await horseNow(id)).lastFedDate) - firstDay).toBe(2);
    }

    const before = await mare.unitsLeft();
    await mare.fedOn([2], 9);
    expect(await mare.counts()).toEqual({ [tier]: 3 });
    expect((await mare.feed(at(2, 20))).status).toBe(400);
    expect((await atInstant(at(2, 20), () => mare.owner.feed(other))).status).toBe(400);
    expect(await mare.unitsLeft()).toBe(before - 1);
    expect(await mare.counts()).toEqual({ [tier]: 3 });

    await mare.fedOn([3, 4, 5, 6], 20);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
    await undo(staff, timeBackId);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('an evening breeding and a late feed: one outage leaves all seven days (Codex n7kna-r1)', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));
    await mare.fedOn([1]);
    await mare.fedOn([2], 22);

    await giveBack(staff, at(3, 4), at(3, 10));
    expect(await mare.bredOnDay()).toBe(1);
    // Days 1 and 2 have a feed; her feed clock stands on day 3, which has none.
    expect(await mare.counts()).toEqual({ [tier]: 2 });
    await mare.fedOn([3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('two feeds sent together on such a day: one is given', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.breed(at(0, 12));
    await mare.fedOn([0, 1], 20);
    await giveBack(staff, at(1, 22), at(2, 4));

    const before = await mare.unitsLeft();
    const answers = await atInstant(at(2, 9), () =>
      Promise.all([mare.owner.feed(mare.mare), mare.owner.feed(mare.mare)]),
    );
    expect(answers.map(res => res.status).sort()).toEqual([200, 400]);
    expect(await mare.unitsLeft()).toBe(before - 1);
    expect(await mare.counts()).toEqual({ [tier]: 3 });
  }, 120_000);

  it('a feed clock a time-back moved is no feed of the breeding day (Codex n7kna-r1, round 2)', async () => {
    const staff = await newOwner();
    const mare = await breeder({ equippedFeedType: 'basic' }, [
      feedRecord('basic', 5),
      herbRecord('raspberryLeafBlend'),
    ]);
    await mare.fedOn([0], 22);
    const timeBackId = await giveBack(staff, at(1, 4), at(1, 10));
    expect(await mare.clockDay()).toBe(1);
    await mare.breed(at(1, 12));
    expect(await mare.counts()).toEqual({});
    await undo(staff, timeBackId);
    expect(await mare.clockDay()).toBe(0);

    await mare.equip(tier);
    expect(answer(await mare.feed(at(1, 15), 'raspberryLeafBlend'))).toEqual({
      status: 200,
      code: undefined,
    });
    const { pregnancyPoints: herbPoints } = herbFeedingEffects(feedingHerbById('raspberryLeafBlend'), tier);
    expect(await mare.counts()).toEqual({ [tier]: 1, herbPoints });
    await mare.fedOn([2, 3, 4, 5, 6, 7]);
    expect(await mare.counts()).toEqual({ [tier]: 7, herbPoints });
  }, 120_000);

  it('a mare bred after the time-back is fed on her breeding day, and keeps all seven', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    const timeBackId = await giveBack(staff, at(0, 22), at(1, 5));
    await mare.breed(at(1, 10));
    expect(await mare.clockDay()).toBe(1);

    await mare.fedOn([1], 20);
    expect((await mare.feed(at(1, 21))).status).toBe(400);
    expect(await mare.counts()).toEqual({ [tier]: 1 });
    await mare.fedOn([2, 3, 4, 5, 6, 7], 20);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
    await undo(staff, timeBackId);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('a mare bred between the outage and the time-back is fed on her breeding day', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(1, 10));
    // Her pregnancy began after the outage and stays; last evening's feed clock moves onto day 1.
    await giveBack(staff, at(0, 22), at(1, 5));
    expect(await mare.bredOnDay()).toBe(1);
    expect(await mare.clockDay()).toBe(1);

    const before = await mare.unitsLeft();
    await mare.fedOn([1], 20);
    expect((await mare.feed(at(1, 21))).status).toBe(400);
    expect(await mare.unitsLeft()).toBe(before - 1);
    await mare.fedOn([2, 3, 4, 5, 6, 7], 20);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('a mare who arrived fed is not fed again that day, with a time-back or without', async () => {
    const staff = await newOwner();
    // As the Horse Trader gives her: fed now, and no feed tier (horseArrivalCare).
    const mare = await breeder({ lastFedDate: at(0, 8), hungerSince: at(0, 8) });
    await mare.breed(at(0, 9));
    expect((await mare.feed(at(0, 10))).status).toBe(400);

    // Her pregnancy and her feed clock both move, and both stay on day 0.
    await giveBack(staff, at(0, 11), at(0, 15));
    expect(await mare.bredOnDay()).toBe(0);
    expect(await mare.clockDay()).toBe(0);
    expect((await mare.feed(at(0, 20))).status).toBe(400);
    expect(await mare.unitsLeft()).toBe(30);
    expect(await mare.counts()).toEqual({});
    await mare.fedOn([1]);
    expect(await mare.counts()).toEqual({ [tier]: 1 });
  }, 120_000);

  it("the day's first real feed is the one her last feed tier names", async () => {
    const staff = await newOwner();
    const mare = await breeder({ equippedFeedType: 'basic' }, [feedRecord('basic', 5)]);
    await mare.breed(at(0, 12));
    await mare.fedOn([1], 20);
    const timeBackId = await giveBack(staff, at(1, 22), at(2, 4));
    expect(await mare.clockDay()).toBe(2);

    await mare.equip(tier);
    const fed = await mare.feed(at(2, 9));
    expect(fed.status).toBe(200);
    expect(fed.body.data.horse.lastFedTier).toBe(tier);
    await undo(staff, timeBackId);
    expect((await horseNow(mare.mare.id)).lastFedTier).toBe(tier);
  }, 120_000);

  it('a hungry mare fed after a time-back and bred that day starts with the feed of that day', async () => {
    const staff = await newOwner();
    // Hungry enough to be fed on a day her feed clock was moved to, in foal or not.
    const mare = await breeder({ equippedFeedType: 'basic', lastFedDate: at(-7, 12) }, [feedRecord('basic', 5)]);
    await mare.fedOn([0], 20);
    await giveBack(staff, at(0, 22), at(1, 4));
    expect(await mare.clockDay()).toBe(1);

    await mare.equip(tier);
    await mare.fedOn([1], 9);
    // The day's second feed changes nothing for the day.
    await mare.equip('basic');
    await mare.fedOn([1], 10);
    await mare.breed(at(1, 12));
    expect(await mare.counts()).toEqual({ [tier]: 1 });
  }, 120_000);

  it('her feed clock on a day after the seven opens no day', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.breed(at(0, 12));
    await mare.fedOn([0, 1, 2, 3, 4, 5, 6], 20);

    await giveBack(staff, at(6, 22), at(7, 4));
    expect(await mare.bredOnDay()).toBe(0);
    expect((await mare.feed(at(7, 9))).status).toBe(400);
    expect(await mare.counts()).toEqual({ [tier]: 7 });
  }, 120_000);

  it('her page says the day is open, and closed once she is fed (Equoria-xrbw9)', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.breed(at(0, 12));
    await mare.fedOn([0, 1], 20);
    expect(await mare.dayOpen(at(1, 21))).toBe(false);
    const row = { createdAt: inGameBeforeTheOutage, equippedFeedType: tier, lastFedDate: at(1, 20) };
    const notInFoal = await horse(mare.owner, row);
    // In foal with no record of her days: her feed clock decides, for the page as for the feed.
    const unrecorded = await horse(mare.owner, { ...row, inFoalSinceDate: at(0, 12) });
    await giveBack(staff, at(1, 22), at(2, 4));

    expect(await mare.dayOpen(at(2, 9))).toBe(true);
    for (const other of [notInFoal, unrecorded]) {
      expect(await dayOpenFor(mare.owner, other, at(2, 9))).toBe(false);
      expect((await atInstant(at(2, 9), () => mare.owner.feed(other))).status).toBe(400);
    }
    // For her owner only.
    const visitor = await player();
    playerIds.push(visitor.id);
    expect((await visitor.get(`/horses/${mare.mare.id}`)).status).toBe(404);
    const visit = await visitor.get(`/horses/${mare.mare.id}/visit`);
    expect(visit.status).toBe(200);
    expect(JSON.stringify(visit.body)).not.toContain('feedingDayOpen');

    await mare.fedOn([2], 9);
    expect(await mare.dayOpen(at(2, 10))).toBe(false);
    await mare.fedOn([3, 4, 5, 6], 20);
    // Day 7 is the day she is due: she may be fed, and it is no day of her foal's.
    expect(await mare.dayOpen(at(7, 9))).toBe(false);
  }, 120_000);

  it('her page opens the breeding day of a mare bred after the time-back (Equoria-xrbw9)', async () => {
    const staff = await newOwner();
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await giveBack(staff, at(0, 22), at(1, 5));
    expect(await mare.dayOpen(at(1, 9))).toBe(false);

    await mare.breed(at(1, 10));
    expect(await mare.clockDay()).toBe(1);
    expect(await mare.dayOpen(at(1, 11))).toBe(true);
    await mare.fedOn([1], 20);
    expect(await mare.dayOpen(at(1, 21))).toBe(false);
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

/**
 * PostgreSQL checks a horse's foreign keys again from the second time on that one transaction
 * updates it, and so takes her owner's account after the horse. A steward's rename holds that
 * account and waits for the horse. So a mare whose pregnancy is all that moves is updated once.
 *
 * The order is forced, not timed: another connection holds the mare's training record, which the
 * time-back takes after it has moved her pregnancy. The rename is sent once the time-back waits.
 */
describe("a steward's rename of a mare in foal during a time-back (Equoria-n7kna)", () => {
  /** Only her pregnancy is before the outage's end: fed on day 2 at noon, after it was over. */
  async function mareMovedOnce() {
    const mare = await breeder();
    await mare.fedOn([0], 20);
    await mare.breed(at(0, 22));
    await mare.fedOn([1, 2]);
    expect(await mare.counts()).toEqual({ [tier]: 3 });
    const training = await prisma.trainingLog.create({
      data: { horseId: mare.mare.id, discipline: 'Dressage', trainedAt: at(0, 9) },
    });
    return { mare, training };
  }
  const outage = [at(2, 4), at(2, 10)];

  /** Her columns the time-back moved: with a second one she would be updated twice anyway. */
  async function movedColumns(timeBackId, { mare }) {
    const rows = await prisma.timeBackChange.findMany({
      where: { timeBackId, tableName: 'horses', rowId: String(mare.id) },
      select: { field: true },
    });
    return rows.map(row => row.field);
  }

  /** Sends the time-back, then the rename, each once the one before it waits; gives the first answer. */
  async function renameDuring(sendTimeBack, { mare, training }) {
    const steward = await newOwner();
    const name = `TestFixture-n7kna-re-${mare.mare.id}`;
    const sendRename = await preparePost(
      `${staffApi}/content/horses/${mare.mare.id}/rename`,
      steward.user,
      { name, reason: 'Test of a rename during a time-back' },
      steward.device,
    );
    const ownPids = await appPoolSessionPids(prisma);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "training_logs" WHERE "id" = ${training.id} FOR NO KEY UPDATE`,
    );
    const sent = [];
    try {
      for (const send of [sendTimeBack, sendRename]) {
        sent.push(Promise.resolve(send()));
        await waitForBlockedSessions(barrierClient, barrier.pid, sent.length, 15_000, { among: ownPids });
      }
    } finally {
      await barrier.release();
      await Promise.allSettled(sent);
    }
    const [timeBack, renamed] = await Promise.all(sent);
    expect({ timeBack: timeBack.status, rename: renamed.status }).toEqual({ timeBack: 200, rename: 200 });
    expect((await horseNow(mare.mare.id)).name).toBe(name);
    return timeBack;
  }

  it('both finish when the time-back is given', async () => {
    const staff = await newOwner();
    const made = await mareMovedOnce();
    const code = await freshCode(staff.user, staff.device, 'timeBackApply');
    const [start, end] = outage.map(easternWall);
    const sendApply = await preparePost(`${staffApi}/time-back/apply`, staff.user, { start, end, code }, staff.device);

    const applied = await renameDuring(sendApply, made);
    expect(await movedColumns(applied.body.data.id, made.mare)).toEqual(['inFoalSinceDate']);
    expect(await made.mare.bredOnDay()).toBe(1);
    expect(await made.mare.counts()).toEqual({ [tier]: 2 });
  }, 120_000);

  it('both finish when the time-back is undone', async () => {
    const staff = await newOwner();
    const made = await mareMovedOnce();
    const timeBackId = await giveBack(staff, ...outage);
    expect(await movedColumns(timeBackId, made.mare)).toEqual(['inFoalSinceDate']);
    expect(await made.mare.counts()).toEqual({ [tier]: 2 });

    await renameDuring(await prepareUndo(staff, timeBackId), made);
    expect(await made.mare.bredOnDay()).toBe(0);
    expect(await made.mare.counts()).toEqual({ [tier]: 3 });
  }, 120_000);
});
