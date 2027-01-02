/**
 * A Block made while an Unmute still waits for the list must go on showing when
 * neither read is answered (Equoria-r4j5y, slice 3 review 3 m1).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { PlayerSafetyControls } from '@/components/community/PlayerSafetyControls';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const url = `${base}/api/v1/player-blocks`;
const muted = { userId: 'p-1', username: 'Rider', kind: 'mute', since: '2026-12-01T00:00:00Z' };

/** The list is read once; every later read hangs. */
function stub() {
  let changed = false;
  server.use(
    http.get(url, async () => {
      if (changed) await delay('infinite');
      return HttpResponse.json({ players: [muted] });
    }),
    http.delete(`${url}/p-1`, () => {
      changed = true;
      return HttpResponse.json({ userId: 'p-1', kind: null });
    }),
    http.put(`${url}/p-1`, () => HttpResponse.json({ userId: 'p-1', kind: 'block' }))
  );
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function unmute() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const controls = (key: string) => (
    <QueryClientProvider client={client}>
      <PlayerSafetyControls key={key} userId="p-1" username="Rider" />
    </QueryClientProvider>
  );
  const view = render(controls('first'));
  await user.click(await screen.findByRole('button', { name: 'Unmute Rider' }));
  // The message is opened again: new controls, whose buttons are not busy.
  view.rerender(controls('second'));
  return user;
}

describe('a Block made around an unanswered read of the list', () => {
  afterEach(() => void vi.useRealTimers());

  it('is still shown when the earlier wait gives up', async () => {
    stub();
    const user = await unmute();
    await user.click(await screen.findByRole('button', { name: 'Block Rider' }));

    await wait(25_000);

    expect(screen.getByText(/You blocked Rider\./)).toBeInTheDocument();
  });

  it('is shown when it is made after the wait gave up', async () => {
    stub();
    const user = await unmute();
    await wait(25_000);

    await user.click(screen.getByRole('button', { name: 'Block Rider' }));

    expect(await screen.findByText(/You blocked Rider\./)).toBeInTheDocument();
  });
});
