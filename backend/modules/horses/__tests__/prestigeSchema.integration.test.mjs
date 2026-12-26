/**
 * The Prestige schema (Equoria-jyf8c.2, Equoria-jyf8c.7, the columns of Equoria-o9d15 and
 * Equoria-ay5wq): a show's event class and occurrence, the run facts on the ledger, permanent
 * ranks and one-time awards. Every rule here is one the database itself must hold, so each
 * refusal is read from the real database and names the constraint that refused.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { registryBreedFor } from '../../../__tests__/helpers/schemaRows.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { horsePrestigeRules } from '../services/horsePrestige.mjs';

const prefix = 'TestFixture-jyf8c2';
const tag = () => randomBytes(4).toString('hex');
const when = new Date('2026-12-20T12:00:00Z');
const accepted = 'resolved without rejecting';
const legendaryPaths = ['dominantSpecialist', 'multiDisciplineGreat', 'conformationLegend', 'majorEventLegend'];

const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();

async function makeHorse() {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${tag()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2020-01-01T00:00:00Z'),
      age: 6,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

const showData = (extra = {}) => ({
  name: `${prefix}-show-${tag()}`,
  discipline: 'Dressage',
  entryFee: 0,
  levelMin: 1,
  levelMax: 1,
  prize: 0,
  runDate: when,
  status: 'completed',
  ...extra,
});

async function makeShow(extra) {
  const show = await prisma.show.create({ data: showData(extra), select: { id: true } });
  showIds.push(show.id);
  return show;
}

const ledgerData = (horseId, showId, extra = {}) => ({
  horseId,
  showId,
  discipline: 'Dressage',
  showType: 'ridden',
  eventClass: 'regular',
  eventLevel: 1,
  fieldSize: 5,
  distinctOwnerCount: 5,
  placement: 1,
  prestigeValid: true,
  placementBase: 10,
  fieldWeight: 1,
  levelWeight: 1,
  eventClassWeight: 1,
  basePrestige: 10,
  repeatWinBonus: 0,
  streakBefore: 0,
  streakAfter: 1,
  prestigeAwarded: 10,
  rulesVersion: 'test',
  settledAt: when,
  ...extra,
});

/** A ledger row of its own show for the horse. */
async function makeLedgerRow(horseId) {
  const show = await makeShow();
  const row = await prisma.horsePrestigeEvent.create({ data: ledgerData(horseId, show.id), select: { id: true } });
  return { id: row.id, showId: show.id };
}

const addRank = (horseId, extra = {}) =>
  prisma.horsePrestigeRank.create({
    data: {
      horseId,
      scopeKey: 'overall',
      rank: 'elite',
      prestigeTotal: 100,
      evidence: { results: [] },
      rulesVersion: 'test',
      reachedAt: when,
      ...extra,
    },
  });
const inType = (showType, discipline) => ({ showType, discipline, scopeKey: `${showType}/${discipline}` });

const addAward = (horseId, prestigeEventId, extra = {}) =>
  prisma.horsePrestigeAward.create({
    data: {
      horseId,
      prestigeEventId,
      kind: 'title',
      awardKey: `${prefix}-${tag()}`,
      showType: 'ridden',
      discipline: 'Dressage',
      prestigeAwarded: 25,
      rulesVersion: 'test',
      awardedAt: when,
      ...extra,
    },
  });

beforeAll(() => {
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
});

afterAll(() => cleanup.run(), 60000);

describe('the Prestige event class and occurrence of a show', () => {
  const stored = id =>
    prisma.show.findUnique({ where: { id }, select: { prestigeEventClass: true, prestigeOccurrenceKey: true } });

  it('a show created without them is regular, with no occurrence', async () => {
    const show = await makeShow();
    expect(await stored(show.id)).toEqual({ prestigeEventClass: 'regular', prestigeOccurrenceKey: null });
  });

  it('accepts exactly the classes the rules know, each with a key', async () => {
    const classes = Object.keys(horsePrestigeRules.eventClassWeights);
    expect(classes).toHaveLength(7);
    for (const prestigeEventClass of classes) {
      const fields = { prestigeEventClass, prestigeOccurrenceKey: `spring/${tag()}` };
      const show = await makeShow({ ...fields, ...(await registryBreedFor(prestigeEventClass)) });
      expect(await stored(show.id)).toEqual(fields);
    }
    // The database list holds no class beyond the rules' own seven.
    const [{ definition }] = await prisma.$queryRaw`
      SELECT pg_get_constraintdef("oid") AS "definition" FROM pg_constraint
      WHERE "conname" = 'shows_prestigeEventClass_check' AND "conrelid" = '"shows"'::regclass`;
    expect([...definition.matchAll(/'([^']+)'/g)].map(m => m[1]).sort()).toEqual([...classes].sort());
    expect(
      await prismaRejectionOf(
        makeShow({ prestigeEventClass: 'clubShowcase', prestigeOccurrenceKey: `spring/${tag()}` }),
      ),
    ).toBe('23514 on shows_prestigeEventClass_check');
  });

  it.each([
    ['no', null],
    ['an empty', ''],
    ['a blank', ' \t\n'],
  ])('refuses a Qualifier with %s occurrence key', async (_label, prestigeOccurrenceKey) => {
    expect(await prismaRejectionOf(makeShow({ prestigeEventClass: 'qualifier', prestigeOccurrenceKey }))).toBe(
      '23514 on shows_prestigeOccurrenceKey_check',
    );
  });
});

describe('permanent ranks', () => {
  it('holds each rank once per horse and scope', async () => {
    const [horse, other] = [await makeHorse(), await makeHorse()];
    const dressage = inType('ridden', 'Dressage');
    await addRank(horse.id);
    await addRank(horse.id, dressage);
    const refused = 'P2002 on horseId+rank+scopeKey';
    expect(await prismaRejectionOf(addRank(horse.id))).toBe(refused);
    expect(await prismaRejectionOf(addRank(horse.id, dressage))).toBe(refused);

    expect(await prismaRejectionOf(addRank(horse.id, inType('ridden', 'Show Jumping')))).toBe(accepted);
    expect(await prismaRejectionOf(addRank(horse.id, { rank: 'renowned' }))).toBe(accepted);
    expect(await prismaRejectionOf(addRank(other.id))).toBe(accepted);
    expect(await prismaRejectionOf(addRank(other.id, dressage))).toBe(accepted);
  });

  it('refuses an unknown rank and accepts the six known ones', async () => {
    const horse = await makeHorse();
    expect(await prismaRejectionOf(addRank(horse.id, { rank: 'champion' }))).toBe(
      '23514 on horse_prestige_ranks_rank_check',
    );
    for (const rank of ['recognized', 'accomplished', 'distinguished', 'elite', 'renowned']) {
      expect(await prismaRejectionOf(addRank(horse.id, { rank }))).toBe(accepted);
    }
    expect(await prismaRejectionOf(addRank(horse.id, { rank: 'legendary', legendaryPath: legendaryPaths[0] }))).toBe(
      accepted,
    );
  });

  it.each([
    ['overall with a type', { showType: 'ridden', discipline: 'Dressage' }],
    ['overall with a type but no discipline', { showType: 'ridden' }],
    ['a type without a discipline', { scopeKey: 'ridden/Dressage', showType: 'ridden' }],
    ['a discipline without a type', { scopeKey: 'ridden/Dressage', discipline: 'Dressage' }],
    ['a type key with neither', { scopeKey: 'ridden/Dressage' }],
    ['a key of another discipline', { ...inType('ridden', 'Dressage'), discipline: 'Racing' }],
  ])('refuses %s', async (_label, scope) => {
    const horse = await makeHorse();
    expect(await prismaRejectionOf(addRank(horse.id, scope))).toBe('23514 on horse_prestige_ranks_scope_check');
  });

  it('holds a known path on the Legendary rank and on no other', async () => {
    const refused = '23514 on horse_prestige_ranks_legendaryPath_check';
    const horse = await makeHorse();
    expect(await prismaRejectionOf(addRank(horse.id, { rank: 'legendary' }))).toBe(refused);
    expect(await prismaRejectionOf(addRank(horse.id, { legendaryPath: legendaryPaths[0] }))).toBe(refused);
    expect(await prismaRejectionOf(addRank(horse.id, { rank: 'legendary', legendaryPath: 'veryFamous' }))).toBe(
      refused,
    );
    for (const [i, legendaryPath] of legendaryPaths.entries()) {
      const scope = inType('ridden', `Discipline ${i}`);
      expect(await prismaRejectionOf(addRank(horse.id, { ...scope, rank: 'legendary', legendaryPath }))).toBe(accepted);
    }
  });
});

describe('one-time awards', () => {
  it('holds one award per horse and title, and one title per ledger row', async () => {
    const [horse, other] = [await makeHorse(), await makeHorse()];
    const [first, second, others] = [
      await makeLedgerRow(horse.id),
      await makeLedgerRow(horse.id),
      await makeLedgerRow(other.id),
    ];
    const awardKey = `${prefix}-${tag()}`;
    await addAward(horse.id, first.id, { awardKey });

    expect(await prismaRejectionOf(addAward(horse.id, second.id, { awardKey }))).toBe('P2002 on awardKey+horseId+kind');
    expect(await prismaRejectionOf(addAward(horse.id, first.id))).toBe('P2002 on kind+prestigeEventId');
    // Another horse can hold the same title.
    expect(await prismaRejectionOf(addAward(other.id, others.id, { awardKey }))).toBe(accepted);
  });

  it('refuses an unknown kind and an amount that is not above 0', async () => {
    const horse = await makeHorse();
    const row = await makeLedgerRow(horse.id);
    expect(await prismaRejectionOf(addAward(horse.id, row.id, { kind: 'ribbon' }))).toBe(
      '23514 on horse_prestige_awards_kind_check',
    );
    for (const prestigeAwarded of [0, -1]) {
      expect(await prismaRejectionOf(addAward(horse.id, row.id, { prestigeAwarded }))).toBe(
        '23514 on horse_prestige_awards_prestigeAwarded_check',
      );
    }
  });
});

describe('what a deletion takes with it', () => {
  async function decoratedHorse() {
    const horse = await makeHorse();
    const row = await makeLedgerRow(horse.id);
    const rank = await addRank(horse.id, { prestigeEventId: row.id });
    await addAward(horse.id, row.id);
    return { horse, row, rank };
  }

  it("deleting a horse removes its ranks and awards, and no other horse's", async () => {
    const [gone, kept] = [await decoratedHorse(), await decoratedHorse()];
    await prisma.horse.delete({ where: { id: gone.horse.id } });
    for (const [horseId, count] of [
      [gone.horse.id, 0],
      [kept.horse.id, 1],
    ]) {
      expect(await prisma.horsePrestigeRank.count({ where: { horseId } })).toBe(count);
      expect(await prisma.horsePrestigeAward.count({ where: { horseId } })).toBe(count);
    }
  });

  it('deleting a show removes its ledger row and award; the rank stays, unlinked', async () => {
    const { horse, row, rank } = await decoratedHorse();
    await prisma.show.delete({ where: { id: row.showId } });
    expect(await prisma.horsePrestigeEvent.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.horsePrestigeAward.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.horsePrestigeRank.findMany({ where: { horseId: horse.id } })).toEqual([
      { ...rank, prestigeEventId: null },
    ]);
  });
});

describe('the run facts on the ledger', () => {
  // The largest ids the column can hold, not in number order. No club has them.
  const noSuchClubs = [2147483646, 2147483647, 2147483645];

  it('accepts an owner id that belongs to no player and clubs that do not exist, in the order given', async () => {
    const horse = await makeHorse();
    const show = await makeShow();
    const facts = {
      runOwnerId: `noSuchPlayer-${tag()}`,
      runOwnerClubIds: noSuchClubs,
      ranAt: when,
      prestigeOccurrenceKey: 'spring/2027',
    };
    expect(await prisma.user.count({ where: { id: facts.runOwnerId } })).toBe(0);
    expect(await prisma.club.count({ where: { id: { in: noSuchClubs } } })).toBe(0);
    const row = await prisma.horsePrestigeEvent.create({
      data: ledgerData(horse.id, show.id, facts),
      select: { runOwnerId: true, runOwnerClubIds: true, ranAt: true, prestigeOccurrenceKey: true },
    });
    expect(row).toEqual(facts);
  });

  it('keeps clubs not known apart from in no club, though the client reads both as an empty list', async () => {
    const horse = await makeHorse();
    const addRow = async runOwnerClubIds => {
      const show = await makeShow();
      const data = ledgerData(horse.id, show.id, { runOwnerClubIds });
      return (await prisma.horsePrestigeEvent.create({ data, select: { id: true } })).id;
    };
    const [notKnown, inNoClub, inClubs] = [await addRow(undefined), await addRow([]), await addRow(noSuchClubs)];

    expect(
      await prisma.$queryRaw`
        SELECT "id", "runOwnerClubIds" FROM "horse_prestige_events" WHERE "horseId" = ${horse.id} ORDER BY "id"`,
    ).toEqual([
      { id: notKnown, runOwnerClubIds: null },
      { id: inNoClub, runOwnerClubIds: [] },
      { id: inClubs, runOwnerClubIds: noSuchClubs },
    ]);
    const read = where =>
      prisma.horsePrestigeEvent.findMany({
        where: { horseId: horse.id, ...where },
        select: { id: true, runOwnerClubIds: true },
        orderBy: { id: 'asc' },
      });
    expect((await read()).map(row => row.runOwnerClubIds)).toEqual([[], [], noSuchClubs]);
    // So a reader that needs the difference asks for it in the filter.
    expect((await read({ runOwnerClubIds: { equals: null } })).map(row => row.id)).toEqual([notKnown]);
    expect((await read({ runOwnerClubIds: { isEmpty: true } })).map(row => row.id)).toEqual([inNoClub]);
    expect((await read({ runOwnerClubIds: { has: noSuchClubs[1] } })).map(row => row.id)).toEqual([inClubs]);
  });

  it('the shared client reads out no hidden column unless a query names it', async () => {
    const horse = await makeHorse();
    const showFields = { prestigeEventClass: 'qualifier', prestigeOccurrenceKey: `spring/${tag()}` };
    const createdShow = await prisma.show.create({ data: showData(showFields) });
    showIds.push(createdShow.id);
    const facts = { runOwnerId: 'someOwner', runOwnerClubIds: noSuchClubs, ranAt: when };
    const createdRow = await prisma.horsePrestigeEvent.create({
      data: ledgerData(horse.id, createdShow.id, facts),
      include: { show: true },
    });
    const readShow = await prisma.show.findUnique({
      where: { id: createdShow.id },
      include: { prestigeEvents: true },
    });
    const readRow = await prisma.horsePrestigeEvent.findUnique({ where: { id: createdRow.id } });

    for (const show of [createdShow, createdRow.show, readShow]) {
      expect(show.id).toBe(createdShow.id);
      expect(Object.keys(show)).not.toContain('prestigeEventClass');
      expect(Object.keys(show)).not.toContain('prestigeOccurrenceKey');
    }
    for (const row of [createdRow, readShow.prestigeEvents[0], readRow]) {
      expect(row.id).toBe(createdRow.id);
      expect(Object.keys(row)).not.toContain('runOwnerId');
      expect(Object.keys(row)).not.toContain('runOwnerClubIds');
      expect(Object.keys(row)).not.toContain('ranAt');
    }
    expect(
      await prisma.show.findUnique({
        where: { id: createdShow.id },
        select: { prestigeEventClass: true, prestigeOccurrenceKey: true },
      }),
    ).toEqual(showFields);
    expect(
      await prisma.horsePrestigeEvent.findUnique({
        where: { id: createdRow.id },
        select: { runOwnerId: true, runOwnerClubIds: true, ranAt: true },
      }),
    ).toEqual(facts);
  });

  it('the server before this change still opens a show and writes a ledger row', async () => {
    const horse = await makeHorse();
    // Exactly the columns the earlier code names.
    const [show] = await prisma.$queryRaw`
      INSERT INTO "shows" ("name", "discipline", "levelMin", "levelMax", "entryFee", "prize", "runDate", "updatedAt")
      VALUES (${`${prefix}-old-${tag()}`}, 'Dressage', 1, 1, 0, 0, NOW(), NOW())
      RETURNING "id", "prestigeEventClass", "prestigeOccurrenceKey"`;
    showIds.push(show.id);
    expect(show).toEqual({ id: show.id, prestigeEventClass: 'regular', prestigeOccurrenceKey: null });

    const rows = await prisma.$queryRaw`
      INSERT INTO "horse_prestige_events" (
        "horseId", "showId", "discipline", "showType", "eventClass", "eventLevel",
        "fieldSize", "distinctOwnerCount", "placement", "prestigeValid", "placementBase",
        "fieldWeight", "levelWeight", "eventClassWeight", "basePrestige", "repeatWinBonus",
        "streakBefore", "streakAfter", "prestigeAwarded", "rulesVersion", "settledAt")
      VALUES (${horse.id}, ${show.id}, 'Dressage', 'ridden', 'regular', 1,
        5, 5, 1, true, 10, 1.00, 1.00, 1.00, 10, 0, 0, 1, 10, 'test', NOW())
      RETURNING "runOwnerId", "runOwnerClubIds", "ranAt", "prestigeOccurrenceKey"`;
    expect(rows).toEqual([{ runOwnerId: null, runOwnerClubIds: null, ranAt: null, prestigeOccurrenceKey: null }]);
  });
});
