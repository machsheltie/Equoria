/**
 * E2E fixture: a player's friends lists, filled (Equoria-korit.2).
 *
 * A full list takes a hundred players who each asked and said yes, on dates spread over years.
 * Those rows are written from the spec's own Node process, straight into the test database (the
 * topBarPlayer.ts pattern). The page reads them over the real API.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that runs inside the
 * backend process.
 */

import { randomUUID } from 'node:crypto';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type Rows = (_a: { data: Array<Record<string, unknown>> }) => Promise<{ count: number }>;
type PrismaSubset = {
  user: {
    createMany: Rows;
    deleteMany: (_a: { where: { id: { in: string[] } } }) => Promise<{ count: number }>;
  };
  friendship: { createMany: Rows };
  playerBlock: {
    create: (_a: { data: Record<string, unknown> }) => Promise<unknown>;
  };
};

export interface FriendsWanted {
  friends?: string[];
  received?: string[];
  sent?: string[];
  /** The XP each of them has, for a place on the XP board. */
  xp?: number;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** Makes a player for every name and fills `userId`'s lists. Returns a function that removes them. */
export async function fillFriendLists(
  userId: string,
  { friends = [], received = [], sent = [], xp = 0 }: FriendsWanted
): Promise<() => Promise<void>> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  const lists = [
    ...friends.map((username) => ({ username, list: 'friends' })),
    ...received.map((username) => ({ username, list: 'received' })),
    ...sent.map((username) => ({ username, list: 'sent' })),
  ].map((entry) => ({ ...entry, id: randomUUID() }));

  await prisma.user.createMany({
    data: lists.map(({ id, username }) => ({
      id,
      username,
      email: `${id}@example.com`,
      password: 'cannot-sign-in',
      firstName: 'E2E',
      lastName: 'Friend',
      xp,
    })),
  });
  await prisma.friendship.createMany({
    data: lists.map(({ id, list }, index) => ({
      playerAId: id < userId ? id : userId,
      playerBId: id < userId ? userId : id,
      requestedById: list === 'sent' ? userId : id,
      status: list === 'friends' ? 'friends' : 'pending',
      requestedAt: daysAgo(list === 'friends' ? 30 + index * 9 : 1 + (index % 25)),
      friendsSince: list === 'friends' ? daysAgo(29 + index * 9) : null,
    })),
  });
  return async () => {
    // Their friendships go with them.
    await prisma.user.deleteMany({ where: { id: { in: lists.map(({ id }) => id) } } });
  };
}

/** `blockerId` has blocked `blockedId`. The row goes when either player does. */
export async function blockPlayer(blockerId: string, blockedId: string): Promise<void> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  await prisma.playerBlock.create({ data: { blockerId, blockedId, kind: 'block' } });
}
