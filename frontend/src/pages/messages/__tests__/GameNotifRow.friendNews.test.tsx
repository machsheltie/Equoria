/** Friend notices in Messages (Equoria-korit.2): a request, and a request accepted. */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import { GameNotifRow } from '../GameNotifRow';

const row = (type: string, payload: Record<string, unknown>) => {
  render(
    <MemoryRouter>
      <GameNotifRow
        notif={{ id: '61', type, isRead: false, createdAt: '2026-12-26T17:00:00.000Z', payload }}
      />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-61');
};

describe('GameNotifRow: friends', () => {
  it.each([
    [
      'friendRequest',
      'Moonrider asked to be friends',
      'If it is still waiting, you can answer it on the Player Search page.',
    ],
    ['friendAccepted', 'You and Moonrider are friends', 'Moonrider is on your friends list now.'],
  ])('%s says what happened and opens Player Search', (type, title, line) => {
    const r = row(type, { username: 'Moonrider' });
    expect(screen.getByRole('link', { name: title })).toHaveAttribute('href', '/players');
    expect(r).toHaveTextContent(line);
    expect(r).toHaveTextContent('Friends');
    expect(r).not.toHaveTextContent(type);
  });

  it.each([
    ['friendRequest', 'A player asked to be friends'],
    ['friendAccepted', 'You have a new friend'],
  ])('%s still reads well without a name', (type, title) => {
    expect(row(type, {})).toHaveTextContent(title);
  });
});
