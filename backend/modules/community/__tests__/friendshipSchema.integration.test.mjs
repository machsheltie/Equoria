/**
 * Friendships and friend requests (Equoria-0p4lt, for Equoria-korit.1): what the database itself
 * refuses, read from the real database by the name of the constraint that refused.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltFriends');
afterAll(() => rows.cleanUp(), 60000);

/** Two new players' ids, the lower one first as JavaScript and the database's "C" order compare. */
const pair = async () => [(await rows.player()).id, (await rows.player()).id].sort((a, b) => (a < b ? -1 : 1));
const add = (playerAId, playerBId, extra = {}) =>
  prisma.friendship.create({
    data: { playerAId, playerBId, requestedById: playerAId, status: 'pending', requestedAt: at, ...extra },
  });

describe('a friendship', () => {
  let a;
  let b;
  let stranger;
  beforeAll(async () => {
    [a, b] = await pair();
    stranger = (await rows.player()).id;
  });

  it.each([
    ['a status it does not know', () => add(a, b, { status: 'blocked' }), 'status'],
    ['a request by neither of the two', () => add(a, b, { requestedById: stranger }), 'requestedBy'],
    ['a player and themself', () => add(a, a), 'order'],
    ['a pair the wrong way round', () => add(b, a), 'order'],
    ['friends since no date', () => add(a, b, { status: 'friends' }), 'friendsSince'],
    ['a request that says since when they are friends', () => add(a, b, { friendsSince: at }), 'friendsSince'],
  ])('refuses %s', async (_label, write, check) => {
    expect(await prismaRejectionOf(write())).toBe(`23514 on friendships_${check}_check`);
  });

  it('compares ids byte by byte: a capital letter comes before a small one', async () => {
    const ids = ['B', 'a'].map(first => `${first}-${rows.name()}`);
    for (const id of ids) {
      await prisma.user.create({
        data: { id, username: id, email: `${id}@test.local`, password: 'x', firstName: 'Schema', lastName: 'Tester' },
      });
      rows.ids.users.push(id);
    }
    expect(await prismaRejectionOf(add(ids[1], ids[0]))).toBe('23514 on friendships_order_check');
    expect(await prismaRejectionOf(add(ids[0], ids[1]))).toBe(accepted);
  });

  it('holds one row for a pair, asked for by either of the two', async () => {
    const [first, second] = await pair();
    await add(first, second, { requestedById: second });
    expect(await prismaRejectionOf(add(first, second))).toBe('P2002 on playerAId+playerBId');
  });

  it('takes each status', async () => {
    for (const status of ['pending', 'declined', 'withdrawn', 'friends']) {
      const friendsSince = status === 'friends' ? at : null;
      expect(await prismaRejectionOf(add(...(await pair()), { status, friendsSince }))).toBe(accepted);
    }
  });

  it.each([
    ['first', 0],
    ['second', 1],
  ])('goes with its %s player, asked for by the other', async (_label, gone) => {
    const both = await pair();
    const { id } = await add(...both, { requestedById: both[1 - gone] });
    await prisma.user.delete({ where: { id: both[gone] } });
    expect(await prisma.friendship.count({ where: { id } })).toBe(0);
    expect(await prisma.user.count({ where: { id: both[1 - gone] } })).toBe(1);
  });
});
