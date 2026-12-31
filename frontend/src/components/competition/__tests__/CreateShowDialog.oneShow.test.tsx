/**
 * CreateShowDialog — two presses that arrive before React redraws host one show
 * (Equoria-4ixyu.6). Before this, the second request was refused as a taken name while the
 * first had made the show and taken the prize, so a player who renamed it paid again. The
 * guard is released when the request settles, however it ends, and a window opened again
 * still shows it running.
 *
 * Real component, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { holdFirstPost, pressAtOnce, settle } from '@/test/heldPost';
import { MockAuthProvider } from '@/test/utils';
import CreateShowDialog from '../CreateShowDialog';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const createUrl = `${base}/api/v1/shows/create`;
const nameTaken = 'Another show already has that name. Give yours a different one.';

const hosted = () =>
  HttpResponse.json({ success: true, data: { show: { id: 7 } } }, { status: 201 });
const refused = () =>
  HttpResponse.json(
    { success: false, code: 'showNameTaken', message: 'RAW-SERVER-TEXT' },
    { status: 409 }
  );

function hold(first: () => Response, later: () => Response) {
  const held = holdFirstPost(createUrl, first, later);
  server.use(
    http.get(`${base}/api/v1/competition/disciplines`, () =>
      HttpResponse.json({
        success: true,
        data: { disciplines: ['Dressage'], disciplineDetails: [] },
      })
    ),
    http.get(`${base}/api/v1/shows/hosting`, () =>
      HttpResponse.json({ success: true, data: { hostedThisWeek: 0, weeklyLimit: 10 } })
    ),
    held.handler
  );
  return held;
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const tree = (qc: QueryClient, onOpenChange: (open: boolean) => void) => (
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <CreateShowDialog open onOpenChange={onOpenChange} />
      </MockAuthProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

function open(qc: QueryClient) {
  const onOpenChange = vi.fn();
  return { onOpenChange, ...render(tree(qc, onOpenChange)) };
}

async function fillForm() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/show name/i), 'Starlit Dressage Cup');
  const discipline = await screen.findByLabelText(/discipline/i);
  await waitFor(() => expect(within(discipline).getByText('Dressage')).toBeInTheDocument());
  await user.selectOptions(discipline, 'Dressage');
  const fee = screen.getByLabelText(/entry fee/i);
  await user.clear(fee);
  await user.type(fee, '50');
}

const hostButton = () => screen.getByRole('button', { name: /^Host Show/ });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });
const idle = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));

describe('CreateShowDialog hosts one show at a time (Equoria-4ixyu.6)', () => {
  it('two presses in one tick send one request, and the window closes', async () => {
    const { posts, answer } = hold(hosted, refused);
    const qc = newClient();
    const { onOpenChange } = open(qc);
    await fillForm();

    await pressAtOnce(hostButton(), 2);
    await settle();
    answer();
    await idle(qc);

    expect.soft(posts()).toBe(1);
    expect.soft(screen.queryByText(nameTaken)).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it.each([
    ['success', hosted],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another can be sent after %s', async (_ending, first) => {
    const { posts, answer } = hold(first, hosted);
    const qc = newClient();
    open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    answer();
    await idle(qc);
    await waitFor(() => expect(hostButton()).toBeEnabled());

    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a window opened again shows it running and cannot send another', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    const { onOpenChange } = open(qc);
    await fillForm();
    expect(hostButton()).toBeDisabled();
    expect(hostButton()).toHaveAttribute('aria-busy', 'true');
    expect(cancelButton()).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    await pressAtOnce(hostButton());
    await settle();
    expect(posts()).toBe(1);

    answer();
    await idle(qc);
    await waitFor(() => expect(hostButton()).toBeEnabled());
    expect(cancelButton()).toBeEnabled();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('an answer before the returned window listens leaves no button waiting', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    await openBeforeListening(tree(qc, vi.fn()), async () => {
      answer();
      await idle(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(hostButton()).toBeEnabled();
    expect(cancelButton()).toBeEnabled();
  });
});
