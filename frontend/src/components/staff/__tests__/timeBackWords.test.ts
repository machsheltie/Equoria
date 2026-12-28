/**
 * The Owner's outage words (Equoria-puj1e.5): every count a time-back reports
 * reads as words, never as the server's field name.
 */

import { describe, it, expect } from 'vitest';
import { movedLines } from '../timeBackWords';

describe('movedLines', () => {
  it('names owed weekly bank claims in words (owner ruling 2026-10-12)', () => {
    expect(movedLines({ 'User.owedWeeklyClaims': 12, 'Horse.lastGroomed': 0 })).toEqual([
      '12 weekly bank claims owed to players',
    ]);
  });

  it('names owed weekly task rewards in words (owner ruling Q-DESK-581)', () => {
    expect(movedLines({ 'WeeklyRewardOwed.rows': 3 })).toEqual([
      '3 weekly task rewards owed to players',
    ]);
  });

  it('names moved Premium end dates and job waits in words (Equoria-hoawb.1)', () => {
    expect(movedLines({ 'PremiumMembership.endsAt': 4, 'PlayerJob.pickedAt': 2 })).toEqual([
      '4 Premium end dates',
      '2 waits to change a job',
    ]);
  });

  it('names moved spray and grooming product dates in words (Equoria-4d2a9)', () => {
    expect(movedLines({ 'Horse.tack.glitterSpray': 2, 'Horse.tack.groomingProducts': 5 })).toEqual([
      '2 Glitter Spray uses',
      '5 grooming product uses',
    ]);
  });

  it('never shows a field name, even for one it does not know', () => {
    const lines = movedLines({ 'Horse.lastGroomed': 3, 'Mystery.field': 1 });
    expect(lines).toEqual(['3 groomings', '1 other dates']);
    expect(lines.join(' ')).not.toMatch(/Horse\.|Mystery|User\./);
  });
});
