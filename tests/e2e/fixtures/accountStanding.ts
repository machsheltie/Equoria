/**
 * E2E fixture: the two ways a sign-in ends without the player (Equoria-qzsgh).
 *
 * No player-facing route bans an account or makes a sign-in run out on demand,
 * so the rows are written from the spec's own Node process, straight into the
 * test database (the topBarPlayer.ts pattern). The page meets both through the
 * real API.
 */

import { expect, type APIRequestContext } from '@playwright/test';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type StandingPrisma = {
  conductRecord: { create: (_a: { data: Record<string, unknown> }) => Promise<unknown> };
  refreshToken: { deleteMany: (_a: { where: { userId: string } }) => Promise<unknown> };
};

/** The server keeps an account's standing for 30 seconds before it looks again. */
const standingIsReadAgainWithin = 45_000;

/** Ban the player, and wait until the server refuses her (`request` carries her sign-in). */
export async function banPlayer(userId: string, request: APIRequestContext): Promise<void> {
  const prisma = (await loadE2ePrisma()) as StandingPrisma;
  await prisma.conductRecord.create({
    data: { userId, kind: 'ban', reason: 'E2E', issuedById: 'e2e', issuedByRole: 'admin' },
  });
  await expect
    .poll(async () => (await request.get('/api/v1/auth/profile')).status(), {
      timeout: standingIsReadAgainWithin,
      intervals: [2_000],
    })
    .toBe(403);
}

/** Nothing the browser holds can renew this player's sign-in any more. */
export async function endRenewals(userId: string): Promise<void> {
  const prisma = (await loadE2ePrisma()) as StandingPrisma;
  await prisma.refreshToken.deleteMany({ where: { userId } });
}
