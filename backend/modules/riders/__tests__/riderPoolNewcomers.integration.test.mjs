/**
 * New riders in the shared pool (Equoria-cs5sh.4; owner rulings Q-DESK-873 B, Q-DESK-979 A).
 *
 * A rider nobody has hired yet is a real pool row. Hiring one puts another of the same
 * personality in its place in the same transaction; hiring a rider who was let go adds
 * nobody; fillRiderPool tops the pool up to 5 of each personality.
 *
 * Real DB, real hire / let go / list routes. The races hold a real row lock so both hires
 * are really queued before either goes on.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): fillRiderPool counts and fills the one
 * pool every player shares, and these cases count every new rider in it.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { disciplineValues } from '../../../constants/schema.mjs';
import { newRidersPerPersonality, riderPersonalities } from '../config/riderConfig.mjs';
import { createNewcomerTx, fillRiderPool, riderNewcomerWhere } from '../services/riderPoolNewcomers.mjs';
import { createRiderPayFixtures, discovery, hire, letGo, moneyOf, riderRow } from './helpers/riderPayFixtures.mjs';

const prefix = 'TestFixture-riderNewcomers';
const { cleanup, makePlayer, makeRider } = createRiderPayFixtures(prefix);
const barrierClient = createBarrierClient();
const deleteNewRiders = () => prisma.rider.deleteMany({ where: riderNewcomerWhere });
cleanup.add(deleteNewRiders, 'new riders');
// Riders the game made that are no longer new when their case ends.
const usedRiderIds = [];
cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: usedRiderIds } } }), 'used new riders');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
beforeEach(deleteNewRiders);
afterAll(() => cleanup.run(), 30000);

/** A rider nobody has hired yet, waiting in the pool. A Rookie costs 100 coins a week. */
const makeNewRider = (personality = 'daring', data = {}) =>
  makeRider(null, { personality, starLevel: 'rookie', hiredAt: null, startAge: 20, ...data });
const newRiders = () => prisma.rider.findMany({ where: riderNewcomerWhere, orderBy: { id: 'asc' } });
const idsOf = rows => rows.map(row => row.id);
/** New riders that were not among `before`. */
const addedSince = async before => (await newRiders()).filter(row => !idsOf(before).includes(row.id));
const statusesOf = answers => answers.map(res => res.status).sort((a, b) => a - b);
const countByPersonality = rows =>
  Object.fromEntries(riderPersonalities.map(p => [p, rows.filter(row => row.personality === p).length]));
const fullPool = Object.fromEntries(riderPersonalities.map(p => [p, newRidersPerPersonality]));

const burnAccount = tx => tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'burn' FOR UPDATE`;

const hiddenWords = /retire|schedule|startAge|careerWeeks|hiredAt|hiredDate|freeAgentSince/i;

describe('hiring a new rider puts another in its place (Equoria-cs5sh.4)', () => {
  it('leaves as many waiting: one more new Rookie of that personality, its hidden parts made and none shown', async () => {
    const player = await makePlayer();
    const chosen = await makeNewRider('intuitive');
    await makeNewRider('daring');
    await makeNewRider('competitive');
    const before = await newRiders();

    expect((await hire(player, chosen)).status).toBe(201);

    expect(await newRiders()).toHaveLength(before.length);
    const added = await addedSince(before);
    expect(added).toHaveLength(1);
    const [replacement] = added;
    expect(replacement).toMatchObject({
      personality: 'intuitive',
      starLevel: 'rookie',
      userId: null,
      hiredAt: null,
      retired: false,
      careerWeeks: 0,
    });
    expect(replacement.freeAgentSince).not.toBeNull();
    expect(replacement.startAge).toBeGreaterThanOrEqual(18);
    expect(replacement.startAge).toBeLessThanOrEqual(25);
    expect(replacement.bio).toContain(replacement.firstName);

    const { retirementAge, noticeSentAt } = await prisma.riderRetirementSchedule.findUnique({
      where: { riderId: replacement.id },
    });
    expect(retirementAge).toBeGreaterThanOrEqual(40);
    expect(retirementAge).toBeLessThanOrEqual(65);
    expect(noticeSentAt).toBeNull();
    const { items } = await prisma.riderGrowthProfile.findUnique({ where: { riderId: replacement.id } });
    expect(items).toHaveLength(12);
    expect(items.filter(item => item.revealed)).toEqual([]);
  }, 60000);

  it('two players hiring different new riders at once: both hired, both replaced, each charged once', async () => {
    const [first, second] = [await makePlayer(), await makePlayer()];
    const daring = await makeNewRider('daring');
    const methodical = await makeNewRider('methodical');
    const before = await newRiders();

    const answers = await raceBehindLock(barrierClient, burnAccount, [
      () => hire(first, daring),
      () => hire(second, methodical),
    ]);

    expect(statusesOf(answers)).toEqual([201, 201]);
    expect((await riderRow(daring)).userId).toBe(first.id);
    expect((await riderRow(methodical)).userId).toBe(second.id);
    expect((await addedSince(before)).map(row => row.personality).sort()).toEqual(['daring', 'methodical']);
    expect(await newRiders()).toHaveLength(2);
    expect([await moneyOf(first), await moneyOf(second)]).toEqual([900, 900]);
  }, 60000);

  it('two players hiring the same new rider at once: one hire, one 409, one charge, one replacement', async () => {
    const [first, second] = [await makePlayer(), await makePlayer()];
    const rider = await makeNewRider('competitive');
    const before = await newRiders();

    const answers = await raceBehindLock(barrierClient, burnAccount, [
      () => hire(first, rider),
      () => hire(second, rider),
    ]);

    expect(statusesOf(answers)).toEqual([201, 409]);
    const winner = answers[0].status === 201 ? first : second;
    const loser = winner === first ? second : first;
    expect((await riderRow(rider)).userId).toBe(winner.id);
    expect([await moneyOf(winner), await moneyOf(loser)]).toEqual([900, 1000]);
    expect((await addedSince(before)).map(row => row.personality)).toEqual(['competitive']);
  }, 60000);

  // Equoria-cs5sh.9: the same guarantee the private offers had (Equoria-bvddn.19). The
  // player has coins and roster room for both presses, so only the claim can stop the second.
  it('one player pressing Hire twice on the same new rider: one hire, one refusal, one charge, one replacement', async () => {
    const player = await makePlayer();
    const rider = await makeNewRider('daring');
    const before = await newRiders();
    const playerRow = tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;

    const answers = await raceBehindLock(barrierClient, playerRow, [
      () => hire(player, rider),
      () => hire(player, rider),
    ]);

    expect(statusesOf(answers)).toEqual([201, 404]);
    expect(answers.find(res => res.status === 404).body).toEqual({
      success: false,
      message: 'That rider is not available for hire',
      data: null,
    });
    expect(await prisma.rider.count({ where: { userId: player.id } })).toBe(1);
    expect((await riderRow(rider)).userId).toBe(player.id);
    expect(await moneyOf(player)).toBe(900);
    const charges = await prisma.userTransaction.findMany({
      where: { userId: player.id, category: 'riderHire' },
    });
    expect(charges.map(row => [row.type, Number(row.amount)])).toEqual([['debit', 100]]);
    expect((await addedSince(before)).map(row => row.personality)).toEqual(['daring']);
  }, 60000);

  it('a hire refused for too few coins or a full roster: no replacement, no charge, the rider still new', async () => {
    const poor = await makePlayer(99);
    const full = await makePlayer();
    await makeRider(full);
    await makeRider(full);
    const rider = await makeNewRider();

    const refusedForCoins = await hire(poor, rider);
    const refusedForRoom = await hire(full, rider);

    expect([refusedForCoins.status, refusedForRoom.status]).toEqual([400, 400]);
    expect(refusedForCoins.body.data).toEqual({ required: 100 });
    expect(refusedForRoom.body.data).toEqual({ maxAllowed: 2 });
    expect([await moneyOf(poor), await moneyOf(full)]).toEqual([99, 1000]);
    expect(idsOf(await newRiders())).toEqual([rider.id]);
  }, 60000);

  it('a hire whose replacement cannot be made does not happen at all', async () => {
    const player = await makePlayer();
    const rider = await makeNewRider();
    // The database itself refuses the new row.
    const name = `refuseNewRider_${randomBytes(4).toString('hex')}`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION "${name}"() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'new rider refused'; END $$ LANGUAGE plpgsql`);
    let answer;
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "${name}" BEFORE INSERT ON "riders" FOR EACH ROW
        WHEN (NEW."hiredAt" IS NULL) EXECUTE FUNCTION "${name}"()`);
      answer = await hire(player, rider);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON "riders"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
    }

    expect(answer.status).toBe(500);
    expect(await moneyOf(player)).toBe(1000);
    expect(idsOf(await newRiders())).toEqual([rider.id]);
  }, 60000);

  it('hiring a rider who was let go adds nobody', async () => {
    const player = await makePlayer();
    const returned = await makeRider(null, { personality: 'daring', starLevel: 'rookie' });
    const waiting = await makeNewRider();

    expect((await hire(player, returned)).status).toBe(201);

    expect(idsOf(await newRiders())).toEqual([waiting.id]);
  }, 60000);

  it('a rider hired and let go while a second hire waits is no longer new: only the first hire adds one', async () => {
    const [slow, quick] = [await makePlayer(), await makePlayer()];
    const rider = await makeNewRider('methodical');
    const before = await newRiders();

    // The slow player's hire has read the rider as new and now waits for its own player row.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${slow.id} FOR UPDATE`,
    );
    let slowHire;
    try {
      slowHire = hire(slow, rider);
      await barrier.waitForQueued(1);
      expect((await hire(quick, rider)).status).toBe(201);
      expect((await letGo(quick, rider)).status).toBe(200);
      expect(await addedSince(before)).toHaveLength(1);
    } finally {
      await barrier.release();
    }

    expect((await slowHire).status).toBe(201);
    expect((await riderRow(rider)).userId).toBe(slow.id);
    expect(await addedSince(before)).toHaveLength(1);
  }, 60000);
});

describe('fillRiderPool', () => {
  it('twice at once from an empty pool: exactly 20, five of each, no name twice; again adds none', async () => {
    const made = await Promise.all([fillRiderPool(), fillRiderPool()]);

    expect(made.sort((a, b) => a - b)).toEqual([0, 20]);
    const pool = await newRiders();
    expect(countByPersonality(pool)).toEqual(fullPool);
    expect(new Set(pool.map(row => `${row.firstName} ${row.lastName}`)).size).toBe(20);
    expect(await prisma.riderRetirementSchedule.count({ where: { riderId: { in: idsOf(pool) } } })).toBe(20);
    expect(await prisma.riderGrowthProfile.count({ where: { riderId: { in: idsOf(pool) } } })).toBe(20);

    expect(await fillRiderPool()).toBe(0);
    expect(idsOf(await newRiders())).toEqual(idsOf(pool));
  }, 60000);

  // Equoria-cs5sh.9: what the private offers promised of every new rider (q282, q283).
  it('every new rider is a Rookie with a name and a bio about them that names no discipline', async () => {
    await fillRiderPool();
    const riders = await newRiders();
    expect(riders).toHaveLength(20);
    for (const rider of riders) {
      expect(rider.starLevel).toBe('rookie');
      expect(rider.firstName).toMatch(/\S/);
      expect(rider.lastName).toMatch(/\S/);
      expect(rider.bio).toContain(rider.firstName);
      expect(rider.bio.length).toBeGreaterThan(20);
      expect(disciplineValues.filter(discipline => rider.bio.includes(discipline))).toEqual([]);
    }
  }, 60000);

  it('a new rider never takes the name of one waiting, new or returned', async () => {
    // Every draw lands on the first choice, so a name could only repeat.
    const random = jest.spyOn(Math, 'random').mockReturnValue(0);
    let ids;
    try {
      ids = await prisma.$transaction(async tx => {
        const first = await createNewcomerTx(tx, { personality: 'daring' });
        await tx.rider.update({ where: { id: first }, data: { hiredAt: new Date() } });
        const second = await createNewcomerTx(tx, { personality: 'daring' });
        return [first, second, await createNewcomerTx(tx, { personality: 'daring' })];
      });
    } finally {
      random.mockRestore();
    }
    usedRiderIds.push(...ids);
    const rows = await prisma.rider.findMany({ where: { id: { in: ids } } });
    expect(new Set(rows.map(row => `${row.firstName} ${row.lastName}`)).size).toBe(3);
  }, 60000);

  it('makes only what is missing, counts no returned rider, and removes nobody', async () => {
    const waiting = [
      await makeNewRider('methodical'),
      await makeNewRider('methodical'),
      await makeNewRider('methodical'),
      ...(await Promise.all(Array.from({ length: 6 }, () => makeNewRider('daring')))),
    ];
    const returned = await makeRider(null, { personality: 'intuitive', starLevel: 'rookie' });

    expect(await fillRiderPool()).toBe(12);

    const pool = await newRiders();
    expect(countByPersonality(pool)).toEqual({ ...fullPool, daring: 6 });
    expect(idsOf(pool)).toEqual(expect.arrayContaining(idsOf(waiting)));
    expect((await riderRow(returned)).freeAgentSince).toEqual(returned.freeAgentSince);
  }, 60000);
});

describe('what a player is told about a new rider', () => {
  it('no list, hire or profile answer carries an age, a date or an undiscovered item', async () => {
    const player = await makePlayer();
    await fillRiderPool();
    const [chosen] = await newRiders();
    usedRiderIds.push(chosen.id);

    const list = await request(app)
      .get('/api/v1/riders/free-agents?limit=100')
      .set('Authorization', `Bearer ${player.token}`);
    expect(list.status).toBe(200);
    const poolIds = idsOf(await newRiders());
    const listed = list.body.data.riders.filter(row => poolIds.includes(row.id));
    expect(listed).toHaveLength(20);
    for (const { growth, ...row } of listed) {
      expect(Object.keys(row).sort()).toEqual(
        [
          'bio',
          'firstName',
          'id',
          'lastName',
          'name',
          'personality',
          'personalityLabel',
          'starLevel',
          'weeklyRate',
        ].sort(),
      );
      expect(growth.revealedCount).toBe(0);
      expect(growth.categories.flatMap(category => category.revealed)).toEqual([]);
    }
    expect(JSON.stringify(listed)).not.toMatch(hiddenWords);

    const hired = await hire(player, chosen);
    const name = `${chosen.firstName} ${chosen.lastName}`;
    expect(hired.status).toBe(201);
    expect(hired.body).toEqual({
      success: true,
      message: `Hired ${name}`,
      data: { rider: { id: chosen.id, name, starLevel: 'rookie' }, cost: 100, remainingMoney: 900 },
    });

    const profile = await discovery(player, chosen);
    expect(profile.status).toBe(200);
    expect(JSON.stringify(profile.body)).not.toMatch(hiddenWords);
    expect(JSON.stringify(profile.body)).not.toMatch(/"revealed":\[\{/);
  }, 60000);
});

describe('migration 20261222730000: riders with no hire date', () => {
  class RollBack extends Error {}

  it('get their creation date; a date already there stays', async () => {
    const sql = readFileSync(
      new URL(
        '../../../../packages/database/prisma/migrations/20261222730000_rider_hired_at_fill_missing/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const undated = await makeNewRider();
    const dated = await makeRider(null, { hiredAt: new Date('2026-06-01T12:00:00.000Z') });
    let after;
    // The migration's own statement, over every rider, always rolled back.
    await expect(
      prisma.$transaction(async tx => {
        await tx.$executeRawUnsafe(sql);
        after = await tx.rider.findMany({ where: { id: { in: [undated.id, dated.id] } }, orderBy: { id: 'asc' } });
        throw new RollBack();
      }),
    ).rejects.toBeInstanceOf(RollBack);

    expect(after.map(row => row.hiredAt)).toEqual([undated.createdAt, dated.hiredAt]);
    expect((await riderRow(undated)).hiredAt).toBeNull();
  }, 60000);
});
