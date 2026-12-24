/**
 * E2E fixture: barn spaces for a seeded player (Equoria-7ho8q.6.9).
 *
 * Only staff can give them (customBarnService.mjs, grantCustomBarnSlots), so they are
 * written from the spec's own Node process, straight into the test database (the
 * topBarPlayer.ts pattern). Everything done with them goes through the page's buttons.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that
 * runs inside the backend process.
 */
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type PrismaSubset = {
  user: {
    update: (_args: {
      where: { id: string };
      data: { customBarnSlots: number };
    }) => Promise<unknown>;
  };
};

export async function giveBarnSpaces(userId: string, spaces: number): Promise<void> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  await prisma.user.update({ where: { id: userId }, data: { customBarnSlots: spaces } });
}
