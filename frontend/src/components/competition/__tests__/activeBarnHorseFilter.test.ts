import { describe, expect, it } from 'vitest';

import { horsesForActiveBarn } from '../activeBarnHorseFilter';

const horses = [
  { id: 1, name: 'Moonflower' },
  { id: 2, name: 'Starlight' },
  { id: 3, name: 'Night Song' },
];

describe('Active show-barn picker filter', () => {
  it('waits for the private barn roster before exposing entry choices', () => {
    expect(horsesForActiveBarn(horses)).toEqual([]);
  });

  it('falls back to every horse when the barn request failed, so players without barns are not locked out', () => {
    expect(horsesForActiveBarn(horses, undefined, true)).toEqual(horses);
    expect(horsesForActiveBarn(horses, null, true)).toEqual(horses);
  });

  it('keeps every horse when no custom barn is Active', () => {
    expect(horsesForActiveBarn(horses, { barns: [] })).toEqual(horses);
  });

  it('lists only horses grouped in the one Active barn without evaluating eligibility', () => {
    const result = horsesForActiveBarn(horses, {
      barns: [
        { id: 10, name: 'Sales', isActive: false, horses: [{ id: 1 }] },
        { id: 11, name: 'Show String', isActive: true, horses: [{ id: 3 }, { id: 2 }] },
      ],
    });

    expect(result).toEqual([
      { id: 2, name: 'Starlight' },
      { id: 3, name: 'Night Song' },
    ]);
  });
});
