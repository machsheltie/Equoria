/**
 * Horse sale notices (Equoria-i50x1): the seller and the buyer are told which
 * horse changed hands and for how much, not "An update for your stable."
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const renderRow = (type: string, payload: Record<string, unknown>) => {
  const notif: GameNotification = {
    id: '88',
    type,
    isRead: false,
    createdAt: new Date().toISOString(),
    payload,
  };
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-88');
};

describe('GameNotifRow: horse sales', () => {
  it('tells the seller which horse sold and the price in EQ', () => {
    const row = renderRow('horseSold', { horseName: 'Juniper', salePrice: 12500 });
    expect(row).toHaveTextContent('Juniper');
    expect(row).toHaveTextContent('Sold for 12,500 EQ.');
    expect(row).not.toHaveTextContent('An update for your stable.');
  });

  it('tells the buyer which horse, from whom and for how much', () => {
    const row = renderRow('horsePurchased', {
      horseName: 'Juniper',
      salePrice: 12500,
      sellerUsername: 'MarenHill',
    });
    expect(row).toHaveTextContent('Juniper');
    expect(row).toHaveTextContent('Bought from MarenHill for 12,500 EQ.');
    expect(row).not.toHaveTextContent('An update for your stable.');
  });

  it.each([
    ['horseSold', 'Your horse', 'Sold.'],
    ['horsePurchased', 'A horse', 'Now in your stable.'],
  ])('keeps an incomplete %s notice readable', (type, name, sentence) => {
    const row = renderRow(type, {});
    expect(row).toHaveTextContent(name);
    expect(row).toHaveTextContent(sentence);
    expect(row).not.toHaveTextContent(/undefined|null|NaN|EQ/);
  });

  it('does not name a seller the server could not name', () => {
    const row = renderRow('horsePurchased', {
      horseName: 'Juniper',
      salePrice: 500,
      sellerUsername: 'Unknown',
    });
    expect(row).toHaveTextContent('Bought for 500 EQ.');
    expect(row).not.toHaveTextContent('Unknown');
  });
});
