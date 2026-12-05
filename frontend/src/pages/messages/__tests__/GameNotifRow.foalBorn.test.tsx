/**
 * Foal-born notification canonical copy & direct link (Equoria-77wve, BF-06
 * 2026-12-04; extends Equoria-nzl9e).
 *
 * Canonical format: "[Mare Name] foaled a (colt/filly) ([Horse Number]) on [Date]"
 * Clicking links directly to `/horses/:foalId`. Legacy rows lacking foalSex or
 * bornDate degrade gracefully; invalid/missing foalId stays plain text.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const row = (payload: Record<string, unknown>, createdAt = '2026-10-08T16:00:00.000Z') => {
  const notif: GameNotification = {
    id: '17',
    type: 'foalBorn',
    isRead: false,
    createdAt,
    payload,
  };
  render(
    <MemoryRouter>
      <GameNotifRow notif={notif} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-17');
};

describe('GameNotifRow — foal born (Equoria-77wve / BF-06)', () => {
  it('renders canonical filly copy and links directly to /horses/:foalId', () => {
    const r = row({
      foalName: 'Moonflower',
      foalId: 812,
      foalSex: 'filly',
      damName: 'Wren',
      sireName: 'Thunder',
      bornDate: '2026-10-08',
    });

    const link = within(r).getByRole('link', {
      name: 'Wren foaled a filly (812) on Oct 8, 2026',
    });
    expect(link).toHaveAttribute('href', '/horses/812');
    expect(r).toHaveTextContent('By Thunder.');
  });

  it('renders canonical colt copy and links directly to /horses/:foalId', () => {
    const r = row({
      foalName: 'unnamed',
      foalId: 945,
      foalSex: 'colt',
      damName: 'Starlight',
      sireName: 'Comet',
      bornDate: '2026-12-05',
    });

    const link = within(r).getByRole('link', {
      name: 'Starlight foaled a colt (945) on Dec 5, 2026',
    });
    expect(link).toHaveAttribute('href', '/horses/945');
  });

  it('degrades gracefully for legacy payloads missing foalSex or bornDate', () => {
    const r = row(
      { foalName: 'Moonflower', foalId: 812, damName: 'Wren', sireName: 'Thunder' },
      '2026-10-08T16:00:00.000Z'
    );

    const link = within(r).getByRole('link', {
      name: 'Wren foaled a foal (812) on Oct 8, 2026',
    });
    expect(link).toHaveAttribute('href', '/horses/812');
  });

  it('renders plain text without a link when foalId is missing or invalid', () => {
    const r = row({
      foalName: 'Moonflower',
      foalId: 'abc',
      foalSex: 'filly',
      damName: 'Wren',
      sireName: 'Thunder',
      bornDate: '2026-10-08',
    });

    expect(r).toHaveTextContent('Wren foaled a filly on Oct 8, 2026');
    expect(within(r).queryByRole('link')).not.toBeInTheDocument();
  });

  it('formats legacy ISO createdAt in America/New_York across the UTC midnight boundary', () => {
    // 2026-10-09T02:00:00Z is 2026-10-08 10:00 PM EDT
    const r = row(
      { foalName: 'Moonflower', foalId: 812, damName: 'Wren', sireName: 'Thunder' },
      '2026-10-09T02:00:00.000Z'
    );

    const link = within(r).getByRole('link', {
      name: 'Wren foaled a foal (812) on Oct 8, 2026',
    });
    expect(link).toHaveAttribute('href', '/horses/812');
  });

  it('trims padded bornDate, names, and sex without shifting the calendar date', () => {
    const r = row({
      foalName: 'unnamed',
      foalId: 945,
      foalSex: ' Colt ',
      damName: '  Starlight  ',
      sireName: '  Comet  ',
      bornDate: ' 2026-10-08 ',
    });

    const link = within(r).getByRole('link', {
      name: 'Starlight foaled a colt (945) on Oct 8, 2026',
    });
    expect(link).toHaveAttribute('href', '/horses/945');
    expect(r).toHaveTextContent('By Comet.');
  });

  it('falls back to createdAt when bornDate is malformed, and omits date when both are invalid', () => {
    const r = row(
      {
        foalName: 'Moonflower',
        foalId: 812,
        foalSex: 'filly',
        damName: 'Wren',
        bornDate: 'TBD',
      },
      '2026-10-09T02:00:00.000Z'
    );
    expect(
      within(r).getByRole('link', { name: 'Wren foaled a filly (812) on Oct 8, 2026' })
    ).toHaveAttribute('href', '/horses/812');
    expect(r).not.toHaveTextContent('By ');
  });

  it('omits date clause and uses mare fallback when dates and names are missing or invalid', () => {
    const r = row({ foalId: 501, foalSex: 'colt', damName: '   ', bornDate: 'invalid' }, '');
    const link = within(r).getByRole('link', {
      name: 'Your mare foaled a colt (501)',
    });
    expect(link).toHaveAttribute('href', '/horses/501');
    expect(r).not.toHaveTextContent('Date unavailable');
    expect(r).not.toHaveTextContent('By ');
  });
});
