/**
 * Showing one of your horses in a new Horse Sales post (Equoria-m2jpv.2, owner ruling
 * Q-DESK-910 A).
 *
 * The REAL page, hooks and api-client; only the network is stubbed (MSW), with the stable
 * list's own row shape and the server's three refusals. The stable is read only while the
 * dialog is open in Horse Sales; a refusal keeps what was typed.
 */

import React from 'react';
import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import MessageBoardPage from '../MessageBoardPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const threadsUrl = `${base}/api/v1/forum/threads`;
const horsesUrl = `${base}/api/v1/horses`;
const pickerName = 'Show one of your horses (optional)';

const horse = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  age: 5,
  ageYears: 5,
  dateOfBirth: '2026-11-20T00:00:00Z',
  sex: 'Stallion',
  breedId: 1,
  breed: { id: 1, name: 'Morgan' },
  phenotype: { colorName: 'Blood Bay' },
  imageUrl: null,
  forSale: false,
  salePrice: 0,
  studStatus: 'Not at Stud',
  studFee: 0,
  ...over,
});
const forSale = { forSale: true, salePrice: 4000 };
const publicStud = { studStatus: 'At Public Stud', studFee: 300 };

const stable = [
  horse(1, 'Willow', { ...forSale, sex: 'Mare' }),
  horse(2, 'Falcon', publicStud),
  horse(3, 'Copper', { studStatus: 'At Private Stud', studFee: 250 }),
  horse(4, 'Rowan', { ...forSale, ...publicStud }),
  horse(5, 'Not listed'),
  horse(6, 'Too young', { ...publicStud, sex: 'Colt', age: 2, ageYears: 2 }),
  horse(7, 'Too old', { ...publicStud, age: 21, ageYears: 21 }),
  horse(8, 'Old but for sale', { ...forSale, ...publicStud, age: 21, ageYears: 21 }),
  horse(9, 'Mare with old terms', { ...publicStud, sex: 'Mare' }),
];

let stableReads = 0;
let sent: Record<string, unknown>[] = [];

const stableAnswer = (rows: unknown[]) =>
  http.get(horsesUrl, () => {
    stableReads += 1;
    return HttpResponse.json({
      success: true,
      message: `Found ${rows.length} horses`,
      pageInfo: { hasMore: false, nextCursor: null },
      data: rows,
    });
  });

const refusal = (status: number, code: string) =>
  http.post(threadsUrl, async ({ request }) => {
    sent.push((await request.json()) as Record<string, unknown>);
    return HttpResponse.json({ success: false, code, message: 'server words' }, { status });
  });

beforeEach(() => {
  stableReads = 0;
  sent = [];
  server.use(
    stableAnswer(stable),
    http.post(threadsUrl, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push(body);
      const now = '2026-12-26T10:00:00Z';
      const author = { id: '1', username: 'TestUser' };
      return HttpResponse.json(
        {
          success: true,
          data: {
            thread: { id: 100, ...body, author, tags: [], createdAt: now, lastActivityAt: now },
            firstPost: { id: 200, threadId: 100, author, content: body.content, createdAt: now },
          },
        },
        { status: 201 }
      );
    })
  );
});

async function openComposer(section = 'sales') {
  const user = userEvent.setup();
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MessageBoardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await user.click(screen.getByTestId(`section-tab-${section}`));
  await user.click(screen.getByTestId('new-post-button'));
  return user;
}

const picker = () => screen.findByRole('combobox', { name: pickerName });
const readyPicker = async () => {
  await screen.findByRole('option', { name: 'Willow: for sale' });
  return picker();
};
async function writePost(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByTestId('new-thread-title'), 'For a good home');
  await user.type(screen.getByTestId('new-thread-content'), 'Come and look');
}

describe('MessageBoardPage: choosing a horse to show', () => {
  it('offers only the horses that are for sale or at stud, in name order', async () => {
    await openComposer();
    const options = within(await readyPicker()).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'No horse',
      'Copper: at stud',
      'Falcon: at stud',
      'Old but for sale: for sale',
      'Rowan: for sale and at stud',
      'Willow: for sale',
    ]);
  });

  it('tells two horses of the same name apart by their numbers', async () => {
    server.use(stableAnswer([horse(11, 'Star', forSale), horse(12, 'Star', forSale)]));
    await openComposer();
    expect(await screen.findByRole('option', { name: 'Star #11: for sale' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Star #12: for sale' })).toBeInTheDocument();
  });

  it('is chosen by keyboard, shows the horse and her terms, and is sent with the post', async () => {
    const user = await openComposer();
    const select = await readyPicker();
    await writePost(user);
    await user.tab();
    expect(select).toHaveFocus();
    await user.selectOptions(select, 'Willow: for sale');
    const chosen = screen.getByTestId('chosen-sales-horse');
    expect(within(chosen).getByText('Morgan · 5 yr · Mare · Blood Bay')).toBeInTheDocument();
    expect(within(chosen).getByText('4,000 EQ')).toBeInTheDocument();

    await user.click(screen.getByTestId('submit-new-thread'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      { section: 'sales', title: 'For a good home', content: 'Come and look', horseId: 1 },
    ]);
  });

  it('is optional: a post without a horse sends no horse', async () => {
    const user = await openComposer();
    await readyPicker();
    await writePost(user);
    await user.click(screen.getByTestId('submit-new-thread'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      { section: 'sales', title: 'For a good home', content: 'Come and look' },
    ]);
  });

  it('forgets the choice when the dialog is closed', async () => {
    const user = await openComposer();
    await user.selectOptions(await readyPicker(), 'Falcon: at stud');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByTestId('new-post-button'));
    expect(await readyPicker()).toHaveDisplayValue('No horse');
    expect(screen.queryByTestId('chosen-sales-horse')).toBeNull();
  });

  it('is only in Horse Sales, and the stable is not read anywhere else', async () => {
    await openComposer('general');
    expect(await screen.findByText('New Thread in General Chat')).toBeInTheDocument();
    expect(screen.queryByText(pickerName)).toBeNull();
    expect(stableReads).toBe(0);
  });

  it('does not read the stable for a visit to Horse Sales that opens no dialog', async () => {
    const user = await openComposer();
    await readyPicker();
    expect(stableReads).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByTestId('section-tab-general'));
    await user.click(screen.getByTestId('section-tab-sales'));
    expect(stableReads).toBe(1);
  });
});

describe('MessageBoardPage: when there is no list to choose from', () => {
  it('says so while the stable is being read', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get(horsesUrl, async () => {
        await held;
        return HttpResponse.json({
          success: true,
          pageInfo: { hasMore: false, nextCursor: null },
          data: stable,
        });
      })
    );
    await openComposer();
    const select = await picker();
    expect(select).toBeDisabled();
    expect(select).toHaveDisplayValue('Looking in your stable…');
    release();
    await screen.findByRole('option', { name: 'Willow: for sale' });
    expect(await picker()).toBeEnabled();
  });

  it('says how to list one when no horse is offered, with a way to the stable', async () => {
    server.use(stableAnswer([horse(5, 'Not listed')]));
    await openComposer();
    expect(
      await screen.findByText(/None of your horses is for sale or at stud\./)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to your stable' })).toHaveAttribute(
      'href',
      '/stable'
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('offers another try when the stable cannot be read, and posting still works', async () => {
    server.use(http.get(horsesUrl, () => HttpResponse.json({ success: false }, { status: 500 })));
    const user = await openComposer();
    expect(await screen.findByText('Your horses could not be loaded.')).toBeInTheDocument();
    await writePost(user);
    expect(screen.getByTestId('submit-new-thread')).toBeEnabled();

    server.use(stableAnswer(stable));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await readyPicker()).toBeEnabled();
    expect(screen.queryByText('Your horses could not be loaded.')).toBeNull();
    expect(screen.getByTestId('new-thread-title')).toHaveValue('For a good home');
  });
});

describe('MessageBoardPage: when the server refuses the horse', () => {
  it.each([
    [400, 'forumHorseSection', 'A horse can only be shown on a thread in Horse Sales.'],
    [404, 'forumHorseNotFound', 'That horse could not be found in your stable.'],
    [
      409,
      'forumHorseNotListed',
      'That horse is not for sale or at stud any more. Choose another horse, or post without one.',
    ],
  ])('%i %s: says why, keeps the text, reads the stable again', async (status, code, words) => {
    server.use(refusal(status, code));
    const user = await openComposer();
    await user.selectOptions(await readyPicker(), 'Willow: for sale');
    await writePost(user);
    server.use(stableAnswer(stable.filter((h) => h.id !== 1)));
    await user.click(screen.getByTestId('submit-new-thread'));

    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText('server words')).toBeNull();
    expect(sent[0].horseId).toBe(1);
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: 'Willow: for sale' })).toBeNull()
    );
    expect(await picker()).toHaveDisplayValue('No horse');
    expect(screen.getByTestId('new-thread-title')).toHaveValue('For a good home');
    expect(screen.getByTestId('new-thread-content')).toHaveValue('Come and look');
  });

  it('keeps the chosen horse when only the words were refused', async () => {
    server.use(refusal(400, 'forumBlockedWord'));
    const user = await openComposer();
    await user.selectOptions(await readyPicker(), 'Willow: for sale');
    await writePost(user);
    await user.click(screen.getByTestId('submit-new-thread'));
    expect(
      await screen.findByText(
        'This cannot be posted as written. Please change the wording and try again.'
      )
    ).toBeInTheDocument();
    expect(await picker()).toHaveDisplayValue('Willow: for sale');
    expect(stableReads).toBe(1);
  });
});
