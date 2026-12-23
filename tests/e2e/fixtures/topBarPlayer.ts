/**
 * E2E fixture: the widest top bar a player can have (Equoria-0uou6).
 *
 * Gives a seeded player a large coin balance and a two-digit pile of unread
 * messages, so the top bar's coins pill and Messages badge are at full width.
 * No player-facing route grants either on demand, so the rows are written from
 * the spec's own Node process, straight into the test database (the
 * trainingReadiness.ts pattern). The page still reads both over the real API.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that
 * runs inside the backend process.
 */

import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type TopBarTx = {
  user: {
    updateMany: (_a: {
      where: { id: string };
      data: { money: number };
    }) => Promise<{ count: number }>;
  };
  directMessage: {
    createMany: (_a: { data: Array<Record<string, unknown>> }) => Promise<{ count: number }>;
  };
};
type PrismaSubset = { $transaction: <T>(_fn: (_tx: TopBarTx) => Promise<T>) => Promise<T> };

/** Set the player's balance and give them `unread` unread messages (from themselves). */
export async function fillTopBar(userId: string, money: number, unread: number): Promise<void> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id: userId }, data: { money } });
    if (count !== 1) {
      throw new Error(`topBarPlayer fixture expected to update user ${userId}, updated ${count}`);
    }
    await tx.directMessage.createMany({
      data: Array.from({ length: unread }, (_, index) => ({
        senderId: userId,
        recipientId: userId,
        subject: `Top bar ${index + 1}`,
        content: 'Unread',
      })),
    });
  });
}

type NewsPrisma = {
  newsItem: {
    create: (_a: { data: Record<string, unknown> }) => Promise<{ id: number }>;
    deleteMany: (_a: { where: { id: number } }) => Promise<{ count: number }>;
  };
};

/**
 * Publish a long seasonal event, so the News page has a ribbon whose link has
 * somewhere to travel. Staff write these from the news desk; no player route
 * does. Returns the call that takes it down again.
 */
export async function postSeasonalEvent(): Promise<() => Promise<void>> {
  const prisma = (await loadE2ePrisma()) as NewsPrisma;
  const { id } = await prisma.newsItem.create({
    data: {
      postType: 'seasonalEvent',
      title: 'The lantern month',
      body: Array.from({ length: 20 }, () => 'A long evening at the barn.').join('\n\n'),
      publishAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 3 * 86_400_000),
    },
  });
  return async () => {
    await prisma.newsItem.deleteMany({ where: { id } });
  };
}
