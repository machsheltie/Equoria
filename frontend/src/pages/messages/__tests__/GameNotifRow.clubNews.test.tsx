/**
 * Club news rows (Equoria-eg6wa.1): a won President vote, a presidency that ended with one, and
 * a club handed over (which used to show as "New notification").
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const row = (type: string, payload: Record<string, unknown>) => {
  const notif: GameNotification = {
    id: '52',
    type,
    isRead: false,
    createdAt: '2027-01-08T05:18:00.000Z',
    payload,
  };
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-52');
};

const voted = { clubId: 7, clubName: 'Silver Bit', electionId: 31 };

describe('GameNotifRow: club news', () => {
  it.each([
    ['clubVoteWon', voted, 'You are now president of Silver Bit', 'The members voted for you.'],
    [
      'clubPresidencyEnded',
      { ...voted, newPresidentName: 'Ada' },
      'Ada is now president of Silver Bit',
      'The members have voted. You are still in the club.',
    ],
    [
      'clubLeadershipTransferred',
      { clubId: 7, previousPresidentId: 'player-9' },
      'You are now president of your club',
      'The last president handed the club to you.',
    ],
  ])('%s says what happened and links to the clubs page', (type, payload, title, line) => {
    const r = row(type, payload);
    const link = screen.getByRole('link', { name: title });
    expect(link).toHaveAttribute('href', '/clubs');
    expect(r).toHaveTextContent(line);
    expect(r).toHaveTextContent('Club');
    expect(r).not.toHaveTextContent('New notification');
    // No code name or id reaches the player.
    expect(r).not.toHaveTextContent(type);
    expect(r).not.toHaveTextContent('player-9');
  });

  it.each([
    ['clubVoteWon', 'You are now president of your club'],
    ['clubPresidencyEnded', 'Another member is now president of your club'],
  ])('%s falls back to plain words when the names are missing', (type, title) => {
    row(type, { clubName: '  ', newPresidentName: null });
    expect(screen.getByRole('link', { name: title })).toBeInTheDocument();
  });
});
