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
