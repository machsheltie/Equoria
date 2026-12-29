/**
 * E2E fixture: pieces of tack a player made at the workshop earlier (Equoria-gq7kj).
 *
 * Making nine through the page would need nine crafts' materials, so the ledger rows are
 * written from the spec's own Node process, straight into the test database (the
 * themedPieces.ts pattern), as a craft writes them.
 */

import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type LedgerPrisma = {
  userTransaction: {
    createMany: (_a: { data: Record<string, unknown>[] }) => Promise<unknown>;
  };
};

export async function addEarlierCrafts(userId: string, count: number): Promise<void> {
  const prisma = (await loadE2ePrisma()) as LedgerPrisma;
  await prisma.userTransaction.createMany({
    data: Array.from({ length: count }, () => ({
      userId,
      type: 'debit',
      amount: 75,
      category: 'crafting',
      description: 'Crafted Handcrafted Halter',
      metadata: { recipeId: 'basic-halter', result: 'crafted-basic-halter' },
    })),
  });
}
