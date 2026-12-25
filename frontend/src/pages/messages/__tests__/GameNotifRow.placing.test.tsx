/**
 * Show placing rows (Equoria-cao7n): a top-three finish says who placed where, in which
 * show and, for a show judged in classes, in which age class. Ridden shows and notices
 * written before the class was stored have no class and read as the same line without it.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const row = (payload: Record<string, unknown> | null) => {
  const notif = {
    id: '41',
    type: 'competitionPlacement',
    isRead: false,
    createdAt: '2026-12-22T16:00:00.000Z',
    payload,
  } as GameNotification;
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-41');
};

const win = {
  horseName: 'Ashen Reed',
  placement: '1st',
  discipline: 'Conformation',
  showName: 'Lantern Yard Halter Show',
  prizeWon: 1200,
  ageClass: 'Adults',
};

/** What a player must never read: a hole in the sentence or a stored key. */
const neverShown = /undefined|null|NaN|foalsAndYearlings|New notification|An update for your/;

describe('GameNotifRow — show placing', () => {
  it('names the horse, the placing, the age class, the show and the prize', () => {
    const r = row(win);
    expect(r).toHaveTextContent('Ashen Reed placed 1st among Adults in Lantern Yard Halter Show.');
    expect(r).toHaveTextContent('Prize: 1,200 EQ');
    expect(r).not.toHaveTextContent(neverShown);
  });

  it('reads a class of more than one word as written', () => {
    const r = row({ ...win, placement: '3rd', ageClass: 'Foals and Yearlings' });
    expect(r).toHaveTextContent('Ashen Reed placed 3rd among Foals and Yearlings in');
  });

  it('says a ridden placing without any class', () => {
    const r = row({ ...win, discipline: 'Dressage', ageClass: undefined });
    expect(r).toHaveTextContent('Ashen Reed placed 1st in Lantern Yard Halter Show.');
    expect(r).not.toHaveTextContent(/among/);
    expect(r).not.toHaveTextContent(neverShown);
  });

  it('shows no prize line for a placing that paid nothing', () => {
    const r = row({ ...win, prizeWon: 0 });
    expect(r).toHaveTextContent('Ashen Reed placed 1st among Adults in');
    expect(r).not.toHaveTextContent(/Prize|EQ/);
  });

  // Equoria-hmm14.4: a theme show also gives pieces of the month's material (Q-DESK-981 A).
  const lace = { ...win, ageClass: undefined, materialName: 'Snowflake Lace', materialCount: 3 };

  it('names the pieces a theme show gave, beside the prize', () => {
    const r = row(lace);
    expect(r).toHaveTextContent('Ashen Reed placed 1st in Lantern Yard Halter Show.');
    expect(r).toHaveTextContent('You won 1,200 EQ and 3 pieces of Snowflake Lace.');
    expect(r).not.toHaveTextContent(/Prize:/);
    expect(r).not.toHaveTextContent(neverShown);
  });

  it('names one piece as one, and only the pieces when no coins were paid', () => {
    const r = row({ ...lace, placement: '3rd', prizeWon: 0, materialCount: 1 });
    expect(r).toHaveTextContent('You won 1 piece of Snowflake Lace.');
    expect(r).not.toHaveTextContent(/EQ/);
  });

  it.each([
    ['no count', { materialCount: undefined }],
    ['a count of nothing', { materialCount: 0 }],
    ['no name', { materialName: ' ' }],
  ])('keeps to the prize when the pieces have %s', (_label, broken) => {
    const r = row({ ...lace, ...broken });
    expect(r).toHaveTextContent('Prize: 1,200 EQ');
    expect(r).not.toHaveTextContent(/piece|Snowflake/);
    expect(r).not.toHaveTextContent(neverShown);
  });

  it('reads an older notice, written before the class was stored', () => {
    const { ageClass: _ageClass, ...old } = win;
    const r = row(old);
    expect(r).toHaveTextContent('Ashen Reed placed 1st in Lantern Yard Halter Show.');
    expect(r).toHaveTextContent('Prize: 1,200 EQ');
    expect(r).not.toHaveTextContent(neverShown);
  });

  it.each([
    ['empty', {}],
    ['missing altogether', null],
  ])('stays a whole sentence when the payload is %s', (_label, payload) => {
    const r = row(payload);
    expect(r).toHaveTextContent('Your horse placed in a show.');
    expect(r).not.toHaveTextContent(/Prize|among/);
    expect(r).not.toHaveTextContent(neverShown);
  });
});
