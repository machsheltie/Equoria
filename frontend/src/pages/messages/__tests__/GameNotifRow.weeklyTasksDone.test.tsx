/**
 * Weekly-tasks-done notice (Equoria-m1wpx, slice 7): authored words and a link to the page
 * where the reward is claimed. The stored type name never shows.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const notice = (payload: Record<string, unknown>): GameNotification => ({
  id: '71',
  type: 'weeklyTasksDone',
  isRead: false,
  createdAt: new Date().toISOString(),
  payload,
});

const renderRow = (n: GameNotification) =>
  render(
    <MemoryRouter>
      <GameNotifRow notif={n} />
    </MemoryRouter>
  );

describe('GameNotifRow: weekly tasks done', () => {
  it('names the theme and links to where the reward is claimed', () => {
    renderRow(
      notice({
        themeName: 'Winter Lights',
        message: 'This week’s tasks are done: your Winter Lights reward is waiting.',
      })
    );
    const text = screen.getByTestId('game-notif-71').textContent ?? '';
    expect(text).toContain('This week’s tasks are done');
    expect(text).toContain('Your Winter Lights reward is waiting.');
    expect(text).not.toContain('weeklyTasksDone');
    expect(screen.getByRole('link', { name: /claim it in seasonal events/i })).toHaveAttribute(
      'href',
      '/seasonal-events'
    );
  });

  it('still reads cleanly when the payload has no theme name', () => {
    renderRow(notice({}));
    expect(screen.getByTestId('game-notif-71')).toHaveTextContent('Your reward is waiting.');
    expect(screen.getByTestId('game-notif-71')).not.toHaveTextContent('Notice');
  });
});
