/**
 * The Head Admin's reminder that next month has no published theme (Equoria-4m2ca.2).
 * The server sends `{ monthKey }` (themeReminder.mjs).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import { GameNotifRow } from '../GameNotifRow';

const row = (payload: Record<string, unknown>) => {
  render(
    <MemoryRouter>
      <GameNotifRow
        notif={{
          id: '84',
          type: 'themeReminder',
          isRead: false,
          createdAt: '2026-12-20T05:04:00.000Z',
          payload,
        }}
      />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-84');
};

describe('GameNotifRow: next month has no published theme', () => {
  it('names the month, says why it matters and opens the Office', () => {
    const r = row({ monthKey: '2027-01' });
    expect(r).toHaveTextContent('January has no published theme yet.');
    expect(r).toHaveTextContent(
      'Choose its pieces before the 1st: they cannot be changed once the month begins.'
    );
    expect(r).toHaveTextContent('Seasonal Events');
    expect(screen.getByRole('link', { name: "Open the Steward's Office" })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/steward');
    expect(r).not.toHaveTextContent('2027-01');
  });

  it('still reads well without a month', () => {
    expect(row({})).toHaveTextContent('Next month has no published theme yet.');
  });
});
