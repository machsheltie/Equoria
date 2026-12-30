/**
 * The horse page of a horse sold elsewhere while it was open (Equoria-aqxv4.6): the owner's
 * controls never come back without a good read, the end of the session is not hidden, and a
 * horse bought back opens again.
 *
 * The real pages, hooks and app query client. MSW at the HTTP boundary only.
 */
import type { ReactNode } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { subscribeSessionEnd } from '@/lib/sessionEnd';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '../../HorseDetailPage';
import { useHorsePage } from '../useHorsePage';

const stallion = {
  id: 5,
  name: 'Thunder Orchard',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  dateOfBirth: '2020-03-15',
  healthStatus: 'Excellent',
  disciplineScores: {},
  studStatus: 'At Private Stud',
  studFee: 500,
};

type Answer = () => Response | Promise<Response>;
const good: Answer = () => HttpResponse.json({ success: true, data: stallion });
const gone: Answer = () =>
  HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
const fails: Answer = () => HttpResponse.json({ success: false }, { status: 500 });
const ownVisit: Answer = () =>
  HttpResponse.json({ success: true, data: { ...stallion, isOwn: true } });

/** The server for horse 5: what it says now, and how often the player's own read was asked. */
function horseServer() {
  const says = { own: good, visit: gone, ownReads: 0 };
  server.use(
    http.get('*/api/v1/horses/5', () => {
      says.ownReads += 1;
      return says.own();
    }),
    http.get('*/api/v1/horses/5/visit', () => says.visit())
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const readAgain = () =>
    act(() => client.refetchQueries({ queryKey: ['horses', 5], exact: true }));
  const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
  return { client, says, readAgain, settled };
}

async function openPage() {
  const horse = horseServer();
  const page = (
    <QueryClientProvider client={horse.client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/horses/5']}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const { unmount } = render(page);
  await screen.findByRole('tab', { name: 'Stud / Sale' });
  const reopen = () => {
    unmount();
    render(page);
  };
  return { ...horse, reopen };
}

const noControls = () => {
  expect(screen.queryByRole('tab', { name: 'Training' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Stud fee (EQ)')).not.toBeInTheDocument();
};

afterEach(() => {
  focusManager.setFocused(undefined);
  authSessionState.clear();
});

describe('the page of a horse sold elsewhere', () => {
  it('stays without controls when a stud save answers late and the next read fails', async () => {
    let answerSave: (_answer: Response) => void = () => {};
    const saved = new Promise<Response>((done) => (answerSave = done));
    server.use(http.post('*/api/v1/horses/5/stud-listing', () => saved));
    const { says, readAgain, settled } = await openPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Stud / Sale' }));
    await user.click(await screen.findByRole('radio', { name: 'Public Stud' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeInTheDocument();
    says.own = gone;
    await readAgain();
    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();

    says.own = fails;
    const before = says.ownReads;
    const data = { studStatus: 'At Public Stud', studFee: 500 };
    await act(async () => answerSave(HttpResponse.json({ success: true, data })));
    await waitFor(() => expect(says.ownReads).toBeGreaterThan(before));
    await settled();
    expect(await screen.findByText('Error Loading Horse')).toBeInTheDocument();
    noControls();
  });

  it.each([
    ['the sign-in has expired', { success: false, message: 'Token expired' }, 401],
    ['staff froze the account', { success: false, message: 'Frozen', code: 'accountFrozen' }, 403],
  ])('ends the session when %s', async (_why, body, status) => {
    server.use(
      http.post('*/api/v1/auth/refresh-token', () =>
        HttpResponse.json({ success: false }, { status: 401 })
      )
    );
    const ends: string[] = [];
    const stop = subscribeSessionEnd((reason) => ends.push(reason));
    try {
      const { client, says, readAgain } = await openPage();
      client.setQueryData(['profile'], { user: { id: 'user-1' } });
      says.own = gone;
      await readAgain();
      expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
      expect(ends).toEqual([]);
      says.own = () => HttpResponse.json(body, { status });
      await readAgain();
      await waitFor(() => expect(ends).toEqual(['expired']));
      expect(client.getQueryData(['profile'])).toBeUndefined();
    } finally {
      stop();
    }
  });

  it('bought back: after a read that failed, Retry reads him as her own', async () => {
    const { says, readAgain } = await openPage();
    says.own = gone;
    await readAgain();
    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
    says.visit = ownVisit;
    says.own = fails;
    await readAgain();
    expect(await screen.findByText('Error Loading Horse')).toBeInTheDocument();
    noControls();
    says.own = good;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('tab', { name: 'Training' })).toBeInTheDocument();
  });

  it('bought back between the two reads: Retry reads him as her own', async () => {
    const { says, readAgain } = await openPage();
    says.own = gone;
    says.visit = ownVisit;
    await readAgain();
    expect(await screen.findByText('Error Loading Horse')).toBeInTheDocument();
    says.own = good;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('tab', { name: 'Training' })).toBeInTheDocument();
  });

  it('is asked once each time she comes back to it, and not in a loop', async () => {
    const { says, readAgain, reopen, settled } = await openPage();
    says.own = gone;
    await readAgain();
    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
    const quiet = async () => {
      await act(() => new Promise((done) => setTimeout(done, 100)));
      await settled();
    };
    await quiet();
    const before = says.ownReads;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await quiet();
    expect(says.ownReads).toBe(before + 1);
    reopen();
    await quiet();
    expect(says.ownReads).toBe(before + 2);
    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
  });
});

describe('useHorsePage, of a horse sold elsewhere', () => {
  it('has no horse after a failed read, and its Retry reads him as her own', async () => {
    const { client, says, readAgain } = horseServer();
    const { result } = renderHook(() => useHorsePage(5), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.state).toBe('open'));
    says.own = gone;
    await readAgain();
    await waitFor(() => expect(result.current.state).toBe('notFound'));
    says.own = fails;
    await readAgain();
    await waitFor(() => expect(result.current.state).toBe('failed'));
    says.own = good;
    act(() => {
      if (result.current.state === 'failed') result.current.retry();
    });
    await waitFor(() => expect(result.current).toMatchObject({ state: 'open', visit: null }));
  });
});
