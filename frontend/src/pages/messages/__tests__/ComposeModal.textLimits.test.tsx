/**
 * The Compose Message window's limits and refusals (Equoria-g8g7t): each box stops at the server's
 * limit, and a refused send says why in the page's own words, keyed by the server's code.
 *
 * The real composer, hooks and api-client; MSW stubs only the HTTP boundary.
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

async function refusedSend(status: number, code?: string) {
  server.use(
    http.get(`${base}/api/v1/users/search`, () =>
      HttpResponse.json({
        success: true,
        data: { users: [{ id: 'p-willow', username: 'Willow' }] },
      })
    ),
    http.post(`${base}/api/v1/messages`, () =>
      HttpResponse.json({ success: false, code, message: 'raw server words' }, { status })
    )
  );
  const user = userEvent.setup();
  renderComposer();
  await user.type(await screen.findByPlaceholderText(/search by username/i), 'Wil');
  await user.click(await screen.findByRole('button', { name: 'Willow' }));
  await user.type(screen.getByPlaceholderText('Message subject'), 'Re: your mare');
  await user.type(screen.getByPlaceholderText('Write your message...'), 'Hello again');
  await user.click(screen.getByTestId('send-message-button'));
  return within(await screen.findByRole('dialog')).findByRole('alert');
}

describe('the Compose Message boxes', () => {
  it.each([
    ['subject', 'Message subject', 200],
    ['message', 'Write your message...', 20000],
  ])('stops the %s at the limit the server checks', async (_what, placeholder, max) => {
    const user = userEvent.setup();
    renderComposer();
    const box = screen.getByPlaceholderText(placeholder);
    await user.click(box);
    await user.paste('s'.repeat(max + 1));
    expect(box).toHaveValue('s'.repeat(max));
  });

  it.each([
    ['subject', 'Message subject', 200],
    ['message', 'Write your message...', 20000],
  ])(
    'counts an emoji in the %s as one, as the server does (Equoria-usyx5)',
    async (_what, placeholder, max) => {
      const user = userEvent.setup();
      renderComposer();
      const box = screen.getByPlaceholderText(placeholder);
      await user.click(box);
      await user.paste('🐎'.repeat(max + 1));
      expect(box).toHaveValue('🐎'.repeat(max));
    }
  );
});

describe('a refused send', () => {
  it.each([
    [
      400,
      'textNotAccepted',
      'That message could not be used. Change the subject or the message and try again.',
    ],
    [400, 'textTooLong', 'That is too long to send. Shorten it and try again.'],
    [400, 'messageToSelf', "You can't send a message to yourself."],
    [404, undefined, "That player couldn't be found."],
    [
      403,
      'helpOpenConversation',
      'You already have a conversation open with someone on the team. Please wait for their reply before reaching out to someone else.',
    ],
    [
      409,
      'helpDuplicateContent',
      'You have already sent this same message to another member of the team. Please give them time to answer before sending it again.',
    ],
    [
      429,
      'helpCooldown',
      'You wrote to the team a moment ago. Please wait a little while before sending another message.',
    ],
    [429, undefined, 'Slow down a moment — too many requests. Try again shortly.'],
    [413, undefined, 'That is too long to send. Shorten it and try again.'],
  ])('says why (%i %s), and keeps what was written', async (status, code, words) => {
    expect(await refusedSend(status, code)).toHaveTextContent(words);
    expect(screen.queryByText(/raw server words/)).toBeNull();
    expect(screen.getByPlaceholderText('Write your message...')).toHaveValue('Hello again');
  });
});
