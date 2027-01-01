/**
 * What no answer may carry: the stored records of a horse's care (Equoria-ool9i, Equoria-t4ekc.3).
 * Pure.
 */

import { describe, it, expect } from '@jest/globals';
import { withoutStoredCareRecords } from '../services/storedCareRecords.mjs';

describe('the stored grooming products', () => {
  const written = { groomingProducts: { coatOil: { usedAt: '2026-12-28T17:00:00.000Z' } } };

  // Moved here from groomingProductUse.test.mjs with the function it tests: same body, same result.
  it('is taken out of every tack document in a response, and nothing else is', () => {
    const tack = { saddle: 'dressage-saddle', ...written };
    const body = {
      data: {
        tack,
        groomingProducts: [{ itemId: 'coat-oil' }],
        horses: [
          { id: 1, tack, dam: { tack: { ...written } } },
          { id: 2, tack: null },
        ],
      },
    };
    const before = JSON.parse(JSON.stringify(body));
    expect(withoutStoredCareRecords(body)).toEqual({
      data: {
        tack: { saddle: 'dressage-saddle' },
        groomingProducts: [{ itemId: 'coat-oil' }],
        horses: [
          { id: 1, tack: { saddle: 'dressage-saddle' }, dam: { tack: {} } },
          { id: 2, tack: null },
        ],
      },
    });
    expect(body).toEqual(before);
  });
});

describe("the herb's day and points", () => {
  const herb = { givenOn: '2026-12-28' };

  it('are taken out of one horse that holds both, with everything else kept', () => {
    const body = {
      data: {
        horse: {
          id: 1,
          tack: { saddle: 'dressage-saddle', herb, groomingProducts: {} },
          pregnancyFeedingsByTier: { performance: 2, herbPoints: 10 },
          foals: [{ tack: { herb }, pregnancyFeedingsByTier: {} }],
        },
      },
    };
    const before = JSON.parse(JSON.stringify(body));
    expect(withoutStoredCareRecords(body)).toEqual({
      data: {
        horse: {
          id: 1,
          tack: { saddle: 'dressage-saddle' },
          pregnancyFeedingsByTier: { performance: 2 },
          foals: [{ tack: {}, pregnancyFeedingsByTier: {} }],
        },
      },
    });
    expect(body).toEqual(before);
  });

  it('are taken out when a horse holds only one of them', () => {
    expect(withoutStoredCareRecords([{ tack: { herb }, pregnancyFeedingsByTier: null }])).toEqual([
      { tack: {}, pregnancyFeedingsByTier: null },
    ]);
    expect(withoutStoredCareRecords({ pregnancyFeedingsByTier: { basic: 1, herbPoints: 5 } })).toEqual({
      pregnancyFeedingsByTier: { basic: 1 },
    });
  });

  it('a body with neither is answered as it is', () => {
    const body = { herb: { itemId: 'goldenOatTonic' }, tack: { saddle: 'x' }, pregnancyFeedingsByTier: { elite: 1 } };
    expect(withoutStoredCareRecords(body)).toBe(body);
  });
});

describe('the days a mare in foal was fed (Equoria-n7kna)', () => {
  it('are taken out of her tack, with everything else kept', () => {
    const pregnancyFeeds = {
      bredAt: '2026-12-28T22:00:00.000Z',
      fed: { '2026-12-28': { tier: 'elite', herbPoints: 0, at: '2026-12-28T20:00:00.000Z' } },
    };
    expect(withoutStoredCareRecords({ horses: [{ tack: { saddle: 'x', pregnancyFeeds } }] })).toEqual({
      horses: [{ tack: { saddle: 'x' } }],
    });
  });
});
