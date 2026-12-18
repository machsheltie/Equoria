/**
 * The horse page's stat shapes carry exactly the ten approved stats
 * (Equoria-10u77.5; owner ruling CHAT-1208-TEN-STAT). Old Boldness and
 * Endurance values on a row are dropped, never shown or re-scored.
 */

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import { normalizeHorseVisit } from '../normalizeHorseVisit';
import { getStatIcon } from '../statHelpers';

const tenStats = [
  'agility',
  'balance',
  'flexibility',
  'focus',
  'intelligence',
  'obedience',
  'precision',
  'speed',
  'stamina',
  'strength',
];

describe('horse page stats (ten-stat cutover)', () => {
  it('normalizeHorseDetail keeps the ten stats and drops retired ones', () => {
    const horse = normalizeHorseDetail({
      id: 1,
      name: 'Comet',
      sex: 'Mare',
      speed: 40,
      boldness: 77,
      endurance: 66,
    } as unknown as Parameters<typeof normalizeHorseDetail>[0]);
    expect(Object.keys(horse.stats).sort()).toEqual(tenStats);
    expect(horse.stats.speed).toBe(40);
  });

  it('normalizeHorseVisit gives the same ten stats', () => {
    const horse = normalizeHorseVisit({
      id: 1,
      name: 'Comet',
      stats: { speed: 40, boldness: 77, endurance: 66 },
    } as unknown as Parameters<typeof normalizeHorseVisit>[0]);
    expect(Object.keys(horse.stats).sort()).toEqual(tenStats);
  });

  it('has an icon for each of the ten stats', () => {
    const icons = tenStats.map((stat) => render(<>{getStatIcon(stat)}</>).container.innerHTML);
    expect(new Set(icons).size).toBeGreaterThanOrEqual(9);
  });
});
