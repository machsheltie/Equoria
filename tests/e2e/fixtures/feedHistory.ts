/**
 * E2E fixture: give a seeded horse feeding history (Equoria-mwjst).
 *
 * WHY THIS EXISTS (Codex scan 2026-10-02, Finding 1): specs that feed one horse
 * more than once per run used `POST /api/v1/horses/:id/reset-last-fed`, an
 * owner-callable route that rewound `Horse.lastFedDate` — the server's
 * once-per-Eastern-day feed authority at full hunger. Any player could call
 * it to re-feed the same day and farm stat rolls and pregnancy counters.
 * The fixture writes feeding history directly into the test database, using
 * the same pattern as `ownedHorses.ts` and `coatGenotypeHorses.ts`. The feed
 * itself runs over the real HTTP route.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that
 * runs inside the backend process. This only touches the row it is given.
 */

import { gameDayIndex, startOfGameDayIndex } from '../../../backend/utils/gameTime.mjs';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const backdateDays = 2;

type FeedHistory = { lastFedDate: Date; hungerSince?: Date };

type HorseDelegate = {
  updateMany: (_args: { where: { id: number }; data: FeedHistory }) => Promise<{ count: number }>;
};

// Dynamic import so this stays a plain TypeScript module without ambient
// declarations for the backend's .mjs exports (the coatGenotypeHorses pattern).
// The delegate is returned whole so updateMany keeps its Prisma `this`.
async function getHorseDelegate(): Promise<HorseDelegate> {
  const horse = ((await loadE2ePrisma()) as { horse?: HorseDelegate } | undefined)?.horse;
  if (!horse || typeof horse.updateMany !== 'function') {
    throw new Error('Could not resolve prisma.horse from packages/database/prismaClient.mjs');
  }
  return horse;
}

/**
 * Mark a horse as last fed two days ago so its next real feed is accepted.
 * Fails loudly unless exactly that one horse row was written.
 */
export async function markHorseFedTwoDaysAgo(horseId: number): Promise<Date> {
  const lastFedDate = new Date(Date.now() - backdateDays * dayMs);
  await writeFeedHistory(horseId, { lastFedDate });
  return lastFedDate;
}

/**
 * Set both clocks to yesterday's Eastern game day. The horse has Excellent
 * hunger and can take its ordinary daily feed even if it was seeded never fed.
 */
export async function markHorseEligibleForDailyFeed(horseId: number): Promise<void> {
  const yesterday = startOfGameDayIndex(gameDayIndex(new Date()) - 1);
  await writeFeedHistory(horseId, { lastFedDate: yesterday, hungerSince: yesterday });
}

async function writeFeedHistory(horseId: number, data: FeedHistory): Promise<void> {
  const horse = await getHorseDelegate();
  const { count } = await horse.updateMany({ where: { id: horseId }, data });
  if (count !== 1) {
    throw new Error(
      `feedHistory fixture expected to update horse ${horseId}, updated ${count} row(s)`
    );
  }
}
