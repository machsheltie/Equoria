/**
 * Club Parades — two presses that arrive before React redraws open one Parade per club
 * (Equoria-4ixyu.6). Before this, the second request was refused as a taken name while the
 * first had opened the Parade and paid its prize from the club's EQ. The guard is released
 * when the request settles, and a form closed and opened again still shows it opening.
 *
 * Real My Club tab, hooks and apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { holdFirstPost, pressAtOnce, settle } from '@/test/heldPost';
import { MockAuthProvider } from '@/test/utils';
import { useMyClubs } from '@/hooks/api/useClubs';
import { ClubParadeForm } from '../ClubParadeForm';
import ClubsPage from '../../ClubsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const createUrl = `${base}/api/v1/shows/club`;
const nameTaken = 'A show with that name already exists. Choose another name.';

const membership = (id: number, name: string) => ({
  id,
  role: 'president' as const,
  joinedAt: '2026-01-15T00:00:00Z',
  club: {
    id,
    name,
    type: 'discipline' as const,
    category: 'Dressage',
    description: 'For lovers of dressage.',
    memberCount: 12,
    createdAt: '2026-01-01T00:00:00Z',
    leader: { id: 'user-9', username: 'clublead' },
  },
});
const memberships = [membership(10, 'Dressage Enthusiasts'), membership(11, 'Night Riders')];

const openNow = (_: string, node: Element | null) =>
  node?.tagName === 'P' && node.textContent === 'Spring Pageant is open.';

const opened = () =>
  HttpResponse.json({ success: true, data: { show: { id: 7 } } }, { status: 201 });
const refused = () =>
  HttpResponse.json(
    { success: false, code: 'showNameTaken', message: 'RAW-SERVER-TEXT' },
    { status: 409 }
  );

function hold(first: () => Response, later: () => Response) {
  const held = holdFirstPost(createUrl, first, later);
  server.use(
    http.get(`${base}/api/v1/clubs/mine`, () => HttpResponse.json({ memberships })),
    held.handler
  );
  return held;
}

/** With `gcTime` 0 the client forgets what nobody watches at once, not after five minutes. */
const newClient = (gcTime?: number) =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime } },
  });

const around = (qc: QueryClient, child: React.ReactNode) => (
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <MockAuthProvider>{child}</MockAuthProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

async function openTab(qc: QueryClient) {
  const view = render(around(qc, <ClubsPage />));
  await act(async () => {
    fireEvent.click(screen.getByTestId('tab-my-club'));
  });
  await screen.findByTestId('club-parade-toggle-10');
  return view;
}

const toggle = (clubId: number) =>
  act(async () => {
    fireEvent.click(screen.getByTestId(`club-parade-toggle-${clubId}`));
  });

function fillForm(name = 'Spring Pageant') {
  fireEvent.change(screen.getByTestId('club-parade-name'), { target: { value: name } });
  fireEvent.change(screen.getByTestId('club-parade-discipline'), {
    target: { value: 'Dressage' },
  });
}

const submit = () => screen.getByTestId('club-parade-submit');
const idle = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));
const formGone = () =>
  waitFor(() => expect(screen.queryByTestId('club-parade-name')).not.toBeInTheDocument());

/** Opens club 10's form, presses Open once and waits for the request to be held. */
async function sendHeld(qc: QueryClient, posts: () => number) {
  const view = await openTab(qc);
  await toggle(10);
  fillForm();
  await pressAtOnce(submit());
  await waitFor(() => expect(posts()).toBe(1));
  return view;
}

describe('a club opens one Parade at a time (Equoria-4ixyu.6)', () => {
  it('two presses in one tick send one request, and the form closes', async () => {
    const { posts, answer } = hold(opened, refused);
    const qc = newClient();
    await openTab(qc);
    await toggle(10);
    fillForm();

    await pressAtOnce(submit(), 2);
    await settle();
    answer();
    await idle(qc);

    expect.soft(posts()).toBe(1);
    expect.soft(screen.queryByText(nameTaken)).not.toBeInTheDocument();
    await formGone();
  });

  it.each([
    ['success', opened],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another can be sent after %s', async (ending, first) => {
    const { posts, answer } = hold(first, opened);
    const qc = newClient();
    await sendHeld(qc, posts);
    answer();
    await idle(qc);
    if (ending === 'success') {
      await formGone();
      await toggle(10);
      fillForm('Autumn Pageant');
    }
    await waitFor(() => expect(submit()).toBeEnabled());

    await pressAtOnce(submit());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a form cancelled and opened again shows it opening; another club still sends', async () => {
    const { posts, bodies, answer } = hold(refused, opened);
    const qc = newClient();
    await sendHeld(qc, posts);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });

    await toggle(10);
    fillForm();
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveTextContent('Opening…');
    await pressAtOnce(submit());
    await settle();
    expect(posts()).toBe(1);

    await toggle(11);
    fillForm('Moonlit Pageant');
    expect(submit()).toBeEnabled();
    await pressAtOnce(submit());
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ clubId: 11 });

    await toggle(10);
    fillForm();
    expect(submit()).toBeDisabled();
    answer();
    await idle(qc);
    await waitFor(() => expect(submit()).toBeEnabled());
    await pressAtOnce(submit());
    await waitFor(() => expect(posts()).toBe(3));
  });

  it.each([
    ['while the reopened form waits', false],
    ['while no form is open', true],
  ])('a Parade paid for %s is named, and only another is offered', async (_when, closed) => {
    const { posts, bodies, answer } = hold(opened, opened);
    const qc = newClient(0);
    await sendHeld(qc, posts);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    if (!closed) {
      await toggle(10);
      fillForm();
    }
    answer();
    await idle(qc);

    // The other club's form knows nothing of it.
    if (closed) {
      await toggle(11);
      fillForm();
      expect(submit()).toBeEnabled();
      expect(screen.queryByText(openNow)).not.toBeInTheDocument();
      await toggle(10);
      fillForm();
    }
    expect(await screen.findByText(openNow)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    await pressAtOnce(submit());
    await settle();
    expect(posts()).toBe(1);

    fillForm('Autumn Pageant');
    expect(submit()).toBeEnabled();
    await pressAtOnce(submit());
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ clubId: 10, name: 'Autumn Pageant' });
    await formGone();

    // Both have been seen: the next form starts afresh.
    await toggle(10);
    expect(screen.queryByText(/is open\.$/)).not.toBeInTheDocument();
  });

  it.each([
    ['refused', refused],
    ['lost', () => HttpResponse.error()],
  ])('a Parade %s while no form was open is offered again as unpaid', async (_how, first) => {
    const { posts, answer } = hold(first, opened);
    const qc = newClient();
    await sendHeld(qc, posts);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    answer();
    await idle(qc);

    await toggle(10);
    fillForm();
    expect(screen.queryByText(openNow)).not.toBeInTheDocument();
    await pressAtOnce(submit());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('an answer before the returned form listens leaves nothing opening', async () => {
    const { posts, answer } = hold(refused, opened);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    function Returned() {
      // The tab reads the memberships from the cache the first page left.
      const mine = useMyClubs();
      const first = mine.data?.memberships[0];
      return first ? <ClubParadeForm membership={first} onClose={() => {}} /> : null;
    }
    await openBeforeListening(around(qc, <Returned />), async () => {
      expect(submit()).toHaveTextContent('Opening…');
      answer();
      await idle(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(submit()).not.toHaveTextContent('Opening…');
  });
});
