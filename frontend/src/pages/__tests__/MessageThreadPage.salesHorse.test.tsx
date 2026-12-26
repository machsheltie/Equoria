/**
 * The horse shown on a Horse Sales thread (Equoria-m2jpv.2, owner ruling Q-DESK-910 A).
 *
 * The REAL page, hooks and api-client; only the network is stubbed (MSW), with the exact
 * answers of the server's salesHorseCard: listed, sold, retired, withdrawn, or none. The
 * terms and the link show only while the horse is offered; a sold horse is never named.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import MessageThreadPage from '../MessageThreadPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const threadUrl = `${base}/api/v1/forum/threads/7`;

const thread = {
  id: 7,
  section: 'sales',
  title: 'Looking for a good home',
  author: { id: 'p-writer', username: 'Writer' },
  tags: [],
  isPinned: false,
  status: 'published',
  viewCount: 3,
  replyCount: 1,
  lastActivityAt: '2026-12-26T10:00:00Z',
  createdAt: '2026-12-26T09:00:00Z',
};
const post = {
  id: 71,
  threadId: 7,
  author: { id: 'p-writer', username: 'Writer', isSteward: false },
  content: 'She deserves the best.',
  createdAt: '2026-12-26T09:00:00Z',
  status: 'published',
  reportedByMe: false,
};
const listed = {
  state: 'listed',
  horseId: 42,
  name: 'Marigold',
  breed: 'Aegidienberger',
  age: 8,
  sex: 'Mare',
  color: 'Golden Palomino',
  imageUrl: '/images/breeds/aegidienberger/goldenpalomino.webp',
  sale: { price: 12500 },
  stud: null,
};

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{pathname + search}</p>;
}

async function renderThread(horseCard: unknown, viewerId = '1') {
  server.use(
    http.get(threadUrl, () =>
      HttpResponse.json({
        success: true,
        data: { thread, posts: [post], hiddenPostCount: 0, horseCard },
      })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ id: viewerId, role: 'user' }}>
        <MemoryRouter initialEntries={['/message-board/7']}>
          <Routes>
            <Route path="/message-board/:threadId" element={<MessageThreadPage />} />
            <Route path="*" element={<Address />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByTestId('post-71');
}

const card = () => screen.getByRole('region', { name: 'The horse in this thread' });

describe('MessageThreadPage: a horse that is offered', () => {
  it('shows her picture, facts and price, above the posts', async () => {
    await renderThread(listed);
    expect(within(card()).getByRole('heading', { name: 'Marigold' })).toBeInTheDocument();
    expect(
      within(card()).getByText('Aegidienberger · 8 yr · Mare · Golden Palomino')
    ).toBeInTheDocument();
    expect(card().querySelector('img')).toHaveAttribute('src', listed.imageUrl);
    expect(within(card()).getByText('For sale')).toBeInTheDocument();
    expect(within(card()).getByText('12,500 EQ')).toBeInTheDocument();
    expect(within(card()).queryByText(/Stud/)).toBeNull();
    expect(
      card().compareDocumentPosition(screen.getByTestId('post-list')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it.each([
    ['a reader', '1'],
    ['the writer', 'p-writer'],
  ])('gives %s the one Marketplace link, by keyboard too', async (_who, viewerId) => {
    const user = userEvent.setup();
    await renderThread(listed, viewerId);
    const links = within(card()).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName('See Marigold in the Marketplace');
    links[0].focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/marketplace/horses?forSale=0&atStud=0&horseId=42'
    );
  });

  it.each([
    ['public', 'Public Stud'],
    ['private', 'Private Stud'],
  ])('shows %s stud terms, and both when he is for sale as well', async (mode, words) => {
    await renderThread({ ...listed, sex: 'Stallion', stud: { mode, fee: 500 } });
    expect(within(card()).getByText('For sale')).toBeInTheDocument();
    expect(within(card()).getByText('12,500 EQ')).toBeInTheDocument();
    expect(within(card()).getByText(words)).toBeInTheDocument();
    expect(within(card()).getByText('500 EQ')).toBeInTheDocument();
    expect(within(card()).getAllByRole('link')).toHaveLength(1);
  });

  it('shows stud terms alone, and leaves out a color the horse does not have', async () => {
    await renderThread({
      ...listed,
      sex: 'Stallion',
      color: null,
      sale: null,
      stud: { mode: 'public', fee: 0 },
    });
    expect(within(card()).getByText('Aegidienberger · 8 yr · Stallion')).toBeInTheDocument();
    expect(within(card()).queryByText('For sale')).toBeNull();
    expect(within(card()).getByText('0 EQ')).toBeInTheDocument();
  });
});

describe('MessageThreadPage: a horse that is no longer offered', () => {
  it.each([
    ['sold', { state: 'sold' }, 'This horse has been sold.'],
    ['retired', { state: 'retired', name: 'Marigold' }, 'Marigold has retired.'],
    [
      'withdrawn',
      { state: 'withdrawn', name: 'Marigold' },
      'Marigold is not for sale or at stud right now.',
    ],
    [
      'without an owner',
      { state: 'withdrawn' },
      'This horse is not for sale or at stud right now.',
    ],
  ])('%s: one plain line, no link and no picture', async (_state, horseCard, words) => {
    await renderThread(horseCard);
    expect(card()).toHaveTextContent(new RegExp(`^${words.replace('.', '\\.')}$`));
    expect(within(card()).queryByRole('link')).toBeNull();
    expect(card().querySelector('img')).toBeNull();
  });

  it('a thread without a horse shows no card', async () => {
    await renderThread(null);
    expect(screen.queryByRole('region', { name: 'The horse in this thread' })).toBeNull();
  });
});
