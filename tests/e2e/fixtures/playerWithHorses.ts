import type { Browser } from '@playwright/test';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';
import { seedOwnedHorses } from './ownedHorses';
import { createSeededPlayerSession } from './seededPlayer';

type HorseTable = {
  horse: { findUniqueOrThrow: (_args: object) => Promise<Record<string, unknown>> };
};

/** A new player with this many horses: the starter, mares and stallions, 4 to 13 years old. */
export async function playerWithHorses(browser: Browser, count: number) {
  const player = await createSeededPlayerSession(browser);
  const { horse } = (await loadE2ePrisma()) as HorseTable;
  const { breedId } = await horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  await seedOwnedHorses(
    player,
    Array.from({ length: count - 1 }, (_, i) => ({
      breedId: breedId as number,
      name: `Meadow ${i + 1}`,
      sex: i % 2 ? ('stallion' as const) : ('mare' as const),
      age: 4 + (i % 10),
    }))
  );
  return player;
}
