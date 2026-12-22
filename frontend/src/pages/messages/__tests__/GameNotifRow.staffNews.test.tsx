/**
 * Staff news rows (Equoria-dkqdz): a star earned (with the new weekly price from the next
 * payday) and a hidden like or dislike that has come to light.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const row = (type: string, payload: Record<string, unknown>) => {
  const notif: GameNotification = {
    id: '41',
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
  return screen.getByTestId('game-notif-41');
};

describe('GameNotifRow — staff news', () => {
  it('says the rider earned a star and what the weekly price becomes', () => {
    const r = row('staffStarGained', {
      staffType: 'rider',
      staffId: 7,
      staffName: 'Ada Fox',
      levelLabel: 'Novice',
      stars: 2,
      weeklyPrice: 200,
    });
    expect(r).toHaveTextContent(
      'Ada Fox earned a star and is now Novice (2 stars). The weekly price rises to 200 EQ from the next payday.'
    );
    expect(screen.getByRole('link')).toHaveAttribute('href', '/riders');
    expect(r).not.toHaveTextContent('New notification');
  });

  it('writes a large weekly price with thousands separators', () => {
    const r = row('staffStarGained', { staffName: 'Ada Fox', weeklyPrice: 1200 });
    expect(r).toHaveTextContent('The weekly price rises to 1,200 EQ from the next payday.');
  });

  it('names a revealed strength and links a groom to the grooms page', () => {
    const r = row('staffItemRevealed', {
      staffType: 'groom',
      staffId: 3,
      staffName: 'Mara',
      itemLabel: 'Dressage',
      itemNote: 'Strength',
    });
    expect(r).toHaveTextContent("Mara's strength has come to light: Dressage");
    expect(screen.getByRole('link')).toHaveAttribute('href', '/grooms');
  });

  it('says favorite breed for a favorite', () => {
    const r = row('staffItemRevealed', {
      staffType: 'rider',
      staffName: 'Ada Fox',
      itemLabel: 'Arabian',
      itemNote: 'Favorite',
    });
    expect(r).toHaveTextContent("Ada Fox's favorite breed has come to light: Arabian");
  });

  it('falls back to plain words when the payload is thin', () => {
    const r = row('staffStarGained', {});
    expect(r).toHaveTextContent(
      'Your staff member earned a star and is now a new level. The weekly price rises from the next payday.'
    );
  });
});
