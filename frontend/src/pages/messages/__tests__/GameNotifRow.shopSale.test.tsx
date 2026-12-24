/**
 * A player's piece sold from a World shop's shelf (Equoria-8o83w.3). The server sends
 * `{ goodName, shopName, price }` and never who bought it (shelfPurchase.mjs).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

function renderRow(payload: Record<string, unknown>) {
  const notif = {
    id: 7,
    type: 'shopGoodSold',
    payload,
    isRead: false,
    createdAt: '2026-12-24T12:00:00.000Z',
  } as unknown as GameNotification;
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-7');
}

describe('GameNotifRow: a piece sold in a shop', () => {
  it('says what sold, where and for how much', () => {
    const row = renderRow({ goodName: 'Handcrafted Halter', shopName: 'Tack Shop', price: 1300 });
    expect(row).toHaveTextContent('Your Handcrafted Halter sold at the Tack Shop for 1,300 EQ.');
    expect(row).not.toHaveTextContent('An update for your stable.');
  });

  it('keeps an incomplete notice readable', () => {
    const row = renderRow({});
    expect(row).toHaveTextContent('Your piece sold.');
    expect(row).not.toHaveTextContent(/undefined|null|NaN|EQ/);
  });
});
