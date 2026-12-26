/**
 * The rules of using a grooming product (Equoria-ool9i, owner ruling Q-DESK-975 A): the last
 * Eastern day, the words, and the stored record. Pure. What a response may carry is in storedCareRecords.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeGroomingProducts,
  groomingProductByItemId,
  groomingProductRefusal,
  groomingProducts,
  groomingProductUsedWords,
  withGroomingProduct,
} from '../services/groomingProducts.mjs';
import { isTackCategory, tackCategoryLabel } from '../services/tackBonusLabels.mjs';

const coatOil = groomingProductByItemId('coat-oil');
const lastDayOf = usedAt => {
  const now = new Date(usedAt);
  return activeGroomingProducts(withGroomingProduct(null, coatOil, now), now)[0].lastDay;
};

describe('the last day a product counts', () => {
  it.each([
    ['Monday noon', '2026-12-28T17:00:00.000Z', '2027-01-03'],
    ['11:30 pm Eastern, the next day in UTC', '2026-12-29T04:30:00.000Z', '2027-01-03'],
    ['half past midnight Eastern', '2026-12-29T05:30:00.000Z', '2027-01-04'],
    ['a week with the clocks going forward', '2027-03-11T04:30:00.000Z', '2027-03-16'],
    ['a week with the clocks going back', '2027-11-02T03:30:00.000Z', '2027-11-07'],
  ])('%s', (_label, usedAt, lastDay) => {
    expect(lastDayOf(usedAt)).toBe(lastDay);
  });
});

describe('the words', () => {
  const now = new Date('2026-12-29T04:30:00.000Z');

  it('names the look and the last day after Use', () => {
    expect(groomingProducts.map(p => groomingProductUsedWords(p, 'Juniper', now))).toEqual([
      "Juniper's coat is gleaming. It counts in Conformation Shows judged through January 3.",
      "Juniper's mane and tail are silky. It counts in Conformation Shows judged through January 3.",
      "Juniper's mane is braided. It counts in Conformation Shows judged through January 3.",
      "Juniper's markings are bright white. It counts in Conformation Shows judged through January 3.",
    ]);
  });

  it('refuses the same product through its last day, and not on the day after', () => {
    const horse = {
      name: 'Juniper',
      tack: withGroomingProduct({}, coatOil, now),
      hasWhiteMarkings: true,
    };
    expect(groomingProductRefusal(coatOil, horse, new Date('2027-01-04T04:59:59.000Z'))).toBe(
      'Coat Oil is still working on Juniper. It lasts through January 3.',
    );
    expect(groomingProductRefusal(coatOil, horse, new Date('2027-01-04T05:00:00.000Z'))).toBeNull();
  });
});

describe('the stored record', () => {
  const now = new Date('2026-12-28T17:00:00.000Z');
  const written = { groomingProducts: { coatOil: { usedAt: '2026-12-28T17:00:00.000Z' } } };

  it.each([[null], [undefined], ['saddle'], [[]], [{ groomingProducts: 'x' }], [{ groomingProducts: [1] }]])(
    'is written whole over an unreadable document: %j',
    tack => {
      expect(withGroomingProduct(tack, coatOil, now)).toEqual(written);
    },
  );
});

it('Grooming is a word for the inventory, not tack a horse can wear', () => {
  expect(tackCategoryLabel('grooming')).toBe('Grooming');
  expect(isTackCategory('grooming')).toBe(false);
});
