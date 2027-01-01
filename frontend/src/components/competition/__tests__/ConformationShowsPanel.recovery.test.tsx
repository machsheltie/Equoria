/**
 * The Conformation tab recovers from a failed horse load, announces why Enter
 * Show is off, and never calls a list empty before it has arrived
 * (Equoria-bdeg3).
 */

import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { http, HttpResponse } from 'msw';
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationShowsPanel from '../ConformationShowsPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const show = {
  id: 101,
  name: 'Moonlit Conformation Classic',
  discipline: 'Conformation',
  date: '2026-10-12T00:00:00Z',
  entryFee: 250,
  prizePool: 0,
  status: 'open',
  showType: 'conformation',
};
const horse = { id: 7, name: 'Juniper', sex: 'Mare' };

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const failed = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });

let client: QueryClient;

const renderPanel = (
  horses: () => Response | Promise<Response>,
  retry = 0,
  shows: () => Response | Promise<Response> = () => ok([show])
) => {
  server.use(
    http.get(`${base}/api/v1/competition`, shows),
    http.get(`${base}/api/v1/horses`, horses),
    http.get(`${base}/api/v1/custom-barns`, () => ok({ slots: 3, horses: [], barns: [] }))
  );
  client = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <ConformationShowsPanel />
      </MockAuthProvider>
    </QueryClientProvider>
  );
};

const reasonLine = () => screen.getByTestId('conformation-enter-reason');
const choose = (testId: string, value: number) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value: String(value) } });

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  client.clear();
});

describe('Conformation tab recovery (Equoria-bdeg3)', () => {
  it('offers Try again for a failed horse load and fills the picker', async () => {
    let calls = 0;
    renderPanel(() => (++calls === 1 ? failed() : ok([horse])));

    expect(await screen.findByText(/couldn't load your horses\./i)).toBeInTheDocument();
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again: horses' }));

    expect(await screen.findByRole('option', { name: horse.name })).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load your horses/i)).not.toBeInTheDocument();
  });

  it('announces the reason from one status element that stays on the page', async () => {
    renderPanel(() => ok([horse]));
    const status = reasonLine().closest('[role="status"]');
    expect(status).not.toBeNull();
    await screen.findByRole('option', { name: horse.name });
    await screen.findByTestId(`conformation-show-row-${show.id}`);
    await waitFor(() => expect(status).toHaveTextContent('Choose a horse and a show to enter.'));

    choose('conformation-horse-select', horse.id);
    expect(status).toHaveTextContent('Choose a show to enter.');

    choose('conformation-show-select', show.id);
    expect(status).toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();

    choose('conformation-show-select', 0);
    expect(status).toHaveTextContent('Choose a show to enter.');
  });

  it('says still loading, not empty, when offline before the first load', async () => {
    onlineManager.setOnline(false);
    renderPanel(() => ok([horse]));
    await waitFor(() => expect(client.getQueryState(['horses'])?.status).toBe('success'));

    expect(reasonLine()).toHaveTextContent('The shows are still loading.');
    expect(screen.queryByText(/no open show/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('conformation-empty-state')).not.toBeInTheDocument();

    onlineManager.setOnline(true);
    expect(await screen.findByTestId(`conformation-show-row-${show.id}`)).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: horse.name })).toBeInTheDocument();
  });

  it('says still loading while a horse retry is paused in a hidden tab', async () => {
    focusManager.setFocused(false);
    let calls = 0;
    renderPanel(() => {
      calls += 1;
      return failed();
    }, 1);
    await waitFor(() => expect(client.getQueryState(['horses'])?.fetchStatus).toBe('paused'));
    expect(calls).toBe(1);

    await waitFor(() => expect(reasonLine()).toHaveTextContent('Your horses are still loading.'));
    expect(screen.queryByText(/you have no horses/i)).not.toBeInTheDocument();
  });
});

// Equoria-5p7ks: a keyboard player keeps their place through Try again.
describe('Conformation tab retry focus and offline words (Equoria-5p7ks)', () => {
  const held = () => {
    let release: () => void = () => {};
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  };

  const pressByKeyboard = (button: HTMLElement) => {
    button.focus();
    fireEvent.click(button);
  };

  it.each([
    ['horses', 'Try again: horses', 'conformation-horse-select', /couldn't load your horses/i],
    ['shows', 'Try again', 'conformation-show-select', /couldn't load the conformation shows/i],
  ])(
    'keeps focus on Try again while the %s retry is held, then moves it to that list',
    async (list, name, selectId, words) => {
      const gate = held();
      let calls = 0;
      const answer = (data: unknown) => async () => {
        calls += 1;
        if (calls === 1) return failed();
        await gate.promise;
        return ok(data);
      };
      if (list === 'horses') {
        renderPanel(answer([horse]));
      } else {
        renderPanel(() => ok([horse]), 0, answer([show]));
      }

      const button = await screen.findByRole('button', { name });
      pressByKeyboard(button);
      await waitFor(() => expect(calls).toBe(2));
      await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));

      expect(screen.getByText(words)).toBeInTheDocument();
      expect(button).toHaveFocus();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toBeEnabled();
      fireEvent.click(button);

      gate.release();
      await waitFor(() => expect(screen.getByTestId(selectId)).toHaveFocus());
      expect(screen.queryByText(words)).not.toBeInTheDocument();
      expect(calls).toBe(2);
    }
  );

  it('keeps focus on Try again when the retry fails too', async () => {
    let calls = 0;
    renderPanel(() => {
      calls += 1;
      return failed();
    });
    const button = await screen.findByRole('button', { name: 'Try again: horses' });
    pressByKeyboard(button);

    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
    expect(button).toHaveFocus();
    expect(screen.getByText(/couldn't load your horses/i)).toBeInTheDocument();
  });

  it('mentions the connection when offline before the shows first load', async () => {
    onlineManager.setOnline(false);
    renderPanel(() => ok([horse]));
    const line = 'No connection. The shows will load when it returns.';

    expect(await screen.findByText(line)).toBeInTheDocument();

    onlineManager.setOnline(true);
    expect(await screen.findByTestId(`conformation-show-row-${show.id}`)).toBeInTheDocument();
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });
});

// Equoria-1kzji: a later background success leaves the player where they are.
describe('Conformation tab after a failed retry (Equoria-1kzji)', () => {
  const failTwiceThenAnswer = async (press: (button: HTMLElement) => void) => {
    let calls = 0;
    renderPanel(() => (++calls < 3 ? failed() : ok([horse])));
    const button = await screen.findByRole('button', { name: 'Try again: horses' });
    press(button);
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
    return button;
  };

  const backgroundSuccess = async () => {
    await client.refetchQueries({ queryKey: ['horses'] });
    expect(await screen.findByRole('option', { name: horse.name })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try again: horses' })).not.toBeInTheDocument()
    );
  };

  const pressByKeyboard = (button: HTMLElement) => {
    button.focus();
    fireEvent.click(button);
  };

  it('leaves focus alone when the player has left Try again', async () => {
    const button = await failTwiceThenAnswer(pressByKeyboard);
    button.blur();

    await backgroundSuccess();
    expect(document.body).toHaveFocus();
  });

  it('leaves focus alone after a click that never focused Try again', async () => {
    await failTwiceThenAnswer((button) => fireEvent.click(button));

    await backgroundSuccess();
    expect(document.body).toHaveFocus();
  });

  it('hands focus to the list when the player is still on Try again', async () => {
    await failTwiceThenAnswer(pressByKeyboard);

    await backgroundSuccess();
    expect(screen.getByTestId('conformation-horse-select')).toHaveFocus();
  });

  it('puts the offline line into a status region that was already on the page', async () => {
    let calls = 0;
    renderPanel(
      () => ok([horse]),
      1,
      () => {
        if (++calls > 1) return ok([show]);
        // The connection drops with the first answer, so the retry pauses.
        onlineManager.setOnline(false);
        return failed();
      }
    );
    const section = screen.getByRole('region', { name: 'Open conformation shows' });
    const regions = within(section).getAllByRole('status');

    const line = await screen.findByText('No connection. The shows will load when it returns.');
    const region = line.closest('[role="status"]');
    expect(regions).toContain(region);

    onlineManager.setOnline(true);
    expect(await screen.findByTestId(`conformation-show-row-${show.id}`)).toBeInTheDocument();
    expect(region).toBeInTheDocument();
    expect(region).toBeEmptyDOMElement();
  });

  it('hands focus to the list after the player leaves Try again and comes back', async () => {
    const button = await failTwiceThenAnswer(pressByKeyboard);
    button.blur();
    button.focus();

    await backgroundSuccess();
    expect(screen.getByTestId('conformation-horse-select')).toHaveFocus();
  });

  it('fills the waiting status region when the tab is opened offline', async () => {
    onlineManager.setOnline(false);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => records.push(...batch));
    observer.observe(document.body, { childList: true, subtree: true });
    renderPanel(() => ok([horse]));

    const line = await screen.findByText('No connection. The shows will load when it returns.');
    records.push(...observer.takeRecords());
    observer.disconnect();

    // The words are their own insertion into the region, not part of its arrival.
    const region = line.closest('[role="status"]');
    expect(
      records.some((r) => r.target === region && Array.from(r.addedNodes).includes(line))
    ).toBe(true);
  });

  const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('leaves the offline region empty for a moment before filling it', async () => {
    vi.useFakeTimers();
    onlineManager.setOnline(false);
    renderPanel(() => ok([horse]));
    const section = screen.getByRole('region', { name: 'Open conformation shows' });
    const line = 'No connection. The shows will load when it returns.';

    await tick(0);
    const region = within(section)
      .getAllByRole('status')
      .find((status) => status.childElementCount === 0);
    expect(region).toBeDefined();
    expect(screen.queryByText(line)).not.toBeInTheDocument();

    await tick(100);
    expect(region).toHaveTextContent(line);
  });

  it('leaves no timer behind when the panel goes away during the wait', async () => {
    vi.useFakeTimers();
    onlineManager.setOnline(false);
    const { unmount } = renderPanel(() => ok([horse]));
    await tick(0);

    unmount();
    client.clear();
    expect(vi.getTimerCount()).toBe(0);
  });
});
