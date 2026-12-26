/**
 * Staff pay notices: a groom or rider who could not be paid, and one who has left after
 * a full unpaid week (owner q111, Equoria-gafyt; groom notices Equoria-ypb7d.3).
 * Players read authored words, never the stored type name.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const notice = (type: string, payload: Record<string, unknown>): GameNotification => ({
  id: '61',
  type,
  isRead: false,
  createdAt: new Date().toISOString(),
  payload,
});

const textOf = (n: GameNotification): string => {
  render(
    <MemoryRouter>
      <GameNotifRow notif={n} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-61').textContent ?? '';
};

describe('GameNotifRow — staff pay notices', () => {
  it('tells the player a rider was not paid and cannot ride', () => {
    const text = textOf(notice('riderFeeUnpaid', { riderId: 4, riderName: 'Joss Hale' }));
    expect(text).toContain('Joss Hale');
    expect(text).toContain('cannot ride');
    expect(text).toContain('Rider Not Paid');
    expect(text).not.toContain('riderFeeUnpaid');
  });

  it('tells the player a rider has left and names the horses left without one', () => {
    const text = textOf(
      notice('riderReleased', {
        riderName: 'Joss Hale',
        horses: [
          { id: 1, name: 'Moonflower' },
          { id: 2, name: 'Halcyon' },
        ],
      })
    );
    expect(text).toContain('Rider Left');
    expect(text).toContain('Has left your stable after a full week without pay.');
    expect(text).toContain('Moonflower and Halcyon are without a rider.');
    expect(text).not.toContain('riderReleased');
  });

  it('shows the groom notices in authored words too', () => {
    const unpaid = textOf(notice('groomFeeUnpaid', { groomName: 'Ben Marsh' }));
    expect(unpaid).toContain('Ben Marsh');
    expect(unpaid).toContain('cannot work');
    expect(unpaid).not.toContain('groomFeeUnpaid');
  });

  // Payday is a player action whose due window is still open (owner q262/q265/q268,
  // Equoria-hc96y): the unpaid notice names no automatic Monday payday (Equoria-6xm6b).
  it('keeps the unpaid notice neutral about when pay is due', () => {
    const text = textOf(notice('riderFeeUnpaid', { riderId: 4, riderName: 'Joss Hale' }));
    expect(text).toContain('next week’s pay is missed too');
    expect(text).not.toMatch(/Monday|payday/i);
  });

  // Owner ruling Q-DESK-1156 A (Equoria-y4oni): the message can go out, and be read, on any day, so
  // it names the unpaid week and the last day to pay by date, never "this week" or "next week".
  it.each([
    ['groomFeeUnpaid', { groomName: 'Ben Marsh' }, 'cannot work'],
    ['riderFeeUnpaid', { riderName: 'Joss Hale' }, 'cannot ride'],
  ])('%s names the unpaid week and the last day to pay', (type, who, cannot) => {
    const text = textOf(
      notice(type, {
        ...who,
        payWeekStart: '2026-12-13T05:00:00.000Z',
        lastDayToPay: '2027-01-02',
      })
    );
    expect(text).toContain(
      `Was not paid for the week of December 13 and ${cannot}. Pay them by the end of Saturday, January 2, or they leave your stable.`
    );
    expect(text).not.toMatch(/this week|next week/i);
  });

  it('an older message with no last day names its week', () => {
    const text = textOf(
      notice('groomFeeUnpaid', { groomName: 'Ben Marsh', payWeekStart: '2026-12-13T05:00:00.000Z' })
    );
    expect(text).toContain(
      'Was not paid for the week of December 13 and cannot work. They leave your stable if the next week’s pay is missed too.'
    );
  });

  it('shows a departed groom and the horse left without one', () => {
    const left = textOf(
      notice('groomReleased', { groomName: 'Ben Marsh', horses: [{ id: 3, name: 'Comet' }] })
    );
    expect(left).toContain('Groom Left');
    expect(left).toContain('Comet is without a groom.');
    expect(left).not.toContain('groomReleased');
  });
});
