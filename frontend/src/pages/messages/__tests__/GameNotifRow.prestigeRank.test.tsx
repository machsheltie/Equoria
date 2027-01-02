/**
 * A horse reached a new Prestige rank (Equoria-bh5ex). The server sends codes: the page turns them
 * into the authored names, links the line to the horse, and never prints a code it does not know.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

function renderRow(payload: Record<string, unknown> | null) {
  const notif = {
    id: 7,
    type: 'prestigeRankReached',
    payload,
    isRead: false,
    createdAt: '2027-01-15T10:25:00.000Z',
  } as unknown as GameNotification;
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-7');
}

const overall = { showType: null, discipline: null };
const dressage = { showType: 'ridden', discipline: 'Dressage' };
const rosemary = { horseId: 41, horseName: 'Rosemary', ...dressage, rank: 'accomplished' };
const unnamed = 'Rosemary has reached a new Prestige rank.';

describe('GameNotifRow: a new Prestige rank', () => {
  it.each([
    [dressage, 'accomplished', 'the Prestige rank Accomplished in Dressage.'],
    [overall, 'distinguished', 'the Prestige rank Distinguished overall.'],
    [
      { showType: 'ridden', discipline: 'Show Jumping' },
      'legendary',
      'the Prestige rank Legendary in Show Jumping.',
    ],
    [
      { showType: 'conformation', discipline: 'Conformation' },
      'recognized',
      'the Prestige rank Recognized in Conformation.',
    ],
    [{ showType: 'parade', discipline: 'Parade' }, 'elite', 'the Prestige rank Elite in Parade.'],
  ])('says the rank by its name, and links to the horse: %o %s', (kind, rank, words) => {
    const row = renderRow({ ...rosemary, ...kind, rank });
    const link = screen.getByRole('link', { name: `Rosemary has reached ${words}` });
    expect(link).toHaveAttribute('href', '/horses/41');
    expect(row).toHaveTextContent('Prestige');
    expect(row).not.toHaveTextContent('An update for your stable.');
  });

  it.each([
    ['a rank it does not know', { ...rosemary, rank: 'moonlit' }],
    ['no rank', { ...rosemary, rank: null }],
    ['a discipline it does not know', { ...rosemary, discipline: 'moonlit' }],
    ['half a kind of competition', { ...rosemary, showType: null }],
    ['no kind of competition', { horseId: 41, horseName: 'Rosemary', rank: 'elite' }],
  ])('prints no code: %s', (_what, payload) => {
    const row = renderRow(payload);
    expect(screen.getByRole('link', { name: unnamed })).toHaveAttribute('href', '/horses/41');
    expect(row).not.toHaveTextContent(/moonlit|null|undefined|Another Discipline/);
  });

  it.each([
    ['no horse name', { ...rosemary, horseName: ' ' }],
    ['no horse number', { ...rosemary, horseId: '41' }],
    ['no payload', null],
  ])('still reads as a sentence: %s', (_what, payload) => {
    const row = renderRow(payload);
    expect(row).toHaveTextContent(/(Rosemary|Your horse) has reached (a new|the) Prestige rank/);
    expect(row).not.toHaveTextContent(/undefined|null|NaN/);
    expect(screen.queryAllByRole('link')).toHaveLength(payload?.horseId === 41 ? 1 : 0);
  });
});
