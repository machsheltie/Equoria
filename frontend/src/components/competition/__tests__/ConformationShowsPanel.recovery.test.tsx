/**
 * The Conformation tab recovers from a failed horse load, announces why Enter
 * Show is off, and never calls a list empty before it has arrived
 * (Equoria-bdeg3).
 */

import { afterEach, describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const renderPanel = (horses: () => Response, retry = 0) => {
  server.use(
    http.get(`${base}/api/v1/competition`, () => ok([show])),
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
