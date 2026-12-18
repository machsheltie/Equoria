/**
 * Forum reply bell notice (Equoria-lasl3, follow-up to Equoria-ujc2q): when another
 * player replies to a writer's thread, the bell row says so in plain words, shows the
 * reply's message, and links to the thread. It must not fall back to the generic
 * "An update for your stable." row.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from '@/test/utils';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifRow } from '../GameNotifRow';

const replyMessage = 'Juniper replied to your thread "Spring foals".';

const notice = (payload: Record<string, unknown>): GameNotification => ({
  id: '77',
  type: 'forumReply',
  isRead: false,
  createdAt: new Date().toISOString(),
  payload,
});

const renderRow = (n: GameNotification) => {
  render(
    <MemoryRouter>
      <GameNotifRow notif={n} />
    </MemoryRouter>
  );
  return screen.getByTestId('game-notif-77');
};

describe('GameNotifRow: forum reply', () => {
  it('shows the reply message and links to the thread', () => {
    const row = renderRow(
      notice({ message: replyMessage, threadId: 412, postId: 9001, threadTitle: 'Spring foals' })
    );
    expect(row).toHaveTextContent(replyMessage);
    expect(row).not.toHaveTextContent('An update for your stable.');
    const link = row.querySelector('a');
    expect(link).not.toBeNull();
    expect(link).toHaveAttribute('href', '/message-board/412');
  });

  it('shows the reply message without a link when the thread id is missing', () => {
    const row = renderRow(notice({ message: replyMessage, threadTitle: 'Spring foals' }));
    expect(row).toHaveTextContent(replyMessage);
    expect(row).not.toHaveTextContent('An update for your stable.');
    expect(row.querySelector('a')).toBeNull();
  });
});
