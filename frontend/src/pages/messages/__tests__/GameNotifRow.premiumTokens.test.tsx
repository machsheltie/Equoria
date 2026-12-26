/**
 * Premium Tokens a player was given (Equoria-hoawb.2). The server sends `{ tokens, from }`, and for
 * a show win also `{ horseName, showName }`. How the tokens came is a code, so no word of it shows.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

function renderRow(payload: Record<string, unknown> | null) {
  const notif = {
    id: 7,
    type: 'premiumTokens',
    payload,
    isRead: false,
    createdAt: '2027-01-15T18:30:00.000Z',
  } as unknown as GameNotification;
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-7');
}

const win = {
  from: 'showWin',
  horseName: 'Juniper',
  showName: 'Winter Court Dressage Parade, January 2027',
};

describe('GameNotifRow: Premium Tokens', () => {
  it.each([
    ['a month of Premium', { from: 'membership', tokens: 4 }, 'Your Premium Tokens are here: 4.'],
    [
      'a month that brings one',
      { from: 'membership', tokens: 1 },
      'Your Premium Token is here: 1.',
    ],
    ['a gift', { from: 'gift', tokens: 5 }, 'The Head Admin sent you 5 Premium Tokens.'],
    ['a gift of one', { from: 'gift', tokens: 1 }, 'The Head Admin sent you 1 Premium Token.'],
    [
      'a show win',
      { ...win, tokens: 1 },
      'Juniper won the Winter Court Dressage Parade, January 2027. You have won 1 Premium Token.',
    ],
    [
      'a show win of more',
      { ...win, tokens: 2 },
      'Juniper won the Winter Court Dressage Parade, January 2027. You have won 2 Premium Tokens.',
    ],
    [
      'a show whose name starts with "The"',
      { ...win, showName: 'The Frost Fair Racing Parade', tokens: 1 },
      'Juniper won the Frost Fair Racing Parade. You have won 1 Premium Token.',
    ],
    [
      'a show win with no horse name',
      { ...win, horseName: null, tokens: 1 },
      'You have 1 new Premium Token.',
    ],
    [
      'a show win with no show name',
      { ...win, showName: ' ', tokens: 3 },
      'You have 3 new Premium Tokens.',
    ],
    [
      'a way it does not know',
      { from: 'somethingNew', tokens: 2 },
      'You have 2 new Premium Tokens.',
    ],
    ['no way at all', { tokens: 1 }, 'You have 1 new Premium Token.'],
    ['no number', { from: 'membership' }, 'You have new Premium Tokens.'],
    ['a number of no use', { from: 'gift', tokens: 0 }, 'You have new Premium Tokens.'],
    ['a number as text', { from: 'gift', tokens: '5' }, 'You have new Premium Tokens.'],
    ['an empty notice', {}, 'You have new Premium Tokens.'],
    ['no payload', null, 'You have new Premium Tokens.'],
  ])('says it in one line: %s', (_what, payload, line) => {
    const row = renderRow(payload);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(row).toHaveTextContent('Premium Tokens');
    expect(row).not.toHaveTextContent(/membership|showWin|gift|somethingNew|undefined|null|NaN/);
    expect(row).not.toHaveTextContent('An update for your stable.');
    // No total, button or link: the shop is not open.
    expect(row.querySelector('a, button')).toBeNull();
  });
});
