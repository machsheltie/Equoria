/**
 * The horse card shows exactly the ten approved stats (Equoria-10u77.5; owner
 * ruling CHAT-1208-TEN-STAT, 2026-12-08). Boldness and Endurance are no longer
 * stats, so the card has no BLD or END cell, even when old data still carries them.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { HorseCard } from '../HorseCard';
import type { HorseSummary } from '@/lib/api-client';

const horse = {
  id: 1,
  name: 'Comet',
  breed: { id: 1, name: 'Thoroughbred' },
  age: 5,
  sex: 'Mare',
  imageUrl: null,
  healthStatus: 'Excellent',
  precision: 11,
  strength: 12,
  speed: 13,
  agility: 14,
  intelligence: 15,
  stamina: 16,
  balance: 17,
  flexibility: 18,
  obedience: 19,
  focus: 20,
  boldness: 88,
  endurance: 99,
} as unknown as HorseSummary;

describe('HorseCard stats (ten-stat cutover)', () => {
  it('shows the ten stats in order and nothing else', () => {
    const { container } = render(<HorseCard horse={horse} onClick={() => {}} />);
    const grid = container.querySelector('[data-horse-card-stats]') as HTMLElement;
    const cells = Array.from(grid.children).map((cell) => cell.textContent);
    expect(cells).toEqual([
      'PRC11',
      'STR12',
      'SPD13',
      'AGI14',
      'INT15',
      'STA16',
      'BAL17',
      'FLX18',
      'OBD19',
      'FCS20',
    ]);
    expect(screen.queryByText('BLD')).not.toBeInTheDocument();
    expect(screen.queryByText('END')).not.toBeInTheDocument();
  });
});
