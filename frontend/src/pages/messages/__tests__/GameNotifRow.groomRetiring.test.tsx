/**
 * Groom Retiring row: the one-week notice players get before a groom retires
 * (Equoria-ewzgt).
 *
 * The row names the groom and the horses they tend. It states no age,
 * no retirement age and no countdown beyond the week the game itself promises.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const notice = (payload: Record<string, unknown>): GameNotification => ({
  id: '53',
  type: 'groomRetiring',
  isRead: false,
  createdAt: new Date().toISOString(),
  payload,
});

const bodyOf = (n: GameNotification): string => {
  render(
    <MemoryRouter>
      <GameNotifRow notif={n} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-53').textContent ?? '';
};

describe('GameNotifRow — Groom Retiring', () => {
  it('names the groom and the horses who will need a new groom', () => {
    const text = bodyOf(
      notice({
        groomId: 9,
        groomName: 'Maren Holt',
        horses: [
          { id: 1, name: 'Moonflower' },
          { id: 2, name: 'Halcyon' },
        ],
      })
    );
    expect(text).toContain('Groom Retiring');
    expect(text).toContain('Maren Holt');
    expect(text).toContain('Retires within the week.');
    expect(text).toContain('Moonflower and Halcyon will need a new groom.');
  });

  it('still reads cleanly when no horse is assigned to them', () => {
    const text = bodyOf(notice({ groomId: 9, groomName: 'Maren Holt', horses: [] }));
    expect(text).toContain('Maren Holt');
    expect(text).toContain('Retires within the week.');
    expect(text).not.toContain('will need a new groom');
  });

  it('falls back to a plain name when the payload carries none', () => {
    expect(bodyOf(notice({}))).toContain('One of your grooms');
  });
});
