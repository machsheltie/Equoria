/**
 * VeterinarianPage — where the keyboard is after a booking, and a booking that is never
 * answered (Equoria-7tlt5).
 *
 * A horse that has just taken the service greys out and the button is disabled, which takes
 * the keyboard off it: it goes to the horse dropdown. A silent connection ends after
 * `longestWaitMs` with the lost-connection words, and the server refuses a second charge.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW. jsdom does not
 * take the focus off a disabled button, so the tests say where the focus lands.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { longestWaitMs } from '@/lib/http/answerInTime';
import VeterinarianPage from '../VeterinarianPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const SERVICES = `${base}/api/v1/vet/services`;
const HORSES = `${base}/api/v1/vet/horses`;
const BOOK = `${base}/api/v1/vet/book-appointment`;

const lostWords = "Can't reach the stable. Check your connection and try again.";

const serverFaultWords = 'Something went wrong on our end. Try again in a moment.';

const services = [
  { id: 'health-check', name: 'General Health Check', cost: 100, actionLabel: 'Vet Horse' },
  { id: 'genetic-testing', name: 'Genetic Testing', cost: 500, actionLabel: 'Run Panel' },
];
const due = {
  id: 1,
  name: 'Due Mare',
  vetted: false,
  geneticsTested: false,
  vetHealth: 'Good',
  healthCheckFee: 200,
};
const seen = { ...due, vetted: true, vetHealth: 'Excellent', healthCheckFee: null };

const booked = () =>
  HttpResponse.json({
    success: true,
    data: { horse: { id: 1, name: 'Due Mare', feedHealth: 'Excellent' } },
  });
const alreadyVetted = () =>
  HttpResponse.json({ success: false, message: 'already', data: null }, { status: 409 });
const gone = () =>
  HttpResponse.json({ success: false, message: 'Horse not found', data: null }, { status: 404 });

/** The list the server holds now; a booking handler changes it. */
function stub(listed: unknown[] = [due]) {
  const held = { horses: listed, reads: 0 };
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
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/vet']}>
          <VeterinarianPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return queryClient;
}

const dropdown = () => screen.getByTestId('service-horse-select-health-check');
const button = () => screen.getByTestId('service-confirm-health-check');

/** Chooses the horse and presses the health check's button by keyboard. */
async function pressByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByTestId('service-box-health-check');
  await user.selectOptions(dropdown(), '1');
  button().focus();
  await user.keyboard('{Enter}');
}

describe('VeterinarianPage after a booking (Equoria-7tlt5)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the keyboard on the horse dropdown after a success', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () => {
        held.horses = [seen];
        return booked();
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(screen.getByText('Due Mare is in Excellent health.')).toBeInTheDocument();
    expect(dropdown()).toHaveValue('');
  });

  it('puts the keyboard on the horse dropdown after "already vetted"', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () => {
        held.horses = [seen];
        return alreadyVetted();
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent('That horse has already been vetted.');
    // It may have been paid for in another window.
    expect(queryClient.getQueryState(['profile'])?.isInvalidated).toBe(true);
  });

  it('moves the keyboard only once the booking has settled', async () => {
    const held = stub();
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(BOOK, async () => {
        await answered;
        return booked();
      })
    );
    const queryClient = renderPage();
    await pressByKeyboard(userEvent.setup());
    // A browser drops the focus to the body when its button is disabled.
    act(() => button().blur());

    // The list is read again before the answer comes.
    held.horses = [seen];
    await act(() => queryClient.invalidateQueries({ queryKey: ['vet', 'horses'] }));
    await waitFor(() => expect(dropdown()).toHaveValue(''));
    expect(dropdown()).toBeDisabled();

    answer();
    await waitFor(() => expect(dropdown()).toHaveFocus());
  });

  it('leaves the keyboard where the player has since put it', async () => {
    const held = stub();
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(BOOK, async () => {
        await answered;
        held.horses = [seen];
        return booked();
      })
    );
    renderPage();
    await pressByKeyboard(userEvent.setup());
    const elsewhere = screen.getByTestId('service-horse-select-genetic-testing');
    act(() => elsewhere.focus());

    answer();

    await waitFor(() => expect(dropdown()).toHaveValue(''));
    expect(elsewhere).toHaveFocus();
  });

  it('takes no keyboard when a re-read greys out a horse nobody pressed for', async () => {
    const held = stub();
    const queryClient = renderPage();
    const user = userEvent.setup();
    await screen.findByTestId('service-box-health-check');
    await user.selectOptions(dropdown(), '1');
    act(() => dropdown().blur());

    held.horses = [seen];
    await act(() => queryClient.invalidateQueries({ queryKey: ['vet', 'horses'] }));

    await waitFor(() => expect(dropdown()).toHaveValue(''));
    expect(document.body).toHaveFocus();
  });

  it('puts the keyboard on "Go to Stable" when the only horse is refused and leaves', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () => {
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
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vet sees horses under 21, and mares in foal.'
    );
  });

  it('says the visit was made and goes to "Go to Stable" when the only horse leaves', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () => {
        // Her 21st birthday comes between the payment and the list read after it.
        held.horses = [];
        return booked();
      })
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    const go = await screen.findByRole('button', { name: 'Go to Stable' });
    await waitFor(() => expect(go).toHaveFocus());
    expect(screen.getByText('Due Mare is in Excellent health.')).toBeInTheDocument();
  });

  it('goes to "Go to Stable" and says why when the only horse has been sold', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () => {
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
      http.post(BOOK, () => {
        // She is sold while the press waits.
        held.horses = [{ ...due, id: 2, name: 'Other Mare' }];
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
    expect(screen.queryByRole('option', { name: /Due Mare/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('service-box-health-check')).getByRole('alert')
    ).toHaveTextContent("That horse couldn't be found.");
    expect(held.reads).toBe(2);
    for (const key of [['profile'], ['horses', 'probe']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('marks the coins out of date after a short purse, and keeps the horse chosen', async () => {
    const held = stub();
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json(
          { success: false, message: 'Insufficient funds', data: null },
          { status: 400 }
        )
      )
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    expect(await screen.findByRole('alert')).toHaveTextContent('Check your balance.');
    expect(queryClient.getQueryState(['profile'])?.isInvalidated).toBe(true);
    expect(dropdown()).toHaveValue('1');
    expect(button()).toHaveFocus();
    expect(held.reads).toBe(1);
  });

  it('takes a 408 for a lost answer: the coins and the list are out of date', async () => {
    const held = stub();
    server.use(http.post(BOOK, () => new HttpResponse(null, { status: 408 })));
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});

    await pressByKeyboard(userEvent.setup());

    // Told as a lost answer: nothing here asks for a second charge.
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(lostWords);
    expect(button()).toBeEnabled();
    expect(button()).not.toHaveAttribute('aria-busy');
    for (const key of [['profile'], ['vet', 'horses']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(held.reads).toBe(1);
  });

  it('ends a booking that is never answered, and a second press is refused, not charged', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const held = stub();
    let sent = 0;
    server.use(
      http.post(BOOK, async () => {
        sent += 1;
        if (sent === 1) {
          // The server does the visit; its answer never comes.
          held.horses = [seen];
          await delay('infinite');
        }
        return alreadyVetted();
      })
    );
    const queryClient = renderPage();
    queryClient.setQueryData(['profile'], {});
    await pressByKeyboard(user);
    await waitFor(() => expect(sent).toBe(1));
    expect(button()).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(longestWaitMs));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(lostWords));
    expect(button()).toBeEnabled();
    expect(button()).not.toHaveAttribute('aria-busy');
    expect(button()).not.toHaveAttribute('aria-disabled');
    expect(button()).toHaveFocus();
    // The coins may be spent and the mare treated: marked out of date, not read while the
    // player is here.
    for (const key of [['profile'], ['vet', 'horses']]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(held.reads).toBe(1);

    await user.keyboard('{Enter}');

    await waitFor(() => expect(dropdown()).toHaveFocus());
    expect(
      within(screen.getByTestId('service-box-health-check')).getByRole('alert')
    ).toHaveTextContent('That horse has already been vetted.');
    expect(sent).toBe(2);
  });

  it.each([
    ['502', () => new HttpResponse(null, { status: 502 })],
    ['504', () => new HttpResponse(null, { status: 504 })],
    ['a broken connection', () => HttpResponse.error()],
  ])('tells %s as a lost answer, not as a failure (Equoria-6zocp)', async (_name, lost) => {
    stub();
    server.use(http.post(BOOK, lost));
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect(await screen.findByRole('alert')).toHaveTextContent(lostWords);
    expect(screen.getByRole('alert')).not.toHaveTextContent('Something went wrong');
  });

  it('keeps the server-fault words for a 500 (Equoria-6zocp)', async () => {
    stub();
    server.use(http.post(BOOK, () => new HttpResponse(null, { status: 500 })));
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect(await screen.findByRole('alert')).toHaveTextContent(serverFaultWords);
  });

  it('keeps the server-fault words for a 502 that stopped the booking before it was made (Equoria-6zocp)', async () => {
    stub();
    // Refused for an old sign-in, and the renewal meets a 502: nothing was booked (`notDone`).
    server.use(
      http.post(BOOK, () => new HttpResponse(null, { status: 401 })),
      http.post(`${base}/api/v1/auth/refresh-token`, () => new HttpResponse(null, { status: 502 }))
    );
    renderPage();

    await pressByKeyboard(userEvent.setup());

    expect(await screen.findByRole('alert')).toHaveTextContent(serverFaultWords);
  });
});
