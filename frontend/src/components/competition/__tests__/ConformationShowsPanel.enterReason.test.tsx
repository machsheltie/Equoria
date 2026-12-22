/**
 * The line beside Enter Show says what is still missing (Equoria-wj2no), including
 * when the player has no horse to pick or a list did not load.
 */

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
const emptyRoster = { slots: 3, horses: [], barns: [] };

const ok = (data: unknown) => () => HttpResponse.json({ success: true, data });
const failed = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
const never = async () => {
  await delay('infinite');
  return HttpResponse.json({});
};

type Handler = Parameters<typeof http.get>[1];
const renderPanel = ({
  shows = ok([show]),
  horses = ok([horse]),
  roster = ok(emptyRoster),
}: { shows?: Handler; horses?: Handler; roster?: Handler } = {}) => {
  server.use(
    http.get(`${base}/api/v1/competition`, shows),
    http.get(`${base}/api/v1/horses`, horses),
    http.get(`${base}/api/v1/custom-barns`, roster)
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <ConformationShowsPanel />
      </MockAuthProvider>
    </QueryClientProvider>
  );
};

const button = () => screen.getByTestId('conformation-open-entry');
const choose = (testId: string, value: number) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value: String(value) } });
const loaded = async () => {
  await screen.findByRole('option', { name: horse.name });
  await screen.findByTestId(`conformation-show-row-${show.id}`);
};
const reason = async (text: string) => {
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(button()).toBeDisabled();
  expect(button()).toHaveAccessibleDescription(text);
};

describe('Why Enter Show is off (Equoria-wj2no)', () => {
  it('asks for both, then only the one still missing, then says nothing', async () => {
    renderPanel();
    await loaded();
    await reason('Choose a horse and a show to enter.');

    choose('conformation-horse-select', horse.id);
    await reason('Choose a show to enter.');

    fireEvent.change(screen.getByTestId('conformation-horse-select'), { target: { value: '' } });
    choose('conformation-show-select', show.id);
    await reason('Choose a horse to enter.');

    choose('conformation-horse-select', horse.id);
    expect(button()).toBeEnabled();
    expect(button()).not.toHaveAccessibleDescription();
    expect(screen.queryByTestId('conformation-enter-reason')).not.toBeInTheDocument();
  });

  it('says so when the player has no horses', async () => {
    renderPanel({ horses: ok([]) });
    await reason('You have no horses to enter.');
  });

  it('names the Active barn when it holds no horse', async () => {
    const barn = { id: 1, userId: 'u', name: 'North Barn', isActive: true, horses: [] };
    renderPanel({ roster: ok({ ...emptyRoster, barns: [barn] }) });
    await reason('Your Active barn, North Barn, has no horses to enter.');
  });

  it('says the horses did not load', async () => {
    renderPanel({ horses: failed });
    await reason('Your horses did not load.');
  });

  it('says the horses are still loading', async () => {
    renderPanel({ horses: never });
    await reason('Your horses are still loading.');
  });

  it('says no show is open', async () => {
    renderPanel({ shows: ok([]) });
    await reason('There is no open show to enter.');
  });

  it('says the shows did not load', async () => {
    renderPanel({ shows: failed });
    await reason('The shows did not load.');
  });

  it('says the shows are still loading', async () => {
    renderPanel({ shows: never });
    await reason('The shows are still loading.');
  });

  it('gives both reasons when there is neither a horse nor a show', async () => {
    renderPanel({ shows: ok([]), horses: ok([]) });
    await reason('You have no horses to enter. There is no open show to enter.');
  });
});
