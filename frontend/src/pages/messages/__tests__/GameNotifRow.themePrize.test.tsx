/**
 * The piece first place wins at a theme show (Equoria-4m2ca.7). The server sends
 * `{ showName, horseName, itemName }`; a horse that is gone has no name (themeShowPrize.mjs).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

function renderRow(payload: Record<string, unknown>) {
  const notif = {
    id: 7,
    type: 'themeShowPrize',
    payload,
    isRead: false,
    createdAt: '2026-12-26T12:00:00.000Z',
  } as unknown as GameNotification;
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-7');
}

const showName = 'Winter Court Dressage Parade, January 2027';
const itemName = 'Handcrafted Halter';

describe('GameNotifRow: the winner of a theme show gets its piece', () => {
  it('says which horse won what, and where the piece is', () => {
    const row = renderRow({ showName, horseName: 'Juniper', itemName });
    expect(row).toHaveTextContent('Juniper won the Winter Court Dressage Parade, January 2027.');
    expect(row).toHaveTextContent('The Handcrafted Halter is in your inventory.');
    expect(row).not.toHaveTextContent('An update for your stable.');
  });

  it('says "Your horse" for a horse that is gone', () => {
    const row = renderRow({ showName, horseName: null, itemName });
    expect(row).toHaveTextContent('Your horse won the Winter Court Dressage Parade, January 2027.');
  });

  it('does not say "the" twice', () => {
    const row = renderRow({
      showName: 'The Frost Fair Racing Parade',
      horseName: 'Juniper',
      itemName,
    });
    expect(row).toHaveTextContent('Juniper won the Frost Fair Racing Parade.');
  });

  it('keeps an incomplete notice readable', () => {
    const row = renderRow({});
    expect(row).toHaveTextContent('Your horse won a theme show.');
    expect(row).toHaveTextContent('Your prize is in your inventory.');
    expect(row).not.toHaveTextContent(/undefined|null|NaN/);
  });
});
