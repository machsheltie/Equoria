/**
 * A grooming product use that waits for its horse while the Eastern day ends starts its week on
 * the new day (Equoria-a7fvr). The horse was read, and the time taken, before the horse was held,
 * so the week ended a day early and a change made during the wait was written over.
 * Real routes, sign-in, CSRF and database.
 */

import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import { iso, nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { createBarrierClient, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { daysAgo, herbPlayers } from './helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-a7fvrProduct');
const barrierClient = createBarrierClient();

const coatOil = {
  id: 'inv-coat-oil',
  itemId: 'coat-oil',
  category: 'grooming',
  name: 'Coat Oil',
  quantity: 1,
  equippedToHorseId: null,
};
const useCoatOil = (owner, mount) =>
  owner.post(`/horses/${mount.id}/use-grooming-product`, { inventoryItemId: coatOil.id });

describe('a grooming product use that waits for its horse past midnight', () => {
  afterEach(cleanUp, 60000);
  afterAll(() => barrierClient.$disconnect());

  it(
    'lasts its full week from the new day',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const owner = await player([coatOil]);
      const mount = await horse(owner);

      const res = await waitPastMidnight(horseRowLock(mount.id), () => useCoatOil(owner, mount));

      expect(res.status).toBe(200);
      expect(res.body.data.groomingProduct.lastDay).toBe(
        gameDateKey(startOfGameDayIndex(gameDayIndex(afterMidnight) + 6)),
      );
      expect((await horseNow(mount.id)).tack).toEqual({
        groomingProducts: { coatOil: { usedAt: iso(afterMidnight) } },
      });
      expect(await owner.unitsOf('coat-oil')).toBe(0);
    }),
    60000,
  );

  it(
    'is allowed when the last use ended with the old day',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const owner = await player([coatOil]);
      const mount = await horse(owner, {
        tack: { groomingProducts: { coatOil: { usedAt: iso(daysAgo(6)) } } },
      });

      const res = await waitPastMidnight(horseRowLock(mount.id), () => useCoatOil(owner, mount));

      expect(res.status).toBe(200);
      expect((await horseNow(mount.id)).tack).toEqual({
        groomingProducts: { coatOil: { usedAt: iso(afterMidnight) } },
      });
    }),
    60000,
  );

  it(
    'keeps what was written on the horse during the wait',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const owner = await player([coatOil]);
      const mount = await horse(owner, { tack: { saddle: 'old' } });

      const res = await waitPastMidnight(
        tx => tx.horse.update({ where: { id: mount.id }, data: { tack: { saddle: 'new' } } }),
        () => useCoatOil(owner, mount),
      );

      expect(res.status).toBe(200);
      expect((await horseNow(mount.id)).tack).toEqual({
        saddle: 'new',
        groomingProducts: { coatOil: { usedAt: iso(afterMidnight) } },
      });
    }),
    60000,
  );
});
