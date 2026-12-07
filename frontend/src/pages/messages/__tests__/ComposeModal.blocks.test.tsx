/**
 * Writing to a player when a block stands between you (Equoria-sj8f3, Stacey's
 * answers of 2026-12-07).
 *
 * The real composer, hooks and api-client; MSW stubs only the HTTP boundary. A block
 * stops messages both ways (Q-DESK-491 A+): a blocked player who writes to the
 * blocker is told "This player isn't taking your messages." (Q-DESK-488 B), and a
 * player who writes to someone they blocked is told to unblock them first. The words
 * come from the page, keyed by the server's code; the server's own text never shows.
 * Anything else still gets the general failure line.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { ComposeModal } from '../ComposeModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const sendUrl = `${base}/api/v1/messages`;
const searchUrl = `${base}/api/v1/users/search`;

function renderComposer() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ComposeModal onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function writeToWillow(refusal: { status: number; code?: string }) {
  server.use(
    http.get(searchUrl, () =>
      HttpResponse.json({
        success: true,
        data: { users: [{ id: 'p-willow', username: 'Willow' }] },
      })
    ),
    http.post(sendUrl, () =>
      HttpResponse.json(
        { success: false, code: refusal.code, message: 'raw server words' },
        { status: refusal.status }
      )
    )
  );
  const user = userEvent.setup();
  renderComposer();
  await user.type(await screen.findByPlaceholderText(/search by username/i), 'Wil');
  await user.click(await screen.findByRole('button', { name: 'Willow' }));
  await user.type(screen.getByPlaceholderText('Message subject'), 'Re: your mare');
  await user.type(screen.getByPlaceholderText('Write your message...'), 'Hello again');
  await user.click(screen.getByTestId('send-message-button'));
  return screen.findByRole('dialog');
}

describe('ComposeModal: a block between two players', () => {
  it("tells a blocked player the other player isn't taking their messages", async () => {
    const dialog = await writeToWillow({ status: 403, code: 'messageBlockedByRecipient' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "This player isn't taking your messages."
    );
    expect(screen.queryByText(/raw server words/)).toBeNull();
    expect(screen.getByPlaceholderText('Write your message...')).toHaveValue('Hello again');
  });

  it('tells a player who blocked the other to unblock them first', async () => {
    const dialog = await writeToWillow({ status: 403, code: 'messageRecipientBlocked' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You have blocked this player. Unblock them to write to them.'
    );
    expect(screen.queryByText(/raw server words/)).toBeNull();
  });

  it('keeps the general failure line for any other refusal', async () => {
    const dialog = await writeToWillow({ status: 500 });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Failed to send message. Please try again.'
    );
    expect(screen.queryByText(/raw server words/)).toBeNull();
  });
});
