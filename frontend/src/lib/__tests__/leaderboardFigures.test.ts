import { describe, expect, it } from 'vitest';
import { formatBoardBacking, formatBoardFigure } from '../leaderboardFigures';

describe('formatBoardFigure', () => {
  it.each([
    ['player-xp', 98000, '98,000 XP'],
    ['player-earnings', 31450, '31,450 EQ'],
    ['horse-earnings', 98400, '98,400 EQ'],
    ['horse-points', 1200, '1,200 points'],
    ['horse-points', 1, '1 point'],
    ['player-wins', 46, '46 wins'],
    ['horse-wins', 1, '1 win'],
    ['discipline', 31, '31 wins'],
    ['club-wins', 0, '0 wins'],
    ['player-win-rate', 72.5, '72.5%'],
    ['horse-win-rate', 100, '100%'],
  ] as const)('%s: %d reads %s', (category, value, words) => {
    expect(formatBoardFigure(category, value)).toBe(words);
  });
});

describe('formatBoardBacking', () => {
  it('says how many shows the wins came from', () => {
    expect(formatBoardBacking('discipline', { totalCompetitions: 58 })).toBe('from 58 shows');
    expect(formatBoardBacking('horse-wins', { totalCompetitions: 1 })).toBe('from 1 show');
  });

  it('says the wins and shows behind a percentage', () => {
    expect(formatBoardBacking('player-win-rate', { wins: 46, totalCompetitions: 120 })).toBe(
      '46 wins from 120 shows'
    );
  });

  it('says nothing for a board without them, or when they are not known', () => {
    expect(formatBoardBacking('horse-earnings', { wins: 4, totalCompetitions: 9 })).toBeNull();
    expect(formatBoardBacking('club-wins', { totalCompetitions: 9 })).toBeNull();
    expect(formatBoardBacking('horse-wins', {})).toBeNull();
    expect(formatBoardBacking('horse-win-rate', { wins: 46 })).toBeNull();
  });
});

describe('formatBoardBacking with no record sent', () => {
  // The monthly discipline board sends 0 wins and 0 shows beside a real win count.
  it('says nothing about shows rather than "from 0 shows"', () => {
    for (const category of ['discipline', 'horse-wins', 'player-wins'] as const) {
      expect(formatBoardBacking(category, { wins: 0, totalCompetitions: 0 })).toBeNull();
    }
  });
});
