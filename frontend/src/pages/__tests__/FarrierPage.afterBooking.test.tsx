/**
 * FarrierPage — where the keyboard is after a shoeing, and a shoeing that is never
 * answered (Equoria-7tlt5).
 *
 * A horse that has just been shod greys out and the button is disabled, which takes the
 * keyboard off it: it goes to the horse dropdown. A silent connection ends after
 * `longestWaitMs` with the lost-connection words, never "Shoeing failed" (the horse may be
 * shod), and the server refuses a second charge.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW. jsdom does not
 * take the focus off a disabled button, so the tests say where the focus lands.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { longestWaitMs } from '@/lib/http/answerInTime';
import FarrierPage from '../FarrierPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const SERVICES = `${base}/api/v1/farrier/shoe-types`;
const HORSES = `${base}/api/v1/farrier/horses`;
const SHOE = `${base}/api/v1/farrier/shoe-horse`;

const lostWords = "Can't reach the stable. Check your connection and try again.";

const services = [{ id: 'basic-shoes', name: 'Basic Shoes', cost: 50, actionLabel: 'Shoe Horse' }];
const due = { id: 1, name: 'Starlight', shod: false };
const shod = { ...due, shod: true };

const done = () =>
  HttpResponse.json({
    success: true,
    data: { horse: { id: 1, name: 'Starlight' }, statGained: 'speed' },
  });
const alreadyShod = () =>
  HttpResponse.json({ success: false, message: 'already', data: null }, { status: 409 });
const gone = () =>
  HttpResponse.json({ success: false, message: 'Horse not found', data: null }, { status: 404 });

/** The list the server holds now; a shoeing handler changes it. */
function stub() {
  const held = { horses: [due] as unknown[], reads: 0 };
  server.use(
    http.get(SERVICES, () => HttpResponse.json({ success: true, data: services })),
    http.get(HORSES, () => {
      held.reads += 1;
      return HttpResponse.json({ success: true, data: held.horses });
    })
  );
  return held;
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/farrier']}>
        <FarrierPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return queryClient;
}

const dropdown = () => screen.getByTestId('service-horse-select-basic-shoes');
const button = () => screen.getByTestId('service-confirm-basic-shoes');

async function pressByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByTestId('service-box-basic-shoes');
  await user.selectOptions(dropdown(), '1');
  button().focus();
  await user.keyboard('{Enter}');
}

describe('FarrierPage after a shoeing (Equoria-7tlt5)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the keyboard on the horse dropdown after a success', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        held.horses = [shod];
        return done();
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(screen.getByText('Starlight has been shod and gained +1 Speed.')).toBeInTheDocument();
    expect(dropdown()).toHaveValue('');
  });

  it('puts the keyboard on the horse dropdown after "already shod"', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        held.horses = [shod];
        return alreadyShod();
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Shoeing failed: That horse has already been shod this week.'
    );
  });

  it('puts the keyboard on "Go to Stable" when the only horse is refused and leaves', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        held.horses = [];
        return HttpResponse.json(
          { success: false, code: 'horseRetired', message: 'retired', data: null },
          { status: 409 }
        );
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    const go = await screen.findByRole('button', { name: 'Go to Stable' });
    await waitFor(() => expect(go).toHaveFocus());
  });

  it('says the shoeing was made and goes to "Go to Stable" when the only horse leaves', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        // Her 21st birthday comes between the payment and the list read after it.
        held.horses = [];
        return done();
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    const go = await screen.findByRole('button', { name: 'Go to Stable' });
    await waitFor(() => expect(go).toHaveFocus());
    expect(screen.getByText('Starlight has been shod and gained +1 Speed.')).toBeInTheDocument();
  });

  it('goes to "Go to Stable" and says why when the only horse has been sold', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        // She is sold while the press waits.
        held.horses = [];
        return gone();
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});
    queryClient.setQueryData(['horses', 'probe'], []);

    await pressByKeyboard(userEvent.setup());

    const go = await screen.findByRole('button', { name: 'Go to Stable' });
    await waitFor(() => expect(go).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent("That horse couldn't be found.");
    expect(held.reads).toBe(2);
    for (const key of [['profile'], ['horses', 'probe']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('drops a sold horse and keeps the keyboard when another horse is left', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        // She is sold while the press waits.
        held.horses = [{ ...due, id: 2, name: 'Comet' }];
        return gone();
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});
    queryClient.setQueryData(['horses', 'probe'], []);

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(dropdown()).toHaveValue('');
    expect(button()).toBeDisabled();
    expect(screen.queryByRole('option', { name: /Starlight/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('service-box-basic-shoes')).getByRole('alert')
    ).toHaveTextContent("That horse couldn't be found.");
    expect(held.reads).toBe(2);
    for (const key of [['profile'], ['horses', 'probe']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('takes a 408 for a lost answer: marked out of date, not read while she is here', async () => {
    const held = stub();
    server.use(http.post(SHOE, () => new HttpResponse(null, { status: 408 })));
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    // Told as a lost answer, and not that the shoeing failed.
    expect((await screen.findByRole('alert')).textContent).toBe(lostWords);
    expect(button()).toBeEnabled();
    expect(button()).not.toHaveAttribute('aria-busy');
    for (const key of [['profile'], ['farrier', 'horses']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(held.reads).toBe(1);
  });

  it('does not read while she is here after too many requests (Equoria-ez4t9)', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () =>
        HttpResponse.json({ success: false, message: 'Slow', data: null }, { status: 429 })
      )
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    await screen.findByRole('alert');
    for (const key of [['profile'], ['farrier', 'horses']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(held.reads).toBe(1);
  });

  it('reads the list again and marks the balance after a refusal that is not a 409', async () => {
    const held = stub();
    server.use(
      http.post(SHOE, () => {
        held.horses = [shod];
        return HttpResponse.json(
          { success: false, message: 'Insufficient funds', data: null },
          { status: 400 }
        );
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(held.reads).toBe(2));
    await waitFor(() => expect(dropdown()).toHaveValue(''));
    expect(queryClient.getQueryState(['profile'])?.isInvalidated).toBe(true);
  });

  it('ends a shoeing that is never answered, and a second press is refused, not charged', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const held = stub();
    let sent = 0;
    server.use(
      http.post(SHOE, async () => {
        sent += 1;
        if (sent === 1) {
          // The server shoes the horse; its answer never comes.
          held.horses = [shod];
          await delay('infinite');
        }
        return alreadyShod();
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['horses', 'probe'], []);
    queryClient.setQueryData(['profile'], {});
    await pressByKeyboard(user);
    await waitFor(() => expect(sent).toBe(1));
    expect(button()).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(longestWaitMs));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert').textContent).toBe(lostWords);
    expect(button()).toBeEnabled();
    expect(button()).not.toHaveAttribute('aria-busy');
    expect(button()).not.toHaveAttribute('aria-disabled');
    expect(button()).toHaveFocus();
    // The shoeing may have been made: marked out of date, not read while the player is here.
    for (const key of [['horses', 'probe'], ['profile'], ['farrier', 'horses']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(held.reads).toBe(1);

    await user.keyboard('{Enter}');

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Shoeing failed: That horse has already been shod this week.'
    );
    expect(sent).toBe(2);
  });
});

describe('FarrierPage when the shoeing may have been made (Equoria-prd4q)', () => {
  const refused = (status: number) => () =>
    HttpResponse.json({ success: false, message: 'no', data: null }, { status });

  it.each([
    ['the connection breaks', () => HttpResponse.error()],
    ['a gateway answers 502', () => new HttpResponse(null, { status: 502 })],
    ['a gateway answers 504', () => new HttpResponse(null, { status: 504 })],
  ])('says only that the stable cannot be reached when %s', async (_when, answer) => {
    stub();
    server.use(http.post(SHOE, answer));
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect((await screen.findByRole('alert')).textContent).toBe(lostWords);
  });

  it.each([
    [400, "Shoeing failed: The farrier couldn't shoe that horse. Check your balance."],
    [404, "Shoeing failed: That horse couldn't be found. Reload and try again."],
    [409, 'Shoeing failed: That horse has already been shod this week.'],
    [500, 'Shoeing failed: '],
  ])('still says the shoeing failed on a %i', async (status, words) => {
    stub();
    server.use(http.post(SHOE, refused(status)));
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect((await screen.findByRole('alert')).textContent?.startsWith(words)).toBe(true);
  });

  it('still says it failed when the shoeing was never made: the sign-in was not renewed', async () => {
    stub();
    server.use(
      http.post(SHOE, refused(401)),
      http.post(`${base}/api/v1/auth/refresh-token`, () => HttpResponse.error())
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect((await screen.findByRole('alert')).textContent).toBe(`Shoeing failed: ${lostWords}`);
  });
});
