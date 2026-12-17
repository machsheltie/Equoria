/**
 * Trait news rows (owner ruling Q-DESK-863 A, 2026-12-17; Equoria-m4rej):
 * "Misty's Brave has come to light", and one line when the 21 days end.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const row = (type: string, payload: Record<string, unknown>) => {
  const notif: GameNotification = {
    id: '31',
    type,
    isRead: false,
    createdAt: '2026-12-17T16:00:00.000Z',
    payload,
  };
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-31');
};

describe('GameNotifRow — trait news', () => {
  it('says the trait has come to light and links to the horse', () => {
    const r = row('traitRevealed', { horseId: 55, horseName: 'Misty', traitLabel: 'Brave' });
    expect(r).toHaveTextContent("Misty's Brave has come to light");
    expect(screen.getByRole('link')).toHaveAttribute('href', '/horses/55');
    expect(r).not.toHaveTextContent('New notification');
  });

  it('says the first 21 days are over and names no trait', () => {
    const r = row('traitWindowEnded', { horseId: 55, horseName: 'Misty' });
    expect(r).toHaveTextContent("Misty's first 21 days are over");
  });

  it('falls back to plain words when the payload is thin', () => {
    const r = row('traitRevealed', {});
    expect(r).toHaveTextContent("Your foal's trait has come to light");
    expect(screen.queryByRole('link')).toBeNull();
  });
});
