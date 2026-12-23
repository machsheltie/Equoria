/**
 * Equoria-eb13w (Codex round 1): a horse the server gave no verdict for, such as
 * one bought after the entry list was read, is never offered as able to enter and
 * never chosen for the player. Real page and hooks; only the network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();
const unchecked =
  "We haven't checked this horse for this show yet. Close this window and open it again.";

/** The stable holds horse 1 and horse 2 ('Midnight Dream'); the list judges only these ids. */
function renderPage(judged: number[] | 'fails', url = '/competitions') {
  server.use(
    http.get(`${base}/api/v1/competition/show/1/entry-options`, () =>
      judged === 'fails'
        ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
        : HttpResponse.json({
            success: true,
            data: {
              show: { id: 1 },
              horses: judged.map((horseId) => ({ horseId, eligible: true, reason: null })),
            },
          })
    ),
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({
        success: true,
        data: [
          {
            id: 1,
            name: 'Silverbrook Dressage Cup',
            discipline: 'Dressage',
            showType: 'ridden',
            runDate: closes,
            closeDate: closes,
            prizePool: 100,
            entryFee: 0,
            status: 'open',
            levelMin: 3,
            levelMax: 6,
          },
        ],
      })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

async function openShow() {
  const user = userEvent.setup();
  const panel = await screen.findByTestId('ridden-tab-panel');
  await user.click(await within(panel).findByText('Silverbrook Dressage Cup'));
  return (await screen.findByTestId('competition-entry-horse-select')) as HTMLSelectElement;
}

const enterButton = () => screen.getByTestId('enter-competition-button');
const option = (select: HTMLSelectElement, id: number) =>
  within(select)
    .getAllByRole('option')
    .find((o) => (o as HTMLOptionElement).value === String(id)) as HTMLOptionElement;

describe('a horse without a verdict in the entry window', () => {
  it('is passed over for the first horse that can enter, and says why', async () => {
    renderPage([2]);
    const select = await openShow();
    await waitFor(() => expect(enterButton()).toBeEnabled());
    expect(select.value).toBe('2');
    expect(option(select, 1)).toBeDisabled();
    expect(option(select, 1)).toHaveTextContent(unchecked);
    expect(option(select, 2)).toBeEnabled();
  });

  it('is not chosen for the player when no horse has a verdict', async () => {
    renderPage([]);
    const select = await openShow();
    await waitFor(() => expect(option(select, 1)).toHaveTextContent(unchecked));
    expect(select.value).toBe('');
    expect(enterButton()).toBeDisabled();
  });

  it('is kept when the player came from it, with the reason and Enter off', async () => {
    renderPage([2], '/competitions?horseId=1');
    const select = await openShow();
    expect(await screen.findByTestId('competition-entry-reason')).toHaveTextContent(unchecked);
    expect(select.value).toBe('1');
    expect(enterButton()).toBeDisabled();
  });

  it('is neither offered nor chosen when the list could not be read', async () => {
    renderPage('fails');
    const select = await openShow();
    await screen.findByRole('button', { name: 'Try again' });
    expect(select.value).toBe('');
    expect(option(select, 1)).toBeDisabled();
    expect(option(select, 2)).toBeDisabled();
    expect(enterButton()).toBeDisabled();
  });
});
