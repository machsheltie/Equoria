/**
 * E2E fixture: pieces of a themed material (Equoria-hmm14.4).
 *
 * A player wins them only by placing in a theme show, on the night it runs, so the rows are
 * written from the spec's own Node process, straight into the test database (the
 * topBarPlayer.ts pattern), as the settlement writes them.
 */

import { randomUUID } from 'crypto';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type PiecesPrisma = {
  craftingMaterialEntry: { create: (_a: { data: Record<string, unknown> }) => Promise<unknown> };
};

export async function giveThemedPieces(
  userId: string,
  material: string,
  quantity: number
): Promise<void> {
  const prisma = (await loadE2ePrisma()) as PiecesPrisma;
  await prisma.craftingMaterialEntry.create({
    data: { userId, material, quantity, source: 'themeShow', sourceKey: `e2e:${randomUUID()}` },
  });
}
