/**
 * Groom.showHandlingSkill is retired; queued Conformation entries carry the
 * approved Show Handling (Equoria-car5d.6, deploy 1 of the column's retirement).
 *
 * Owner ruling 2026-12-04 (Q-G6-FINAL): Show Handling = clamp(0, 35, 17.5 + 5T +
 * 5B + 2R) from the groom's live GroomGrowthProfile items, snapshotted into
 * ShowEntry.groomSnapshot; queued entries are backfilled from their live groom and
 * profile, the neutral 17.5 when inputs are unavailable; half-points are kept and
 * only the final Conformation score is rounded; no stars, no stress.
 *
 * Covered here, on the real database (equoria_test), the real entry rules, the
 * real backfill and the real settlement:
 *   - a new entry (new-format snapshot), an already-queued old-format entry with a
 *     groom, a missing-input entry (groom with no growth profile) and an entry from
 *     before entries recorded their groom: the backfill writes the approved value to
 *     the old ones only, leaves the new one, completed results and an entry with no
 *     groom to resolve unchanged, and a second run changes nothing;
 *   - all four settle once, from their snapshots, with no refund and no profile
 *     drawn for the groom that had none, and the half-points survive into the stored
 *     score inputs while the final score is a whole number;
 *   - no SQL statement of the groom, entry, backfill or settlement paths names the
 *     retired column (deploy 1 left the column in the database until deploy 2,
 *     Equoria-car5d.8, dropped it, so a server still running then never named it); the
 *     detector can fail, and the column is gone from the database.
 *
 * Mechanism (no Prisma mock, no spy), as in retiredStableNeverInSql: the shared
 * client module adopts a `globalThis.__prisma` handle installed before it loads,
 * pointed at a REAL PrismaClient with query-event logging. The only seam is the
 * luck source, passed as `rng`.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const { default: prisma, PrismaClient } = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');

observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

// Imported after the client handle is installed: their imports load the shared client.
const { createTestUser, createTestHorse, createTestShow, cleanupTestData } =
  await import('../../../tests/helpers/testAuth.mjs');
const { careForHealth } = await import('../../../__tests__/helpers/healthFixture.mjs');
const { gameDayIndex, startOfGameDayIndex } = await import('../../../utils/gameTime.mjs');
const { calculateConformationShowScore, checkConformationEntryInTx, executeConformationShow } =
  await import('../services/conformationShowService.mjs');
const { backfillQueuedConformationShowHandling } = await import('../services/conformationShowHandlingBackfill.mjs');

const prefix = 'TestFixture-car5d6-handling';
const retiredColumn = /showHandlingSkill/i;
const tag = randomBytes(4).toString('hex');
let seq = 0;
const groomIds = [];
const statements = [];

const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, score]),
  );
const likesCalm = [{ kind: 'temperament', value: 'Calm', sign: 'positive', revealed: false }];
const dislikesCalm = [{ kind: 'temperament', value: 'Calm', sign: 'negative', revealed: true }];

/** Run `work`, keep every statement it sent for the retired-column scan. */
async function observed(work) {
  const measured = await recorder.measure(work);
  statements.push(...measured.statements);
  return measured.result;
}

async function makeUser(money = 1000) {
  seq += 1;
  const { user } = await createTestUser({
    username: `${prefix}-u${seq}-${tag}`,
    email: `${prefix}-u${seq}-${tag}@example.com`,
    money,
  });
  return user;
}

async function makeHorse(user, conformation) {
  seq += 1;
  return createTestHorse({
    name: `${prefix}-h${seq}-${tag}`,
    userId: user.id,
    conformationScores: regions(conformation),
    gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
    temperament: 'Calm',
    bondScore: 50,
    horseXp: 0,
    titlePoints: 0,
    breedingValueBoost: 0,
    ...careForHealth('Good'),
  });
}

/** A groom on the player's staff; `items` are its growth items, or null for no profile. */
async function makeGroom(user, items) {
  seq += 1;
  const groom = await observed(() =>
    prisma.groom.create({ data: { name: `${prefix}-g${seq}-${tag}`, personality: 'gentle', userId: user.id } }),
  );
  groomIds.push(groom.id);
  if (items) {
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id, items } });
  }
  return groom;
}

async function makeShow(host, status = 'open') {
  seq += 1;
  return createTestShow({
    name: `${prefix}-s${seq}-${tag}`,
    discipline: 'Conformation',
    showType: 'conformation',
    status,
    entryFee: 0,
    prize: 0,
    levelMin: 1,
    levelMax: 10,
    openDate: noonOf(today - 8),
    closeDate: noonOf(today - 1),
    runDate: noonOf(today - 1),
    hostUserId: host.id,
    createdByUserId: host.id,
  });
}

/** What an entry recorded before entries recorded Show Handling (Equoria-mwjst). */
const oldFormatSnapshot = groom => ({
  id: groom.id,
  name: groom.name,
  showHandlingSkill: 'expert',
  personality: 'gentle',
});

const entryOf = (showId, horseId) => prisma.showEntry.findUnique({ where: { showIdHorseId: { showId, horseId } } });

let user;
let show;
let completedShow;
let strayShow;
const horses = {};
const grooms = {};

beforeAll(async () => {
  const host = await makeUser();
  user = await makeUser();
  show = await makeShow(host);
  completedShow = await makeShow(host, 'completed');
  strayShow = await makeShow(host);

  // A new entry, through the real in-transaction entry rules: its groom dislikes
  // Calm horses at entry (12.5); the profile changes afterwards and must not count.
  horses.newEntry = await makeHorse(user, 80);
  grooms.newEntry = await makeGroom(user, dislikesCalm);
  await prisma.groomAssignment.create({
    data: {
      groomId: grooms.newEntry.id,
      foalId: horses.newEntry.id,
      userId: user.id,
      isActive: true,
      startDate: new Date(),
    },
  });
  const decided = await observed(() =>
    prisma.$transaction(tx =>
      checkConformationEntryInTx(tx, { horseId: horses.newEntry.id, groomId: grooms.newEntry.id, userId: user.id }),
    ),
  );
  await prisma.showEntry.create({
    data: {
      showId: show.id,
      horseId: horses.newEntry.id,
      userId: user.id,
      groomId: decided.groomId,
      groomSnapshot: decided.groomSnapshot,
    },
  });
  await prisma.groomGrowthProfile.update({ where: { groomId: grooms.newEntry.id }, data: { items: likesCalm } });

  // An already-queued old-format entry with a groom whose live profile likes Calm (22.5).
  horses.oldQueued = await makeHorse(user, 75);
  grooms.oldQueued = await makeGroom(user, likesCalm);
  // A missing-input entry: its groom has no growth profile (neutral 17.5).
  horses.missingInput = await makeHorse(user, 70);
  grooms.missingInput = await makeGroom(user, null);
  for (const key of ['oldQueued', 'missingInput']) {
    await prisma.showEntry.create({
      data: {
        showId: show.id,
        horseId: horses[key].id,
        userId: user.id,
        groomId: grooms[key].id,
        groomSnapshot: oldFormatSnapshot(grooms[key]),
      },
    });
  }

  // An entry from before entries recorded their groom: presented by the horse's
  // active groom (owner ruling 2026-10-20), whose live profile likes Calm (22.5).
  horses.legacy = await makeHorse(user, 65);
  grooms.legacy = await makeGroom(user, likesCalm);
  await prisma.groomAssignment.create({
    data: {
      groomId: grooms.legacy.id,
      foalId: horses.legacy.id,
      userId: user.id,
      isActive: true,
      startDate: new Date(),
    },
  });
  await prisma.showEntry.create({
    data: { showId: show.id, horseId: horses.legacy.id, userId: user.id, groomSnapshot: null },
  });

  // A completed show's entry keeps its old snapshot.
  horses.completed = await makeHorse(user, 60);
  grooms.completed = await makeGroom(user, likesCalm);
  await prisma.showEntry.create({
    data: {
      showId: completedShow.id,
      horseId: horses.completed.id,
      userId: user.id,
      groomId: grooms.completed.id,
      groomSnapshot: oldFormatSnapshot(grooms.completed),
    },
  });

  // A queued entry with no groom to resolve (no groom, no snapshot, no active
  // assignment) is left for settlement to refuse, never given a groomless snapshot.
  horses.stray = await makeHorse(user, 60);
  await prisma.showEntry.create({
    data: { showId: strayShow.id, horseId: horses.stray.id, userId: user.id, groomSnapshot: null },
  });
}, 120000);

afterAll(async () => {
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await cleanupTestData();
  await observedClient.$disconnect();
}, 60000);

describe('queued Conformation entries take the approved Show Handling (Equoria-car5d.6)', () => {
  let before;
  let summary;

  it('backfills old-format and legacy entries from the live groom and profile, 17.5 without a profile', async () => {
    before = {
      newEntry: (await entryOf(show.id, horses.newEntry.id)).groomSnapshot,
      completed: (await entryOf(completedShow.id, horses.completed.id)).groomSnapshot,
    };
    expect(before.newEntry.showHandling).toEqual({ points: 12.5, temperament: -1, breed: 0, traits: 0 });

    summary = await observed(() =>
      backfillQueuedConformationShowHandling(prisma, { showIds: [show.id, completedShow.id, strayShow.id] }),
    );
    expect(summary).toMatchObject({ updated: 3, alreadyRecorded: 1, noGroom: 1 });

    expect((await entryOf(show.id, horses.oldQueued.id)).groomSnapshot).toEqual({
      id: grooms.oldQueued.id,
      name: grooms.oldQueued.name,
      showHandling: { points: 22.5, temperament: 1, breed: 0, traits: 0 },
    });
    expect((await entryOf(show.id, horses.missingInput.id)).groomSnapshot).toEqual({
      id: grooms.missingInput.id,
      name: grooms.missingInput.name,
      showHandling: { points: 17.5, temperament: 0, breed: 0, traits: 0 },
    });
    const legacy = await entryOf(show.id, horses.legacy.id);
    expect(legacy.groomSnapshot).toEqual({
      id: grooms.legacy.id,
      name: grooms.legacy.name,
      showHandling: { points: 22.5, temperament: 1, breed: 0, traits: 0 },
    });
    expect(legacy.groomId).toBeNull();

    // Left alone: the new-format snapshot, the completed entry, the entry with no groom.
    expect((await entryOf(show.id, horses.newEntry.id)).groomSnapshot).toEqual(before.newEntry);
    expect((await entryOf(completedShow.id, horses.completed.id)).groomSnapshot).toEqual(before.completed);
    expect((await entryOf(strayShow.id, horses.stray.id)).groomSnapshot).toBeNull();
    // Nothing is drawn for the groom that had no profile.
    expect(await prisma.groomGrowthProfile.count({ where: { groomId: grooms.missingInput.id } })).toBe(0);
  }, 120000);

  it('is idempotent: a second run changes nothing', async () => {
    const snapshots = async () =>
      (await prisma.showEntry.findMany({ where: { showId: show.id }, orderBy: { id: 'asc' } })).map(
        e => e.groomSnapshot,
      );
    const first = await snapshots();
    const again = await backfillQueuedConformationShowHandling(prisma, { showIds: [show.id, completedShow.id] });
    expect(again).toMatchObject({ updated: 0, alreadyRecorded: 4 });
    expect(await snapshots()).toEqual(first);
  }, 120000);

  it('all four settle once from their snapshots: no refund, no profile drawn, half-points kept until the final score', async () => {
    const moneyBefore = (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money;

    await observed(() => executeConformationShow(show.id, { rng: () => 0.5 }));

    const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    expect(results).toHaveLength(4);
    const handling = new Map(results.map(r => [r.horseId, r.scoreInputs.showHandling]));
    expect(handling.get(horses.newEntry.id)).toMatchObject({ points: 12.5, temperament: -1, source: 'entry' });
    expect(handling.get(horses.oldQueued.id)).toMatchObject({ points: 22.5, temperament: 1, source: 'entry' });
    expect(handling.get(horses.missingInput.id)).toMatchObject({ points: 17.5, temperament: 0, source: 'entry' });
    expect(handling.get(horses.legacy.id)).toMatchObject({ points: 22.5, temperament: 1, source: 'entry' });
    for (const row of results) {
      expect(Number.isInteger(Number(row.score))).toBe(true);
      expect(Number(row.score)).toBe(calculateConformationShowScore(row.scoreInputs).finalScore);
      // Every entry's handling is a half-point, stored as such; only the final score is rounded.
      expect(row.scoreInputs.showHandling.points % 1).toBe(0.5);
    }

    // No refund: the free entries moved no money; settled once. (The groom with no
    // profile gets one from the staff-growth tick AFTER scoring, recordStaffShowsTx;
    // its score kept the backfilled neutral 17.5 above, not a fresh draw.)
    const moneyAfter = (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money;
    expect(moneyAfter).toBe(moneyBefore);
    await expect(executeConformationShow(show.id, { rng: () => 0.5 })).rejects.toThrow('Show already executed');
    expect(await prisma.competitionResult.count({ where: { showId: show.id } })).toBe(4);
  }, 120000);

  it('no statement of the groom, entry, backfill or settlement paths names the retired column, and the column is gone', async () => {
    expect(statements.length).toBeGreaterThan(20);
    expect(statements.filter(sql => retiredColumn.test(sql))).toEqual([]);

    // The detector can fail. The column no longer exists (Equoria-car5d.8, deploy 2), so a raw statement
    // naming it would error before it could be observed; the detector is proven on statement text.
    const flagged = [
      'SELECT "showHandlingSkill" FROM "grooms" WHERE "id" = $1',
      'SELECT "name" FROM "grooms" WHERE "id" = $1',
    ].filter(sql => retiredColumn.test(sql));
    expect(flagged).toHaveLength(1);

    // Deploy 2: the migration dropped the column from the database.
    const columns = await observedClient.$queryRawUnsafe(
      `SELECT column_name AS "columnName" FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'grooms' AND column_name = 'showHandlingSkill'`,
    );
    expect(columns).toEqual([]);
  }, 120000);
});
